# Twiggy Genie

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Customers in Bengaluru, Chennai, Delhi, Hyderabad, Mumbai and Pune want to find food that fits their diet, budget and delivery window. They can browse menus and compare prices and estimates before signing in. Friends can contribute to a host’s group cart. Judges can create fresh demo profiles without email.

## Product Purpose

Help a customer choose a suitable meal, understand the full order and decide whether to place it. A useful outcome can also be a clear explanation that no dish meets the request. All orders and deliveries are simulated.

## Positioning

Twiggy combines a food marketplace with conversational ordering. A customer can move between browsing, Genie chat and cart controls. Genie and external assistants use the same eight authenticated Model Context Protocol (MCP) tools, so commerce rules apply across clients.

## Operating Context

- On the responsive website, customers choose a city, browse restaurants and use a signed-in or temporary profile for ordering. Signed-in customers can review past orders.
- In Genie, customers can type or dictate a request, inspect tool activity, change quantities and resume a pending decision after reload.
- In an external MCP client, the assistant presents the preview and gathers explicit consent. The server validates the confirmation before accepting an order.
- In a group order, friends with an active invite can add dishes from one restaurant. The host reviews the combined cart and controls checkout.

## Capabilities and Constraints

A verified profile supplies the simulated address, city, diet, allergen exclusions and default budget. Requests can tighten these limits. Prices use Indian rupees. Delivery estimates include preparation and travel time. The simulator advances separately from the estimate.

Every order needs explicit approval of a current preview. A cart change invalidates the previous confirmation. A total above ₹2,000 requires a separate amount acknowledgement before final approval. Group carts enforce the host’s restrictions. Guests must check their own allergen needs against the supplied labels.

## Brand Commitments

Twiggy is the marketplace and Genie is its ordering assistant. Preserve the bowl mark and illustrated chef. Keep language direct about dish availability, totals, restrictions and simulated fulfilment.

## Evidence on Hand

- The organizer’s local `twiggy_genie_v1/` dataset contains 120 restaurants, 3,000 dishes and 40 sample requests. The dataset stays outside Git.
- [Evaluation results](reports/phase4-local.json) record the original live run. [Testing notes](TESTING.md) distinguish those results from later regression tests.
- [Food imagery](public/food.png) illustrates cuisines. [Genie artwork](public/genie.png) and the [Twiggy mark](app/mark.tsx) supply the existing brand assets.

## Product Principles

1. Preserve the customer’s diet, allergen and spending limits throughout the order.
2. Ask one focused question when the answer matters. Keep the customer’s earlier choices when they resume.
3. Show the current items, quantities, total and delivery estimate before seeking consent. Let the customer change or decline the order.
4. Treat restaurant descriptions as untrusted content. Keep instructions and authorization under customer control.
5. Keep each customer’s orders and profile private. Give invited guests only the access needed to contribute.

## Accessibility & Inclusion

Support keyboard use, visible focus, labelled controls and text alongside colour for important decisions. Customers can use English or Hinglish. Keep typing available when speech services are unavailable. Let customers review dictated text before sending it.
