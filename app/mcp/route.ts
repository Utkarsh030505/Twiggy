import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { authenticateBearer } from "../../lib/identity";
import { getMenu, menuInput, menuOutput } from "../../lib/menu";
import { sameOrigin } from "../../lib/origin";

export const runtime = "nodejs";

function tools(owner: string) {
  const server = new McpServer({ name: "twiggy-genie", version: "0.1.0" });
  server.registerTool("get_menu", {
    title: "View restaurant menu",
    description: "Read all dishes at a restaurant by ID. Prices in INR. Includes dietary and allergen data. A menu listing does not authorize an order.",
    inputSchema: menuInput,
    outputSchema: menuOutput,
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ restaurant_id }) => {
    try {
      const menu = await getMenu(owner, restaurant_id);
      if (!menu) return { isError: true, content: [{ type: "text", text: "Restaurant not found" }] };
      return { structuredContent: menu, content: [{ type: "text", text: JSON.stringify(menu) }] };
    } catch {
      return { isError: true, content: [{ type: "text", text: "Menu unavailable" }] };
    }
  });
  return server;
}

async function handle(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && !sameOrigin(request) &&
      !/^http:\/\/(localhost|127\.0\.0\.1):6274$/.test(origin)) {
    return new Response(null, { status: 403 });
  }
  try {
    const owner = await authenticateBearer(request.headers.get("authorization"));
    if (!owner) return Response.json({ error: "Invalid or expired bearer" }, {
      status: 401, headers: { "WWW-Authenticate": 'Bearer realm="twiggy"', "Cache-Control": "no-store" },
    });
    const handler = createMcpHandler(() => tools(owner), { maxRequestBodySize: 65536 });
    return await handler.fetch(request);
  } catch {
    return Response.json({ error: "MCP unavailable" }, { status: 503 });
  }
}
export { handle as POST, handle as GET, handle as DELETE };
