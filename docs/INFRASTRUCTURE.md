# Infrastructure

How this repository is hosted, how the four external systems fit together, and which settings are public versus secret.

The running application is a Next.js 16 app. Production traffic is served by a Cloudflare Worker. PostgreSQL lives on Supabase. Microsoft Entra ID (Azure AD) is the enterprise sign-in provider. GitHub stores the source and runs the deploy workflows.

Azure App Service is still wired up. A push to `main` builds the Node app and deploys it to the Web App `revenuecostmvp`. That path is separate from the Worker. The Worker deploy does not run on push.

```mermaid
flowchart LR
  Dev[Developer] --> GitHub[GitHub<br/>pulinzhang/revenue-cost-intelligence-mvp]
  GitHub -->|workflow_dispatch| Worker[Cloudflare Worker<br/>revenue-cost-intelligence-mvp]
  GitHub -->|push to main| AppService[Azure App Service<br/>revenuecostmvp]
  Browser[Browser] --> Worker
  Browser --> Entra[Microsoft Entra ID]
  Entra --> Worker
  Worker --> Hyperdrive[Cloudflare Hyperdrive]
  Hyperdrive --> Supabase[(Supabase PostgreSQL)]
  AppService --> Supabase
```

## What each system owns

| System | Role in this project | What it does not do |
| --- | --- | --- |
| GitHub | Source of truth on `main`. Two Actions workflows. | Does not store the database password, the auth secret, or the Entra client secret |
| Cloudflare Workers | Production Next.js runtime, static assets, and the Hyperdrive connection to Postgres | Does not store business data. Sessions are JWTs in the browser cookie |
| Supabase | Hosted PostgreSQL: users, transactions, and manual entries | The app does not use Supabase Auth, Storage, or the Supabase client SDK |
| Microsoft Entra ID | OAuth 2.0 / OpenID Connect sign-in for Azure accounts | Does not host the app. The App Service workflow is a different Azure product |

## GitHub

Remote:

```text
git@github.com:pulinzhang/revenue-cost-intelligence-mvp.git
```

The working branch is `main`.

Secrets and local machine files stay out of git. `.gitignore` ignores `.env*`, `.open-next`, `.wrangler`, and `.dev.vars`. Connection strings and the Entra client secret belong in those ignored files, or in GitHub Actions secrets and Cloudflare Worker secrets.

### Workflows

| Workflow | File | Trigger | Result |
| --- | --- | --- | --- |
| Deploy to Cloudflare Workers | `.github/workflows/cloudflare.yml` | Manual (`workflow_dispatch`) only | Node 22, `npm ci`, then `npm run deploy` |
| Build and deploy to Azure Web App | `.github/workflows/main_revenuecostmvp.yml` | Every push to `main`, and manual | `npm install`, `npm run build`, deploy package to Web App `revenuecostmvp`, slot `Production` |

Cloudflare Actions needs these repository secrets:

| Secret | Use |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Wrangler authentication |
| `CLOUDFLARE_ACCOUNT_ID` | Account that owns the Worker |

The Azure Web App workflow uses OIDC (`azure/login@v2`) with these repository secrets: `AZUREAPPSERVICE_CLIENTID_…`, `AZUREAPPSERVICE_TENANTID_…`, and `AZUREAPPSERVICE_SUBSCRIPTIONID_…`. Those identify the deployment service principal. They are not the Entra application used for user sign-in.

## Cloudflare

The Worker name is `revenue-cost-intelligence-mvp`. Configuration is `wrangler.jsonc`.

Public URL configured for NextAuth:

```text
https://revenue-cost-intelligence-mvp.zhangpulin2011.workers.dev
```

`npm run deploy` builds with OpenNext (`@opennextjs/cloudflare`) and uploads with Wrangler. The build output is `.open-next/worker.js` plus `.open-next/assets`. Those directories are generated and are not committed. `open-next.config.ts` uses the default OpenNext Cloudflare config.

Wrangler settings that matter:

| Setting | Value | Why |
| --- | --- | --- |
| `main` | `.open-next/worker.js` | Worker entry produced by the OpenNext build |
| `compatibility_flags` | `nodejs_compat`, `global_fetch_strictly_public` | Node APIs used by Next.js and `pg` |
| `assets.binding` | `ASSETS` | Static files from the Next.js build |
| `services` | `WORKER_SELF_REFERENCE` | OpenNext calls back into the same Worker |
| `hyperdrive` | binding `HYPERDRIVE` | Production Postgres connection. The config id is in `wrangler.jsonc` |
| `hyperdrive.localConnectionString` | `postgresql://postgres:postgres@127.0.0.1:5432/postgres` | Lets Wrangler start locally. It is not the Supabase database |

### Worker variables and secrets

Non-secret values can live in `wrangler.jsonc` under `vars`. The current file sets:

| Variable | Purpose |
| --- | --- |
| `AUTH_TRUST_HOST` | `true`, so NextAuth accepts the Worker host |
| `NEXTAUTH_URL` | Public origin of the Worker. Entra redirect URIs must use this origin |
| `NEXT_PUBLIC_APP_NAME` | Application title |
| `AZURE_AD_CLIENT_ID` | Public Entra application id |
| `AZURE_AD_TENANT_ID` | Entra tenant id used in the authorize and token URLs |

These must stay out of git and be set as Worker secrets (or only in a local `.env` / `.dev.vars`):

| Secret | Purpose |
| --- | --- |
| `AUTH_SECRET` or `NEXTAUTH_SECRET` | Signs the NextAuth JWT session cookie |
| `AZURE_AD_CLIENT_SECRET` | Confidential client secret. Sent only on the token request to Entra |
| `DATABASE_URL` | Used by local Node (`next dev`, and the Azure Web App path). The Worker does not read it when Hyperdrive is present |

`src/lib/env.ts` reads process env on each access. On a Worker, OpenNext copies bindings onto `process.env` at the start of the request, after modules have loaded. Eager reads at import time would see empty values.

### How the Worker reaches Postgres

`src/lib/db.ts` branches on the runtime:

- On Cloudflare (`navigator.userAgent === "Cloudflare-Workers"`), each query opens a short-lived `pg` client with `env.HYPERDRIVE.connectionString` and closes it. A Worker cannot keep a socket across requests. Hyperdrive holds the pool and the upstream credentials.
- Anywhere else, the process builds one `pg` Pool from `DATABASE_URL`.

Hyperdrive's upstream string is configured in the Cloudflare dashboard and should be the Supabase pooler URI (port `6543`, SSL required). The id in `wrangler.jsonc` only selects that Hyperdrive config.

## Supabase

Supabase is the PostgreSQL host. The application talks to it with the `pg` driver and SQL in `src/lib/queries`. Schema is applied from `sql/schema.sql`. Sample rows are in `sql/seed.sample-data.sql`.

Tables:

| Table | Contents |
| --- | --- |
| `users` | Local and Azure accounts. `provider` is `local` or `azure`. `password_hash` is null for Azure users. `role` is `user` or `admin` |
| `transactions` | Revenue and cost facts used by the dashboard (`date`, `shop_id`, `region`, `product`, `revenue`, `fixed_cost`, `variable_cost`) |
| `manual_entries` | Rows entered in the app, owned by `users.id` |

### Two connection modes

| Mode | Typical host | Port | User | Used for |
| --- | --- | --- | --- | --- |
| Pooler (transaction or session) | `<region>.pooler.supabase.com` | `6543` | `postgres.<project-ref>` | Application runtime and Hyperdrive. Add `sslmode=require`. Transaction mode also uses `pgbouncer=true` |
| Direct | `db.<project-ref>.supabase.co` | `5432` | `postgres` | Schema and seed scripts. `DIRECT_URL` in `env.example` |

`env.example` documents both strings. Copy it to `.env.local` for `next dev`. Do not commit the filled-in file.

A free Supabase project pauses after idle time. A paused project looks like a connection timeout. Restore it from the Supabase dashboard before debugging the URI. More connection notes are in `docs/supabase-connection-troubleshooting.md` and `docs/navicat-connection.md`.

## Microsoft Entra ID (Azure AD)

Entra ID is the identity provider for the "Sign in with Azure" button. NextAuth's `AzureADProvider` in `src/lib/auth.ts` is registered only when client id, client secret, and tenant id are all set.

The call sequence is in `docs/AZURE_AD_AUTH_SEQUENCE.md`. In short: the browser goes to `https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/authorize`, Entra returns an authorization code to `/api/auth/callback/azure-ad`, and the Worker exchanges that code with the client secret.

Redirect URI to register on the Entra app registration, Web platform:

```text
https://revenue-cost-intelligence-mvp.zhangpulin2011.workers.dev/api/auth/callback/azure-ad
```

Local development uses `http://localhost:3000/api/auth/callback/azure-ad`.

Requested scopes: `openid profile email User.Read`.

After a successful Azure login, `ensureAzureUser` inserts a `users` row on first sight of that email (`provider = 'azure'`, `role = 'user'`, no password). Later requests read `id` and `role` from that row into the JWT.

The Entra application is not the service principal in `main_revenuecostmvp.yml`. User sign-in uses `AZURE_AD_*`. The workflow uses `AZUREAPPSERVICE_*` only to publish the Node package.

### Azure App Service

The Web App name in the workflow is `revenuecostmvp`, slot `Production`. The workflow runs `npm run build` (`next build`) and deploys the repository tree. `package.json` starts that package with `node server.js`.

On that runtime there is no Hyperdrive binding, so `src/lib/db.ts` uses `DATABASE_URL`. The Web App application settings need the same auth and database variables as local Node: `DATABASE_URL`, `AUTH_SECRET`, `NEXTAUTH_URL`, and the three `AZURE_AD_*` values if Azure sign-in should work there. `NEXTAUTH_URL` on App Service must be that site's own origin, and that origin needs its own Entra redirect URI.

## Request path in production (Worker)

1. The browser opens the workers.dev host. Cloudflare runs the OpenNext Worker.
2. `src/middleware.ts` checks the NextAuth session cookie. Routes other than `/login`, `/api/auth`, and static assets redirect to `/login` when the visitor is signed out.
3. A dashboard or API request calls `query()`. On the Worker that opens Hyperdrive, which connects to the Supabase pooler.
4. Azure sign-in leaves the Worker, completes on `login.microsoftonline.com`, and returns to `/api/auth/callback/azure-ad`. The Worker then writes or loads the `users` row and sets the session cookie.

## Local development

```bash
cp env.example .env.local
# fill DATABASE_URL, AUTH_SECRET, and optionally AZURE_AD_*
npm install
psql "$DATABASE_URL" -f sql/schema.sql
npm run dev
```

`next dev` is the Node path. It uses `DATABASE_URL` from `.env.local`, not Hyperdrive. `npm run preview` builds the Worker locally if you need to exercise the Cloudflare runtime.

## Related files

| File | What it defines |
| --- | --- |
| `wrangler.jsonc` | Worker name, assets, Hyperdrive binding, public vars |
| `open-next.config.ts` | OpenNext Cloudflare build |
| `.github/workflows/cloudflare.yml` | Manual Worker deploy |
| `.github/workflows/main_revenuecostmvp.yml` | Azure Web App deploy on push to `main` |
| `src/lib/db.ts` | Hyperdrive versus `DATABASE_URL` |
| `src/lib/auth.ts` | Entra ID provider and user provisioning |
| `src/lib/env.ts` | Env reads that stay correct on Workers |
| `sql/schema.sql` | Supabase tables |
| `env.example` | Local variable template, with no real secrets |
| `docs/AZURE_AD_AUTH_SEQUENCE.md` | Entra authorization-code sequence |
