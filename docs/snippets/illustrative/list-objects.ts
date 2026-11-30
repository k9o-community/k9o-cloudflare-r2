// The payload for the function `list_objects`, and a loop that follows the continuation token.
// The gateway supplies the way to invoke a declared function. `invoke` below stands for that call.

type ListObjectsPayload = {
  account: string;
  jurisdiction?: "eu" | "fedramp";
  bucket: string;
  prefix?: string;
  continuationToken?: string;
  maxKeys?: number;
};

type ListObjectsResult = {
  objects: { key: string; size: number; etag: string; lastModified: string }[];
  nextContinuationToken?: string;
  isTruncated: boolean;
};

async function listAll(invoke: (payload: ListObjectsPayload) => Promise<ListObjectsResult>): Promise<string[]> {
  const keys: string[] = [];
  let continuationToken: string | undefined;
  do {
    const page = await invoke({
      account: process.env["R2_ACCOUNT_ID"] ?? "",
      bucket: "<bucket-name>",
      prefix: "reports/",
      ...(continuationToken === undefined ? {} : { continuationToken }),
    });
    keys.push(...page.objects.map((o) => o.key));
    continuationToken = page.isTruncated ? page.nextContinuationToken : undefined;
  } while (continuationToken !== undefined);
  return keys;
}

export { listAll };
