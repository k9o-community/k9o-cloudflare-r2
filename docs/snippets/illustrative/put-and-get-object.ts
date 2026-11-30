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
