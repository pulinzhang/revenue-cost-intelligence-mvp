# Azure configuration

Notes for signing in to Azure and keeping the two Azure setups for this project working. One setup lets users sign in with Microsoft. The other publishes an older Node deployment to Azure App Service. They are different applications.

The call-by-call sign-in sequence is in `docs/AZURE_AD_AUTH_SEQUENCE.md`. How the systems connect is in `docs/INFRASTRUCTURE.md`.

## Account

| Item | Value |
| --- | --- |
| Sign-in email | `zhangpulin2011@gmail.com` |
| Portals | [Azure portal](https://portal.azure.com) and [Microsoft Entra admin center](https://entra.microsoft.com) |

Sign in with that email before changing either setup below. If the portal shows the wrong directory, use the directory switcher and pick the tenant whose id is `94520b98-d7f2-4c97-8668-a182de4d1df5`.

## 1. Entra ID app used for sign-in

This is the app registration behind the "Sign in with Azure" button. NextAuth reads it in `src/lib/auth.ts` and registers the provider only when client id, client secret, and tenant id are all set.

| Item | Value |
| --- | --- |
| Application (client) ID | `3f697e5b-234f-4f76-8d23-4934cdc84ac0` |
| Directory (tenant) ID | `94520b98-d7f2-4c97-8668-a182de4d1df5` |
| Account type | Single tenant. The app calls `https://login.microsoftonline.com/94520b98-d7f2-4c97-8668-a182de4d1df5/...`, not `/common` |
| Platform | Web |
| Scopes requested by the app | `openid profile email User.Read` |

Find it later:

1. Open [Entra admin center](https://entra.microsoft.com).
2. Go to **Identity** → **Applications** → **App registrations**.
3. Open **All applications**.
4. Search the client id `3f697e5b-234f-4f76-8d23-4934cdc84ac0`.

The display name in the portal can change. The client id above is the stable identifier. Client id and tenant id are also written in `wrangler.jsonc` under `vars`.

### Redirect URIs

**App registration** → **Authentication** → **Platform configurations** → **Web**.

Add these exactly. A trailing slash or an `http` production URL will make Entra reject the callback.

| Environment | Redirect URI |
| --- | --- |
| Cloudflare Worker | `https://revenue-cost-intelligence-mvp.zhangpulin2011.workers.dev/api/auth/callback/azure-ad` |
| Local `next dev` | `http://localhost:3000/api/auth/callback/azure-ad` |
| Local Worker preview (`npm run preview`, port 8787) | `http://localhost:8787/api/auth/callback/azure-ad` |

Leave **Access tokens** and **ID tokens** (implicit grant) unchecked. This app uses the authorization-code flow. NextAuth exchanges the code on the server.

If the Worker hostname changes, update both this redirect URI and `NEXTAUTH_URL` in `wrangler.jsonc`. They must be the same origin.

### Client secret

**App registration** → **Certificates & secrets** → **Client secrets** → **New client secret**.

Copy the secret **Value** when Azure shows it. The portal will not show it again. The Secret ID is not the value the app needs.

Store the value only in these places:

| Place | Variable |
| --- | --- |
| Cloudflare Worker secret | `AZURE_AD_CLIENT_SECRET` |
| Local Node (`.env.local`) | `AZURE_AD_CLIENT_SECRET` |
| Local Worker preview (`.dev.vars`) | `AZURE_AD_CLIENT_SECRET` |

Set the Worker secret from the repo root:

```bash
npx wrangler secret put AZURE_AD_CLIENT_SECRET
```

Do not put the secret in `wrangler.jsonc`, `env.example`, or git. Secrets expire. When sign-in starts failing with an invalid client secret, create a new secret here and update the Worker secret and the local env files. Delete the old secret after the new one works.

### API permissions

**App registration** → **API permissions** → **Add a permission** → **Microsoft Graph** → **Delegated permissions**.

| Permission | Why the app asks for it |
| --- | --- |
| `openid` | OpenID Connect sign-in |
| `profile` | Name and basic profile |
| `email` | Email address stored in `users` |
| `User.Read` | Read the signed-in user. NextAuth calls `https://graph.microsoft.com/oidc/userinfo` |

`User.Read`, `openid`, `profile`, and `email` are delegated permissions. If the tenant blocks user consent, open **API permissions** and choose **Grant admin consent** for the tenant while signed in as `zhangpulin2011@gmail.com`.

### Token claim for email

The app provisions a user from the email claim. If Entra returns a profile with no email:

1. **App registration** → **Token configuration** → **Add optional claim**.
2. Token type **ID**.
3. Claim `email`.
4. Save.

The Microsoft account used to test sign-in must belong to this tenant, or be a guest in it.

### Where the public values are set in this repo

`wrangler.jsonc`:

```jsonc
"AZURE_AD_CLIENT_ID": "3f697e5b-234f-4f76-8d23-4934cdc84ac0",
"AZURE_AD_TENANT_ID": "94520b98-d7f2-4c97-8668-a182de4d1df5",
"NEXTAUTH_URL": "https://revenue-cost-intelligence-mvp.zhangpulin2011.workers.dev"
```

`AUTH_SECRET` (or `NEXTAUTH_SECRET`) is not an Azure setting. It signs the session cookie. Generate it locally and store it as a Worker secret:

```bash
npx wrangler secret put AUTH_SECRET
```

After changing a Worker secret or `wrangler.jsonc`, deploy again with `npm run deploy`, or run the **Deploy to Cloudflare Workers** GitHub Action.

### Recreate the app registration

Use this only if the registration above is deleted.

1. Sign in as `zhangpulin2011@gmail.com`.
2. **App registrations** → **New registration**.
3. Name it so it is recognizable later, for example `revenue-cost-intelligence`.
4. Supported account types: **Accounts in this organizational directory only**.
5. Redirect URI: platform **Web**, value `https://revenue-cost-intelligence-mvp.zhangpulin2011.workers.dev/api/auth/callback/azure-ad`.
6. Register.
7. Copy the new **Application (client) ID** and **Directory (tenant) ID** into `wrangler.jsonc` (`AZURE_AD_CLIENT_ID`, `AZURE_AD_TENANT_ID`) and into local env files.
8. Add the localhost redirect URIs from the table above.
9. Create a client secret and set `AZURE_AD_CLIENT_SECRET`.
10. Add the Graph delegated permissions listed above.
11. Deploy the Worker.

A new registration has a new client id. The old id in this document would then be wrong. Update this file when that happens.

## 2. Azure App Service deploy

This is separate from the Entra app above. A push to `main` runs `.github/workflows/main_revenuecostmvp.yml` and deploys the Node app to:

| Item | Value |
| --- | --- |
| Web App name | `revenuecostmvp` |
| Slot | `Production` |
| Start command in this repo | `node server.js` (`package.json` script `start`) |
| GitHub login | OIDC via `azure/login@v2` |

Find it later: Azure portal → **App Services** → `revenuecostmvp`. The default hostname Azure assigns is `https://revenuecostmvp.azurewebsites.net`. Confirm the real hostname on the App Service **Overview** blade.

The workflow authenticates with GitHub Actions secrets. The values are stored in GitHub, not in the repo:

| GitHub secret | Passed to the workflow as |
| --- | --- |
| `AZUREAPPSERVICE_CLIENTID_54937F3684464F06A9362442F47A6E49` | `client-id` |
| `AZUREAPPSERVICE_TENANTID_1555715B7EA24FD5B5DDA2265FCD4FEB` | `tenant-id` |
| `AZUREAPPSERVICE_SUBSCRIPTIONID_5FC32C36A82D44689F573FB46D009F01` | `subscription-id` |

Repository: `pulinzhang/revenue-cost-intelligence-mvp`, branch `main`.

This service principal is not the sign-in app `3f697e5b-234f-4f76-8d23-4934cdc84ac0`. Do not paste the Entra client secret into these GitHub secrets.

On App Service there is no Hyperdrive binding, so the site reads `DATABASE_URL`. If this site should keep working, **App Service** → **Settings** → **Environment variables** needs:

| Name | Notes |
| --- | --- |
| `DATABASE_URL` | Supabase pooler URI, port `6543`, `sslmode=require` |
| `AUTH_SECRET` | Same role as on the Worker. It can be a different value |
| `NEXTAUTH_URL` | This site's own origin, not the workers.dev origin |
| `AZURE_AD_CLIENT_ID` | `3f697e5b-234f-4f76-8d23-4934cdc84ac0` |
| `AZURE_AD_CLIENT_SECRET` | The Entra client secret |
| `AZURE_AD_TENANT_ID` | `94520b98-d7f2-4c97-8668-a182de4d1df5` |

Add that site origin plus `/api/auth/callback/azure-ad` as another Web redirect URI on the Entra app registration before testing Azure sign-in on App Service.

The current production path for day-to-day use is the Cloudflare Worker. App Service still deploys on every push to `main` because the workflow trigger is `push` to `main`.

## Quick check when sign-in breaks

| Symptom | What to check |
| --- | --- |
| Azure button missing on `/login` | Client id, client secret, and tenant id must all be set in that runtime |
| Redirect URI mismatch | Entra **Authentication** list versus the origin in `NEXTAUTH_URL` |
| Invalid client secret | Secret expired or the Worker secret was not updated. Create a new secret and run `npx wrangler secret put AZURE_AD_CLIENT_SECRET` |
| Signed in at Microsoft, then no email / no user row | Token configuration optional claim `email`, and the account is in tenant `94520b98-d7f2-4c97-8668-a182de4d1df5` |
| App Service deploy fails, Worker is fine | GitHub secrets `AZUREAPPSERVICE_*` and the Web App `revenuecostmvp`. This is not the Entra client id |
