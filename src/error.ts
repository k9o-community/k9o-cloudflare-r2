/**
 * ExtensionError — typed error envelope.
 *
 * Extension-emitted errors carry a typed `CLOUDFLARE_R2_*` code. Gateway
 * substrate errors use the `K9O_*` prefix (not emitted here).
 */

export class ExtensionError extends Error {
  constructor(
    public readonly code: string,
    message?: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.name = "ExtensionError";
  }
}

export const CloudflareR2ErrorCode = {
  VALIDATION_ERROR: "CLOUDFLARE_R2_VALIDATION_ERROR",
  /** R2 answered 401 or 403. */
  AUTH_FAILED: "CLOUDFLARE_R2_AUTH_FAILED",
  /** R2 answered any other non-2xx, or an unreadable listing. */
  API_ERROR: "CLOUDFLARE_R2_API_ERROR",
  /** The platform's authenticated-send verb is not extension-callable yet; no request was made. */
  CREDENTIAL_BROKER_UNAVAILABLE: "CLOUDFLARE_R2_CREDENTIAL_BROKER_UNAVAILABLE",
} as const;
