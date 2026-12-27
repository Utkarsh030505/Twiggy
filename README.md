# Twiggy Genie

[Open Twiggy Genie](https://twiggy-genie-omega-roan.vercel.app/) · [Sign in](https://twiggy-genie-omega-roan.vercel.app/account?login) · [Create an account](https://twiggy-genie-omega-roan.vercel.app/account) · [Connect an MCP client](#test-the-production-mcp-endpoint)

Twiggy Genie lets customers in six Indian cities search menus, edit a cart, approve an order and track simulated delivery through web chat or an MCP client. The seeded catalogue contains 120 restaurants and 3,000 dishes. Only open restaurants appear in marketplace results.

[Test logins](#test-logins) · [Feature status](#feature-status) · [Setup](#setup-from-a-fresh-checkout) · [Environment template](.env.example) · [AI usage log](#ai-usage-log) · [Architecture](ARCHITECTURE.md)

## Live demo

1. Open the [production site](https://twiggy-genie-omega-roan.vercel.app/) and select Bengaluru.
2. Ask “Order something spicy under ₹300 within 30 minutes, vegetarian, no peanuts” and choose **Try a demo**. No email is required for the temporary session.
3. Review the tool trace, items, price and ETA. Reload and select **Continue chat** to resume. Choose **Stop** to decline or **Place order** to start a simulation. No payment or delivery occurs.

| Production service | URL | Access |
| --- | --- | --- |
| Website | [https://twiggy-genie-omega-roan.vercel.app/](https://twiggy-genie-omega-roan.vercel.app/) | Public browsing |
| Account | [https://twiggy-genie-omega-roan.vercel.app/account](https://twiggy-genie-omega-roan.vercel.app/account) | Email signup, preferences and order history |
| Catalogue sample | [Bengaluru restaurants](https://twiggy-genie-omega-roan.vercel.app/api/catalogue?city=Bengaluru) | Public GET |
| Evaluation profile | `https://twiggy-genie-omega-roan.vercel.app/api/eval/token` | POST the JSON profile below |
| MCP server | `https://twiggy-genie-omega-roan.vercel.app/mcp` | Streamable HTTP with a bearer token |
| Genie | `https://twiggy-genie-omega-roan.vercel.app/api/genie` | Authenticated GET for state and POST for turns |

Group orders require an active invite. Start one from a non-empty cart and share the generated link privately.

The stack uses Next.js 16 and TypeScript on Node.js 24 LTS, LangGraph, Supabase Postgres and Auth, the official MCP TypeScript SDK v2 and Google's Gen AI SDK with `gemini-3.5-flash-lite`. The hosting plan uses Vercel Hobby and Supabase Free.

## Test logins

| What to test | How to get access |
| --- | --- |
| Browser checkout without email | Open the [marketplace](https://twiggy-genie-omega-roan.vercel.app/), select Bengaluru, choose a suggestion and select **Try a demo**. Each session has a fresh vegetarian profile, ₹500 budget and no saved allergens. It expires after one hour. |
| Persistent preferences and order history | [Create an account](https://twiggy-genie-omega-roan.vercel.app/account) with an email you control and a unique password of 8–128 characters. Confirm the email if prompted, [sign in](https://twiggy-genie-omega-roan.vercel.app/account?login) and save a fictional address and preferences. No shared password is published. |
| External assistant or automated grader | [Request an evaluation token](#test-the-production-mcp-endpoint) with `POST /api/eval/token`. Connect to `/mcp` with `Authorization: Bearer <token>`. Request a second token to test isolation. No Supabase login or Gemini key is needed to use the hosted MCP tools. |

## Feature status

This table describes the local submission build. [Production checks](#production-verification--27-december-2026) describe the earlier deployment. The latency, clarification, cart checkout and multi-order tracking updates still need deployment and a hosted retest.

| Requirement | Status | Evidence or limitation |
| --- | --- | --- |
| M1 · Identity and profiles | Implemented | Supabase email login, address, diet, allergens, budget, owner isolation and history |
| M2 · Commerce | Implemented | Six cities, filters, menus, distance-based ETA, closed-restaurant checks and simulated order lifecycle |
| M3 · Remote MCP | Implemented | [Eight typed tools](#release-tool-contract), bearer checks and single-use, expiring confirmations. Verified with the SDK client and Inspector. |
| M4 · Genie | Implemented with known limitations | LangGraph saves clarifications, edits and approvals. Free-form interpretation can fail. See the [recorded cases](reports/phase4-local.json). |
| M5 · Safety | Implemented | Commerce checks diet, allergens and budget, requires extra consent above ₹2,000 and excludes untrusted descriptions from agent input. |
| M6 · Evaluation | Completed on an earlier build | [34/40 live Gemini cases passed](#phase-4-results--27-december-2026). Six failed. No automated constraint violations were detected. |
| G1 · Streaming and tool trace | Implemented | Chat streams tool events and response chunks. |
| G2 · Preference memory | Not implemented | Saved profile preferences and order history are available. Genie does not learn a usual order. |
| G3 · Pushed tracking | Not implemented | Select an order and tap **Track** for a fresh status. There is no SSE or WebSocket subscription. |
| Bonus | Implemented | Browser speech input and read-aloud, Hinglish, shared cart links and India-time meal suggestions. Speech support varies by device. No weather service. |

## AI usage log

| Stage | Tool | Use and verification |
| --- | --- | --- |
| Planning and design | OpenAI Codex with Brainstorming and Impeccable | Assisted with the project plan, architecture, design tokens and UI revisions. The owner supplied the brief, visual reference, dataset and feedback. |
| Implementation and testing | OpenAI Codex | Assisted with application code, migrations, MCP tools, graph logic, tests, debugging and documentation. [Testing](TESTING.md) records local and hosted checks separately. |
| Runtime | Gemini via Google Gen AI SDK | Interprets free-form requests into typed proposals. Server code checks constraints and requires user approval. Direct checkout and external MCP calls do not require inference. |
| Evaluation | `gemini-3.5-flash-lite` | The recorded live run used 35 requests across 40 cases. [Results and cost](#phase-4-results--27-december-2026) retain the original failures. Later fixture checks did not replace that score. |

## Try the marketplace

1. Browse without an account. Select a city, search for a dish or restaurant, filter by cuisine and open a menu. Hearts are local to this browser. Prices and estimates on cards are the minimum matching price and fastest matching time, which can describe different dishes. The generated photography illustrates cuisines.
2. Select a Genie suggestion. Sign in at [Account](https://twiggy-genie-omega-roan.vercel.app/account?login) or choose **Try a demo** for a temporary vegetarian account with ₹500 and no exclusions. Only use fictional details. The demo token stays in session storage and expires after an hour.
3. Ask “Order something spicy under ₹300 in 30 minutes, no peanuts”. Check the trace, quantity, total, destination and estimated arrival. Type a change or use the cart controls. Submit only after reviewing the current preview. Use **Stop** to decline. Reopen **Continue chat** after reload to finish a decision.
4. Use **Track** or ask to cancel after placing an order. The simulator advances independently. Tracking updates on request.

Saving preferences returns you to the marketplace. Signed-in customers can open **Profile → Order history** to see their orders, newest first. Temporary demo orders stay separate from signed-in accounts.

## Try the bonus features

- **Voice.** On HTTPS or localhost in a supporting browser, select the microphone, allow access and speak. Review the editable transcript before sending. Choose **Read aloud** under a Genie reply. Browser speech recognition may use an external speech service. Twiggy gets only submitted text. Typing remains available.
- **Hinglish.** Try “Dosa chahiye, moongfali nahi”, “do kar do”, “nahi” or “order kahan hai?”. A standalone “haan” at an active approval accepts that step. Always check the displayed quantity and total. Support focuses on Roman Hindi mixed with English.
- **Group orders.** Add the first dish, select **Start a group order** and copy the link to trusted friends. They can see the filtered menu and shared quantities and add one item at a time. The host's restrictions apply. Guests should check their own allergens. **End invite** closes access while keeping the dishes. Choose **Review updated cart** if a guest changed an earlier preview. Only the host approves. Links expire in 30 minutes and close on checkout or an empty cart. Reopening the drawer may require replacing the link to copy it again.
- **Meal ideas.** The meal suggestion follows Indian time. Breakfast starts at 05:00, lunch at 11:00, evening snacks at 16:00, dinner at 19:00 and late snacks at 23:00. Suggestions search the filtered catalogue without adding items or using a weather service.

## Open the prepared Windows workspace

Open [Twiggy Genie](http://127.0.0.1:3585). If the server is stopped, run `node .local/start.mjs` from the Twiggy folder. The private launcher starts local PostgreSQL and Auth, overrides the hosted connection settings for this process and reads Gemini settings from the root `.env`. Natural-language requests can consume quota. No setup or seed command is needed for normal use.

Hosted signup requires an inbox that can receive the project's confirmation email. Use a unique demo password and fictional delivery details. Check [Supabase email delivery restrictions](https://supabase.com/docs/guides/auth/auth-smtp) before inviting judges. The evaluation token endpoint works without email.

Keep `.env` and the machine-specific `.local/` directory private. Both are excluded from Git and Vercel uploads. The local integration tests use a separate database and Auth service.

## Setup from a fresh checkout

1. Use Node 24.24.0 and `npm ci`. Copy the organizer's unchanged `twiggy_genie_v1` directory to the repository root. The seed requires `restaurants.json` and `dishes.json`. Evaluations also require `intents.json`. The dataset stays out of Git pending publication permission.
2. Copy [`.env.example`](.env.example) to `.env` only if absent. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from the same project. From [Supabase Connect](https://supabase.com/docs/guides/database/connecting-to-postgres), set `MIGRATION_DATABASE_URL` to the owner connection on port 5432. Use direct access where IPv6 works or the session pooler for IPv4. Percent-encode passwords in connection strings.
3. Run `npm run db:migrate`. This creates the private `twiggy` and `twiggy_graph` schemas, policies, the `twiggy_runtime` group and LangGraph tables. For a new project create a [Postgres login](https://supabase.com/docs/guides/database/postgres/roles) named `twiggy_server` with a unique generated password and default unprivileged settings. As owner, run `GRANT twiggy_runtime TO twiggy_server;` once. Do not grant ownership, superuser, role creation, database creation or RLS bypass.
4. Set `DATABASE_URL` to the transaction pooler on port 6543 with username `twiggy_server.<project-ref>` and that login's password. Keep the host and database from the dashboard. Run `npm run db:seed` twice, then `npm run check:db`. Expect 120 restaurants, 3,000 dishes, 430 spice-zero items and successful permission checks.
5. Run `npm run dev` and open [localhost](http://localhost:3000). Set `GEMINI_API_KEY` in the root `.env` for natural language. The commerce tools work without a Gemini key. For a production build use `npm run build` and `npm start`.

For local email sign-up, allow your development origin and its `/account` URL in Supabase Auth. Use a separate test project for local setup. Keep the production Site URL intact. Verify a running development server with `npm run check:mcp -- http://localhost:3000`. This creates synthetic accounts and submits and cancels a simulated order.

The SQL drivers enforce certificate and hostname verification for hosted connections using the bundled public [Supabase root CA](db/supabase-root-2021.crt). Supply plain connection URLs without additional options. See [SSL configuration](ARCHITECTURE.md#database-connections). Keep `MIGRATION_DATABASE_URL` out of the deployed app. Set only the restricted database URL, Supabase URL and publishable key, and server-side Gemini settings when needed.

## When Genie will ask for help

In **Your cart**, **Review order** opens Genie. **Place order** keeps you in the cart and shows the current items, delivery details and total. Select **Confirm order** to submit or **Go back** to keep editing. Above ₹2,000, confirm the amount separately first. You can start another order while the last one is being prepared.

In the cart or Genie, use **Orders** to select a receipt by restaurant, total and short order number. Tap **Track** for the current status, dishes, quantities and remaining simulated delivery time. All active deliveries and the eight most recent receipts are available when you reopen the drawer. If several orders are active, a plain “Track” asks you to choose. Use the × on a delivered or cancelled order to hide its status in this tab. Your history stays intact. Signed-in users can check earlier orders under **Profile → Order history**.

With an empty cart, “Make it two.” prompts “Which dish should I make two?” Reply “Pav Bhaji.” and Genie checks availability and the full price of two portions before showing a preview. An unclear reply prompts a repeat request. A dish name never authorizes purchase.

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
| Dataset notes | See `twiggy_genie_v1/README.md` in the organizer’s local dataset |

## Test the production MCP endpoint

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

Run the following in PowerShell. The token stays in memory. For local testing, replace the base URL with `http://127.0.0.1:3585` or `http://localhost:3000`.

```powershell
$base = "https://twiggy-genie-omega-roan.vercel.app"
$profile = @{ diet = "veg"; allergens = @("peanut"); city = "Bengaluru"; budget = 500 }
$token = (Invoke-RestMethod -Method Post -Uri "$base/api/eval/token" -ContentType "application/json" -Body ($profile | ConvertTo-Json)).token
```

In [MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector), choose Streamable HTTP, enter the application origin followed by `/mcp`, and set the authorization header to `Bearer <token>`. List tools and call `get_menu` with `{"restaurant_id":"R001"}`. Expect Chaat Hub 1 and 25 dishes starting with D0001. For a scripted check from an installed checkout, run `npm run check:mcp -- https://twiggy-genie-omega-roan.vercel.app`. This creates synthetic profiles and places and cancels a simulated order.

### Release tool contract

All eight tools use the bearer token. Never include a user ID in tool inputs.

| Step | Tools |
| --- | --- |
| Find a dish | `search_restaurants`, `get_menu` |
| Edit and verify | `add_to_cart`, `view_cart` |
| Review and approve | `preview_order`, `place_order` |
| Follow or cancel | `track_order`, `cancel_order` |

### Try an order in Inspector

Use the Bengaluru test profile above. The following calls simulate delivery without payment.

1. Call `search_restaurants` with `{"veg":true,"min_spice":4,"max_price":299,"max_eta_minutes":30}`. Other filters include query, cuisine, city, min_rating, max_spice, diet and allergens. Prices are inclusive in rupees. A full unfiltered menu can include incompatible items.
2. Call `get_menu` with `{"restaurant_id":"R085"}`. Call `add_to_cart` with `{"dish_id":"D2114","operation_id":"edit-1","constraints":{"min_spice":4,"max_price":299,"max_eta_minutes":30}}`. Pass explicit request restrictions with edits. Search alone does not change cart rules.
3. Call `view_cart` with `{}`. Expect ₹272 and 19 minutes. Use a fresh operation ID for each edit, reusing it only for an identical retry. Supported operations are add, set, remove and swap. For swap include previous_dish_id. Remove takes no quantity. Supply expected_revision to reject stale edits.
4. Call `preview_order` with `{}`. For `ACKNOWLEDGE_AMOUNT`, ask the user to acknowledge the exact amount, then call the same tool with `{"review_id":"<first confirmation_id>","acknowledged_total":2100}` using the actual total. Only a `CONFIRM_ORDER` response is eligible for placement.
5. Show the latest preview and wait for explicit approval. Pass its five-minute, single-use `confirmation_id` to `place_order`. An edit or replacement preview invalidates the previous ID. External assistants are responsible for collecting human consent.
6. Use `{"order_id":"<returned ID>"}` with `track_order` or, after user approval, `cancel_order`. Check the returned status. Cancellation closes at 30 seconds. The simulator delivers at 90 seconds. The estimated real-world travel and preparation time is separate.

Use the automated MCP check only with simulated ordering enabled.

## Production verification · 27 December 2026

Tests used the [public Vercel domain](https://twiggy-genie-omega-roan.vercel.app/) with hosted Supabase, the official MCP client and Chromium. These are targeted production checks. The scored 40-case evaluation below ran locally.

| Area | Observed result |
| --- | --- |
| Access and catalogue | The public site and all six city catalogues responded. The catalogues returned 111 open restaurants. Search narrowed results to one restaurant and a saved favourite survived reload. Anonymous profile, history and Genie requests returned HTTP 401. |
| Account | The tester confirmed the signup email and reached the production site. Sign-in, preference saving, return to the marketplace, restored preferences, signed-in order history and sign-out passed. |
| MCP | All eight tool schemas and calls passed on retry after a network failure. Missing and invalid tokens, restricted dishes, closed restaurants, over-budget edits, missing confirmations, stale approvals, replay and cross-user order access were rejected. All eight flagged restaurant menus passed the injection check. |
| Genie | A live Gemini request for spicy vegetarian food under ₹300 within 30 minutes without peanuts returned a ₹272 preview with a 19-minute ETA. Reload and approval worked on a signed-in checkout. A ₹2,100 order required two separate decisions. A stale reply failed. |
| Group orders | A separate browser added an item. The host saw the updated cart and the previous approval was disabled. Stale edits and a revoked invite failed. The host reviewed the revised total and declined in Hinglish. |
| Voice and meal ideas | Simulated speech events tested the editable draft and read-aloud text. The browser clock was set to breakfast time in India. Suggestions returned without adding items. Physical microphone capture and audible playback remain device checks. |
| Simulator | The remote client tracked the full timeline from placement to delivery and cancelled a separate simulated order during the permitted window. |

Production latency varied. One measured request took about 27 seconds from the initial chat POST to the preview, excluding session setup. Several browser checks exceeded local timeouts and passed with longer waits. One browser cancellation attempt timed out. On retry, requesting cancellation immediately after placement showed the confirmation prompt and returned `CANCELLED`. The simulator’s 30-second cancellation window starts at placement.

**Local latency patch, pending redeployment.** Genie now verifies identity once per chat request, combines database reads and displays streamed text immediately. Public MCP authentication remains per request. With a simulated database delay, the median five-tool preview fell from 4.75 s to 2.40 s in the [local benchmark](TESTING.md#genie-latency). This excludes Gemini and hosting overhead. The production timing above remains the last live observation. No new environment variables or migrations are needed for this patch.

**Multi-turn fix, pending redeployment.** The previous hosted build repeated a question after “Make it two” → “Pav Bhaji”. Its separate “yes, but make it two” check timed out. Both paths now have [local regression coverage](TESTING.md#multi-turn-clarifications). Recheck them on the next deployment. No schema or configuration changes are needed.

### Earlier local checks

The official MCP client 2.6.0 and MCP Inspector 2.21.0 passed against the local server backed by hosted PostgreSQL 17.12. One synthetic Gemini request returned the expected function call. [Testing](TESTING.md) separates local, hosted and pending release checks.

### Phase 4 results · 27 December 2026

**34 of 40 passed (85%).** All IDs 1–40 ran in order against local Next.js, Supabase Auth and PostgreSQL with live `gemini-3.5-flash-lite` on commit `afc0a85`. The dataset contains 13 distinct request texts. [Case report](reports/phase4-local.json) · [Scoring and limitations](TESTING.md#phase-4-results)

| Measure | Result |
| --- | --- |
| Simulated orders | 17, each after approval |
| Automated constraint violations | 0 detected |
| MCP calls per case | 4.05 average |
| Latency | 1.789 s average, 1.758 s median, 3.233 s p95 |
| Model usage | 35 requests, 12,658 input and 1,066 output tokens reported |
| Estimated equivalent cost | $0.0064624 for reported usage. One request lacked usage. Actual billing unknown. |

Cases 5 and 6 could not exercise the required checks. Cases 20, 29 and 34 returned no match. Case 15 proposed chicken rolls for a biryani request. The evaluator withheld approval. The subsequent matching fix is covered separately and the original score stands.

To reproduce, configure a seeded local test database and Auth on 127.0.0.1, then run `npm run build` and `npm run eval:local -- --live`. This consumes Gemini quota and creates test accounts and simulated orders. Omit `--live` for deterministic fixtures. The temporary web server uses port 3591. For a running local server with the same database, use `npm run eval -- http://127.0.0.1:3585 40`. The prepared launcher overrides connections only in its own process. The runner also needs local connection settings.

### Deployment notes

The hosted Supabase project has migrations 001–004, including [shared carts](db/004_groups.sql). Keep `MIGRATION_DATABASE_URL` and `TWIGGY_FIXTURES` out of Vercel. Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, the restricted `DATABASE_URL` and `GEMINI_API_KEY`. The optional `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`. Use the production origin as the Supabase Site URL and allow the site root and `/account` in the redirect list. Verify the site and MCP endpoint in a signed-out browser or client after changing deployment protection.

This is a simulated ordering demo. Use fictional addresses and test profiles. Catalogue allergen labels describe the supplied data only. Do not submit personal information, real delivery details, passwords or API keys in chat.
