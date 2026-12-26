import { run } from "./env";
import { execFileSync } from "node:child_process";
import { deepStrictEqual, equal, ok, rejects } from "node:assert/strict";
import { Command, END, interrupt, START, StateGraph, StateSchema } from "@langchain/langgraph";
import { z } from "zod";
import { asOwner, closeDb } from "../lib/db";
import { createCheckpointer, createConversation, threadConfig } from "../lib/checkpoints";
import { authenticateBearer, issueEvaluationToken, readProfile } from "../lib/identity";
import { evalProfile } from "../lib/profile";

const question = "Which dish should I make two?";
const sample = evalProfile.parse({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });

async function makeUser() {
  const token = await issueEvaluationToken(sample, "integration");
  ok(token);
  const owner = await authenticateBearer(`Bearer ${token}`);
  ok(owner);
  return owner;
}

// A tiny fixture tests the Phase 1 infrastructure without running an LLM or placing an order.
run(async () => {
  const saver = createCheckpointer();
  const State = new StateSchema({ quantity: z.number(), selection: z.string(), visits: z.number() });
  const graph = new StateGraph(State)
    .addNode("prepare", state => ({ visits: state.visits + 1 }))
    .addNode("ask", () => ({ selection: z.string().parse(interrupt({ question })) }))
    .addEdge(START, "prepare")
    .addConditionalEdges("prepare", state => state.selection ? END : "ask", ["ask", END])
    .addEdge("ask", END)
    .compile({ checkpointer: saver });
  try {
    if (process.argv[2] === "restore") {
      const [, , , owner, other, id] = process.argv;
      await rejects(threadConfig(other, id), /Conversation not found/);
      const config = await threadConfig(owner, id);
      const state = await graph.getState(config);
      deepStrictEqual(state.next, ["ask"]);
      deepStrictEqual(state.tasks[0].interrupts[0].value, { question });
      const output = await graph.invoke(new Command({ resume: "D0001" }), config);
      equal(output.selection, "D0001");
      equal(output.quantity, 2);
      equal(output.visits, 1);
      deepStrictEqual((await graph.getState(config)).next, []);
      console.log("Passed: new process recovered the question, resumed once and retained quantity.");
      return;
    }

    const owner = await makeUser();
    const other = await makeUser();
    ok(owner !== other);
    equal((await readProfile(owner))?.diet, "veg");
    deepStrictEqual((await readProfile(owner))?.allergens, ["peanut"]);
    for (const user of [owner, other]) {
      const unrelated = user === owner ? other : owner;
      await asOwner(user, async tx => {
        const carts = await tx`select owner_id from twiggy.carts`;
        equal(carts.length, 1);
        equal(carts[0].owner_id, user);
        equal((await tx`select * from twiggy.cart_lines`).length, 0);
        equal((await tx`select * from twiggy.profiles`).length, 1);
        equal((await tx`update twiggy.profiles set budget_paise=100 where owner_id=${unrelated} returning owner_id`).length, 0);
      });
    }
    console.log("Passed: independent identities, empty carts, profile read/write isolation.");
    const id = await createConversation(owner);
    const config = await threadConfig(owner, id);
    await graph.invoke({ quantity: 2, visits: 0, selection: "" }, config);
    await rejects(threadConfig(other, id), /Conversation not found/);
    execFileSync(process.execPath, ["--import", "tsx", process.argv[1], "restore", owner, other, id], { stdio: "inherit" });
    await saver.deleteThread(config.configurable.thread_id);
  } finally {
    await Promise.all([saver.end(), closeDb()]);
  }
});
