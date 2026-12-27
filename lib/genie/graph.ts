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
import { asOwner, uuidParam } from "../db";
import { revokePreview, trackingOrders, type previewOutput } from "../orders";
import { editInput } from "../cart";
import { narrow, type Limits } from "../menu";
import { hash, ToolFailure, type Call, type EventSink } from "./tools";
import { isHinglish, translateRequest, localReply } from "./hinglish";
import {
  interpret,
  simple,
  quantityAnswer,
  repeatRequest,
  type Plan,
} from "./intent";

export const feedback = z
  .strictObject({
    text: z.string().trim().min(1).max(500),
    reply: z.uuid(),
    version: z.int().nonnegative(),
    conversation: z.uuid(),
    interrupt: z.string().nullable(),
    edit: editInput.optional(),
    order_id: z.uuid().optional(),
  })
  .refine(
    (i) =>
      !i.order_id || (!i.edit && ["Track", "Cancel order"].includes(i.text)),
  );
type Input = z.infer<typeof feedback>;
type Decision = {
  reason: "question" | "amount" | "approve" | "cancel";
  question: string;
  ref?: string;
  expires?: string;
  total?: number;
  revision?: number;
  context?: string; // Older checkpoints only.
  missing?: "dish" | "quantity";
  plan?: Plan;
  milder?: boolean;
  cancelId?: string;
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

function workflow(
  owner: string,
  call: Call,
  send: EventSink,
  budget: number,
  previewId: string | null,
  latestOrder: string | null,
) {
  const graph = new StateGraph(State)
    .addNode(
      "act",
      async ({ input, pending, messages = [], lastOrder = "", calls = 0 }) => {
        // An order can also be placed from the cart or another MCP client.
        // Never transfer a pending cancellation to a newer receipt.
        const changedOrder = latestOrder && latestOrder !== lastOrder;
        lastOrder = latestOrder ?? lastOrder;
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
        const clarify = (
          question = repeatRequest,
          details: Partial<
            Pick<Decision, "plan" | "missing" | "revision" | "milder">
          > = {},
        ) => ask({ question, reason: "question", ...details });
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
              // The commerce transaction rechecks the live ID, revision and expiry.
              const id = previewId;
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
              if (!pending.cancelId && changedOrder)
                return reply(
                  "Your latest order changed. Please check it before cancelling.",
                );
              const o = await call("cancel_order", {
                order_id: pending.cancelId ?? lastOrder,
              });
              send({ order: o });
              return reply(
                o.status === "CANCELLED"
                  ? "Order cancelled."
                  : "Preparation has started. This order can’t be cancelled.",
              );
            }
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
          if (pending?.reason === "question" && approval(text))
            return ask({ ...pending, question: repeatRequest });
          if (approval(text))
            return reply(
              "There’s no current approval. Review your cart first.",
            );
          const cart = await call("view_cart");
          send({ cart });
          const question = pending?.reason === "question" ? pending : undefined;
          // Older checkpoints retained just the original message. Only recover
          // deterministic quantity requests, never concatenate unrelated replies.
          const legacy = question?.context
            ? simple(question.context)
            : undefined;
          const prior =
            question?.plan ?? (legacy?.action === "set" ? legacy : undefined);
          const missing =
            question?.missing ??
            (prior?.action === "set" && prior.quantity ? "dish" : undefined);
          let p: Plan;
          let namedDish = false;
          const command =
            missing === "quantity" && quantityAnswer(text)
              ? undefined
              : simple(text);
          if (prior && missing && !command) {
            if (
              question?.revision !== undefined &&
              question.revision !== cart.revision
            )
              return clarify(
                "Your cart changed. Could you repeat your request?",
              );
            if (missing === "quantity") {
              const quantity = quantityAnswer(text);
              if (!quantity)
                return clarify(repeatRequest, {
                  plan: prior,
                  missing,
                  revision: cart.revision,
                });
              p = { ...prior, quantity };
            } else {
              const name = text
                .replace(/[.!]+$/, "")
                .replace(/,?\s+please$/i, "")
                .trim();
              if (!name || name.length > 75) return clarify(repeatRequest);
              if (
                !cart.items.length &&
                prior.action === "set" &&
                prior.quantity
              ) {
                // A named dish completes an empty-cart request. Require a real
                // dish name, never fall back to a cuisine or restaurant match.
                p = { ...prior, action: "order", query: name };
                namedDish = true;
              } else p = { ...prior, target: name };
            }
          } else {
            if (command?.action === "clarify" && prior && missing)
              return ask({ ...question!, question: repeatRequest });
            if (calls >= 4 && !command)
              return reply("Let’s start a fresh request. Your cart is saved.");
            p =
              command ??
              (await interpret(
                text,
                cart,
                (event) => {
                  if (event.modelRequest) calls++;
                  send(event);
                },
                4 - calls,
              ));
            if (question?.plan?.limits)
              p.limits = narrow(question.plan.limits, p.limits ?? {});
          }
          if (p.action === "clarify")
            return clarify(p.question || repeatRequest, { plan: p });
          if (p.action === "track" || p.action === "cancel") {
            if (!lastOrder)
              return reply("There’s no order to track in this chat.");
            let target = input.order_id;
            if (!target) {
              const active = (await trackingOrders(owner)).filter(
                (o) => o.remaining_seconds > 0,
              );
              if (active.length > 1) {
                if (/\b(first|oldest)\b/i.test(text))
                  target = active.at(-1)?.order_id;
                else if (/\b(latest|newest|last)\b/i.test(text))
                  target = active[0].order_id;
                else
                  return clarify(
                    "Which order do you mean? Choose the order above and tap " +
                      (p.action === "cancel" ? "Cancel" : "Track") +
                      ".",
                  );
              } else target = active[0]?.order_id ?? lastOrder;
            }
            const order = await call("track_order", { order_id: target });
            send({ order });
            const label =
              order.restaurant_name +
              " · #" +
              order.order_id.slice(0, 6).toUpperCase();
            const dishes = order.items
              .map((i) => i.quantity + " × " + i.name)
              .join(", ");
            const details = label + "\n" + dishes + " · ₹" + order.total;
            if (p.action === "cancel" && order.can_cancel)
              return ask({
                reason: "cancel",
                cancelId: order.order_id,
                question: "Cancel this order?\n" + details,
              });
            const progress = order.remaining_seconds
              ? " · Simulated delivery in " + order.remaining_seconds + " sec"
              : "";
            return reply(
              "Your order is " +
                order.status.replaceAll("_", " ").toLowerCase() +
                ".\n" +
                details +
                progress +
                (p.action === "cancel"
                  ? "\nThis order can’t be cancelled."
                  : ""),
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
          const target = p.target?.trim().toLowerCase();
          const exact = cart.items.filter(
            (i) => i.name.toLowerCase() === target,
          );
          const candidates = exact.length
            ? exact
            : cart.items.filter(
                (i) =>
                  !target ||
                  (" " + i.name.toLowerCase() + " ").includes(
                    " " + target + " ",
                  ),
              );
          const selected = candidates.length === 1 ? candidates[0] : undefined;
          const editing = ["set", "remove", "swap"].includes(p.action);
          if (editing && !selected) {
            if (missing === "dish" && !command)
              return ask({ ...question!, question: repeatRequest });
            if (
              !cart.items.length &&
              (p.action !== "set" || !p.quantity || target)
            )
              return clarify(
                "Your cart is empty. Could you repeat your request with the dish and quantity?",
              );
            const label = p.quantity === 2 ? "two" : p.quantity;
            return clarify(
              p.action === "set" && label
                ? "Which dish should I make " + label + "?"
                : "Which dish should I change?",
              {
                plan: p,
                missing: "dish",
                revision: cart.revision,
                milder: /less spicy|milder/i.test(text),
              },
            );
          }
          if (p.action === "set" || p.action === "remove") {
            if (p.action === "set" && !p.quantity)
              return clarify("How many should I put in your cart?", {
                plan: p,
                missing: "quantity",
                revision: cart.revision,
              });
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
          const less =
            (/less spicy|milder/i.test(text) ||
              (missing === "dish" && !command && question?.milder)) &&
            selected;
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
                (namedDish
                  ? d.name.toLowerCase() === query
                  : matchesQuery(query, d.name, d.r.name, d.r.cuisine)) &&
                (p.action !== "swap" || d.id !== selected?.id) &&
                (!cart.items.length ||
                  p.action === "find" ||
                  d.r.id === cart.restaurant_id ||
                  (p.action === "swap" && cart.items.length === 1))
              );
            })
            .sort((a, b) => b.rating - a.rating || a.price - b.price);
          if (!options.length && namedDish)
            return clarify(
              "I couldn’t match that to an available dish within your limits. Could you repeat the dish name?",
              { plan: prior, missing: "dish", revision: cart.revision },
            );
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
type Session = {
  owner_id: string;
  id: string;
  thread_id: string;
  version: number;
  busy: boolean;
  budget: number;
  preview_id: string | null;
  latest: string | null;
  confirmation: string | null;
};

// Only server-side callers supply the authenticated owner. This snapshot never
// enters checkpoint state or the browser. Tool writes revalidate live data.
export function loadSession(owner: string) {
  return asOwner(owner, async (tx) => {
    const id = uuidParam(tx, owner);
    const read = () => tx<Session[]>`
      select s.owner_id,s.id,s.thread_id,s.version,coalesce(s.busy_until>now(),false) busy,
        p.budget_paise/100 budget,c.preview_id,
        o.id as latest,o.confirmation_id as confirmation
      from twiggy.sessions s join twiggy.profiles p using(owner_id)
      join twiggy.carts c using(owner_id)
      left join lateral (
        select id,confirmation_id from twiggy.orders where owner_id=s.owner_id
        order by placed_at desc limit 1
      ) o on true
      where s.owner_id=${id}`;
    const [existing] = await read();
    if (existing) return existing;
    await tx`insert into twiggy.sessions(owner_id)
      select owner_id from twiggy.profiles where owner_id=${id} on conflict do nothing`;
    const [created] = await read();
    return created ?? null;
  });
}
export async function conversation(
  owner: string,
  input: Input | undefined,
  call: Call,
  send: EventSink,
  session?: Session,
) {
  const row = session ?? (await loadSession(owner));
  if (!row || row.owner_id !== owner) throw Error("STALE");
  const config = { configurable: { thread_id: String(row.thread_id) } };
  const graph = workflow(
    owner,
    call,
    send,
    row.budget,
    row.preview_id,
    row.latest,
  );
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
 replies=array_append(replies,${uuidParam(tx, input.reply)}),updated_at=now()
 where owner_id=${uuidParam(tx, owner)} and version=${tx.typed(version, 23)} and (busy_until is null or busy_until<now())
 and not (${uuidParam(tx, input.reply)}=any(replies)) returning version`,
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
          tx`update twiggy.sessions set busy_until=null where owner_id=${uuidParam(tx, owner)} and version=${tx.typed(version, 23)}`,
      );
    }
  }
  const { messages = [], pending } = state.values;
  let { lastOrder } = state.values;
  // Commerce may have committed before the worker saved the next checkpoint.
  // Recover only a matching receipt. Reading a thread must never replay a write.
  if (!input && !row.busy) {
    const latest =
      row.latest && row.confirmation
        ? { id: row.latest, confirmation_id: row.confirmation }
        : null;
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
  if (!input && row.latest) lastOrder = row.latest;
  if (!input && lastOrder) {
    const [order, ...others] = await trackingOrders(owner);
    if (order) send({ order, others });
  }
  if (input && messages.length) {
    const text = messages.at(-1).text;
    for (const chunk of text.match(/.{1,24}(?:\s|$)/gs) ?? [text])
      send({ delta: chunk });
  }
  const decision =
    current() &&
    pending &&
    (!pending.ref ||
      (row.preview_id && hash(row.preview_id) === pending.ref) ||
      input)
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
