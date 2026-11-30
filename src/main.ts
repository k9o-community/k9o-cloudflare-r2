/**
 * k9o-cloudflare-r2 — Pattern C cloud-storage connector core.
 *
 * Cloudflare R2 is S3-compatible (SigV4 with service=s3 region=auto).
 *
 * This package holds NO vendor credential and does no request signing. It declares the `cloudflare-r2` aws_sigv4 credential
 * it needs under `requires`; the platform binds the customer's R2 access key
 * pair, signs each request, and chooses the account host. Object operations
 * (src/outbound.ts) build a canonical request and hand it to an injected
 * AuthenticatedSender, and refuse with
 * CLOUDFLARE_R2_CREDENTIAL_BROKER_UNAVAILABLE until the platform's
 * authenticated-send verb is extension-callable. Install handling is retired.
 */

import { CloudflareR2ErrorCode, ExtensionError } from "./error.ts";

/** Why every credential-handling entry point refuses. */
export const RETIRED_MESSAGE =
  "Cloudflare R2 install is retired until the platform's credential service is available. An extension may not hold a vendor access key, so the key pair is bound and used to sign by the platform, which does not offer authenticated send to extensions yet (ruling 2026-10-10).";

// Outbound operations (behind the authenticated-send seam; refuse by default).
export {
  putObject,
  getObject,
  deleteObject,
  listObjects,
  parseListObjectsV2,
  refusingSender,
  CLOUDFLARE_R2_ROLE,
  type PutObjectOptions,
  type GetObjectOptions,
  type DeleteObjectOptions,
  type ListObjectsOptions,
  type ObjectMetadata,
  type GetObjectResult,
  type ListObjectsResult,
  type AuthenticatedSender,
  type SenderRequest,
  type SenderResponse,
} from "./outbound.ts";

/** Retired: refuses. See RETIRED_MESSAGE. */
export async function install(..._args: unknown[]): Promise<never> {
  throw new ExtensionError(CloudflareR2ErrorCode.CREDENTIAL_BROKER_UNAVAILABLE, RETIRED_MESSAGE);
}

/** Retired: nothing is held, so there is nothing to clear. */
export function uninstall(): void {}
