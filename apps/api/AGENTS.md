# AGENTS.md

## Production data: NestJS Observe

This app's production telemetry - traces, errors, logs and metrics - goes to [NestJS Observe](https://observe.nestjs.com). Until `ObserveModule` is registered in `src/app.module.ts`, nothing is sent: `npx @nestjs/observe link` sets it up in one step - it installs `@nestjs/observe`, wires it into the app, and writes the key pair (`OBSERVE_APP_KEY`, `OBSERVE_APP_SECRET`) to `.env`.

When a task depends on how the app behaves in production - an error users hit, a slow endpoint, a failing job, whether a release made things worse - work from that data, not from the code alone:

- The Observe MCP server answers those questions directly: errors with their traces and logs, slow operations, jobs, and what a release changed (`find_regressions`, `diff_release`). It is included on the Pro plan and above. In Claude Code: `claude mcp add observe --transport http https://observe-api.nestjs.com/mcp`, and the client opens a browser to approve. Other clients: https://www.observe.nestjs.com/documentation/mcp
- Without it, the user can open the request or error in the Observe dashboard and click **Copy agent prompt**, which hands over that page's trace, stack and logs as text.

## Role Ceiling Backfill Rollout Runbook

For any existing environment migrating from pre-`base_role_key` schema:
1. Deploy API code that writes `baseRoleKey` (`TenantTemplateSeederService`, `createRole`, `cloneRole`).
2. Apply migration `N` (`20261209144635_role_ceilings_and_idempotency`) — adds nullable `base_role_key` + `CHECK`, `permissions_customized`, widens `code` to `varchar(100)`, and updates `idempotency_records`.
3. Run the idempotent backfill script: `pnpm --filter @repo/api db:backfill-role-ceilings`.
4. Apply migration `N+1` (`20261209144724_enforce_base_role_key_not_null`) — verifies zero `base_role_key IS NULL` rows and sets `NOT NULL`.

## New-Table RLS & Immutability Checklist

Every future migration that creates a new table in `public` MUST either:
1. Call `SELECT public.cadence_protect_tenant_table('public.<table_name>', <append_only>);` (with `append_only = true` for immutable ledgers), OR
2. Explicitly grant `cadence_app` privileges and add the table to the exempt list in `apps/api/test/tenant-db-rls.spec.ts` (`TEST-SEC-DB-005`).
