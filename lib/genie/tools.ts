import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { handle } from "../mcp";
import { asOwner } from "../db";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { cartOutput } from "../cart";
import { menuOutput, searchOutput } from "../menu";
import { orderOutput, previewOutput } from "../orders";
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

const outputs = {
  view_cart: cartOutput,
  add_to_cart: cartOutput,
  search_restaurants: searchOutput,
  get_menu: menuOutput,
  preview_order: previewOutput,
  place_order: orderOutput,
  track_order: orderOutput,
  cancel_order: orderOutput,
};
export type EventSink = (event: Record<string, unknown>) => void;
export type Call = <T extends keyof typeof outputs>(
  name: T,
  args?: Record<string, unknown>,
) => Promise<z.infer<(typeof outputs)[T]>>;
export class ToolFailure extends Error {}
export async function connect(
  owner: string,
  send: EventSink,
  external?: string,
) {
  const token = external ?? randomBytes(32).toString("base64url");
  if (!external)
    await asOwner(owner, async (tx) => {
      await tx`insert into twiggy.credentials(digest,owner_id,expires_at) values(${hash(token)},${owner},now()+interval '3 minutes')`;
    });
  const client = new Client({ name: "twiggy-genie", version: "0.3.0" });
  // Run the real HTTP handler without trusting an incoming Host header for bearer forwarding.
  await client.connect(
    new StreamableHTTPClientTransport(new URL("https://twiggy.invalid/mcp"), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
      fetch: (url, init) => handle(new Request(url, init)),
    }),
  );
  const call: Call = async <T extends keyof typeof outputs>(
    name: T,
    args: Record<string, unknown> = {},
  ) => {
    send({ tool: name });
    const r = await client.callTool({ name, arguments: args });
    if (r.isError) {
      const first = r.content[0];
      let message = "Please check the request and try again.";
      if (first?.type === "text")
        try {
          message = JSON.parse(first.text).message || message;
        } catch {}
      throw new ToolFailure(message);
    }
    const data = outputs[name].parse(r.structuredContent);
    if (name === "add_to_cart") send({ cart: data });
    return data as z.infer<(typeof outputs)[T]>;
  };
  return { call, close: () => client.close() };
}
