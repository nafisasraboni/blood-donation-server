import { createServer } from "node:http";
import { handleAsNodeRequest } from "cloudflare:node";
import { app } from "./app.js";
import { createRequestClient, ensureIndexes, runWithDatabase } from "./db.js";
import { env } from "./env.js";

createServer(app).listen(3000);

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const allowed = new Set([...env.corsOrigin, env.clientUrl].filter(Boolean));
  if (origin && allowed.has(origin)) return { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
  return {};
}

export default {
  async fetch(request: Request): Promise<Response> {
    const client = createRequestClient();
    try {
      await client.connect();
      const db = client.db();
      const response = await runWithDatabase({ db, client }, async () => {
        await ensureIndexes();
        return handleAsNodeRequest(3000, request);
      });
      return response;
    } catch (error) {
      console.error("API worker request failed:", error instanceof Error ? error.message : error);
      const headers = { "Cache-Control": "no-store", ...corsHeaders(request) };
      return Response.json(
        { success: false, message: "The API is temporarily unavailable. Please try again." },
        { status: 503, headers }
      );
    } finally {
      await client.close().catch(() => undefined);
    }
  },
};
