# Moonshot Lab: workflows

## From discovery to decision

1. **Discover.** The daily Grok routine stores projects, sources, observations and scores. A scored project has the status PENDING_REVIEW.
2. **Approval 1.** Under **Moonshot Lab → Discovery** you choose **Approve for research**. This creates a research order with the status PENDING.
3. **Start.** If a webhook is configured, the server calls Grok. In any case the scheduled research routine finds the order with `list_pending_research_approvals`.
4. **Research.** Grok calls `start_moonshot_research`, saves findings, score and report, and creates a proposal only if the research supports one.
5. **Approval 2.** Under **Proposals** you approve, reject, or ask for further research. The app shows amount, chain and contract before you confirm.
6. **End.** An approved proposal stays stored with `executionStatus: DISABLED`. Nothing is bought.

## Project status

| Status         | Meaning                              | Next                                 |
| -------------- | ------------------------------------ | ------------------------------------ |
| DISCOVERED     | Stored, no score                     | PENDING_REVIEW after the first score |
| PENDING_REVIEW | Waiting for you                      | RESEARCH, WATCHLIST or REJECTED      |
| RESEARCH       | Approved; waiting or running         | Depends on the outcome               |
| HIGH_PRIORITY  | Outcome PROPOSE_INVESTMENT           | Decide on the proposal               |
| WATCHLIST      | Outcome WATCH, or added by you       | RESEARCH, PENDING_REVIEW or REJECTED |
| RISK_ALERT     | Outcome RISK_ALERT                   | RESEARCH or REJECTED                 |
| REJECTED       | Rejected with a reason; stays stored | Only you can bring it back           |
| ARCHIVED       | Reserved; no function sets it yet    | Only you can bring it back           |

A project can be on the watchlist in every status except REJECTED and ARCHIVED. Research with the outcome UNSUITABLE returns to PENDING_REVIEW.

## Run status

`PENDING → RUNNING → COMPLETED | PARTIAL | FAILED`. A finished run never changes.

- **Discovery is PARTIAL** when a source failed or an error was reported. Sources that Grok has no access to do not count.
- **A first research is PARTIAL** when one of the 10 required categories has no finding, a source failed or an error was reported.
- **A failed research** with `retryable: true` is queued again, up to 3 attempts. The new attempt is found by the scheduled routine; the webhook is sent only for your own approvals and questions.
- **A run without a write for 3 hours** ends as FAILED on the next start or list call. The app shows it as "No activity for 3 hours" before that.

## Proposal status

`PENDING_APPROVAL → APPROVED | REJECTED | EXPIRED | SUPERSEDED | RESEARCH_REQUESTED`

- A proposal is valid for 7 days unless Grok sets 1 to 30 days.
- A newer version replaces a pending one (SUPERSEDED).
- An approval fails if the proposal expired, was replaced or decided, or if version or content hash differ.
- If two people decide at the same time, the first decision counts and the second gets an error.

## Liquidity check

| Result  | Condition                                                                 |
| ------- | ------------------------------------------------------------------------- |
| FAIL    | No liquidity, or the budget is more than 5% of it                         |
| UNKNOWN | No figure stored, or it is older than 48 hours                            |
| WARN    | Volume unknown, budget above 1% of liquidity, or volume below 10 × budget |
| PASS    | Everything else                                                           |

## Watching projects

The daily routine also checks projects on the watchlist. For a separate routine, start the role `monitoring` with `start_moonshot_agent_run`, save sources, observations and scores with its `agt_` id, and end it with `complete_moonshot_agent_run`.

## Set up

Do these steps once, in this order. They change production.

1. Set the webhook secrets. Without a webhook enter `none` for both:

   ```bash
   firebase functions:secrets:set GROK_RESEARCH_WEBHOOK_URL --project cryptointelligenceplatform
   firebase functions:secrets:set GROK_RESEARCH_WEBHOOK_KEY --project cryptointelligenceplatform
   ```

2. Deploy rules and functions:

   ```bash
   firebase deploy --only firestore:rules --project cryptointelligenceplatform
   firebase deploy --only functions:mcp,functions:approveMoonshotProject,functions:requestMoonshotResearch,functions:rejectMoonshotProject,functions:setMoonshotWatchlist,functions:decideMoonshotProposal --project cryptointelligenceplatform
   ```

3. Give your account the role: in the Firebase console open **Firestore → users → your user id** and set `role` to `admin`. If the document does not exist, sign in to the app first; if it is still missing, create it with the fields of the `users` rule in `firestore.rules`.
4. Deploy the app with `pnpm deploy`.
5. Set up the routines: [moonshot-discovery-routine.md](../grok/moonshot-discovery-routine.md) and [moonshot-research-agent.md](../grok/moonshot-research-agent.md).

After you change a webhook secret, deploy `approveMoonshotProject` and `requestMoonshotResearch` again.

## First test of the whole workflow

1. In Grok ask: "Call list_moonshot_agents and show the result." You should see eight agents.
2. Run the discovery routine once with **Test**.
3. In the app open **Moonshot Lab → Discovery**. You should see the run and its projects.
4. Approve one project. Under **Research** it waits for Grok, or is running shortly after if the webhook works.
5. Run the research routine with **Test**. Then open the result under **Research**.
6. If there is a proposal, decide on it. Under **Activity** you see every step.

Not every research produces a proposal. That is intended.

## Tests

| Command               | Checks                                                         |
| --------------------- | -------------------------------------------------------------- |
| `pnpm test:functions` | Rules, all tools through the MCP protocol, error cases         |
| `pnpm test:emulator`  | Real Firestore: transactions, token check, security rules      |
| `pnpm test`           | Filters, states and rendering in the app                       |
| `pnpm test:e2e`       | The workflow in the browser, with data from the real MCP tools |
