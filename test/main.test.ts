import { describe, expect, test, beforeEach } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { manifest } from "../manifest.ts";
import * as main from "../src/main.ts";
import { install, uninstall, parseListObjectsV2, RETIRED_MESSAGE } from "../src/main.ts";
import { CloudflareR2ErrorCode } from "../src/error.ts";

beforeEach(() => { uninstall(); });

describe("cloudflare-r2 manifest", () => {
  test("slug + Trailblazer + Free (pricing omitted)", () => {
    expect(manifest.slug).toBe("cloudflare-r2");
    expect(manifest.attribution?.trailblazer).toBeUndefined();
    expect(manifest.pricing).toBeUndefined(); // Free: pricing is omitted (PO RULED 2026-10-21)
  });

  test("declares no listing: no operation is callable, so there is no listing text (PO rule 2026-11-16)", () => {
    expect((manifest as { listing?: unknown }).listing).toBeUndefined();
  });

  test("requires exactly one cloudflare-r2 aws_sigv4 credential (full pin in test/credential-route.test.ts)", () => {
    expect(manifest.requires?.map((r) => [r.role, r.shape, r.issuer])).toEqual([["cloudflare-r2", "aws_sigv4", "cloudflare-r2"]]);
  });

  test("declares no hooks (validator requires runtime_api.function for hooks) and no webhookIngress", () => {
    expect(manifest.hooks).toBeUndefined();
    expect((manifest as { webhookIngress?: unknown }).webhookIngress).toBeUndefined();
  });
});

describe("cloudflare-r2 install (retired)", () => {
  test("refuses with CLOUDFLARE_R2_CREDENTIAL_BROKER_UNAVAILABLE whatever it is given", async () => {
    const inputs: unknown[][] = [
      [],
      [{ config: { R2_ACCOUNT_ID: "abcdef0123456789abcdef0123456789", R2_ACCESS_KEY_ID: "a", R2_SECRET_ACCESS_KEY: "b" } }],
      [{}, {}],
    ];
    for (const args of inputs) {
      let err: unknown;
      try {
        await install(...args);
      } catch (e) {
        err = e;
      }
      expect((err as { code?: string }).code).toBe(CloudflareR2ErrorCode.CREDENTIAL_BROKER_UNAVAILABLE);
      expect((err as { code?: string }).code).toBe("CLOUDFLARE_R2_CREDENTIAL_BROKER_UNAVAILABLE");
      expect((err as Error).message).toBe(RETIRED_MESSAGE);
    }
  });

  test("uninstall is a harmless no-op", () => {
    expect(uninstall()).toBeUndefined();
  });

  test("main.ts re-exports the outbound seam and operations", () => {
    for (const k of ["putObject", "getObject", "deleteObject", "listObjects", "refusingSender", "CLOUDFLARE_R2_ROLE", "parseListObjectsV2"]) {
      expect((main as Record<string, unknown>)[k]).toBeDefined();
    }
  });
});

describe("no vendor-credential custody or signing in src", () => {
  const srcDir = join(import.meta.dir, "..", "src");
  const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));

  test("src has files to check", () => {
    expect(files).toContain("outbound.ts");
  });

  test("no src file mentions kibo, client_secret, refresh_token, Authorization or process.env", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(join(srcDir, f), "utf8");
      const needles = f === "route-sender.ts" ? [/kibo/i, /client_secret/i, /refresh_token/i, /process\.env/] : [/kibo/i, /client_secret/i, /refresh_token/i, /authorization/i, /process\.env/];
      for (const needle of needles) {
        if (needle.test(text)) offenders.push(`${f}: ${needle}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("no src file imports the signer or the extension client, names the account host, or calls fetch", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(join(srcDir, f), "utf8");
      // Allowed: the account-host origin (handlers.ts), the sender's origin check (route-sender.ts), the boot loopback (background.ts).
      const hostOk = f === "handlers.ts" || f === "route-sender.ts" || f === "background.ts";
      const needles = hostOk ? [/from\s+["'][^"']*sigv4/i, /@k9o\/extensions/, /\bfetch\s*\(/] : [/from\s+["'][^"']*sigv4/i, /@k9o\/extensions/, /r2\.cloudflarestorage/, /https?:\/\//, /\bfetch\s*\(/];
      for (const needle of needles) {
        if (needle.test(text)) offenders.push(`${f}: ${needle}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// parseListObjectsV2 — real ListObjectsV2 responses captured from MinIO 2026-09-20
// (keys containing & < > " ' and non-ASCII; MinIO emits numeric entities like &#34;).
// ---------------------------------------------------------------------------

const REAL_LIST_FULL = "<?xml version=\"1.0\" encoding=\"UTF-8\"?><ListBucketResult xmlns=\"http://s3.amazonaws.com/doc/2006-03-01/\"><Name>k9o-r2xml-rhjwn1</Name><Prefix>dir/</Prefix><KeyCount>3</KeyCount><MaxKeys>1000</MaxKeys><IsTruncated>false</IsTruncated><Contents><Key>dir/a&amp;b &lt;c&gt; &#34;q&#34; &#39;x&#39;.txt</Key><LastModified>2026-09-20T22:06:17.188Z</LastModified><ETag>&#34;5d41402abc4b2a76b9719d911017c592&#34;</ETag><Size>5</Size><StorageClass>STANDARD</StorageClass></Contents><Contents><Key>dir/plain.txt</Key><LastModified>2026-09-20T22:06:17.192Z</LastModified><ETag>&#34;5d41402abc4b2a76b9719d911017c592&#34;</ETag><Size>5</Size><StorageClass>STANDARD</StorageClass></Contents><Contents><Key>dir/\u00fcn\u00ef.txt</Key><LastModified>2026-09-20T22:06:17.194Z</LastModified><ETag>&#34;5d41402abc4b2a76b9719d911017c592&#34;</ETag><Size>5</Size><StorageClass>STANDARD</StorageClass></Contents></ListBucketResult>";
const REAL_LIST_PAGE1 = "<?xml version=\"1.0\" encoding=\"UTF-8\"?><ListBucketResult xmlns=\"http://s3.amazonaws.com/doc/2006-03-01/\"><Name>k9o-r2xml-rhjwn1</Name><Prefix>dir/</Prefix><NextContinuationToken>ZGlyL2EmYiA8Yz4gInEiICd4Jy50eHRbbWluaW9fY2FjaGU6djIscmV0dXJuOl0=</NextContinuationToken><KeyCount>1</KeyCount><MaxKeys>1</MaxKeys><IsTruncated>true</IsTruncated><Contents><Key>dir/a&amp;b &lt;c&gt; &#34;q&#34; &#39;x&#39;.txt</Key><LastModified>2026-09-20T22:06:17.188Z</LastModified><ETag>&#34;5d41402abc4b2a76b9719d911017c592&#34;</ETag><Size>5</Size><StorageClass>STANDARD</StorageClass></Contents></ListBucketResult>";

describe("parseListObjectsV2 (real S3-compatible XML)", () => {
  test("decodes entities in keys and etags, reads size and lastModified", () => {
    const r = parseListObjectsV2(REAL_LIST_FULL);
    expect(r.objects.map((o) => o.key)).toEqual([`dir/a&b <c> "q" 'x'.txt`, "dir/plain.txt", "dir/ünï.txt"]);
    expect(r.objects[0]).toEqual({
      key: `dir/a&b <c> "q" 'x'.txt`,
      size: 5,
      etag: '"5d41402abc4b2a76b9719d911017c592"',
      lastModified: "2026-09-20T22:06:17.188Z",
    });
    expect(r.isTruncated).toBe(false);
    expect(r.nextContinuationToken).toBeUndefined();
  });

  test("truncated page carries the continuation token", () => {
    const r = parseListObjectsV2(REAL_LIST_PAGE1);
    expect(r.objects).toHaveLength(1);
    expect(r.isTruncated).toBe(true);
    expect(r.nextContinuationToken).toBe("ZGlyL2EmYiA8Yz4gInEiICd4Jy50eHRbbWluaW9fY2FjaGU6djIscmV0dXJuOl0=");
  });

  test("a single-pass decode: &amp;quot; is the literal text &quot;, not a quote", () => {
    const r = parseListObjectsV2(
      '<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>a&amp;quot;b</Key><Size>1</Size><ETag>x</ETag><LastModified>t</LastModified></Contents></ListBucketResult>',
    );
    expect(r.objects[0]?.key).toBe("a&quot;b");
  });

  test("empty bucket listing is a valid empty result", () => {
    const r = parseListObjectsV2('<?xml version="1.0"?><ListBucketResult xmlns="x"><Name>b</Name><KeyCount>0</KeyCount><IsTruncated>false</IsTruncated></ListBucketResult>');
    expect(r).toEqual({ objects: [], isTruncated: false });
  });

  test("a response that is not a ListBucketResult throws instead of returning an empty list", () => {
    expect(() => parseListObjectsV2("<Error><Code>AccessDenied</Code></Error>")).toThrow(/unexpected response/);
    expect(() => parseListObjectsV2("")).toThrow(/unexpected response/);
  });
});
