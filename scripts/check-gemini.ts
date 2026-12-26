import { run } from "./env";
import { FunctionCallingConfigMode, GoogleGenAI, Type } from "@google/genai";
import { required } from "../lib/db";

run(async () => {
  const client = new GoogleGenAI({ apiKey: required("GEMINI_API_KEY") });
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const result = await client.models.generateContent({
    model, contents: "Show the menu for restaurant R001.",
    config: {
      httpOptions: { retryOptions: { attempts: 1 } },
      toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.ANY } },
      tools: [{ functionDeclarations: [{
        name: "get_menu", description: "Look up a restaurant menu by ID.",
        parameters: { type: Type.OBJECT, properties: { restaurant_id: { type: Type.STRING } }, required: ["restaurant_id"] },
      }] }],
    },
  });
  const call = result.functionCalls?.[0];
  if (call?.name !== "get_menu" || call.args?.restaurant_id !== "R001") {
    throw new Error("No valid get_menu call returned.");
  }
  console.log({ model, tool: call.name, restaurant: "R001", tokens: result.usageMetadata?.totalTokenCount });
});
