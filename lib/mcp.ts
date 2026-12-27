import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { authenticateBearer } from "./identity";
import {
  CommerceError,
  getMenu,
  menuInput,
  menuOutput,
  searchInput,
  searchOutput,
  search,
} from "./menu";
import { cartOutput, editInput, edit, view } from "./cart";
import {
  previewInput,
  previewOutput,
  preview,
  placeInput,
  place,
  orderInput,
  orderOutput,
  order,
} from "./orders";
import { sameOrigin } from "./origin";

function tools(owner: string) {
  const server = new McpServer({ name: "twiggy-genie", version: "0.2.0" });
  function register<I extends z.ZodObject, O extends z.ZodObject>(
    name: string,
    description: string,
    inputSchema: I,
    outputSchema: O,
    run: (owner: string, args: z.output<I>) => Promise<z.output<O>>,
    readOnlyHint = false,
  ) {
    server.registerTool(
      name,
      {
        description,
        inputSchema: inputSchema as z.ZodObject,
        outputSchema: outputSchema as z.ZodObject,
        annotations: {
          readOnlyHint,
          destructiveHint: !readOnlyHint,
          openWorldHint: false,
        },
      },
      async (args: unknown) => {
        try {
          const parsed = inputSchema.safeParse(args);
          if (!parsed.success)
            throw new CommerceError("INVALID", "Check tool arguments.");
          const data = outputSchema.parse(await run(owner, parsed.data));
          return {
            structuredContent: data as Record<string, unknown>,
            content: [{ type: "text" as const, text: JSON.stringify(data) }],
          };
        } catch (e) {
          const details =
            e instanceof CommerceError
              ? { code: e.code, message: e.message, order_id: e.order_id }
              : {
                  code: "UNAVAILABLE",
                  message: "Commerce unavailable. Check state before retrying.",
                };
          return {
            isError: true,
            content: [{ type: "text" as const, text: JSON.stringify(details) }],
          };
        }
      },
    );
  }
  register(
    "search_restaurants",
    "Open restaurants and matching dishes in your delivery city. INR, inclusive price and ETA limits. Spicy starts at 4.",
    searchInput,
    searchOutput,
    search,
    true,
  );
  register(
    "get_menu",
    "Full menu by ID. Unfiltered menus include incompatible dishes. Filters apply profile restrictions.",
    menuInput,
    menuOutput,
    getMenu,
    true,
  );
  register(
    "add_to_cart",
    "Add by default or set, remove a whole line without quantity, or swap previous_dish_id for dish_id. Pass user limits in constraints. Use a unique operation_id per edit.",
    editInput,
    cartOutput,
    edit,
  );
  register(
    "view_cart",
    "Read authoritative cart, revision, total in INR and any blocking issues.",
    z.strictObject({}),
    cartOutput,
    view,
    true,
  );
  register(
    "preview_order",
    "Show the exact preview. For ACKNOWLEDGE_AMOUNT ask first, then pass confirmation_id as review_id with acknowledged_total. Ask separately for final confirmation.",
    previewInput,
    previewOutput,
    preview,
  );
  register(
    "place_order",
    "Only after explicit approval of the latest CONFIRM_ORDER preview. Single use, expires in five minutes.",
    placeInput,
    orderOutput,
    place,
  );
  register(
    "track_order",
    "Track your simulated order. remaining_seconds is simulator time.",
    orderInput,
    orderOutput,
    order,
    true,
  );
  register(
    "cancel_order",
    "After approval, cancel before PREPARING. Check returned status for outcome.",
    orderInput,
    orderOutput,
    (user, input) => order(user, input, true),
  );
  return server;
}

// Server-only adapter. The caller must authenticate the owner before binding it.
// Both transports use the same SDK, schemas and commerce handlers.
export function ownerTransport(owner: string) {
  return createMcpHandler(() => tools(owner), { maxRequestBodySize: 65536 });
}

export async function handle(request: Request) {
  const origin = request.headers.get("origin");
  if (
    origin &&
    !sameOrigin(request) &&
    !/^http:\/\/(localhost|127\.0\.0\.1):6274$/.test(origin)
  ) {
    return new Response(null, { status: 403 });
  }
  try {
    const owner = await authenticateBearer(
      request.headers.get("authorization"),
    );
    if (!owner)
      return Response.json(
        { error: "Invalid or expired bearer" },
        {
          status: 401,
          headers: {
            "WWW-Authenticate": 'Bearer realm="twiggy"',
            "Cache-Control": "no-store",
          },
        },
      );
    return await ownerTransport(owner).fetch(request);
  } catch {
    return Response.json({ error: "MCP unavailable" }, { status: 503 });
  }
}
