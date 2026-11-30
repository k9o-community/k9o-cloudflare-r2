/**
 * k9o-cloudflare-r2 — outbound R2 (S3-compatible) operations behind the
 * credential seam.
 *
 * No code in this file reads, stores, decrypts, signs with or forwards a
 * vendor credential. Every request is handed to an injected
 * `AuthenticatedSender` which mirrors the platform oracle verb
 * `authenticated_send(role, request)`: the extension builds the canonical
 * request (method, bucket/key path, non-secret headers, body); the platform
 * signs it (aws_sigv4, region auto, service s3, the customer's R2 access key
 * pair) inside its own boundary, sends it to the account host the install's
 * descriptor binds (never one the extension names), and returns only the
 * downstream response.
 *
 * That verb is not extension-callable yet, so the production default
 * (`refusingSender`) refuses every call with
 * CLOUDFLARE_R2_CREDENTIAL_BROKER_UNAVAILABLE. It performs no network I/O.
 *
 * Operations: put_object (PUT), get_object (GET), delete_object (DELETE),
 * list_objects (GET ?list-type=2).
 */

import { CloudflareR2ErrorCode, ExtensionError } from "./error.ts";

// ---------------------------------------------------------------------------
// Seam
// ---------------------------------------------------------------------------

/** Credential role name the install descriptor binds for R2 calls. */
export const CLOUDFLARE_R2_ROLE = "cloudflare-r2";

export type SenderRequest = {
  method: string;
  /**
   * Path-relative request target (e.g. `/my-bucket/dir%2Fk.txt`). The
   * destination host is bound by the install; a sender must ignore any host.
   */
  url: string;
  headers?: Record<string, string>;
  body?: string;
};

export type SenderResponse = {
  status: number;
  headers: Record<string, string>;
  body: string;
};

/** Mirrors the oracle verb `authenticated_send(role, request)`. */
export interface AuthenticatedSender {
  send(role: string, request: SenderRequest): Promise<SenderResponse>;
}

/** Production default: refuses until the platform verb exists. */
export const refusingSender: AuthenticatedSender = {
  async send(): Promise<SenderResponse> {
    throw new ExtensionError(
      CloudflareR2ErrorCode.CREDENTIAL_BROKER_UNAVAILABLE,
      "Cloudflare R2 calls require the platform's authenticated-send verb, which is not available yet. " +
        "No request was made.",
    );
  },
};

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PutObjectOptions = {
  bucket: string;
  key: string;
  body: string;          // base64 encoded blob OR utf-8 string
  contentType?: string;
};

export type GetObjectOptions = { bucket: string; key: string };
export type DeleteObjectOptions = { bucket: string; key: string };
export type ListObjectsOptions = {
  bucket: string;
  prefix?: string;
  continuationToken?: string;
  maxKeys?: number;
};

export type ObjectMetadata = {
  key: string;
  size: number;
  etag: string;
  lastModified: string;
};

export type GetObjectResult = {
  body: string;
  contentType: string;
  etag: string;
  size: number;
};

export type ListObjectsResult = {
  objects: ObjectMetadata[];
  nextContinuationToken?: string;
  isTruncated: boolean;
};

// ---------------------------------------------------------------------------
// Validation and request helper
// ---------------------------------------------------------------------------

function invalid(message: string): ExtensionError {
  return new ExtensionError(CloudflareR2ErrorCode.VALIDATION_ERROR, message);
}

// The bucket becomes the first path segment of a path-relative request. It
// must not be able to add path segments, a query, a fragment or a host
// ("//host/..."), so only DNS-label style characters are accepted.
const BUCKET_CHARS = /^[A-Za-z0-9._-]+$/;

function requireBucket(op: string, bucket: unknown): string {
  if (typeof bucket !== "string" || bucket.trim() === "") throw invalid(`${op}: bucket is required.`);
  if (!BUCKET_CHARS.test(bucket)) {
    throw invalid(`${op}: bucket may contain only letters, digits, '.', '_' and '-'.`);
  }
  return bucket;
}

function requireKey(op: string, key: unknown): string {
  if (typeof key !== "string" || key.trim() === "") throw invalid(`${op}: key is required.`);
  return key;
}

function header(headers: Record<string, string> | undefined, name: string): string | undefined {
  const want = name.toLowerCase();
  for (const [k, v] of Object.entries(headers ?? {})) {
    if (k.toLowerCase() === want) return v;
  }
  return undefined;
}

async function callR2(
  sender: AuthenticatedSender,
  op: string,
  request: SenderRequest,
): Promise<SenderResponse> {
  const res = await sender.send(CLOUDFLARE_R2_ROLE, request);
  if (res.status < 200 || res.status >= 300) {
    const txt = res.body || "(unreadable)";
    const code =
      res.status === 401 || res.status === 403
        ? CloudflareR2ErrorCode.AUTH_FAILED
        : CloudflareR2ErrorCode.API_ERROR;
    throw new ExtensionError(code, `R2 ${op} error ${res.status}: ${txt}`, {
      status: res.status,
      op,
    });
  }
  return res;
}

function objectPath(bucket: string, key: string): string {
  return `/${bucket}/${encodeURIComponent(key)}`;
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

export async function putObject(
  opts: PutObjectOptions,
  sender: AuthenticatedSender = refusingSender,
): Promise<{ etag: string }> {
  const bucket = requireBucket("putObject", opts.bucket);
  const key = requireKey("putObject", opts.key);
  const res = await callR2(sender, "putObject", {
    method: "PUT",
    url: objectPath(bucket, key),
    headers: { "Content-Type": opts.contentType ?? "application/octet-stream" },
    body: opts.body,
  });
  return { etag: header(res.headers, "etag") ?? "" };
}

export async function getObject(
  opts: GetObjectOptions,
  sender: AuthenticatedSender = refusingSender,
): Promise<GetObjectResult> {
  const bucket = requireBucket("getObject", opts.bucket);
  const key = requireKey("getObject", opts.key);
  const res = await callR2(sender, "getObject", {
    method: "GET",
    url: objectPath(bucket, key),
  });
  const body = res.body;
  return {
    body,
    contentType: header(res.headers, "content-type") ?? "application/octet-stream",
    etag: header(res.headers, "etag") ?? "",
    size: Number(header(res.headers, "content-length") ?? body.length),
  };
}

export async function deleteObject(
  opts: DeleteObjectOptions,
  sender: AuthenticatedSender = refusingSender,
): Promise<{ ok: true }> {
  const bucket = requireBucket("deleteObject", opts.bucket);
  const key = requireKey("deleteObject", opts.key);
  await callR2(sender, "deleteObject", {
    method: "DELETE",
    url: objectPath(bucket, key),
  });
  return { ok: true };
}

export async function listObjects(
  opts: ListObjectsOptions,
  sender: AuthenticatedSender = refusingSender,
): Promise<ListObjectsResult> {
  const bucket = requireBucket("listObjects", opts.bucket);
  const params = new URLSearchParams();
  params.set("list-type", "2");
  if (opts.prefix) params.set("prefix", opts.prefix);
  if (opts.continuationToken) params.set("continuation-token", opts.continuationToken);
  if (opts.maxKeys !== undefined) params.set("max-keys", String(opts.maxKeys));
  const res = await callR2(sender, "listObjects", {
    method: "GET",
    url: `/${bucket}?${params.toString()}`,
  });
  return parseListObjectsV2(res.body);
}

// ---------------------------------------------------------------------------
// ListObjectsV2 parsing (pure)
// ---------------------------------------------------------------------------

/** Decode the XML character entities S3 emits (named + numeric) in a single pass, so `&amp;quot;` decodes to `&quot;`, not `"`. */
function decodeXmlEntities(s: string): string {
  return s.replace(/&(?:(lt|gt|quot|apos|amp)|#(\d+)|#x([0-9a-fA-F]+));/g, (_m, named?: string, dec?: string, hex?: string) => {
    if (named !== undefined) return { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[named]!;
    return String.fromCodePoint(dec !== undefined ? Number(dec) : parseInt(hex!, 16));
  });
}

function xmlTag(block: string, tag: string): string | null {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block);
  return m ? decodeXmlEntities(m[1] ?? "") : null;
}

/**
 * parseListObjectsV2 — parse an S3/R2 ListObjectsV2 XML response.
 *
 * Regex-based, sufficient for the fixed schema S3-compatible stores return; not a
 * general XML parser. Keys and ETags are entity-decoded (S3 escapes `&`, `<`, `>`
 * in keys and returns ETags as `&quot;hex&quot;`); ETags keep their quotes, as the
 * `etag` header does elsewhere in this package. `nextContinuationToken` is only
 * set when the listing is truncated. A body that is not a ListBucketResult throws
 * instead of silently returning an empty listing.
 */
export function parseListObjectsV2(xml: string): ListObjectsResult {
  if (!/<ListBucketResult[\s>]/.test(xml)) {
    throw new ExtensionError(
      CloudflareR2ErrorCode.API_ERROR,
      `R2 listObjects: unexpected response (not a ListBucketResult): ${xml.slice(0, 200)}`,
    );
  }
  const objects: ObjectMetadata[] = [];
  for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const block = m[1] ?? "";
    const key = xmlTag(block, "Key");
    if (key === null || key === "") continue;
    objects.push({
      key,
      size: Number(xmlTag(block, "Size") ?? "0"),
      etag: xmlTag(block, "ETag") ?? "",
      lastModified: xmlTag(block, "LastModified") ?? "",
    });
  }
  const isTruncated = xmlTag(xml, "IsTruncated") === "true";
  const next = xmlTag(xml, "NextContinuationToken");
  return {
    objects,
    isTruncated,
    ...(isTruncated && next !== null && next !== "" ? { nextContinuationToken: next } : {}),
  };
}
