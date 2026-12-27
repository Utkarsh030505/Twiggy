# Twiggy Genie decision log

**23 December 2026 · Plan v1.1.** The project owner approved option A and then requested resumable Human-in-the-Loop (HITL) decisions with LangGraph. This changes D08 and adds D15–D18. The public MCP contract and commerce safeguards remain unchanged.

## Multi-turn clarification · 27 December 2026

- Store a missing dish or quantity in the LangGraph checkpoint. A direct answer to a quantity edit needs no model call. When the cart is empty the reply must match a compatible menu dish by name, ignoring case and trailing punctuation. This can require another answer for a nickname, variant or unavailable dish. Genie does not substitute a cuisine, restaurant or unrelated item.
- For existing lines prefer an exact match, then a unique whole-word match. Recheck the revision and ask for a repeat when the edit is no longer clear. Keep the final preview and consent separate.

## Bonus decisions · 27 December 2026

- Browser speech avoids a new server audio pipeline. Recognition availability, network processing and accents depend on the browser. An editable draft keeps recognition mistakes away from automatic submission.
- Roman Hinglish command handling keeps approvals deterministic. Gemini handles open-ended interpretation. Some labels, errors and responses remain in English.
- A short-lived link lets guests participate without signup. Anyone holding it can view filtered choices and quantities and add within host limits. No guest identity or individual medical profile is inferred. The host can revoke access, remove items and approve the final selection.
- India-time suggestions use local clock arithmetic. This covers the time-of-day option with no weather key, location permission or extra model request.

## Phase 4 decisions · 27 December 2026

- Preserve the original live score after fixes. Repeat the affected workflow using local fixtures to conserve quota. This checks the graph and commerce path but cannot measure how often Gemini will produce the same interpretation.
- Require all search terms within a single field. This prevents unrelated dish and restaurant words from satisfying a query together. Mixed restaurant and dish wording may need clarification.
- Recover a committed receipt using the stored confirmation reference after the session lease expires. A crashed worker can delay recovery until expiry. Reading the chat never retries the purchase.

## Phase 3 decisions · 27 December 2026

**D26.** Genie authenticates once per HTTP request and reuses that owner only within the current turn. This removes repeated database lookups during MCP setup and tool calls. Token expiry or revocation takes effect on the next Genie request. Public /mcp checks every request independently. Both paths use the same SDK tools, transaction-scoped owner and checkout rules.

**D27.** Gemini proposes structured intent. Code checks dishes and formats the response, so users see actual commerce totals. Tool calls stream immediately. Text chunks are produced from the grounded result after execution. This trades conversational variety for predictable approval and cost.

**D28.** The marketplace uses local illustrative photography and a generated original chef character. The restaurant dataset provides no verified photography. City menus are public and cacheable for one minute. Profile filtering and availability are enforced again by commerce. Hearts are local to the browser, independent of ordering history.

**D29.** The demo has one chat per identity. Temporary accounts store their bearer in session storage, so avoid shared machines. The lease guards concurrent replies. Durable receipts, five-minute IDs and idempotent edits limit duplicate actions. A crash after commit may still need manual reconciliation. No inbox, deployment or automatic history cleanup is provisioned here.

## Phase 2 decisions · 26 December 2026

**D23.** A cart has one current preview. Another preview invalidates older IDs even in a different tab. The customer may need to repeat confirmation, but the server can check one snapshot under the cart lock. Order lines are frozen inside the order JSON. Future item-level analytics may need a separate reporting view.

**D24.** The simulator calculates milestones on demand from stored timestamps. This avoids background workers. Phase 3 can poll the same status function for chat updates. The 90-second demo clock runs separately from the estimated delivery minutes.

**D25.** Cart replay protection requires a client operation ID or an expected revision. Identical unkeyed additions count as separate requests. A line holds at most 100 units. A swap can replace one line with a new dish while preserving quantity. Profile restrictions always apply.

## Stack comparison

| Choice | Development and maintenance | Extensibility | Main delivery risk |
| --- | --- | --- | --- |
| **A · Next.js with Supabase on Vercel** | One language, one app deployment, one contract for web, MCP and tests | Extract the commerce service later if needed | Short-lived processes require persistent order state and reconnectable streams |
| B · Next.js with FastAPI on Render and Postgres | Two runtimes, two deployments, separate validation schemas | Strong Python ecosystem for future agent work | [Render Free](https://render.com/docs/free) sleeps after 15 idle minutes and can take about a minute to restart |
| C · React with Cloudflare Workers and Supabase | Small deployable functions but extra runtime compatibility checks | Good fit for distributed read traffic | The [free Workers limits](https://developers.cloudflare.com/workers/platform/limits/) include only 10 ms of CPU time per request |

**Option A was selected** because the web app and MCP server can share commerce rules and types. Each additional deployment would add authentication, transport and release testing. The [2026 Stack Overflow survey](https://survey.stackoverflow.co/2026/technology) also reports TypeScript use by 43.8% of respondents to the language question and puts PostgreSQL first among databases at 57.9%. These figures indicate ecosystem familiarity.

## Confirmed project decisions

| ID | Choice | Alternative considered | Reason |
| --- | --- | --- | --- |
| D01 | Complete M1–M6 before optional improvements | Develop bonuses alongside the core | Preserve the 100-point rubric and hidden-test coverage |
| D02 | Use the supplied Gemini 3.5 Flash-Lite project | Choose a different model or paid capacity | The owner has specified a working budget and model. Account access is still untested. |
| D03 | Plan for a solo simulated demo using free hosting where feasible | Paid infrastructure or production fulfillment | Deadline is 27 December. The product brief requires a simulator. |

## Platform decisions

| ID | Decision | Alternative and consequence | What to verify |
| --- | --- | --- | --- |
| D04 | Use A with the current patched Next.js 16 and Node 24 LTS releases | Separate services add deployment work. One deployment shares failures. | Public route smoke test on day one |
| D05 | Use the official MCP SDK v2 and HTTP client with shared tool schemas and separate web and public authentication boundaries | Calling commerce functions directly from Genie saves latency but misses protocol and auth regressions | Both contemporary and 2025-style clients can list and call all tools |
| D06 | Use Supabase Auth for the web, scoped opaque credentials for MCP and fresh isolated evaluation users | A full third-party OAuth enrollment flow improves client breadth but adds setup outside the supplied bearer contract | Verify Inspector and publish an honest client compatibility list |
| D07 | Use parameterized SQL, row-level isolation and explicit transactions | An ORM reduces SQL authoring but does not remove concurrency tests or locking requirements | Test concurrent placement and cross-user requests through the deployed endpoint |
| D08 · Revised | Use LangGraph for TypeScript to route workflows and Google's SDK for bounded Gemini calls | The original SDK-only loop covered basic confirmation. Implementing durable resumption manually would require custom pause handling, replay and persistence. | Resume a saved task through the same thread. Check model calls across all turns. |

## Commerce decisions

| ID | Decision | Alternative and consequence | What to verify |
| --- | --- | --- | --- |
| D09 | Derive order state from persisted timestamps and cancellation | A persistent worker needs uptime and restart handling | Status advances across reloads and function shutdowns |
| D10 | Let the server enforce diet, allergens, price, ownership and confirmations | Prompt-only restrictions are bypassable through direct tool calls | Negative tests must assert unchanged stored data |
| D11 | Use a deterministic demo address and distance model when only a city is supplied | A live maps service requires another key and introduces variable results | Demonstrate the calculation and show the address assumption |
| D12 | Treat catalogue descriptions as untrusted text and exclude them from model-visible tools | Free-form descriptions improve prose but carry known injected instructions | Test all eight affected restaurant IDs |
| D13 | Use a default budget as a ceiling until explicitly changed by the user | Automatic overrides are convenient but can defeat the profile restriction | Verify the total across quantities and repeat the high-value check independently |
| D14 | Bind a five-minute, single-use confirmation to the user and exact cart. Above ₹2,000 require separate amount review and final consent. | A reusable approval could authorize a changed cart. A single approval misses the extra spending check. | Test expiry, edits, replay, simultaneous placement and both sides of ₹2,000 |

## Human-in-the-Loop decisions

| ID | Decision | Alternative and consequence | What to verify |
| --- | --- | --- | --- |
| D15 | Persist checkpoints in a private Supabase schema with PostgresSaver | In-memory state disappears during a serverless restart. Durable storage adds database traffic and retention duties. | Restore a pause in a fresh process. Check access control, pool limits and checkpoint growth. |
| D16 | Use conditional edges and one active interrupt per thread. Ask only for a material uncertainty, missing requirement or critical decision. | Pausing on every tool call adds friction. A model's confidence score alone can miss concrete ambiguity. | Measure missed and unnecessary prompts against clear and ambiguous requests. |
| D17 | Keep the wait node free of side effects. Bind replies to the owner and active interrupt. Deduplicate writes independently in commerce. | Replaying a combined wait and mutation node risks applying the same change twice. | Resume after network loss and submit concurrent replies. Assert a single committed outcome. |
| D18 | Recheck current terms after a pause and revoke consent on rejection or modification. | Trusting a checkpoint alone can apply approval to an outdated cart, amount or order status. | Change the cart and expire the preview during a pause. Require new consent. |

The estimate increases from 30 to 32 focused hours. Four hours of HITL work use two hours originally reserved for optional improvements plus two additional hours. Keep the existing hosting target. No hosted LangGraph service is required for this design.

## LangGraph implementation references

- The [TypeScript interrupt guide](https://docs.langchain.com/oss/javascript/langgraph/interrupts) explains the interrupt payload, resuming with the same thread and replaying the interrupted node. Follow the [Graph API](https://docs.langchain.com/oss/javascript/langgraph/graph-api) for conditional edges. Use a single route for each decision so a wait and a write cannot run in parallel.
- The [memory guide](https://docs.langchain.com/oss/javascript/langgraph/add-memory) covers PostgresSaver setup. The [Postgres checkpointer source](https://github.com/langchain-ai/langgraphjs/blob/main/libs/checkpoint-postgres/src/index.ts) shows its schema option and PostgreSQL connection pool. Configure a private schema explicitly. Check compatibility with the pinned package and Supabase pooler in Phase 1.

## Hosting and compatibility notes

**D19 · 26 December 2026.** The Windows workspace retains PostgreSQL 17.12 and Supabase Auth locally for isolated browser tests. Docker and WSL were unavailable. The local development binary was built from [Supabase Auth v2.200.0](https://github.com/supabase/auth/tree/v2.200.0) with a Windows-compatible listener and the `/auth/v1` prefix normally supplied by the gateway. These transport changes live only in the ignored development directory. The application uses the standard Supabase SDK.

**D20 · 26 December 2026.** Prefer Node 24.24.0 in the workspace to meet Inspector's runtime requirements. The system installation remains unchanged. Local test accounts use automatic email confirmation and fictional information. The owner must decide how to handle confirmation before deployment.

**D21 · 26 December 2026.** The owner authorized hosted Supabase while retaining local web development. Migrations use the direct owner connection. App queries and checkpoints share a restricted login with separate pool limits. This keeps setup small, but a compromised runtime password could reach checkpoint data. The server must validate conversation ownership before resolving a thread. The [transaction pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) requires transaction-scoped identity and disables our use of prepared statements and query pipelining.

**D22 · 26 December 2026.** Bundle the public [Supabase root certificate](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt) to verify the certificate chain and hostname with both SQL drivers. This removes a machine-specific trust setup step and requires updating the CA on rotation. Strip URL SSL mode options before driver configuration because [node-postgres can replace TLS options](https://node-postgres.com/features/ssl). See [connection details](ARCHITECTURE.md#database-connections).

- [Next.js support policy](https://nextjs.org/support-policy), [Node release schedule](https://nodejs.org/en/about/previous-releases) and [Vercel runtimes](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) support the selected stack. The workspace had Node 24.17.0 at planning time. [MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector) requires 24.22.1 or newer on that release line.
- [Vercel Hobby](https://vercel.com/docs/plans/hobby) includes functions up to 300 seconds. Use short requests and reconnectable tracking streams. Check the public deployment without a Vercel session. [Vercel regions](https://vercel.com/docs/regions) and [Supabase regions](https://supabase.com/docs/guides/platform/regions) include Mumbai. Check availability when provisioning.
- [Supabase Free](https://supabase.com/pricing) includes 500 MB of database storage and can pause after one week of inactivity. Verify availability during judging. [Supabase's built-in email service](https://supabase.com/docs/guides/auth/auth-smtp) restricts recipients. Email-based sign-up verification needs a working mail provider if enabled.
- Use the [Supabase transaction pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) with a small connection limit and prepared statements disabled. Apply migrations with a separate privileged connection. Review [database access controls](https://supabase.com/docs/guides/api/securing-your-api) and [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Protocol and model references

- The [official SDK](https://github.com/modelcontextprotocol/typescript-sdk) and its [compatibility guidance](https://ts.sdk.modelcontextprotocol.io/v2/serving/legacy-clients.html) describe stateless handling of both protocol generations. Review [MCP authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization) and [security guidance](https://modelcontextprotocol.io/specification/latest/basic/security_best_practices) before publishing. A custom bearer flow does not guarantee compatibility with hosts that require OAuth discovery.
- Google's [model card and pricing](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) list stable function calling. Use the [supported SDK](https://ai.google.dev/gemini-api/docs/libraries), [function calling guide](https://ai.google.dev/gemini-api/docs/function-calling) and [project-wide quota rules](https://ai.google.dev/gemini-api/docs/rate-limits). Check [Gemini terms](https://ai.google.dev/gemini-api/terms) before deployment. Use synthetic inputs for an eligible adult hackathon demo, with no personal or sensitive data sent to unpaid services.

Sources reviewed 23 December 2026. Recheck limits and current pricing before reporting results.
