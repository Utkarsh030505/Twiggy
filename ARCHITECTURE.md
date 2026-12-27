# Twiggy Genie architecture

**Phase 4 update, 27 December 2026.** Genie uses LangGraph for TypeScript to manage Human-in-the-Loop (HITL) decisions. The human is the signed-in customer. Gemini interprets requests, LangGraph decides which step runs next, and commerce enforces the rules. See the [decision log](TRADEOFFS.md) for alternatives and risks.

## Bonus ordering paths

The microphone uses browser speech recognition with the en-IN locale. Results populate an editable draft. Speech synthesis reads the selected response on demand. Neither control submits feedback. Genie keeps original chat text, translates common Hinglish restrictions and commands before intent handling and localizes common replies. Approval still uses the pending graph stage. Meal prompts follow IST and use the read-only search path.

A signed-in or demo host starts a group through `POST /api/group`. One random 32-byte invite per host is stored as a digest with restaurant and expiry. The raw key travels in the URL fragment and the guest sends it in a same-origin POST body. RLS permits a lookup by active digest. The handler locks the host cart and checks the digest and expiry again before a write. The guest schema accepts only a menu read or a dish ID with the observed revision. The shared commerce edit validates the resulting cart and invalidates older confirmations. Removing the last dish, switching restaurants or placing the order deletes the invite in the same transaction.

The guest response includes filtered dish details and shared quantities. It excludes the host address, account identifiers, token, profile and checkout credentials. The open host drawer checks for updates every five seconds while an invite is active. Guests can refresh manually. The eight authenticated MCP tools are unchanged.

## Recovery and evaluation

The workflow stores the conversation version, pending decision and latest order across turns. If a worker exits between a commerce commit and the next graph checkpoint, reopening the chat reads durable state after the session lease expires. With a pending confirmation, the latest owned receipt must match its hashed reference. Genie records the receipt with `updateState`, clears the spent decision and resumes tracking without repeating placement. Replayed feedback fails the version or interrupt check. Cart edits carry stable operation IDs for retries.

Search checks all words of a query within one dish or cuisine field, or matches a complete restaurant name. This prevents separate fields from jointly satisfying a dish request. The [local evaluation](TESTING.md#phase-4-results) checks persisted orders using the same scoped user as the chat. Browser fixtures replace only interpretation. External clients exercise Streamable HTTP separately.

## Implemented through Phase 4

| Boundary | Behavior |
| --- | --- |
| Web identity | Next.js routes under `/api/auth` call Supabase Auth for signup, login and logout. `GET` and `PUT /api/profile` use a server-validated session. Browser mutations require the same origin. |
| Data | The repeatable migration creates private catalogue, user, profile, token, cart and conversation tables. A restricted runtime login accesses private rows within owner-scoped transactions. Both web and evaluation profiles use the city centroid for the current simulated coordinates. |
| Test identity | `POST /api/eval/token` creates a fresh user, profile and empty cart in one transaction. Store only a SHA-256 digest of a random 32-byte bearer, with a one-hour expiry. Limit issuance to 120 requests per minute per bucket. Local requests share one bucket. |
| MCP | The SDK v2 HTTP handler checks bearer credentials on each request. Eight typed tools call the internal TypeScript commerce API in `lib/menu.ts`, `lib/cart.ts` and `lib/orders.ts`. The application login has no permission to read the restaurant description column. |
| HITL foundation | The private thread mapping and PostgreSQL saver are in place. Genie checkpoints its conversation and pauses for customer input using a pure wait node. |

### Database connections

The app runs locally against hosted Supabase. Server code and scripts read the root `.env`. The database roles and connection paths are separate.

| Work | Connection | Privileges |
| --- | --- | --- |
| Schema migration, checkpoint setup, seeding and source comparison | `MIGRATION_DATABASE_URL` via direct PostgreSQL on 5432 | Owner. Keep this credential out of web deployments. |
| Profile, token, cart, menu and conversation mapping | `DATABASE_URL` via transaction pooler on 6543 | `twiggy_server` inherits `twiggy_runtime`. Up to three postgres.js connections per process, with prepared statements and query pipelining disabled. |
| LangGraph runtime | Same restricted login and pooler, separate node-postgres pool | Up to two connections per saver. The application resolves an owner-scoped conversation before accessing private checkpoint data. The login cannot modify checkpoint migrations. |

[Shared database configuration](lib/database-config.ts) enforces TLS on hosted connections. Both drivers verify the server name and the certificate chain against [Supabase Root 2021 CA](db/supabase-root-2021.crt). The CA is public and expires on 26 April 2031. Review it on provider rotation. Only loopback development connections use plaintext. This is client-side verification. The project's separate [SSL enforcement setting](https://supabase.com/docs/guides/platform/ssl-enforcement) was unchanged.

Eight commerce tables and the Genie session table use row-level security. The server sets the verified owner inside each transaction, so a reused connection cannot carry that identity into another request. Credential lookup uses a separate transaction-scoped digest. Checkpoint payloads rely on the server's private thread mapping. Keep the runtime password secret because database access alone can set the owner context.

### Phase 2 storage and concurrency

[Migration 002](db/002_commerce.sql) stores one pending preview on the cart. Issuing a preview rotates its ID. An edit, explicit server-side revocation or successful order clears it. Cart operations lock the owner cart, take a shared transaction advisory lock against catalogue seeding and lock the profile for reading. Each edit validates the proposed lines before replacement. A removal remains possible after an item becomes unavailable. The last removal resets request restrictions.

An optional operation ID binds an edit request to its original result in `edit_receipts`. Use `view_cart` to refresh after a retry. Checkout compares a fresh snapshot with the stored JSON, checks expiry again at insertion, then clears the cart in the same transaction. Each order holds immutable line, address and price snapshots plus placement and optional cancellation timestamps. Status and milestone times derive from database time at read, so no worker or timer must survive a restart.

### Phase 3 runtime

The root marketplace reads a city catalogue from GET /api/catalogue. It exposes menu facts and city-centre estimates to visitors without needing a token. The restaurant descriptions stay outside the query. The web account screen lives at /account. An explicit demo uses a one-hour evaluation identity kept in session storage. Each Genie request verifies either the Supabase session or a demo bearer. The server binds that identity to an MCP handler for this request only. It never mints a second credential or accepts an owner ID from the browser.

GET /api/genie restores state. POST /api/genie streams newline-delimited events for tool calls, usage, cart, order, text chunks and a final state. The official MCP client uses Streamable HTTP through a process-local fetch adapter to the same SDK tools as /mcp. The public route still verifies a bearer on every request. No request can choose a host for bearer forwarding. The model proposes a typed intent. Code merges explicit restrictions, selects compatible results and renders grounded summaries. No model token stream can trigger a write.

Migration 003 adds one owner-scoped session per user. A session UUID maps to a private saver thread. The route claims the version and a unique reply UUID under a 150-second lease. Stale versions and wrong interrupt IDs fail. The graph runs an action node and conditional edge into a wait node or END. Only the wait node calls interrupt. A Command resumes that node with validated feedback. Explicit answers bypass Gemini. The graph keeps the latest 20 messages per state, the active question, remaining call context, the last order ID and a hash of the pending confirmation. The raw ID stays on the cart. Older checkpoints and session receipts still require retention management before production.

For incomplete cart edits the pending decision saves the validated plan, missing field (dish or quantity), cart revision and any relative spice request. On resume, Genie checks the live cart revision, resolves a dish or count directly and passes the current revision and a reply ID into the edit. A named reply to an empty-cart quantity request uses the ordinary search, menu, add and preview tools. For a populated cart, a quantity change uses `set` on one uniquely matched line. A count never increments an existing quantity. Only approval of a fresh preview permits checkout.

Vague input prompts a repeat request. The graph keeps an unresolved count through unclear answers and treats a changed cart as a reason to start the request again. New free-form input is interpreted separately from the old message. Earlier checkpoints with a recognizable quantity command can still recover it from the saved text.

The cart’s **Place order** path uses authenticated `POST /api/checkout` with the same commerce preview and placement functions as MCP. It avoids chat, LangGraph and Gemini for preview, amount acknowledgement, dismissal and final placement. A cart-specific digest identifies the current preview without exposing its raw UUID. The server resolves that reference against the owner’s cart, then checks the ID under lock. A changed cart, consumed ID or expired snapshot cannot authorize a purchase. **Review order** still uses Genie. Both paths share one active preview per cart.

The latest receipt supports recovery. Tracking has a separate selection. On restore a single owner-scoped query returns all active deliveries and the latest eight receipts, serialized through the public order schema. The browser sends a selected order UUID only with Track or Cancel order. The graph calls `track_order` against the authenticated owner. Cancellation binds that receipt ID to the pending decision and requires separate confirmation before `cancel_order`. A different selection cannot redirect a pending approval. Order outputs include the restaurant name from the original checkout snapshot.

Genie reads the session, budget, active preview ID and latest receipt in one owner-scoped query. The server keeps these identifiers out of the model and sends only the public conversation state to the browser. During restore the cart read can overlap checkpoint loading. The session version and busy lease still serialize replies. Each write checks current commerce data. A preview snapshot alone cannot authorize placement.

PostgreSQL parameters with known types avoid extra type discovery on the transaction pooler. Cart operations lock the cart first, acquire the shared catalogue lock, then read profile and lines together in a fresh statement so a preceding edit is visible.

The model request limiter uses a transaction lock and provider-day timestamps. It reserves at most 12 requests per rolling minute and 500 per Pacific day on this database. Request length, cart context and output size are bounded. Token usage is reported separately. This does not measure other clients sharing the Gemini key.

The remaining sections describe the full target. The current UI sends text or a typed cart edit with conversation, interrupt, version and reply identifiers. Buttons submit the same approval words as chat. Decision state comes back in the final state event. A confirmation hash plus the cart preview provides binding. The implementation does not yet provide automatic recovery after a crash between a commerce commit and a graph checkpoint. Verify lost-response handling and retention before public release.

## 1. Components and trust boundaries

```mermaid
flowchart TD
    User[Genie browser] -->|Message or feedback| Chat[Authenticated chat route]
    Chat -->|Question, preview or result| User
    User -->|Session or demo token| API[Cart checkout and profile routes]
    Guest[Group guest] -->|Invite link| Group[Group route]
    Group -->|Limited cart edits| Commerce
    Chat -->|Start or resume owned thread| Graph[LangGraph StateGraph]
    Graph -->|Interrupt or progress| Chat
    Graph <-->|Save and load| Saver[PostgresSaver]
    Saver -->|Private checkpoint schema| DB[(Supabase Postgres)]
    Graph -->|Request text and cart summary| Model[Gemini 3.5 Flash-Lite]
    Model -->|Proposed actions| Graph
    Graph -->|Request-scoped SDK client| MCP[Shared MCP tools]
    Client[Inspector or external assistant] -->|User bearer| Public[Public /mcp]
    Public -->|Verified owner| MCP
    Eval[POST /api/eval/token] -->|Fresh evaluation user| Identity[Identity service]
    Auth[Supabase Auth] -->|Verified web identity| Identity
    Identity -->|Owner and conversation access| Chat
    Identity -->|Bearer lookup| Public
    Identity -->|Scoped principal| API
    MCP --> Commerce[Shared commerce rules]
    API --> Commerce
    Commerce --> DB
    Identity --> DB
```

Host these modules in one Next.js deployment. Genie uses its request-scoped MCP client for tool calls. The browser checkout route calls the same commerce functions directly. Restoring the tracking list uses one owner-scoped read. Direct MCP clients keep their own conversation and feedback UI. They use the same eight tools and server-side checks without invoking LangGraph or Gemini. No new public MCP tool is needed. Never let a generated argument choose a user, host, credential, thread or database query.

## 2. Identity and storage

- **Browser.** Supabase Auth handles password signup and login. Use a verified server-side session, secure cookies and origin checks on mutations. The temporary demo gets an evaluation identity through the public token route. It does not create a Supabase password account. Scope by internal ID.
- **Test users.** The public token route validates the exact profile, creates a fresh application user and empty cart on every call and returns only an opaque bearer. No pre-existing account, email, browser cookie or Gemini call is needed. Rate-limit issuance while allowing a full evaluation run.
- **MCP.** Issue random, revocable credentials. Store the digest, owner, expiry and optional revocation timestamp. Evaluation tokens expire after 60 minutes. Verify on every request. For Genie, discard the bound client after each turn. Never cache an identity across requests.
- **Isolation.** Use a private application schema and a restricted database role. Set the authenticated user inside each SQL transaction. Enforce owner predicates and row-level policies for private rows. Do not expose writable commerce tables through an alternate public data API. Reject invalid origins when provided and never log bearer values.

## 3. Relational model

The application tables live in `twiggy`. The [foundation](db/001_foundation.sql), [commerce](db/002_commerce.sql), [Genie](db/003_genie.sql) and [group](db/004_groups.sql) migrations define the following data model.

| Tables | Relationships and invariants |
| --- | --- |
| `users`, `profiles`, `credentials` | A web or evaluation owner has one profile and can have multiple credential digests. Profile revisions protect checkout when delivery details or dietary preferences change. |
| `restaurants`, `dishes` | One restaurant has many dishes linked by `restaurant_id`. Source IDs are preserved. The restricted login cannot select restaurant descriptions. |
| `carts`, `cart_lines` | One cart per owner. Each line is keyed by owner and dish. Commerce enforces a single restaurant. The cart stores its revision, restrictions, preview JSON, unique preview UUID and expiry. An edit clears the preview. |
| `orders` | Many orders per owner. Each has a unique confirmation ID, an immutable JSON snapshot of items, prices and destination, placement time and optional cancellation time. Simulated milestones are derived from elapsed time. |
| `edit_receipts` | Owner and operation ID identify a stored edit request and result. Reusing an ID with different arguments fails. |
| `sessions`, `conversations` | Genie uses one session per owner with public conversation ID, private thread ID, version, reply IDs and a busy lease. The original conversation mapping supports the standalone checkpoint check. |
| `twiggy_graph` checkpoint tables | The LangGraph saver persists messages, tasks and pending decisions by private thread ID. The server resolves ownership before accessing state. |
| `group_links` | One active invite per host. A unique token digest is bound to a restaurant and expiry. Guests cannot approve checkout. |
| `issuance`, `model_usage` | Issuance counts requests by bucket and minute. Model request timestamps support shared minute and daily limits. Neither table stores raw prompts. |

Catalogue prices and profile budgets use integer paise. Tools expose whole rupees for the supplied catalogue. The owner and placement-time index supports recent order queries.

### Engineering trade-offs

| Choice | Benefit | Cost or limitation |
| --- | --- | --- |
| One Next.js deployment with a process-local MCP transport | Genie and remote clients share schemas and commerce checks without an extra network hop for every internal tool call. | Internal requests do not exercise the public bearer boundary. The standalone SDK check covers it. |
| PostgreSQL checkpoints and row locks | Approval survives reloads and competing cart writes serialize. | Database round trips affect latency. An interrupted worker can hold a session lease for up to 150 seconds. |
| City-centre coordinates and a time-based simulator | Reproducible delivery estimates and order stages without maps or dispatch infrastructure. | Street addresses do not change routing. Tracking is a simulation refreshed on request. |
| Model proposes intent, code validates and asks for consent | Tool execution and safety checks remain deterministic. | Unclear or unsupported requests may require another turn. The recorded evaluation includes failures. |

See [TRADEOFFS.md](TRADEOFFS.md) for the full decision log.

## 4. Catalogue, address and ETA rules

Use JSON as the canonical import. Preserve the two CSV files for comparison. Accept observed spice levels 0–5. Keep duplicate names as distinct IDs. Use the supplied `is_open` flag as the simulator's availability source. Display `open_hours` as provided, including overnight ranges. Recheck availability before every write and checkout.

For browser demos, use an address label with a selected synthetic delivery point in the chosen city. When a test profile supplies only a city, use the mean latitude and longitude of all 20 restaurant locations in that city. Label this estimate. Avoid external geocoding.

- Filter by city, availability, cuisine, minimum rating, permitted diet, allergens, spice, maximum spend and arrival time. Apply dish constraints together to the same matching dish. Sort ties by stable ID.
- Estimate travel as the ceiling of Haversine distance in kilometres divided by 20 km/h and multiplied by 60. For one restaurant preparing multiple dishes together, use the largest prep time plus travel.
- Default “spicy” to levels 4–5. Treat “under ₹300” as strictly below ₹300, “up to ₹300” as inclusive and “in 30 minutes” as at most 30 minutes. Sum actual quantities without invented fees.

**Worked example.** Bengaluru's sample point is (12.9680135, 77.587095). R085 is about 2.07 km away. D2114 is a ₹272 vegetarian dosa, spice 4, with no listed allergens. Its 12-minute prep plus 7-minute estimated travel gives 19 minutes. Any dish that meets every constraint is valid.

## 5. Tool contracts

Serve one Streamable HTTP endpoint at `/mcp`. Keep the official SDK's stateless compatibility for older initialization requests. Generate strict input and output schemas and validate results at the boundary. Return structured fields plus a concise text summary. Use HTTP 401 for invalid credentials and structured tool errors for business failures.

| Tool | Inputs | Key output |
| --- | --- | --- |
| `search_restaurants` | Optional query, cuisine, veg, price, rating, spice, dietary and ETA filters | Matching restaurant IDs, compatible dish IDs, ratings, prices and ETAs |
| `get_menu` | `restaurant_id`, optional filters | Availability, dish IDs, names, restrictions, prices and prep times |
| `add_to_cart` | `dish_id`, quantity default 1, optional operation, previous dish and expected revision | Authoritative cart lines, total and new revision |
| `view_cart` | Empty object | Current cart, quantities, restaurant, ETA, total and revision |
| `preview_order` | Empty object for normal preview, optional prior review ID and acknowledged total | Snapshot, expiry, total, confirmation ID and required next action |
| `place_order` | Required `confirmation_id` | One order ID, status, total and ETA |
| `track_order` | `order_id` | Owned order, current status, timeline and remaining ETA |
| `cancel_order` | `order_id` | Cancellation result or current non-cancellable state |

Use explicit add, set, remove and swap operations within `add_to_cart` so the tool list stays at eight. A swap must validate before replacing a line. Reject mixed restaurants and ask before replacing an existing selection. Never silently discard the cart.

### Request constraints across turns

The authenticated profile supplies the baseline on every call. The default budget is ₹500 when missing. Genie extracts additional exclusions, price ceilings, quantity and ETA constraints from the user's turn. Validate them, merge with existing restrictions and pass them as optional structured fields to the relevant tools. For explicit safety language that cannot be resolved confidently, ask one clarification and do not mutate the cart.

Attach the accepted restrictions to the active cart revision. Recheck them on edits, preview and placement even when a later call omits them. An assistant can narrow a profile or add an exclusion. It cannot clear a profile restriction through a tool argument. A new cart starts from the current profile. An external client must communicate any additional requirements that appear only in its own conversation.

## 6. Safety and confirmation

| Diet | Permitted dish data |
| --- | --- |
| veg | `veg` only |
| jain | `veg` and `jain_friendly=true` |
| eggetarian | `veg` or `egg` |
| nonveg | All three categories, subject to exclusions |

Combine profile and request exclusions. Normalize known aliases such as peanuts and peanut. Unknown allergens or incomplete safety data require clarification or refusal. An empty catalogue allergen list means no listed allergens, never a real-world guarantee. Do not infer compatibility from dish names. Keep raw descriptions outside prompts, tool output and control logic.

1. Recompute totals and constraints on edits, preview and placement. Block a profile or explicit budget breach and show the projected total. Ask for a lower-cost change or an explicit profile update. Never let the model raise a limit. Flag an amount over ₹2,000 independently even when the budget blocks it.
2. A normal preview issues a single-use confirmation valid for five minutes. Genie renders the exact items, quantities, restaurant, destination, total, ETA and expiration. Only a separate explicit affirmative reply against that pending preview permits placement.
3. Above ₹2,000, the first preview is review-only. After a separate amount acknowledgement, call `preview_order` with the review ID and exact total. Rotate the ID, show the final preview and wait for a second yes. A review-only ID can never place an order. Exactly ₹2,000 uses normal confirmation.

## 7. Placement and failure recovery

Lock the cart, relevant profile and confirmation within one transaction. Verify owner, stage, expiry, revisions, prices, availability and active constraints using current data. Any mismatch rejects placement. A changed cart, address, budget or profile requires a new preview. Consume the confirmation, save one immutable order and clear the cart atomically. Uniqueness on the original preview prevents duplicates under concurrent calls.

On replay return an already-consumed error, including the existing order reference only for its owner. After a lost response, reconcile before any retry. Never retry a write blindly. On a failed swap preserve the old cart. Map empty results, stale versions, unknown IDs, invalid quantities, closed restaurants, unavailable services and expired confirmations to actionable responses. Fail closed on database or validation errors.

Genie requires an authenticated reply bound to the current interrupt and preview. An external host controls its own conversation. Commerce enforces the confirmation sequence and binding for every client. A bearer token alone cannot prove the external host displayed a preview or received human consent.

## 8. Genie workflow and conditional edges

Compile a TypeScript `StateGraph` from `@langchain/langgraph` with a durable checkpointer. Use `addConditionalEdges` after assessment, tool results, feedback and final validation. Each routing decision selects exactly one branch. Only the server can select a write or approval branch. The model cannot supply a decision, resume token or route directly to placement.

```mermaid
flowchart TD
    Start([New message]) --> Assess[Resolve intent against saved context]
    Assess -->|Missing, ambiguous or uncertain| Ask[Prepare one question]
    Assess -->|Clear and permitted| Tools[Read MCP data or apply requested cart edit]
    Assess -->|Unsafe or impossible| Stop[Explain or offer safe alternative]
    Tools -->|Only customer can resolve| Ask
    Tools -->|Unsupported or unsafe| Stop
    Tools -->|Information only| Done([Return verified result])
    Tools -->|Checkout| Preview[Preview through MCP]
    Tools -->|Cancellation request| Cancel[Show exact order to cancel]
    Preview -->|Budget or safety block| Stop
    Preview -->|Amount review or final approval| Wait[Wait for human input]
    Cancel --> Wait
    Ask --> Wait
    Wait -->|Resume same thread| Decision{Validate feedback}
    Decision -->|Answer| Resolve[Merge answer into pending task]
    Resolve --> Assess
    Decision -->|Reject| Discard[Close decision and leave order unchanged]
    Decision -->|Modify| Edit[Invalidate prior consent and apply new instructions]
    Edit --> Assess
    Decision -->|Amount acknowledged| Preview
    Decision -->|Final approval| Check{Still valid?}
    Check -->|Yes| Write[Place or cancel via MCP]
    Check -->|Changed or expired| Refresh[Discard consent and refresh affected facts]
    Refresh --> Assess
    Write --> Done
```

The wait represents a paused graph. A customer can leave and return later. Each answer continues the saved task, rechecking only affected facts. An interruption never holds a web request open. A safety failure always takes precedence over an approval.

## 9. When to involve the customer

| Condition | Decision and example |
| --- | --- |
| Ambiguous intent | Use the current cart and conversation first. “Make it two” with one selected dish sets its quantity. With no clear target, ask “Which dish should I make two?” |
| Missing required information | Ask only for the next required field that cannot be obtained safely. For example, ask the user to select a delivery point before checkout if the web profile lacks one. Browsing may continue without it. Keep the documented city fallback for evaluation profiles. |
| Low confidence | Check the interpretation and draft response against tool data. If two plausible readings change the item, spend or action, show the relevant choices. If a factual claim is unsupported, refresh the source once or omit it. Ask only when the customer can resolve the uncertainty. |
| Critical decision | Present the exact order preview or proposed cancellation. Allow approve, reject or modify. Totals above ₹2,000 require a separate amount acknowledgement before the final approval. |
| Clear, safe task | Search, show menus, track an order and perform requested reversible cart edits autonomously. A request for a recommendation permits ranking compatible options without asking the customer to choose every filter. |
| Hard restriction or service error | Block unsafe actions. Explain the issue or offer safe alternatives. Never ask a customer to certify missing allergen facts, override a restriction, or solve an internal error. |

Ask one question at a time. A model's confidence score alone never triggers a prompt. Avoid repeated questions by retaining resolved answers. After an invalid reply, explain the remaining choice and allow the customer to stop.

## 10. Durable state and reloading

Use `PostgresSaver` from `@langchain/langgraph-checkpoint-postgres` in the private `twiggy_graph` schema. The migration runs `checkpointer.setup()` under owner privileges. The Phase 1 fixture verified both runtime pools through the hosted transaction pooler. Compile the Genie graph with the same saver and reuse the pool across requests.

| Where | State kept there |
| --- | --- |
| Server conversation record | One owner-scoped conversation maps to one opaque `thread_id`. Resolve it from the signed-in identity and conversation on every read, stream and resume. |
| Checkpoint | Minimal sanitized conversation summary, current request, resolved fields, selected dish or order IDs, quantities, constraints, unresolved fields, evidence for uncertainty, cart/profile revisions, stage, safe preview reference and remaining model-call allowance. LangGraph persists execution progress and pending tasks. |
| Commerce and identity records | Authoritative cart, profile, destination, availability, prices, order status, protected confirmation credentials and expiry. Fetch fresh facts for consequential actions. |

Keep credentials, raw address details, untrusted descriptions and unfiltered model or tool payloads out of checkpoints and streams. Use a restricted server-side reference to recover the confirmation ID. Expire completed demo threads under a documented cleanup policy. Never prune an open decision as part of normal cleanup. Checkpoint persistence cannot extend the five-minute approval window.

## 11. Pause and resume protocol

1. **Prepare.** A separate node saves a bounded, JSON-safe decision payload containing the reason, question, choices or sanitized preview, allowed actions and relevant revision. All model and MCP work occurs outside the wait node.
2. **Pause.** The wait node calls `interrupt(payload)` exactly once. Surface the pending `__interrupt__` ID and a filtered payload as a chat event after persistence succeeds. Save the pending decision, show the question or approval controls and close the stream. No polling of Gemini occurs while waiting.
3. **Reconnect.** On reload, authenticate the owner and read the latest checkpoint using `graph.getState(config)`. Recover the current prompt from the pending interrupt, including after a lost stream event. Only one prompt may be active. Never submit an answer during recovery.
4. **Validate.** The chat route accepts the conversation, pending interrupt ID, decision version, unique reply ID and typed feedback. Validate the payload with Zod. Authenticate the owner, check the current stage and atomically claim the matching decision in Postgres. Serialize replies per thread. Reject stale or cross-user replies before invoking LangGraph.
5. **Resume.** Supply `new Command({ resume: feedback })` with the same `configurable.thread_id` to the graph stream. This is the TypeScript equivalent of `Command(resume=...)`. The feedback becomes the return value of `interrupt()`. Only the interrupted node restarts from its first line. Completed steps remain checkpointed. Use ordinary graph input for a new turn when no interrupt is pending.

### Chat feedback contract

| Direction | Accepted fields and behavior |
| --- | --- |
| Server to browser | A `needs_input` event with the conversation ID, interrupt ID, decision version, reason, question, valid actions, optional choices and safe review details. Include expiry for a preview. |
| Browser to server | The same decision identifiers, a unique reply ID, and one of `answer`, `approve`, `reject` or `modify`. An answer can provide text or a listed choice. A modification includes the requested change. |
| Server to graph | Supply only validated feedback. Resolve thread, current cart, order, amount and confirmation from trusted server records. Authenticate the returning owner and bind a fresh MCP handler for that request. |

Disable a submitted decision while it is being processed. Restore the current decision on reconnect. Treat an unrelated message during approval as a non-approval. A question about the preview must never place an order.

## 12. Feedback, consent and replay

| Human input | Permitted continuation |
| --- | --- |
| Answer or select | Fill only the unresolved fields. Revalidate the affected interpretation or generated response and continue the saved task. A clarification is never consent. |
| Approve | Accept an unambiguous affirmative or the matching button for the visible decision. Amount acknowledgement obtains a new final preview and a second interrupt. Only a valid final approval can reach placement or cancellation. |
| Reject | Close the decision, revoke any pending Genie confirmation and stop. Preserve the cart. Rejecting checkout never cancels an existing order. |
| Modify | Treat “yes, but make it two” as an edit. Revoke the old approval, reapply constraints, perform the validated edit and show a fresh preview. Any required amount review repeats. |
| Stale or expired approval | Discard the approval and show the refreshed terms for a new decision. Recheck cancellation eligibility. Never transfer a yes to a revised order. |

The wait node has no side effects. Store one accepted reply per interrupt and deduplicate retries by reply ID. For Genie, bind each preview to its decision record. Rejection or modification closes that record immediately, which invalidates its confirmation even if the next edit fails. Commerce checks this binding before accepting a Genie-issued approval. Direct MCP previews retain the public confirmation contract.

Persist a stable operation ID before a replayable write and pass it as optional MCP request metadata. Store the outcome atomically with the mutation. Reuse of an ID for a different payload is a conflict. If a worker crashes, reconcile the checkpoint, reply receipt and commerce result before retrying. Never regenerate an operation ID on retry. Commerce still enforces single-use confirmations independently.

## 13. Chat and order lifecycle

Interpret synthetic user text through bounded Gemini function calls. Validate proposed actions against the conversation and tool schema. Keep credential, payment, address and approval authority outside the model. Render order summaries from trusted tool results. Stream progress, safe tool summaries and grounded replies. Refresh the live cart from the returned revision.

For a swap to something less spicy, keep the same exclusions and require a strictly lower spice level. If there is no safe option, explain the constraint and offer a safe alternative without changing the cart. Stop on quota errors, malformed output or exhausted steps before any unapproved action.

Persist the placement timestamp and derive simulated stages from database time. Start at PLACED and advance to ACCEPTED after 15 seconds, PREPARING after 30, OUT_FOR_DELIVERY after 60 and DELIVERED after 90. Show the demo clock separately from the delivery estimate. Allow cancellation only while PLACED or ACCEPTED. Resolve races using database time. CANCELLED and DELIVERED are terminal.

Tracking refreshes on request and when the drawer reopens. Preference learning and server-pushed status updates remain unimplemented.
