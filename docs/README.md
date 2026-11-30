# Cloudflare R2

Cloudflare R2 stores, reads, deletes and lists objects in Cloudflare R2 buckets through R2's S3-compatible API.

For: evaluators (sections 2 and 3), integrators (sections 1 and 4 and the usage guide), operators (sections 5 to 7).

## Contents

1. [Quick start](#1-quick-start)
2. [What it does and does not do](#2-what-it-does-and-does-not-do)
3. [Requirements](#3-requirements)
4. [Install and configure](#4-install-and-configure)
5. [Troubleshooting](#5-troubleshooting)
6. [What it stores and where it sends data](#6-what-it-stores-and-where-it-sends-data)
7. [Limits](#7-limits)
8. [Placeholders](#8-placeholders)
9. [Where to go next](#9-where-to-go-next)

## 1. Quick start

The extension has no quick start that runs from a clean project, because every call needs an installed extension, a bound credential role and a gateway.

Before you start, you need:

1. The extension installed in a project, with the role `cloudflare-r2` bound to an R2 access key pair.
2. Your 32-character lowercase hex Cloudflare account id and the name of an existing bucket.
3. One of your account's R2 hosts, bound at install.

### Example

This builds the payloads for `put_object` and `get_object` and reads the result. The gateway supplies the way to invoke a function. It is `snippets/illustrative/put-and-get-object.ts`.

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
// The payloads for the functions `put_object` and `get_object`, and the handling of their results.
// The gateway supplies the way to invoke a declared function. This file shows the payloads and the results only.

type PutObjectPayload = {
  account: string; // the 32-character lowercase hex Cloudflare account id
  jurisdiction?: "eu" | "fedramp"; // omit for the default endpoint
  bucket: string;
  key: string;
  body: string; // UTF-8 text
  contentType?: string;
};

type GetObjectPayload = { account: string; jurisdiction?: "eu" | "fedramp"; bucket: string; key: string };

type GetObjectResult = { body: string; contentType: string; etag: string; size: number };

const account = process.env["R2_ACCOUNT_ID"] ?? "";

const put: PutObjectPayload = {
  account,
  bucket: "<bucket-name>",
  key: "reports/<file-name>.txt",
  body: "<object-content>",
  contentType: "text/plain",
};

const get: GetObjectPayload = { account, bucket: put.bucket, key: put.key };

function interpret(result: GetObjectResult): void {
  console.log("Read", result.size, "bytes, etag", result.etag, "type", result.contentType);
}

// A refusal arrives as an error with a code.
function interpretError(error: { code?: string; message?: string }): void {
  if (error.code === "CLOUDFLARE_R2_VALIDATION_ERROR") {
    console.error("The payload was refused, nothing was sent:", error.message);
  } else {
    console.error(error.code, error.message);
  }
}

console.log(JSON.stringify({ put, get }));
export { interpret, interpretError };
```

For tasks in order, read the [usage guide](usage-guide.md). For more code, see the [snippets](snippets/illustrative/).

## 2. What it does and does not do

It does:

- Declare four functions: `put_object`, `get_object`, `delete_object` and `list_objects`.
- Build an S3-style request for each call and send it through the platform's authenticated-send route. The platform builds the canonical request and signs it with SigV4 (region `auto`, service `s3`) using the access key pair bound to the role.
- Take the Cloudflare account id and, optionally, a `jurisdiction` (`eu` or `fedramp`) in each call. They choose the R2 host.
- Refuse a payload that fails validation with `CLOUDFLARE_R2_VALIDATION_ERROR` and send nothing.

| Function | R2 call |
|---|---|
| `put_object` | `PUT /{bucket}/{key}` with a body and content type |
| `get_object` | `GET /{bucket}/{key}`, returning the body and metadata |
| `delete_object` | `DELETE /{bucket}/{key}` |
| `list_objects` | `GET /{bucket}?list-type=2`, one page at a time with a continuation token and optional prefix |

It does not:

- Hold, read or sign with the access key pair. The extension sets no `x-amz-*` or signing header.
- Create or delete buckets, or change bucket settings. The four functions above are the whole surface.
- Create presigned URLs or run multipart uploads.
- Create tables or keep any record of a call.

## 3. Requirements

- A credential role named `cloudflare-r2` (shape `aws_sigv4`), bound to an R2 access key pair.
- One of the account's R2 hosts, bound at install: `{account}.r2.cloudflarestorage.com`, `{account}.eu.r2.cloudflarestorage.com` or `{account}.fedramp.r2.cloudflarestorage.com`. The platform refuses a host that is not bound.

## 4. Install and configure

The extension has no settings. At install, an operator binds the role `cloudflare-r2` to the access key pair and chooses the R2 host the project may reach. The extension's permission is `egress authenticated_send` on that role, and nothing else.

## 5. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `CLOUDFLARE_R2_VALIDATION_ERROR` | The payload failed a check before any call was made: `account` is not 32 lowercase hex characters, `jurisdiction` is not `eu` or `fedramp`, or `bucket` or `key` is missing or has a disallowed character. | Read the message, which names the field, and correct the payload. |
| `CLOUDFLARE_R2_AUTH_FAILED` | R2 answered 401 or 403. | Check the access key pair bound to the role and its permissions on the bucket. |
| `CLOUDFLARE_R2_API_ERROR` | R2 answered with a refusal. | Check the bucket name, the key and the permissions of the access key pair bound to the role. |
| `CLOUDFLARE_R2_CREDENTIAL_BROKER_UNAVAILABLE` | The platform could not send for the role. | Check that the role `cloudflare-r2` is bound and the host is bound at install. |

## 6. What it stores and where it sends data

**Stored.** Nothing. The extension declares no tables. Objects are stored in your R2 bucket.

**Sent.** Each call sends one HTTPS request to the R2 host you bound at install, through the platform's authenticated-send route. The request carries the object key and, for `put_object`, the object body. The platform adds the signature. The extension grants no other host.

## 7. Limits

The extension sets no limit of its own beyond the payload checks in section 5. R2's own limits on object size, key length and request rate apply.

## 8. Placeholders

| Placeholder | Meaning |
|---|---|
| `<account-id>` | The 32-character lowercase hex id of your Cloudflare account. |
| `<bucket-name>` | The name of an R2 bucket in that account. |
| `<object-content>` | The text of an object to store. |

## 9. Where to go next

- [usage-guide.md](usage-guide.md): store, read, list and delete objects, with the checks and the errors.
- [snippets/illustrative](snippets/illustrative/): code for each function, with placeholders for your own values.
