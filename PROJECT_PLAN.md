# Twiggy Genie project plan

**Project plan v1.1 · 23 December 2026 · Submission due 27 December 2026**

**Status · 27 December 2026.** Phases 1–3 are implemented. The owner authorized hosted Supabase setup while keeping the web app local. The private catalogue, restricted login, TLS connections and checkpoint recovery are verified. The marketplace and Genie are connected. See [Phase 3 testing](TESTING.md#phase-3-results) for the pilot. Phase 4, public deployment and the release evaluation are pending. No GitHub push has taken place.

All times are in India Standard Time. The original 20:00 release target on 26 December has passed. The exact organizer cutoff on 27 December remains unknown. The original estimates leave 7 hours for Phase 4, which is a deadline risk. Prioritize mandatory work, retain the 25-case evaluation floor and defer optional polish.

## What success looks like

1. A customer can sign up, set an address, diet, allergens and budget, and ask Genie to find food. An external MCP client can use the same eight tools on the public server.
2. A customer can clarify a request, correct an interpretation, change the cart, and approve or reject the exact order. The conversation survives a refresh or server restart. Every material change invalidates the previous preview.
3. A direct tool call must enforce the same constraints as Genie. The server must prevent user mix-ups, unsafe cart changes, stale confirmations and duplicate orders.
4. Judges can mint a fresh test identity, connect MCP Inspector, inspect the typed tools and exercise the lifecycle without using the project's Gemini quota.
5. A reviewer can reproduce the tests, see honest results for at least 25 supplied intents and identify any remaining failures.
6. The submission includes a public GitHub repository created after the brief unlocked, a live URL and the five supporting documents linked below.

## Scope and priority

| Priority | What must ship | Evidence needed |
| --- | --- | --- |
| M1 · 10 points | Signup, login, profile, all four test diets, owner isolation | Two independent users cannot read or change one another's data |
| M2 · 15 points | Seeded catalogue, filters, ETA, menu, cart, simulated orders, cancellation | Seed counts, filter fixtures and time-controlled lifecycle tests |
| M3 · 20 points | Exact test-token endpoint and eight typed tools over authenticated Streamable HTTP | Public Inspector run, rejected invalid confirmations and successful order |
| M4 · 20 points | Gemini chat, live cart, edits, targeted clarification and durable HITL decisions | A recorded pause, reload, correction and approval through the same MCP endpoint, with one resulting order |
| M5 · 15 points | Enforced diet, allergy, budget, high-value and injection protections | Direct adversarial calls and persisted-state assertions |
| M6 · 10 points | Reproducible evaluation with success, violations, calls, latency and cost | Run manifest and measured results in README |
| Engineering · 10 points | Deployment, maintainable code, tests and documentation | Clean checkout verification and public links |

The baseline chat must stream, show tool activity and update the cart. Finish G1 trace readability, G2 preference memory and G3 pushed tracking after the mandatory checks pass. Voice, Hinglish, group orders and contextual suggestions stay outside the scheduled work. Revisit them only after M1–M6 and G1–G3 pass and the submission is safe. No payment processing, real dispatch or unrelated features.

## Technology stack

| Responsibility | Choice | Reason |
| --- | --- | --- |
| Web and API | Next.js 16 App Router, React, strict TypeScript, Node.js 24 LTS, Tailwind CSS | One deployment and shared types across UI, route handlers and tools |
| Commerce | Server-only TypeScript modules, SQL migrations and the Postgres.js driver | Keep order locking and confirmation consumption in one database transaction |
| Data and identity | Supabase Free Postgres and Auth, pooled database connections | Managed credentials, relational integrity and persisted state across function restarts |
| MCP | Official TypeScript SDK v2 server and client, Zod input and output schemas | One tool registry for the public endpoint, Genie and reproducible tests |
| Workflow | LangGraph for TypeScript, `@langchain/langgraph`, conditional edges and `interrupt()` | Resume a pending question or approval from the same conversation after a disconnect |
| Checkpointing | `PostgresSaver` from `@langchain/langgraph-checkpoint-postgres` in Supabase Postgres | Persist progress across serverless requests using the existing database |
| Gemini | Google Gen AI SDK, `gemini-3.5-flash-lite`, bounded function calling | Interpret requests and propose tool calls within the shared quota |
| Streaming | Web streams for chat and server-sent events for active tracking | Works with the browser and short-lived functions |
| Quality | Vitest, Playwright, MCP Inspector, GitHub Actions | Business rules, browser flows, real protocol compatibility and repeatable checks |
| Hosting | Vercel Hobby plus Supabase Free, colocated where available | Target ₹0 infrastructure spend for the judging period |

Use one Next.js deployment with separate commerce, MCP and Genie modules. Genie must use the same authenticated `/mcp` endpoint as external assistants. Commerce owns validation and order creation. See the [architecture](ARCHITECTURE.md) and [decision log](TRADEOFFS.md) for the contracts, alternatives and free-tier limits.

## Human-in-the-Loop review and requirements

The original plan already asked one clarifying question, required checkout consent and added a second check above ₹2,000. It left durable resumption, uncertain interpretations and the handling of corrections unspecified. Version 1.1 makes these requirements part of M4 and M5.

| When | Required behavior |
| --- | --- |
| Intent is vague | Resolve from the current conversation if possible. Otherwise ask one focused question and retain earlier answers. |
| A required detail is missing | Request only the blocking detail at the step that needs it. Never invent a delivery address or allergen preference. |
| Interpretation or response is uncertain | Check trusted data first. Ask the customer to choose only if their answer materially changes the outcome. Withhold unsupported claims. |
| A critical action is pending | Show the exact purchase or cancellation. Accept approval, rejection or modification. Above ₹2,000 require amount review followed by separate final approval. |
| Customer returns later | Restore the pending prompt and conversation from Postgres. Resume the same LangGraph thread with validated feedback. Refresh expired or changed terms before seeking fresh consent. |
| Request is clear and safe | Continue autonomously. Searches, information requests and unambiguous reversible edits get no extra approval prompt. |

The [agent workflow](ARCHITECTURE.md#8-genie-workflow-and-conditional-edges) and [pause and resume protocol](ARCHITECTURE.md#11-pause-and-resume-protocol) specify the routes and state. Human feedback cannot override commerce safeguards. External MCP clients retain their own user interfaces and existing bearer contract.

## Delivery schedule

The original estimate was **32 focused hours** for one developer. The dates below record the original schedule. For the owner's local workflow, use loopback URLs for integration checks. Keep public release verification separate from local results.

| Phase | Original target | Effort | Exit condition |
| --- | --- | ---: | --- |
| 1 · Foundation and identity | 23 Dec | 7 h | Isolated users, the complete seed, a protected menu lookup and durable checkpoint recovery work. |
| 2 · Commerce and MCP | 24 Dec | 8 h | Inspector exercises all eight tools. Repeated requests cannot duplicate orders or cart edits. |
| 3 · Genie and evaluation runner | 25 Dec | 10 h | The graph pauses and resumes through the web UI. The runner covers all 13 distinct request texts. |
| 4 · Evaluation and release | 26 Dec | 7 h | The public build passes mandatory and HITL checks. README reports at least 25 completed sample cases. |
| Submission buffer | 27 Dec | — | Verify links and submission receipt before the organizer's cutoff. |

## Phase 1 · Foundation and identity

**Phase 1 infrastructure verified 26 December.** See [hosted results](TESTING.md#phase-1-hosted-results), [local results](TESTING.md#phase-1-local-results) and [workspace instructions](README.md#open-the-prepared-windows-workspace). Phase 2 results follow below.

1. **Setup and integration checks · 2 h.** Verify the brief unlock time, public repository eligibility and hosting access. Select a compatible patched Node 24 release for MCP Inspector, pin dependencies and commit the lockfile. Check the public HTTP route and one Gemini function call with synthetic input once access is available.
2. **Profiles and catalogue · 4 h.** Establish the database schema, repeatable seed import, signup, login and profiles. Implement `POST /api/eval/token` and the first authenticated `get_menu` call through `/mcp`.
3. **Durable state · 1 h.** Set up the private checkpoint schema and owner-to-thread mapping. Verify the pinned LangGraph saver can persist a test interrupt and reload it from a fresh server process on the planned database connection.

**Completion evidence**

- [x] Import twice and verify 120 restaurants, 3,000 dishes, original IDs and no duplicate rows.
- [x] Sign up and sign in with local Supabase Auth. Verify profile isolation across accounts.
- [x] Mint two tokens from the same profile. Verify independent users and empty carts.
- [x] Use Inspector to list tools and look up `R001` locally. Reject a missing or invalid bearer.
- [x] Restore the same question in a new process. Reject a different account attempting to resolve the thread.
- [x] Record the local verification and identify deferred integrations.
- [x] Verify a synthetic `get_menu` function call using the supplied Gemini key.
- [x] Initialize hosted Supabase, verify the restricted login and TLS, compare every catalogue record and retest isolation, checkpoints and MCP.
- [ ] Verify hosted email delivery, confirmed signup and successful login using an authorized test inbox before release.
- [ ] Deferred to the owner's deployment. Repeat Inspector checks on the public URL and verify repository timing.

## Phases 2–4 · Ordering, Genie and release

**Phase 2 completed 26 December.** All eight tools passed in Inspector, including placement, tracking and cancellation. [Verification results](TESTING.md#phase-2-results) cover stale and concurrent requests, safety, consent and retries. **Phase 3 implemented 27 December.** The web app connects Gemini, the checkpointed graph, the eight MCP tools, streamed events and interactive approvals. Three Playwright tests passed. The runner exercised all 13 distinct requests with live Gemini. Before release, assess failed calls, eligibility, quota, real login and hosted latency, then run the planned release suite.

| Phase | Effort | Work and exit condition |
| --- | ---: | --- |
| 2 | 4 h | Complete search, ETA, filters and atomic cart edits. Verify a failed swap preserves the old cart and replaying an edit cannot apply it twice. |
| 2 | 4 h | Bind previews to revisions. Complete high-value review, revocation, placement, tracking and cancellation. Exercise all eight tools independently in Inspector. |
| 3 | 3 h | Connect Gemini and MCP to the typed graph. Route clear requests, ambiguous intent, missing data, uncertainty and safety failures with conditional edges. |
| 3 | 2 h | Add dedicated interrupt nodes, authenticated feedback validation and `new Command({ resume: feedback })` on the original thread. Test rejection, edits, expiry and separate high-value approvals. |
| 3 | 2 h | Stream tool progress and a live cart. Render questions and approve, reject or modify controls. Restore a pending decision after reload. |
| 3 | 3 h | Run browser and graph regressions. Finish the evaluation runner and try all 13 distinct requests. |
| 4 | 1 h | Exercise simultaneous replies, stale approvals, server restart and failure after a successful write. Verify one resulting mutation. |
| 4 | 3 h | Target all 40 supplied cases with at least 25 completed. Run the separate HITL and adversarial suites. Fix and retest failures. |
| 4 | 3 h | Freeze features, verify deployment and clean setup, repeat critical tests on the release commit, publish results and check submission links. |

**If behind schedule**, defer optional work and protect M1–M6. Resolve public token and client failures before expanding the UI. If behavior changes after the scored run, rerun affected cases and identify which commit produced the reported results.

## Quota and hosting plan

The supplied Gemini limits are **15 requests/minute, 250,000 tokens/minute and 500 requests/day**. Google applies them per project and resets the daily allowance at midnight Pacific time, which is 13:30 IST on these December dates. Count usage by the provider's day. Confirm remaining capacity in AI Studio before a scored run.

| Planned allocation per quota day | Model requests |
| --- | ---: |
| Development and single-case debugging | 100 |
| One 40-case evaluation, capped at four requests per case including retries | 160 |
| Focused reruns | 80 |
| Demo and judging reserve | 160 |
| **Total** | **500** |

Use a shared request counter and input-token budget across Genie and live evaluations. Pace automated work at up to 12 requests and 200,000 input tokens per rolling minute, leaving room for other traffic. A 160-request run needs about 14 minutes at this pace, plus latency and backoff. A 25-case run needs at most 100 model requests under the same cap. Quota exhaustion is a recorded outcome. Never classify an incomplete case as passed.

Carry the four-call evaluation cap across the entire case, including clarifications, retries and resumes. Waiting, reconnecting, processing explicit decisions, direct MCP operations and deterministic scoring require no Gemini calls. New free-text details may need interpretation within the remaining allowance. Never send addresses, names, credentials or private profile records to Gemini.

## Measurable operating assumptions

| Concern | Verification target |
| --- | --- |
| Performance | Measure warm commerce p95 below 500 ms and first visible chat progress within 3 seconds. Report cold starts, queue delay and first model output separately. |
| Scale | Test 10 concurrent users with independent carts. At 15 model requests/minute, simultaneous chats may queue. A visible queue message is not model output. |
| Reliability | Persist business state. Verify restarts, reconnection, lost responses and cancellation races. Check the live service on submission day and during judging. Free tiers carry availability risk. |
| Privacy | Synthetic data, least-privilege database access, server-only secrets, redacted traces, expiring credentials and no raw chat logs in public reports. |
| Maintenance | One developer owns the repository, migrations, lockfile, deployment settings, daily quota and documentation. Record deviations and rerun affected checks. |

## Inputs needed from the project owner

| When | Input | Why it matters |
| --- | --- | --- |
| Before publishing | Brief unlock, exact cutoff and timezone, and dataset redistribution rules | Owner supplied [Utkarsh030505/Twiggy](https://github.com/Utkarsh030505/Twiggy). Remote eligibility and contents remain unchecked. Source files stay out of Git. Catalogue rows are stored in private Supabase tables. |
| Owner-managed deployment | Configure Vercel, Auth redirect URLs and email delivery | Hosted Postgres is ready. Supply the restricted URL and runtime keys privately. Exclude migration credentials. |
| Live model integration | Confirm remaining quota before the scored run | The supplied key passed one synthetic function call. |
| Before submission | Organizer submission URL and judging window, if available | Confirm the right destination and how long the deployment must remain available. |

No paid upgrade, new API subscription or domain purchase is assumed. If access is delayed, catalogue checks, rule tests and local protocol tests can continue. External verification and live Gemini scores must wait for real access.

## Submission checklist

- [ ] Public repository creation time satisfies the unlock rule. No secrets, personal data or unapproved dataset redistribution.
- [ ] Production URL works outside the owner's account without platform login. Application authentication remains enforced.
- [ ] Fresh profile token works in Inspector. All eight schemas, a successful order and failure cases are demonstrated.
- [ ] Genie uses the deployed tools and passes the demo, isolation, consent and spending checks.
- [ ] Show one clear request with no unnecessary pause and one interrupted conversation that survives reload, rejection or correction and a server restart. Verify no repeated edits or orders.
- [ ] Report includes the commit, environment, model, case IDs, counts, timings, cost basis and every failed or skipped case.
- [ ] [README](README.md), [architecture](ARCHITECTURE.md), [testing](TESTING.md), [decision log](TRADEOFFS.md) and [changelog](CHANGELOG.md) match the release.
- [ ] Smoke-test the release version from a clean checkout and a signed-out browser before submission.
