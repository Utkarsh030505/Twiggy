import {
  Command,
  END,
  START,
  interrupt,
  StateGraph,
  StateSchema,
} from "@langchain/langgraph";
import { z } from "zod";
import { createCheckpointer } from "../checkpoints";
import { asOwner } from "../db";
import { revokePreview, type previewOutput } from "../orders";
import { editInput } from "../cart";
import { narrow, type Limits } from "../menu";
import { hash, ToolFailure, type Call, type EventSink } from "./tools";
import { isHinglish, translateRequest, localReply } from "./hinglish";
import { interpret } from "./intent";

export const feedback = z.strictObject({
  text: z.string().trim().min(1).max(500),
  reply: z.uuid(),
  version: z.int().nonnegative(),
  conversation: z.uuid(),
  interrupt: z.string().nullable(),
  edit: editInput.optional(),
});
type Input = z.infer<typeof feedback>;
type Decision = {
  reason: "question" | "amount" | "approve" | "cancel";
  question: string;
  ref?: string;
  expires?: string;
  total?: number;
  revision?: number;
  context?: string;
};
type Message = { who: "me" | "genie"; text: string };
const State = new StateSchema({
  input: z.custom<Input>(),
  pending: z.custom<Decision | null>(),
  messages: z.custom<Message[]>(),
  lastOrder: z.string(),
  calls: z.number(),
});
let saver: ReturnType<typeof createCheckpointer> | undefined;
export function approval(text: string, reason: Decision["reason"] = "approve") {
  const answer = text.trim().toLowerCase().replace(/[.!]$/, "");
  if (reason === "question") return false;
  if (["yes", "yes please", "approve", "confirm"].includes(answer)) return true;
  return (
    answer ===
    {
      amount: "confirm amount",
      approve: "place order",
      cancel: "confirm cancellation",
    }[reason]
  );
}
function summary(p: z.infer<typeof previewOutput>): Decision {
  const amount = p.next_action === "ACKNOWLEDGE_AMOUNT";
  return {
    reason: amount ? "amount" : "approve",
    ref: hash(p.confirmation_id),
    total: p.total,
    expires: p.expires_at,
    revision: p.revision,
    question: `${p.items.map((i) => i.quantity + " × " + i.name).join(", ")} from ${p.restaurant_name} · ₹${p.total} · ${p.eta_minutes} min. ${amount ? "This exceeds ₹2,000. Acknowledge the amount before final review?" : "Place this order?"}`,
  };
}
// Never satisfy one dish request by combining unrelated fields on a menu row.
export function matchesQuery(
  query: string | undefined,
  dish: string,
  restaurant: string,
  cuisine: string,
) {
  if (!query) return true;
  const words = query.toLowerCase().split(/\s+/);
  return (
    restaurant.toLowerCase() === query.toLowerCase() ||
    [dish, cuisine].some((field) =>
      words.every((word) => field.toLowerCase().includes(word)),
    )
  );
}

export function workflow(owner: string, call: Call, send: EventSink) {
  const graph = new StateGraph(State)
    .addNode(
      "act",
      async ({ input, pending, messages = [], lastOrder = "", calls = 0 }) => {
        let { text } = input;
        const next = [...messages.slice(-18), { who: "me" as const, text }];
        const hinglish = isHinglish(text);
        text = translateRequest(text);
        const reply = (message: string, decision: Decision | null = null) => ({
          messages: [
            ...next,
            {
              who: "genie" as const,
              text: hinglish ? localReply(message) : message,
            },
          ],
          pending: decision,
          lastOrder,
          calls,
        });
        const ask = (d: Decision) => reply(d.question, d);
        const clarify = (question: string) =>
          ask({ question, reason: "question", context: text.slice(-500) });
        const review = async () => ask(summary(await call("preview_order")));
        try {
          if (pending) {
            const reject =
              /^(no|no thanks|reject|stop|never mind|never mind then|nevermind|discard)[.!]?$/i.test(
                text,
              );
            const yes = !input.edit && approval(text, pending.reason);
            if (
              pending.reason !== "question" &&
              !yes &&
              !input.edit &&
              /^(place order|confirm amount|confirm cancellation)[.!]?$/i.test(
                text,
              )
            )
              return ask(pending);
            if (pending.ref) {
              const id = await asOwner(owner, async (tx) => {
                const [r] =
                  await tx`select preview_id from twiggy.carts where owner_id=${owner}`;
                return r?.preview_id as string | undefined;
              });
              if (id && hash(id) === pending.ref) {
                if (yes) {
                  if (pending.reason === "amount")
                    return ask(
                      summary(
                        await call("preview_order", {
                          review_id: id,
                          acknowledged_total: pending.total,
                        }),
                      ),
                    );
                  const placed = await call("place_order", {
                    confirmation_id: id,
                  });
                  lastOrder = placed.order_id;
                  send({ order: placed });
                  send({ cart: await call("view_cart") });
                  return reply(
                    `Order placed for ₹${placed.total}. Follow its progress below.`,
                  );
                }
                await revokePreview(owner, id);
              } else if (yes)
                return reply(
                  "Your cart changed. Review it again before ordering.",
                );
            }
            if (reject) return reply("Stopped. Your cart is unchanged.");
            if (pending.reason === "cancel" && yes) {
              const o = await call("cancel_order", { order_id: lastOrder });
              send({ order: o });
              return reply(
                o.status === "CANCELLED"
                  ? "Order cancelled."
                  : "Preparation has started. This order can’t be cancelled.",
              );
            }
            if (pending.reason === "question" && !input.edit)
              text = (pending.context + " — " + text).slice(-650);
          }
          if (input.edit) {
            const cart = await call("add_to_cart", {
              ...input.edit,
              operation_id: input.reply,
            });
            return reply(
              cart.items.length
                ? `Cart updated · ₹${cart.total}.`
                : "Your cart is empty.",
            );
          }
          if (approval(text))
            return reply(
              "There’s no current approval. Review your cart first.",
            );
          const cart = await call("view_cart");
          send({ cart });
          if (calls >= 4)
            return reply("Let’s start a fresh request. Your cart is saved.");
          const p = await interpret(
            text,
            cart,
            (event) => {
              if (event.modelRequest) calls++;
              send(event);
            },
            4 - calls,
          );
          if (p.action === "clarify")
            return clarify(p.question || "Which dish did you have in mind?");
          if (p.action === "track" || p.action === "cancel") {
            if (!lastOrder)
              return reply("There’s no order to track in this chat.");
            const order = await call("track_order", { order_id: lastOrder });
            send({ order });
            if (p.action === "cancel" && order.can_cancel)
              return ask({
                reason: "cancel",
                question: `Cancel your ₹${order.total} order for ${order.items.map((i) => i.name).join(", ")}?`,
              });
            return reply(
              "Your order is " +
                order.status.replaceAll("_", " ").toLowerCase() +
                ".",
            );
          }
          if (p.action === "checkout") return await review();
          if (p.action === "view")
            return reply(
              cart.items.length
                ? cart.items
                    .map((i) => i.quantity + " × " + i.name)
                    .join(", ") + ` · ₹${cart.total}`
                : "Your cart is empty.",
            );
          const target = cart.items.filter(
            (i) =>
              !p.target ||
              i.name.toLowerCase().includes(p.target.toLowerCase()),
          );
          const selected = target.length === 1 ? target[0] : undefined;
          const editing = ["set", "remove", "swap"].includes(p.action);
          if (editing && !selected)
            return clarify("Which dish should I change?");
          if (p.action === "set" || p.action === "remove") {
            if (p.action === "set" && !p.quantity)
              return clarify("How many should I put in your cart?");
            const updated = await call("add_to_cart", {
              operation: p.action,
              dish_id: selected!.id,
              quantity: p.action === "set" ? p.quantity : undefined,
              expected_revision: cart.revision,
              operation_id: input.reply,
              constraints: p.limits,
            });
            if (!updated.items.length) return reply("Your cart is empty.");
            return await review();
          }
          const qty =
            p.quantity ?? (p.action === "swap" ? selected?.quantity : 1) ?? 1;
          const less = /less spicy|milder/i.test(text) && selected;
          if (less && less.spice_level === 0)
            return reply("That dish is already at the lowest spice level.");
          const limits: Limits = p.limits ?? {};
          const filters = narrow(cart.constraints, limits);
          if (less) filters.max_spice = less.spice_level - 1;
          const query = p.query
            ?.toLowerCase()
            .trim()
            .replace(/biryanis$/, "biryani");
          const found = await call("search_restaurants", filters);
          const options = found.restaurants
            .flatMap((r) => r.dishes.map((d) => ({ ...d, r })))
            .filter((d) => {
              return (
                matchesQuery(query, d.name, d.r.name, d.r.cuisine) &&
                (p.action !== "swap" || d.id !== selected?.id) &&
                (!cart.items.length ||
                  p.action === "find" ||
                  d.r.id === cart.restaurant_id ||
                  (p.action === "swap" && cart.items.length === 1))
              );
            })
            .sort((a, b) => b.rating - a.rating || a.price - b.price);
          if (!options.length)
            return reply(
              "I couldn’t find a matching dish within your food and delivery limits. Try a different dish or cuisine.",
            );
          if (p.action === "find")
            return reply(
              options
                .slice(0, 3)
                .map(
                  (d) =>
                    `${d.name} · ${d.r.name} · ₹${d.price} · ${d.eta_minutes} min`,
                )
                .join("\n"),
            );
          const budget = Number(
            (
              await asOwner(
                owner,
                (tx) =>
                  tx`select budget_paise/100 budget from twiggy.profiles where owner_id=${owner}`,
              )
            )[0]?.budget,
          );
          const room =
            Math.min(filters.max_price ?? budget, budget) -
            cart.total +
            (p.action === "swap" ? (selected?.subtotal ?? 0) : 0);
          const choice =
            options.find((d) => d.price * qty <= room) ?? options[0];
          const menu = await call("get_menu", { restaurant_id: choice.r.id });
          if (
            !menu.dishes.some(
              (i) => i.id === choice.id && i.price === choice.price,
            )
          )
            return reply("The menu changed. Please search again.");
          await call("add_to_cart", {
            dish_id: choice.id,
            quantity: qty,
            operation: p.action === "swap" ? "swap" : "add",
            previous_dish_id: p.action === "swap" ? selected?.id : undefined,
            expected_revision: cart.revision,
            operation_id: input.reply,
            constraints: limits,
          });
          return await review();
        } catch (e) {
          return reply(
            e instanceof Error && e.message === "QUOTA"
              ? "Genie is at its request limit. Please try later."
              : e instanceof ToolFailure
                ? e.message
                : e instanceof z.ZodError
                  ? "Please clarify the amount or restrictions."
                  : "I couldn’t finish that request. Check the cart before trying again.",
          );
        }
      },
    )
    .addNode("wait", (state) => ({
      input: feedback.parse(interrupt(state.pending)),
    }))
    .addEdge(START, "act")
    .addConditionalEdges("act", (s) => (s.pending ? "wait" : END), [
      "wait",
      END,
    ])
    .addEdge("wait", "act")
    .compile({ checkpointer: (saver ??= createCheckpointer()) });
  return graph;
}
export async function conversation(
  owner: string,
  input: Input | undefined,
  call: Call,
  send: EventSink,
) {
  const row = await asOwner(owner, async (tx) => {
    await tx`insert into twiggy.sessions(owner_id) values(${owner}) on conflict do nothing`;
    const [s] =
      await tx`select *,busy_until>now() busy from twiggy.sessions where owner_id=${owner}`;
    return s;
  });
  const config = { configurable: { thread_id: String(row.thread_id) } };
  const graph = workflow(owner, call, send);
  let state = await graph.getState(config);
  const current = () => state.tasks.flatMap((t) => t.interrupts)[0]?.id ?? null;
  let version = Number(row.version);
  if (input) {
    if (
      row.busy ||
      row.id !== input.conversation ||
      current() !== input.interrupt ||
      version !== input.version
    )
      throw Error("STALE");
    const claimed = await asOwner(
      owner,
      (
        tx,
      ) => tx`update twiggy.sessions set version=version+1,busy_until=now()+interval '150 seconds',
 replies=array_append(replies,${input.reply}::uuid),updated_at=now()
 where owner_id=${owner} and version=${version} and (busy_until is null or busy_until<now())
 and not (${input.reply}::uuid=any(replies)) returning version`,
    );
    if (!claimed.length) throw Error("STALE");
    version++;
    try {
      await graph.invoke(
        input.interrupt
          ? new Command({ resume: input })
          : { input, pending: null, calls: 0 },
        config,
      );
      state = await graph.getState(config);
    } finally {
      await asOwner(
        owner,
        (tx) =>
          tx`update twiggy.sessions set busy_until=null where owner_id=${owner} and version=${version}`,
      );
    }
  }
  const { messages = [], pending } = state.values;
  let { lastOrder } = state.values;
  // Commerce may have committed before the worker saved the next checkpoint.
  // Recover only a matching receipt. Reading a thread must never replay a write.
  if (!input && !row.busy) {
    const [latest] = await asOwner(
      owner,
      (tx) => tx`select id,confirmation_id
      from twiggy.orders where owner_id=${owner} order by placed_at desc limit 1`,
    );
    if (
      latest &&
      latest.id !== lastOrder &&
      (!pending?.ref || hash(latest.confirmation_id) === pending.ref)
    ) {
      lastOrder = latest.id;
      if (pending?.ref) {
        await graph.updateState(
          config,
          {
            pending: null,
            lastOrder,
            messages: [
              ...messages,
              { who: "genie", text: "Order placed. I recovered your receipt." },
            ],
          },
          "act",
        );
        state = await graph.getState(config);
      }
    }
  }
  // Restore the latest status and cancellation eligibility when reopening the drawer.
  if (!input && lastOrder) {
    send({ order: await call("track_order", { order_id: lastOrder }) });
  }
  if (input && messages.length) {
    const text = messages.at(-1).text;
    for (const chunk of text.match(/.{1,24}(?:\s|$)/gs) ?? [text])
      send({ delta: chunk });
  }
  const decision =
    current() && pending
      ? {
          reason: pending.reason,
          question: pending.question,
          expires: pending.expires,
          revision: pending.revision,
        }
      : null;
  send({
    state: {
      conversation: row.id,
      version,
      interrupt: current(),
      messages: state.values.messages ?? messages,
      decision,
      lastOrder,
    },
  });
}
