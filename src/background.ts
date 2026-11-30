/**
 * The packaged sandbox function for cloudflare-r2: one invoke server serving every function in `handlers` (src/handlers.ts): put,
 * get, delete and list. `bun run build:function` bundles it to dist/function/background.js.
 *
 * The plugin token rides each frame, so each call builds its own route sender; the registry client is built from an inert boot
 * context and does no I/O. The R2 access key pair is bound to the `cloudflare-r2` role by the platform, which builds and signs the
 * SigV4 request inside its boundary; this code never holds it and sets no signing header.
 */
import { createExtensionClient, dispatchContextFromFrame, startInvokeServer } from "@k9o/extension-runtime";
import { handlers } from "./handlers.ts";
import { createRouteSender } from "./route-sender.ts";

const EXTENSION_SLUG = "cloudflare-r2";

const registry = createExtensionClient({
  context: { pluginToken: "boot-inert", baseUrl: "http://127.0.0.1:0", projectId: "boot", projectSlug: "boot" },
});

for (const name of Object.keys(handlers) as (keyof typeof handlers)[]) {
  registry.functions.handle(name, async (req) => {
    const ctx = dispatchContextFromFrame(req.context).client;
    const { baseUrl, projectSlug, pluginToken } = ctx;
    if (baseUrl === undefined || projectSlug === undefined || pluginToken === undefined) {
      throw new Error("dispatch context incomplete: the frame carries no baseUrl, projectSlug or pluginToken");
    }
    const senderFor = (origin: string) => createRouteSender({ baseUrl, projectSlug, extensionSlug: ctx.extensionSlug ?? EXTENSION_SLUG, pluginToken }, origin);
    return handlers[name](req.payload, { senderFor });
  });
}

startInvokeServer(registry.functions, { bff: registry.bff, hooks: registry.hooks });
