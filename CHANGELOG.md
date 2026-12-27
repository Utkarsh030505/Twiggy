# Changelog

Record user-visible changes, contract changes, safety decisions, migrations and verification evidence under the relevant date. Keep unreleased work separate from deployed releases.

## Unreleased · 27 December 2026

- Moved order tracking above the Genie conversation. Delivered and cancelled orders can be dismissed in either drawer without changing order history.

- Renamed the profile field to **Delivery address**. Added direct cart confirmation alongside Genie review, surfaced edit failures in the cart and moved previous-order controls below the new checkout. Both paths support tracking multiple orders. Tracking replies now identify the restaurant, short receipt number, dish quantities, total and remaining simulation time.

- Fixed the repeated dish question after “Make it two.” Genie carries the quantity through reloads, asks users to repeat unclear requests and requires fresh approval after changes. Added multi-turn browser, API and recovery tests.

- Reduced Genie database round trips, overlapped cart and checkpoint reads on restore and removed the browser’s 40 ms pause per text chunk. Added a [local latency benchmark](TESTING.md#genie-latency). No migration or configuration change is required for this patch.

- Added browser dictation and read-aloud controls, Hinglish commands and replies, and time-of-day meal suggestions.
- Added expiring shared carts with guest menu access, revision checks and host-only approval. Apply migration 004 before deploying.
- Fixed a single dish keyword matching an unrelated restaurant name. A dosa request now checks the dish or cuisine unless the full restaurant is named.

- Completed the [40-case local evaluation](reports/phase4-local.json) with live Gemini. Recorded 34 passes and six failures. Added local evaluation and recovery scripts.
- Recovered committed receipts across worker failures, tested conflicting decisions and isolated carts, and checked durable order outcomes after each evaluation turn.
- Fixed a menu match that combined unrelated words across dish and restaurant names. Added unit and HTTP regression coverage.

- Return to the marketplace after saving preferences. Added private order history with dates, items, totals and order status.

- Added the Twiggy marketplace, illustrated chef, dish photography, menu search, cuisine and delivery filters, saved restaurants, mobile cart and account route.
- Connected Genie to Gemini function calling, the authenticated MCP handler and persistent LangGraph sessions. Added streamed tool activity, clarification, review, modification, approval, rejection and cancellation.
- Applied migration 003 locally and on hosted Supabase. Added reply and version checks and provider usage limits.
- Added a pilot runner, consent and browser tests and [pilot history](TESTING.md#phase-3-results). No public deployment.

## Unreleased · 26 December 2026

### Phase 2

- Added seven MCP tools and menu filters. Enforced owner, restaurant, diet, allergen, spending and ETA checks in commerce.
- Applied migration 002 locally and to hosted Supabase. Added atomic cart edits, optional replay receipts, revocable previews, high-value review and unique orders.
- Added time-based tracking and early cancellation. Verified the eight-tool flow with Inspector and the official SDK. See [Phase 2 results](TESTING.md#phase-2-results).

### Phase 1

- Implemented local signup, login, sign-out and profile editing with Supabase Auth. Added responsive account screens and a custom noodle bowl illustration.
- Added repeatable PostgreSQL migrations, catalogue seeding, restricted database access and independent carts for evaluation accounts.
- Added `POST /api/eval/token` and authenticated Streamable HTTP at `/mcp` with typed `get_menu`. Checked R001 in MCP Inspector.
- Verified a LangGraph interrupt and recovery in a fresh process using PostgreSQL checkpoints. Recorded [test results](TESTING.md#phase-1-local-results).
- Initialized hosted Supabase and verified both migrations and catalogue imports twice. Added a read-only `check:db` command to compare source records, verify privileges and exercise concurrent transactions.
- Configured the restricted `twiggy_server` login in the private root `.env`. Added shared certificate and hostname verification to both PostgreSQL drivers and disabled query pipelining for the transaction pooler.
- Verified one synthetic Gemini function call and repeated checkpoint recovery, MCP client and Inspector checks using the hosted database. See [hosted results](TESTING.md#phase-1-hosted-results).
- Configured the owner-provided Git remote locally. No push or public web deployment. The owner will deploy after all phases.

## Unreleased · 23 December 2026

### Plan v1.1 · Human-in-the-Loop workflow

- Reviewed the original clarification and checkout rules. Added LangGraph for resumable user feedback in Genie while keeping the eight MCP tools and public evaluation contract.
- Specified conditional routing, `interrupt()`, owner-scoped PostgreSQL checkpoints, and resumption with `new Command({ resume: feedback })`. Added handling for low confidence, missing details, corrections, rejection and critical approvals.
- Defined [recovery and replay tests](TESTING.md#6-checkpoint-and-replay-tests) for page reloads, process restarts, stale decisions, duplicate submissions and independent users.
- Revised the estimate from 30 to 32 focused hours, using the two hours previously reserved for optional work. The release target remains 26 December. Phase 1 remains paused.

### Plan v1.0 · Initial scope

- Confirmed a solo hackathon build due 27 December, with free hosting preferred and Gemini 3.5 Flash-Lite as the requested model.
- Recorded the project owner's approval of the single Next.js deployment with Supabase, the official MCP TypeScript SDK v2 and Gemini on the server.
- Finalized the first [project plan](PROJECT_PLAN.md), [architecture](ARCHITECTURE.md), [testing strategy](TESTING.md), [decision log](TRADEOFFS.md) and [README](README.md).
- Defined four phases totaling 30 estimated hours, a 26 December release target and allocations for evaluation and judging within the shared Gemini quota.
- Paused before Phase 1 at the project owner's request.

### Dataset review

- Checked 120 restaurants, 3,000 unique dishes, 40 sample intents and 13 distinct request texts.
- Identified eight prompt-injected descriptions, nine closed restaurants and 430 spice-zero dishes.
- Documented unavailable requests and separate fixtures for spending, diet, allergy and confirmation checks.

### Verification status

No application code, database migrations, deployment or live model evaluations have been performed. No benchmark scores are claimed.
