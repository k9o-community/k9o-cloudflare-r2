# Cloudflare R2

Stores, reads, deletes and lists objects in Cloudflare R2 buckets through R2's S3-compatible API.

## What it does

Each function builds an S3-style request and sends it through the platform's authenticated-send route. The platform builds the canonical request and signs it with SigV4 (region `auto`, service `s3`) using the R2 access key pair you bind. The extension signs nothing, sets no `x-amz-*` or signing header, and never holds or sees the key. Each call passes your Cloudflare account id and, optionally, a jurisdiction.

## What you need

- A credential role named `cloudflare-r2` (shape `aws_sigv4`), bound to an R2 access key pair.
- One of the account's R2 hosts, which you bind at install: `{account}.r2.cloudflarestorage.com`, `{account}.eu.r2.cloudflarestorage.com` or `{account}.fedramp.r2.cloudflarestorage.com`.

## Functions

| Function | R2 call |
|---|---|
| `put_object` | `PUT /{bucket}/{key}` with a body and content type |
| `get_object` | `GET /{bucket}/{key}`, returning the body and metadata |
| `delete_object` | `DELETE /{bucket}/{key}` |
| `list_objects` | `GET /{bucket}?list-type=2`, one page at a time with a continuation token and optional prefix |

## Data stored

None in the extension. It declares no tables. Objects are stored in your R2 bucket.

## Settings

None.

## Permissions

`egress authenticated_send` on the `cloudflare-r2` role only.
