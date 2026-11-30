/**
 * The sandbox functions for cloudflare-r2: the four object operations of src/outbound.ts. Each payload names the account
 * (`account`, 32 lowercase hex) and optionally a `jurisdiction` ("eu" or "fedramp"), which choose the S3 endpoint host
 * `<account>[.eu|.fedramp].r2.cloudflarestorage.com`. The binding pins the hosts the operator allows; a host the binding does not
 * pin is refused by the platform, not routed elsewhere. The platform signs each request (SigV4, region auto, service s3) with the
 * R2 key pair bound to the `cloudflare-r2` role; no handler receives, reads or signs with it, and none sets an `x-amz-*` header.
 */
import {
  deleteObject,
  getObject,
  listObjects,
  putObject,
  type AuthenticatedSender,
  type DeleteObjectOptions,
  type GetObjectOptions,
  type ListObjectsOptions,
  type PutObjectOptions,
} from "./outbound.ts";
import { CloudflareR2ErrorCode, ExtensionError } from "./error.ts";

/** Builds the sender for one endpoint origin (the route sender, in the deployed function). */
export type HandlerContext = { senderFor: (origin: string) => AuthenticatedSender };

const ACCOUNT_RE = /^[0-9a-f]{32}$/;

function invalid(message: string): ExtensionError {
  return new ExtensionError(CloudflareR2ErrorCode.VALIDATION_ERROR, message);
}

/** The R2 S3 endpoint origin for an account and jurisdiction. The binding decides whether the host is allowed. */
export function r2Origin(account: unknown, jurisdiction?: unknown): string {
  if (typeof account !== "string" || !ACCOUNT_RE.test(account)) throw invalid("account must be the 32-character lowercase hex Cloudflare account id.");
  if (jurisdiction !== undefined && jurisdiction !== "eu" && jurisdiction !== "fedramp") throw invalid('jurisdiction must be "eu" or "fedramp" when given.');
  return jurisdiction === undefined ? `https://${account}.r2.cloudflarestorage.com` : `https://${account}.${jurisdiction}.r2.cloudflarestorage.com`;
}

function split(payload: unknown): { origin: string; rest: Record<string, unknown> } {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) throw invalid("The payload must be a JSON object.");
  const { account, jurisdiction, ...rest } = payload as Record<string, unknown>;
  return { origin: r2Origin(account, jurisdiction), rest };
}

export const handlers = {
  put_object: (payload: unknown, ctx: HandlerContext) => {
    const { origin, rest } = split(payload);
    return putObject(rest as unknown as PutObjectOptions, ctx.senderFor(origin));
  },
  get_object: (payload: unknown, ctx: HandlerContext) => {
    const { origin, rest } = split(payload);
    return getObject(rest as unknown as GetObjectOptions, ctx.senderFor(origin));
  },
  delete_object: (payload: unknown, ctx: HandlerContext) => {
    const { origin, rest } = split(payload);
    return deleteObject(rest as unknown as DeleteObjectOptions, ctx.senderFor(origin));
  },
  list_objects: (payload: unknown, ctx: HandlerContext) => {
    const { origin, rest } = split(payload);
    return listObjects(rest as unknown as ListObjectsOptions, ctx.senderFor(origin));
  },
} as const;

export type HandlerName = keyof typeof handlers;
