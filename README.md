# Twiggy Genie

**Phase 1 · Local development · Submission deadline 27 December 2026**

Twiggy Genie will let customers in six Indian cities search menus, edit a cart, approve an order and track simulated delivery through the web chat or an MCP client.

**Current status, 26 December.** Signup, login, saved food preferences, a repeatable catalogue import, fresh evaluation accounts and the authenticated MCP `get_menu` tool run locally. A LangGraph test verifies recovery from a saved interrupt in another process. The ordering workflow, other seven tools, Genie chat and scored evaluations are scheduled for later phases. The owner will handle deployment. No public endpoint is advertised yet.

The stack uses Next.js 16 and TypeScript on Node.js 24 LTS, LangGraph, Supabase Postgres and Auth, the official MCP TypeScript SDK v2 and Google's Gen AI SDK with `gemini-3.5-flash-lite`. The hosting plan uses Vercel Hobby and Supabase Free.

## Open the prepared Windows workspace

From the Twiggy project folder, run `node .local/start.mjs` and open [Twiggy Genie](http://127.0.0.1:3585). This machine's private launcher starts the local database and Auth service if needed and runs Next.js with the pinned Node release. If the app is already listening, open the link directly. Use a fictional email, a unique demo password and a fictional address. Local signup requires no email verification. Save your preferences, reload and sign out to try another account.

The private `.local/` directory contains machine-specific tools and data. It and `.env.local` are excluded from Git and Vercel uploads. Do not share either. The portable setup below is for a fresh checkout.

## Setup from a fresh checkout

1. Use Node 24.24.0 and `npm ci`. Copy the organizer's unchanged `twiggy_genie_v1` directory to the repository root. The dataset stays out of Git pending publication permission.
2. Prepare a local Supabase stack with password signup enabled. Set up a separate demo project or database for tests. For an isolated local demo, enable automatic email confirmation. Copy `.env.example` to `.env.local` and supply the Supabase URL, publishable key and migration owner's connection string. Keep credentials server-side.
3. Run `npm run db:migrate`. This creates the private `twiggy` and `twiggy_graph` schemas, access policies, the `twiggy_runtime` group and LangGraph tables. Provision a non-owner PostgreSQL login with membership in `twiggy_runtime`, no superuser or RLS bypass, and a strong unique password. Set `DATABASE_URL` to that login. Reserve `MIGRATION_DATABASE_URL` for local administrative commands.
4. Run `npm run db:seed` twice. Each run should report 120 restaurants, 3,000 dishes and 430 spice-zero items. The schema and seed commands are repeatable.
5. Run `npm run dev` and open [localhost](http://localhost:3000). Phase 1 works without a Gemini key. For a production build use `npm run build` and `npm start`.

The hosted Supabase project is separate. Connecting it to GitHub does not supply local runtime credentials. For a future deployment keep the migration owner, local Auth secret and database dumps out of the web environment.

## When Genie will ask for help

Genie will search menus and make clear, reversible edits on its own. If you say “make it two” with two different dishes in the cart and neither selected, Genie will ask which dish you mean. It will also pause for a missing delivery detail or an uncertain choice that could change what you get or pay.

Before placing an order, Genie will show the exact cart. You can approve, reject or change it. A change requires a new preview. Orders above ₹2,000 require an extra amount check. Genie will also ask before cancelling a placed order.

If you close the tab, [LangGraph checkpoints](ARCHITECTURE.md#10-durable-state-and-reloading) will let you return to the same question. A preview expires after five minutes. You can keep the conversation and review a fresh preview before any order is placed.

These chat controls belong to Genie. External MCP assistants manage their own conversations. The commerce server enforces the same diet, allergy, spending and confirmation rules for every client.

## Project documents

| Document | Contents |
| --- | --- |
| [Project plan](PROJECT_PLAN.md) | Scope, approved stack, four delivery phases, Gemini budget and owner inputs |
| [Architecture](ARCHITECTURE.md) | Agent workflow, Human-in-the-Loop (HITL) decisions, durable state, tool contracts and safety rules |
| [Testing](TESTING.md) | Dataset findings, interruption and recovery tests, regression fixtures and scoring protocol |
| [Trade-offs](TRADEOFFS.md) | Decision log, alternatives, limitations and sources |
| [Changelog](CHANGELOG.md) | Dated changes and verification status |
| [Dataset notes](twiggy_genie_v1/README.md) | Original organizer instructions and field definitions |

## Test the local MCP endpoint

Send an HTTP POST to `/api/eval/token` with `Content-Type: application/json`. Use a synthetic profile like this one.

```json
{
  "diet": "veg",
  "allergens": ["peanut"],
  "city": "Bengaluru",
  "budget": 500
}
```

The response is `{"token":"..."}`. Each request creates a new isolated user. The other supported diet values are `jain`, `eggetarian` and `nonveg`. Keep the token private. It expires after 60 minutes.

In PowerShell, use port 3585 for the prepared workspace or 3000 for a standard dev server.

```powershell
$base = "http://127.0.0.1:3585"
$profile = @{ diet = "veg"; allergens = @("peanut"); city = "Bengaluru"; budget = 500 }
$token = (Invoke-RestMethod -Method Post -Uri "$base/api/eval/token" -ContentType "application/json" -Body ($profile | ConvertTo-Json)).token
```

In [MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector), choose Streamable HTTP, enter the application origin followed by `/mcp`, and set the authorization header to `Bearer <token>`. List tools and call `get_menu` with `{"restaurant_id":"R001"}`. Expect Chaat Hub 1 and 25 dishes starting with D0001. For a scripted check, run `npm run check:mcp -- http://127.0.0.1:3585`.

### Release tool contract

Only `get_menu` is available in Phase 1. This table lists the complete target.

| Step | Tools |
| --- | --- |
| Find a dish | `search_restaurants`, `get_menu` |
| Edit and verify | `add_to_cart`, `view_cart` |
| Review and approve | `preview_order`, `place_order` |
| Follow or cancel | `track_order`, `cancel_order` |

For a planned smoke test, get the menu for `R085`, add one `D2114` and view the expected ₹272 cart. Preview it, obtain explicit user consent and pass the returned `confirmation_id` to placement. Track the resulting order. Test early cancellation with a separate order. A missing, expired or reused confirmation must never create a new order.

## Verification and release information

Local checks use the official MCP client 2.6.0, MCP Inspector 2.21.0, PostgreSQL 17.12 and Supabase Auth built locally from v2.200.0. [Testing](TESTING.md) records commands and limitations. Hosted integration and the live Gemini call remain unverified.

**Evaluation results are pending.** Run at least 25 of the 40 supplied cases end to end. Publish the release commit and date, model, case IDs, task success, constraint violations, average tool calls, latency, token usage, billed cost where known, estimated equivalent cost and individual failures. [Testing and scoring rules](TESTING.md) define how to handle missing menu items and incomplete runs.

This is a simulated ordering demo. Use fictional addresses and test profiles. Catalogue allergen labels describe the supplied data only. Do not submit personal information, real delivery details, passwords or API keys in chat.
