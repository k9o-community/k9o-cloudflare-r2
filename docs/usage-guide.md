# Cloudflare R2 usage guide

Tasks in order. Each names its goal, what you need first, the steps, how to check the result and what to do when it fails. The code for each task is in [snippets/illustrative](snippets/illustrative/).

## Contents

1. [Store and read one object](#1-store-and-read-one-object)
2. [List the objects of a bucket](#2-list-the-objects-of-a-bucket)
3. [Delete one object](#3-delete-one-object)
4. [Use an EU or FedRAMP bucket](#4-use-an-eu-or-fedramp-bucket)

## 1. Store and read one object

**Goal**: Put one object in a bucket and read it back.

**Before you start**:

- The extension is installed in the project, with the role `cloudflare-r2` bound to an R2 access key pair and your account's R2 host bound at install.
- You have the 32-character lowercase hex Cloudflare account id and the name of an existing bucket.

**Steps**:

1. Build the payload for `put_object`: `account`, `bucket`, `key`, `body` and optionally `contentType`. The body is a UTF-8 string, or base64 for a binary object.
2. Invoke `put_object` the way your gateway gives for a declared function.
3. Build the payload for `get_object` (`account`, `bucket`, `key`) and invoke it. The answer holds `body`, `contentType`, `etag` and `size`.

**Check**: `size` matches the object you stored, and the object shows in the bucket in the Cloudflare dashboard.

**When it goes wrong**:

- `CLOUDFLARE_R2_VALIDATION_ERROR`: the payload was refused and nothing was sent. The message names the field.
- A refusal from R2 (for example a missing bucket or an access key without write access) comes back as an error from the call. Check the key pair bound to the role.

Code: [put-and-get-object.ts](snippets/illustrative/put-and-get-object.ts).

## 2. List the objects of a bucket

**Goal**: Read the keys in a bucket, optionally under a prefix.

**Steps**:

1. Invoke `list_objects` with `account`, `bucket` and optionally `prefix` and `maxKeys`.
2. When `isTruncated` is true, invoke it again with `continuationToken` set to `nextContinuationToken`. Stop when `isTruncated` is false.

**Check**: Each entry has `key`, `size`, `etag` and `lastModified`.

Code: [list-objects.ts](snippets/illustrative/list-objects.ts).

## 3. Delete one object

**Goal**: Remove one object.

**Steps**: Invoke `delete_object` with `account`, `bucket` and `key`.

**Check**: A `get_object` call for the key is refused by R2, and the object no longer shows in `list_objects`.

## 4. Use an EU or FedRAMP bucket

**Goal**: Reach a bucket in a jurisdiction.

**Before you start**: The matching host (`{account}.eu.r2.cloudflarestorage.com` or `{account}.fedramp.r2.cloudflarestorage.com`) is one of the hosts bound at install. A host that is not bound is refused by the platform.

**Steps**: Add `jurisdiction` set to `eu` or `fedramp` to the payload of any of the four functions.

**When it goes wrong**: `CLOUDFLARE_R2_VALIDATION_ERROR` means `jurisdiction` held another value.
