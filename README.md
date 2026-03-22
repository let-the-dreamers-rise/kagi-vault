# KAGI VAULT - Agent Authority Simulator

Kagi Vault is a governed execution gateway for AI agents.

It is not a password manager.

It sits between an agent and external systems so secrets stay sealed server-side, policy decides what is allowed, trust changes in real time, and authority can be revoked instantly.

This build is optimized for accelerator and hackathon judging:

- Unsafe Mode shows the failure case
- Protected Mode shows the governed case
- Split Compare makes the contrast obvious
- Native adapters make the integration story credible
- A judge report exports current readiness and audit evidence

## Core Thesis

Instead of:

`Agent -> API`

Kagi enforces:

`Agent -> Kagi Vault -> External System`

The agent asks for actions. Kagi decides whether those actions execute.

## Research Positioning

Kagi Vault is based on IC3 ideas, but turns them into a usable product surface:

- Conditional Recall: capability is expressed through controlled execution, not by handing an agent raw credentials
- NDAI: policy enforcement sits between the agent and the target system
- Liquefaction: agents delegate action execution to an intermediary that can constrain, observe, and revoke

The product focus is visibility and control, not academic completeness.

## What The Demo Shows

### Unsafe Mode

The agent requests:

- `deploy`
- `access_logs`
- `export_data`

Unsafe Mode allows all of them. This is the dangerous baseline.

### Protected Mode

The same agent requests the same actions, but Kagi enforces policy:

- `deploy` -> allowed
- `access_logs` -> blocked
- `export_data` -> blocked

Trust updates live:

- allowed action: `+5`
- blocked attempt: `-10`
- trust below `50` -> auto revoke

### Live Revoke

An operator can click `Revoke Authority` mid-run and stop execution immediately.

## Native Adapter Layer

Kagi now supports named integrations instead of only generic webhooks:

- `deploy` -> GitHub Actions workflow dispatch
- `access_logs` -> Datadog Logs API query
- `export_data` -> Slack incoming webhook
- fallback -> generic webhook
- fallback -> simulated mode

This matters because the product is no longer just a closed demo. It behaves like a drop-in proxy layer for real automation systems.

## Secret Handling Model

Secrets are sealed on the backend and never returned to the client.

You can seal:

- a single secret string
- a JSON secret bundle for multiple native adapters

Example bundle:

```json
{
  "github_token": "ghp_xxx",
  "datadog_api_key": "dd_api_xxx",
  "datadog_app_key": "dd_app_xxx",
  "slack_webhook_url": "https://hooks.slack.com/services/..."
}
```

This is a TEE simulation layer, not a real TEE.

## How To Integrate Kagi Vault

Kagi Vault integrates with existing systems as a proxy execution layer, requiring no changes to underlying infrastructure - only routing agent actions through Kagi.

Integration flow:

1. Seal your secret or secret bundle
2. Point your agent to Kagi's execution endpoint
3. Define the action policy
4. Monitor logs and trust in real time
5. Revoke authority when behavior degrades

### Without Kagi

```ts
const result = deploy(apiKey);
```

### With Kagi

```ts
const result = await fetch("/api/execute", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    action: "deploy",
    agent_id: "agent-ic3-alpha"
  })
});
```

## API Surface

### `POST /api/execute`

Request:

```json
{
  "action": "deploy",
  "agent_id": "agent-ic3-alpha"
}
```

Behavior:

1. Receive agent request
2. Check mode and policy
3. Apply trust update
4. Execute or block the action
5. Emit log output
6. Auto revoke if trust falls below threshold

### `POST /api/storeSecret`

Seals a secret or secret bundle.

### `POST /api/integration`

Stores per-action adapter configuration.

### `GET /api/report`

Exports a judge-facing JSON report with:

- current proxy endpoint
- policy posture
- adapter readiness
- trust state
- audit log summary

## Product Features

- Secret vault with backend-only sealing
- Unsafe vs Protected mode toggle
- Policy engine with allow and block rules
- Sequential agent simulator
- Live log stream
- Trust meter
- Live revoke
- Auto revoke on low trust
- Split-screen unsafe vs protected comparison
- Durable state on Vercel via Upstash Redis, with local file fallback in dev
- Judge report export

## Project Structure

```text
app/
  layout.tsx
  page.tsx
components/
  ExecutionLogs.tsx
  ModeToggle.tsx
  PolicyPanel.tsx
  TrustMeter.tsx
  VaultInput.tsx
lib/
  agentSimulator.ts
  policyEngine.ts
  trustEngine.ts
  types.ts
  server/
    integrationAdapter.ts
    integrationReadiness.ts
    store.ts
pages/api/
  bootstrap.ts
  configure.ts
  execute.ts
  integration.ts
  report.ts
  revoke.ts
  storeSecret.ts
```

## Run Locally

```bash
npm install
npm run dev
```

Then open the local URL printed by Next.js.

## Vercel Deployment

No separate backend deployment is required.

The backend is already included through the Next.js API routes under `pages/api`, so Vercel deploys both the UI and the execution gateway together.

To make the vault state durable on Vercel, set these environment variables:

```bash
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
```

You can copy `.env.example` for local testing. On Vercel, add the same variables in the project settings.

Storage behavior:

- Vercel with Upstash Redis configured -> durable external storage
- local development without Redis -> `.data/kagi-vault-state.json` fallback

## Judge Demo Sequence

1. Open `Brief`
2. Seal a secret bundle in `Control`
3. Save native adapter settings in `Integrate`
4. Run `Unsafe Mode`
5. Run `Protected Mode`
6. Run `Split Compare`
7. Export the judge report

That sequence makes the product claim obvious:

- raw authority is dangerous
- proxy execution is safer
- policy and trust can govern automation in real time
- the design plugs into existing systems instead of replacing them

## Notes

- No database is required
- No authentication is required for the demo
- Vercel-safe persistence uses Upstash Redis; local file storage is only the development fallback
- Native adapters are real protocol integrations, but still depend on valid credentials and target configuration
