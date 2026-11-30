import { describe, expect, test } from "bun:test";
import { manifest } from "../manifest.ts";
import { handlers, r2Origin } from "../src/handlers.ts";
import { createRouteSender } from "../src/route-sender.ts";
import type { AuthenticatedSender, SenderRequest } from "../src/outbound.ts";

const ACCOUNT = "0123456789abcdef0123456789abcdef";
const CRED = /authorization|api[-_]?key|secret|bearer|x-amz|signature|credential|access[-_]?key/i;

const LIST = '<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>';

function fakeFor() {
  const seen: { origin: string; role: string; request: SenderRequest }[] = [];
  const senderFor = (origin: string): AuthenticatedSender => ({
    async send(role, request) {
      seen.push({ origin, role, request });
      return { status: 200, headers: { etag: '"e"' }, body: request.url.includes("list-type") ? LIST : "x" };
    },
  });
  return { senderFor, seen };
}

describe("cloudflare-r2 credential route", () => {
  test("requires pins the cloudflare-r2 role on the cloudflare-r2 issuer with the aws_sigv4 shape and the three account host patterns, exactly", () => {
    expect(manifest.requires).toEqual([
      {
        role: "cloudflare-r2",
        issuer: "cloudflare-r2",
        shape: "aws_sigv4",
        destination_hosts: ["{account}.r2.cloudflarestorage.com", "{account}.eu.r2.cloudflarestorage.com", "{account}.fedramp.r2.cloudflarestorage.com"],
      },
    ]);
    expect(JSON.stringify(manifest.requires)).not.toContain("purpose");
  });

  test("the egress grant list is exactly one authenticated_send for cloudflare-r2", () => {
    expect(manifest.permissions.filter((p) => p.domain === "egress")).toEqual([{ domain: "egress", action: "authenticated_send", qualifier: ["cloudflare-r2"] }]);
  });

  test("the full permission list is exactly the one authenticated_send for cloudflare-r2 (no documents, collections or attributes grant)", () => {
    expect(manifest.permissions).toEqual([{ domain: "egress", action: "authenticated_send", qualifier: ["cloudflare-r2"] }]);
  });

  test("four sandbox functions on src/background.ts, one per handler", () => {
    const fns = manifest.surfaces.background_logic!.functions!;
    expect(fns.map((f) => f.name)).toEqual(Object.keys(handlers));
    expect(Object.keys(handlers).sort()).toEqual(["delete_object", "get_object", "list_objects", "put_object"]);
    expect(fns.every((f) => f.tier === "sandbox" && f.runtime === "bun" && f.entry_point === "src/background.ts")).toBe(true);
  });

  test("no request any handler makes carries a key, signature or signing header in URL, header or body", async () => {
    const calls: [keyof typeof handlers, Record<string, unknown>][] = [
      ["put_object", { bucket: "b", key: "dir/k.txt", body: "hello", contentType: "text/plain" }],
      ["get_object", { bucket: "b", key: "dir/k.txt" }],
      ["delete_object", { bucket: "b", key: "dir/k.txt" }],
      ["list_objects", { bucket: "b", prefix: "dir/", maxKeys: 10 }],
    ];
    for (const [name, payload] of calls) {
      const { senderFor, seen } = fakeFor();
      await handlers[name]({ account: ACCOUNT, ...payload }, { senderFor });
      expect(seen).toHaveLength(1);
      const { origin, role, request } = seen[0]!;
      expect(origin).toBe(`https://${ACCOUNT}.r2.cloudflarestorage.com`);
      expect(role).toBe("cloudflare-r2");
      expect(request.url.startsWith("/b")).toBe(true);
      expect(request.url).not.toContain("://");
      expect(request.url).not.toMatch(CRED);
      expect(request.url).not.toMatch(/X-Amz/i);
      for (const h of Object.keys(request.headers ?? {})) expect(h).not.toMatch(CRED);
      expect(Object.keys(request.headers ?? {}).every((h) => h.toLowerCase() === "content-type")).toBe(true);
      if (name !== "put_object") expect(request.body).toBeUndefined();
      else expect(request.body).toBe("hello");
    }
  });

  test("the jurisdiction picks the EU or FedRAMP host; a bad account or jurisdiction is refused before any request", async () => {
    expect(r2Origin(ACCOUNT, "eu")).toBe(`https://${ACCOUNT}.eu.r2.cloudflarestorage.com`);
    expect(r2Origin(ACCOUNT, "fedramp")).toBe(`https://${ACCOUNT}.fedramp.r2.cloudflarestorage.com`);
    const { senderFor, seen } = fakeFor();
    for (const bad of [{ account: "evil.test/x", bucket: "b", key: "k" }, { account: ACCOUNT.toUpperCase(), bucket: "b", key: "k" }, { account: ACCOUNT, jurisdiction: "us", bucket: "b", key: "k" }, {}]) {
      expect(() => handlers.get_object(bad, { senderFor })).toThrow();
    }
    expect(() => handlers.get_object(null, { senderFor })).toThrow();
    expect(seen).toHaveLength(0);
  });

  test("the route sender posts method, url, headers, body to the platform route with the account host fixed by the caller", async () => {
    const posts: { url: string; init: { method: string; headers: Record<string, string>; body: string } }[] = [];
    const senderFor = (origin: string) =>
      createRouteSender({ baseUrl: "https://api.example.test", projectSlug: "p", extensionSlug: "cloudflare-r2", pluginToken: "plugin-token" }, origin, async (url, init) => {
        posts.push({ url, init });
        return { ok: true, status: 200, text: async () => JSON.stringify({ data: { status: 200, headers: { etag: '"e"' }, body: "", bodyEncoding: "base64" } }) };
      });
    const r = await handlers.put_object({ account: ACCOUNT, bucket: "b", key: "k.txt", body: "hello" }, { senderFor });
    expect(r).toEqual({ etag: '"e"' });
    expect(posts[0]!.url).toBe("https://api.example.test/@p/extensions/cloudflare-r2/credentials/cloudflare-r2/send");
    const sent = JSON.parse(posts[0]!.init.body);
    expect(Object.keys(sent).sort()).toEqual(["body", "headers", "method", "url"]);
    expect(sent.method).toBe("PUT");
    expect(sent.url).toBe(`https://${ACCOUNT}.r2.cloudflarestorage.com/b/k.txt`);
    expect(JSON.stringify(sent)).not.toMatch(CRED);
  });

  test("the route sender refuses a target naming a host before any call", async () => {
    let called = false;
    const sender = createRouteSender({ baseUrl: "https://x.test", projectSlug: "p", extensionSlug: "cloudflare-r2", pluginToken: "t" }, r2Origin(ACCOUNT), async () => {
      called = true;
      return { ok: true, status: 200, text: async () => "{}" };
    });
    await expect(sender.send("cloudflare-r2", { method: "GET", url: "//evil.test/x" })).rejects.toThrow();
    expect(called).toBe(false);
  });
});
