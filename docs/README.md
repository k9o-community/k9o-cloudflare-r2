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

## Example

This builds the payloads for `put_object` and `get_object` and reads the result. The gateway supplies the way to invoke a function.

```ts
// The payloads for the functions `put_object` and `get_object`, and the handling of their results.
// The gateway supplies the way to invoke a declared function. This file shows the payloads and the results only.

type PutObjectPayload = {
  account: string; // the 32-character lowercase hex Cloudflare account id
  jurisdiction?: "eu" | "fedramp"; // omit for the default endpoint
  bucket: string;
  key: string;
  body: string; // a UTF-8 string, or base64 for a binary object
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

For tasks in order, read the [usage guide](usage-guide.md). For ready-to-adapt code, see the [snippets](snippets/illustrative/).

## Data stored

None in the extension. It declares no tables. Objects are stored in your R2 bucket.

## Settings

None.

## Permissions

`egress authenticated_send` on the `cloudflare-r2` role only.

## Where to go next

- [Usage guide](usage-guide.md): the tasks in order, with the checks and the errors.
- [snippets/illustrative](snippets/illustrative/): code for each function, with placeholders for your own values.
