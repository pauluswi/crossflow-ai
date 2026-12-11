# CrossFlow AI Demo Guide

**Target run time:** 10–15 minutes  
**Data:** Synthetic only  
**Environment:** Local browser simulation; no real payment networks are contacted.

## Start and orient

1. Run `./demo.sh` from the project root. Use `./demo.sh --no-open` if you want to open the browser yourself.
2. Confirm the header says **LOCAL SIMULATION**.
3. Use the profile menu at the lower left to switch among maker, checker, compliance, and operations roles. The selector demonstrates workflow permissions; it is not authentication.
4. Start from **Payments** or **Operations queues**. The overview dashboard links to approval, screening, delay, reconciliation, and outbox queues.

## Main walkthrough: settle, reconcile, and return

### 1. Submit a payment as maker

1. Select **Payment maker** in the profile menu.
2. Open **Payments → New payment**.
3. Keep the `ID → EU` corridor and use a synthetic sender amount such as `125000000` IDR. This is above the minimum and below the demo checker threshold.
4. Enter synthetic debtor, creditor, account references, institutions, and purpose. Avoid the screening trigger words `watchlist` and account suffix `9999` for the clear-screening path.
5. Review the simulated quote and select **Submit payment**. The payment should become ready for routing when screening and approval controls are clear.

### 2. Select a route and settle as operations

1. Switch to **Payment operations**.
2. Open **FX & routing**, find the new payment, and select **Compare routes**.
3. Review the AI route recommendation. Change the objective among balanced, lowest cost, fastest settlement, and lowest FX impact. The advice ranks eligible routes only and does not select one.
4. Select an eligible route explicitly. Leave the reason blank for the policy pick; enter a reason if choosing an alternate route.
5. Choose **Accepted and settled** and dispatch. The payment detail view should show the simulator result, timeline, message reference, and a settlement journal reference.

### 3. Import a simulator statement and confirm a match

1. Open **Reconciliation** and select **Generate simulator statement**.
2. Review the exact currency/amount candidates and the AI suggestion confidence and evidence.
3. Confirm the payment’s match. The system records the selected journal, actor, and time. The suggestion itself does not alter reconciliation state.

### 4. Process a return and inspect the reversal

1. Open the settled payment detail page while still signed in as operations.
2. Select **Process return**, enter a reason of at least five characters, and confirm.
3. The payment becomes **Returned**. Open **Operations queues** to see the outbox event and **GET /api/ledger/journals** to inspect the appended reversal. The original settlement journal remains unchanged.
4. In the outbox table, optionally simulate successful delivery. This updates the local outbox record only; no broker is contacted.

## Optional scenarios

- **Ambiguous timeout:** create and route another synthetic payment, choose `timeout`, then use **Query simulator status** on its detail page. The instruction is never automatically resubmitted.
- **Screening review:** initiate a payment with `watchlist` in the creditor name or account suffix `9999`, switch to compliance, review the queue, and record a reasoned disposition.
- **Maker-checker:** use an amount above the corridor threshold, submit as maker, then switch to checker and approve or reject it. The creator cannot approve the same instruction.
- **AI audit and copilot:** open **AI insights** as operations or compliance to view model audit records. Ask the copilot about a visible payment ID and inspect its facts, inferences, runbook guidance, and citations.
- **Security and AI evaluations:** run `npm run security:check` and `npm run evaluate:ai` from the project root.

## Reset

As **Payment operations**, open **Payments** and select **Reset demo**. This restores the synthetic seed records and clears runtime journals, statements, outbox events, exceptions, AI assessments, and audit rows.

## Demo notes

- All identifiers, parties, quotes, screening outcomes, routes, network responses, and runbook content are synthetic.
- The in-memory state resets when the server restarts.
- The selected role header is not authentication; use only in a trusted local environment.
