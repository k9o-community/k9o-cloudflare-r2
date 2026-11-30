/**
 * k9o-cloudflare-r2 — Cloudflare R2 S3-compatible object storage (Pattern C).
 *
 * Operations:
 *   - putObject(bucket, key, body, contentType): upload object
 *   - getObject(bucket, key): retrieve object body + metadata
 *   - deleteObject(bucket, key): remove object
 *   - listObjects(bucket, prefix, continuationToken): paginated listing
 *
 * Auth: this package holds NO vendor credential and signs nothing. `requires` declares the role
 * `cloudflare-r2` (issuer `cloudflare-r2`, shape `aws_sigv4`): the customer's R2 access key pair, held by the platform, which builds
 * the canonical request and signs it (region auto, service s3). The hosts are the issuer's per-account patterns
 * (`<account>.r2.cloudflarestorage.com` and its EU and FedRAMP jurisdiction hosts); the operator binds one. The four sandbox
 * functions (src/handlers.ts: put_object, get_object, delete_object, list_objects) take the account id (and an optional
 * jurisdiction) in the payload and send through the route sender (src/route-sender.ts), setting no x-amz-* or signing header.
 * Install handling is retired.
 *
 * No `hooks` declared: the validator refuses hooks without
 * surfaces.runtime_api.function, which this package does not have.
 *
 * R2 is zero-egress-fee for outbound traffic — useful for high-throughput
 * media / archive workloads where AWS S3 egress costs become prohibitive.
 *
 */

import type { Manifest } from "@k9o/extension-manifest";
import { MANIFEST_VERSION_V2_LAUNCH } from "@k9o/extension-manifest";

export const manifest: Manifest = {
  manifest_version: MANIFEST_VERSION_V2_LAUNCH,
  slug: "cloudflare-r2",
  name: "Cloudflare R2",
  version: "1.0.3",
  publisher: { name: "Kilimanjaro", url: "https://kilimanjaro.dev" },
  description:
    "Cloudflare R2 S3-compatible object storage in Pathmaker Workflows: put/get/delete/list objects. Access keys Kibo-encrypted; account-id-pinned endpoint; zero-egress-fee economics.",
  permissions: [
    { domain: "egress", action: "authenticated_send", qualifier: ["cloudflare-r2"] },
  ],
  requires: [
    {
      role: "cloudflare-r2",
      issuer: "cloudflare-r2",
      shape: "aws_sigv4",
      destination_hosts: [
        "{account}.r2.cloudflarestorage.com",
        "{account}.eu.r2.cloudflarestorage.com",
        "{account}.fedramp.r2.cloudflarestorage.com",
      ],
    },
  ],
  surfaces: {
    console: null,
    runtime_api: { spec: "./openapi.yaml" },
    background_logic: {
      runtime_tier: "wasm",
      functions: [
        { name: "put_object", runtime: "bun", tier: "sandbox", entry_point: "src/background.ts", description: "Uploads one object to an R2 bucket (PUT /{bucket}/{key}); the platform signs the request with the R2 key pair bound to the cloudflare-r2 role." },
        { name: "get_object", runtime: "bun", tier: "sandbox", entry_point: "src/background.ts", description: "Reads one object from an R2 bucket (GET /{bucket}/{key})." },
        { name: "delete_object", runtime: "bun", tier: "sandbox", entry_point: "src/background.ts", description: "Deletes one object from an R2 bucket (DELETE /{bucket}/{key})." },
        { name: "list_objects", runtime: "bun", tier: "sandbox", entry_point: "src/background.ts", description: "Lists the objects of an R2 bucket, one page (GET /{bucket}?list-type=2)." },
      ],
    },
  },
  attribution: { built_by: "Kilimanjaro", function_category: "content-search-storage" },
};
