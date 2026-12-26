# Changelog

Record user-visible changes, contract changes, safety decisions, migrations and verification evidence under the relevant date. Keep unreleased work separate from deployed releases.

## Unreleased · 26 December 2026

- Implemented local signup, login, sign-out and profile editing with Supabase Auth. Added responsive account screens and a custom noodle bowl illustration.
- Added repeatable PostgreSQL migrations, catalogue seeding, restricted database access and independent carts for evaluation accounts.
- Added `POST /api/eval/token` and authenticated Streamable HTTP at `/mcp` with typed `get_menu`. Checked R001 in MCP Inspector.
- Verified a LangGraph interrupt and recovery in a fresh process using PostgreSQL checkpoints. Recorded [test results](TESTING.md#phase-1-local-results).
- Configured the owner-provided Git remote locally. No push, deployment, hosted database update or Gemini usage. Deployment is reserved for the owner after all phases.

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
