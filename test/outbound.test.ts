import { describe, expect, test } from "bun:test";
import {
  putObject,
  getObject,
  deleteObject,
  listObjects,
  refusingSender,
  CLOUDFLARE_R2_ROLE,
  type AuthenticatedSender,
  type SenderRequest,
  type SenderResponse,
} from "../src/outbound.ts";
import { ExtensionError } from "../src/error.ts";

type Call = { role: string; request: SenderRequest };

function fakeSender(
  res: Partial<SenderResponse>,
): { sender: AuthenticatedSender; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    sender: {
      async send(role, request) {
        calls.push({ role, request });
        return { status: 200, headers: {}, body: "", ...res };
      },
    },
  };
}

async function failure(p: Promise<unknown>): Promise<ExtensionError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ExtensionError);
    return e as ExtensionError;
  }
  throw new Error("expected rejection");
}

function expectNoCredentialHeaders(r: SenderRequest) {
  const names = Object.keys(r.headers ?? {}).map((h) => h.toLowerCase());
  expect(names).not.toContain("authorization");
  expect(names.some((n) => n.startsWith("x-amz-") || n.includes("api-key") || n.includes("signature"))).toBe(false);
  expect(names).not.toContain("host");
  expect(r.url.includes("://")).toBe(false);
  expect(r.url.startsWith("//")).toBe(false);
  expect(r.url.startsWith("/")).toBe(true);
}

const LIST_XML =
  '<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>' +
  "<Contents><Key>a.txt</Key><Size>3</Size><ETag>&#34;e&#34;</ETag><LastModified>2026-01-01T00:00:00Z</LastModified></Contents>" +
  "</ListBucketResult>";

describe("request shape", () => {
  test("putObject: PUT /bucket/<encoded key>, content type header, raw body, no signing", async () => {
    const { sender, calls } = fakeSender({ status: 200, headers: { ETag: '"abc"' } });
    const out = await putObject(
      { bucket: "my-bucket", key: "dir/k a.txt", body: "hello", contentType: "text/plain" },
      sender,
    );
    expect(out).toEqual({ etag: '"abc"' });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.role).toBe(CLOUDFLARE_R2_ROLE);
    expect(CLOUDFLARE_R2_ROLE).toBe("cloudflare-r2");
    const r = calls[0]!.request;
    expect(r.method).toBe("PUT");
    expect(r.url).toBe("/my-bucket/dir%2Fk%20a.txt");
    expect(r.headers).toEqual({ "Content-Type": "text/plain" });
    expect(r.body).toBe("hello");
    expectNoCredentialHeaders(r);
  });

  test("putObject defaults the content type and returns empty etag when absent", async () => {
    const { sender, calls } = fakeSender({ status: 200 });
    expect(await putObject({ bucket: "b", key: "k", body: "x" }, sender)).toEqual({ etag: "" });
    expect(calls[0]!.request.headers).toEqual({ "Content-Type": "application/octet-stream" });
  });

  test("getObject: GET /bucket/<encoded key>, no body, no headers; maps response", async () => {
    const { sender, calls } = fakeSender({
      status: 200,
      headers: { "Content-Type": "text/plain", ETag: '"e1"', "Content-Length": "19" },
      body: "file contents here",
    });
    const out = await getObject({ bucket: "b", key: "a/b.txt" }, sender);
    expect(out).toEqual({ body: "file contents here", contentType: "text/plain", etag: '"e1"', size: 19 });
    const r = calls[0]!.request;
    expect(r.method).toBe("GET");
    expect(r.url).toBe("/b/a%2Fb.txt");
    expect(r.body).toBeUndefined();
    expect(r.headers).toBeUndefined();
    expectNoCredentialHeaders(r);
  });

  test("getObject falls back to octet-stream, empty etag and body length", async () => {
    const { sender } = fakeSender({ status: 200, body: "12345" });
    expect(await getObject({ bucket: "b", key: "k" }, sender)).toEqual({
      body: "12345",
      contentType: "application/octet-stream",
      etag: "",
      size: 5,
    });
  });

  test("deleteObject: DELETE /bucket/<encoded key>; ok on 204", async () => {
    const { sender, calls } = fakeSender({ status: 204 });
    expect(await deleteObject({ bucket: "b", key: "x.txt" }, sender)).toEqual({ ok: true });
    const r = calls[0]!.request;
    expect(r.method).toBe("DELETE");
    expect(r.url).toBe("/b/x.txt");
    expect(r.body).toBeUndefined();
    expectNoCredentialHeaders(r);
  });

  test("listObjects: GET /bucket?list-type=2 with query params; parses XML", async () => {
    const { sender, calls } = fakeSender({ status: 200, body: LIST_XML });
    const out = await listObjects({ bucket: "b" }, sender);
    expect(out.objects).toEqual([
      { key: "a.txt", size: 3, etag: '"e"', lastModified: "2026-01-01T00:00:00Z" },
    ]);
    expect(calls[0]!.request.method).toBe("GET");
    expect(calls[0]!.request.url).toBe("/b?list-type=2");
    expectNoCredentialHeaders(calls[0]!.request);
  });

  test("listObjects forwards prefix, continuation token and max-keys", async () => {
    const { sender, calls } = fakeSender({ status: 200, body: LIST_XML });
    await listObjects({ bucket: "b", prefix: "logs/", continuationToken: "tok-1", maxKeys: 100 }, sender);
    expect(calls[0]!.request.url).toBe(
      "/b?list-type=2&prefix=logs%2F&continuation-token=tok-1&max-keys=100",
    );
  });
});

describe("validation (no call made)", () => {
  test("rejects empty bucket and key with the legacy messages", async () => {
    const { sender, calls } = fakeSender({ status: 200 });
    const cases: Array<[Promise<unknown>, string]> = [
      [putObject({ bucket: "", key: "k", body: "x" }, sender), "putObject: bucket is required."],
      [putObject({ bucket: "b", key: "", body: "x" }, sender), "putObject: key is required."],
      [getObject({ bucket: " ", key: "k" }, sender), "getObject: bucket is required."],
      [getObject({ bucket: "b", key: " " }, sender), "getObject: key is required."],
      [deleteObject({ bucket: "", key: "k" }, sender), "deleteObject: bucket is required."],
      [deleteObject({ bucket: "b", key: "" }, sender), "deleteObject: key is required."],
      [listObjects({ bucket: "" }, sender), "listObjects: bucket is required."],
    ];
    for (const [p, msg] of cases) {
      const e = await failure(p);
      expect(e.code).toBe("CLOUDFLARE_R2_VALIDATION_ERROR");
      expect(e.message).toBe(msg);
    }
    expect(calls).toHaveLength(0);
  });

  test("rejects a bucket that could add path segments, a query, or a host", async () => {
    const { sender, calls } = fakeSender({ status: 200, body: LIST_XML });
    for (const bucket of ["a/b", "//evil.example", "b?x=1", "b#f", "../x", "b c", "b\n", "b%2F"]) {
      for (const p of [
        putObject({ bucket, key: "k", body: "x" }, sender),
        getObject({ bucket, key: "k" }, sender),
        deleteObject({ bucket, key: "k" }, sender),
        listObjects({ bucket }, sender),
      ]) {
        expect((await failure(p)).code).toBe("CLOUDFLARE_R2_VALIDATION_ERROR");
      }
    }
    expect(calls).toHaveLength(0);
  });
});

describe("error mapping", () => {
  test("401 and 403 -> AUTH_FAILED with legacy message shape", async () => {
    for (const status of [401, 403]) {
      const e = await failure(getObject({ bucket: "b", key: "k" }, fakeSender({ status, body: "denied" }).sender));
      expect(e.code).toBe("CLOUDFLARE_R2_AUTH_FAILED");
      expect(e.message).toBe(`R2 getObject error ${status}: denied`);
      expect(e.details?.["status"]).toBe(status);
    }
  });

  test("other non-2xx -> API_ERROR for every operation, named in the message", async () => {
    const mk = (status: number) => fakeSender({ status, body: "boom" }).sender;
    const ops: Array<[string, (s: AuthenticatedSender) => Promise<unknown>]> = [
      ["putObject", (s) => putObject({ bucket: "b", key: "k", body: "x" }, s)],
      ["getObject", (s) => getObject({ bucket: "b", key: "k" }, s)],
      ["deleteObject", (s) => deleteObject({ bucket: "b", key: "k" }, s)],
      ["listObjects", (s) => listObjects({ bucket: "b" }, s)],
    ];
    for (const [name, run] of ops) {
      for (const status of [199, 300, 404, 500]) {
        const e = await failure(run(mk(status)));
        expect(e.code).toBe("CLOUDFLARE_R2_API_ERROR");
        expect(e.message).toBe(`R2 ${name} error ${status}: boom`);
      }
    }
  });

  test("listObjects: a 2xx that is not a ListBucketResult -> API_ERROR", async () => {
    const e = await failure(listObjects({ bucket: "b" }, fakeSender({ status: 200, body: "<Error/>" }).sender));
    expect(e.code).toBe("CLOUDFLARE_R2_API_ERROR");
    expect(e.message).toContain("unexpected response");
  });
});

describe("refusingSender (production default)", () => {
  test("rejects with CLOUDFLARE_R2_CREDENTIAL_BROKER_UNAVAILABLE and makes no fetch", async () => {
    const realFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls++;
      return new Response("{}");
    }) as unknown as typeof fetch;
    try {
      const direct = await failure(
        refusingSender.send(CLOUDFLARE_R2_ROLE, { method: "GET", url: "/b/k" }),
      );
      expect(direct.code).toBe("CLOUDFLARE_R2_CREDENTIAL_BROKER_UNAVAILABLE");
      expect(direct.message).toContain("authenticated-send");

      const ops = [
        (s?: AuthenticatedSender) => putObject({ bucket: "b", key: "k", body: "x" }, s),
        (s?: AuthenticatedSender) => getObject({ bucket: "b", key: "k" }, s),
        (s?: AuthenticatedSender) => deleteObject({ bucket: "b", key: "k" }, s),
        (s?: AuthenticatedSender) => listObjects({ bucket: "b" }, s),
      ];
      for (const op of ops) {
        expect((await failure(op(refusingSender))).code).toBe("CLOUDFLARE_R2_CREDENTIAL_BROKER_UNAVAILABLE");
        // Default argument is the refusing sender too.
        expect((await failure(op())).code).toBe("CLOUDFLARE_R2_CREDENTIAL_BROKER_UNAVAILABLE");
      }
      expect(fetchCalls).toBe(0);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
