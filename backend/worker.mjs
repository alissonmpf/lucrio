// Cloudflare Workers entry: the same Express app, run by the Workers support for
// Node HTTP servers. Files in frontend/dist are served before this runs; only
// /api/* reaches it (wrangler.jsonc).
import { httpServerHandler } from "cloudflare:node";

const handler = httpServerHandler({ port: 3000 });
let ready;

export default {
  async fetch(request, env, ctx) {
    // While the module loads, the Workers clock reads 1970, and the demo data is
    // dated relative to today. The app is built on the first request instead.
    ready ??= import("./server.js").then(({ default: app }) => app.listen(3000));
    await ready;
    return handler.fetch(request, env, ctx);
  },
};
