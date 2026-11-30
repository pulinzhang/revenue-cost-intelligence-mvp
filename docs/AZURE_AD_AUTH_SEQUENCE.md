# Azure AD Authorization — Call Sequence

English sequence of the Azure AD (Microsoft Entra ID) sign-in used by this app.

The browser starts an OAuth 2.0 authorization-code flow with `signIn("azure-ad")`. Microsoft Entra ID issues the code. NextAuth exchanges that code, reads the profile, provisions the local user, and writes a JWT session cookie.

Provider configuration lives in `src/lib/auth.ts`. The button lives in `src/app/login/LoginClient.tsx`. The route is `src/app/api/auth/[...nextauth]/route.ts`.

Scope requested: `openid profile email User.Read`.

Session strategy: JWT (`session.strategy = "jwt"`).

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Browser as Browser<br/>/login
    participant App as Next.js<br/>NextAuth /api/auth
    participant Entra as Microsoft Entra ID<br/>login.microsoftonline.com
    participant Graph as Microsoft Graph<br/>oidc/userinfo
    participant DB as PostgreSQL<br/>users

    User->>Browser: Click "Sign in with Azure"
    Browser->>App: GET /api/auth/csrf
    App-->>Browser: csrfToken

    Browser->>App: POST /api/auth/signin/azure-ad<br/>csrfToken, callbackUrl=/dashboard, json=true
    App->>Entra: GET /{tenantId}/v2.0/.well-known/openid-configuration
    Entra-->>App: authorization_endpoint, token_endpoint, userinfo_endpoint
    App-->>Browser: { url: authorize URL }

    Browser->>Entra: GET /{tenantId}/oauth2/v2.0/authorize<br/>client_id, response_type=code,<br/>redirect_uri=/api/auth/callback/azure-ad,<br/>scope=openid profile email User.Read,<br/>state, nonce
    Entra-->>User: Sign-in, MFA, consent
    User->>Entra: Authenticate
    Entra-->>Browser: 302 /api/auth/callback/azure-ad?code&state

    Browser->>App: GET /api/auth/callback/azure-ad?code&state
    App->>App: Validate state
    App->>Entra: POST /{tenantId}/oauth2/v2.0/token<br/>grant_type=authorization_code,<br/>code, client_id, client_secret, redirect_uri
    Entra-->>App: id_token, access_token

    App->>Graph: GET /oidc/userinfo<br/>Authorization: Bearer access_token
    Graph-->>App: sub, name, email

    App->>DB: SELECT users WHERE lower(email) = email
    alt First Azure login
        DB-->>App: no row
        App->>DB: INSERT users (email, password_hash=null, provider='azure', role='user')
        DB-->>App: id, email, role
    else User already exists
        DB-->>App: id, email, provider, role
    end

    App->>DB: SELECT users by token.email
    DB-->>App: id, role
    App->>App: jwt callback sets token.userId and token.role<br/>Sign encrypted JWT session cookie
    App-->>Browser: { url: /dashboard }

    Browser->>App: GET /dashboard<br/>Cookie: next-auth.session-token
    App->>DB: SELECT users by token.email
    DB-->>App: id, role
    App->>App: session callback copies id and role onto session.user
    App-->>Browser: Dashboard
```

## Calls

| Step | Call | What it carries |
| --- | --- | --- |
| 1 | `GET /api/auth/csrf` | CSRF token for the NextAuth sign-in POST |
| 2 | `POST /api/auth/signin/azure-ad` | `callbackUrl=/dashboard`. `redirect: false`, so the browser receives the Entra URL and navigates itself |
| 3 | `GET /{tenantId}/v2.0/.well-known/openid-configuration` | Discovers authorize, token, and userinfo endpoints. `{tenantId}` is `AZURE_AD_TENANT_ID` |
| 4 | `GET /{tenantId}/oauth2/v2.0/authorize` | `response_type=code`, scope `openid profile email User.Read`, redirect `{origin}/api/auth/callback/azure-ad` |
| 5 | `POST /{tenantId}/oauth2/v2.0/token` | `grant_type=authorization_code` plus `client_id` and `client_secret`. Returns `id_token` and `access_token` |
| 6 | `GET https://graph.microsoft.com/oidc/userinfo` | Bearer access token. Profile `email` is what this app stores |
| 7 | `INSERT` only when that email is missing | `provider='azure'`, `role='user'`, `password_hash` null (`ensureAzureUser` in the `signIn` callback) |
| 8 | Session cookie | JWT strategy. Later `getServerSession` reads the cookie and loads `userId` and `role` from `users` |

## Callbacks in this app

| Callback | When | What it does |
| --- | --- | --- |
| `signIn` | After Entra returns a profile and `account.provider === "azure-ad"` | `ensureAzureUser(email)`: select by email, insert on first login |
| `jwt` | Sign-in, and again on each `getServerSession` | `findUserByEmail(token.email)`, then set `token.userId` and `token.role` |
| `session` | When a session object is built | Copy `token.userId` and `token.role` onto `session.user` |

## Environment

| Variable | Use |
| --- | --- |
| `AZURE_AD_CLIENT_ID` | OAuth client id. The Azure button is shown only when all three Azure variables are set |
| `AZURE_AD_CLIENT_SECRET` | Confidential client secret, sent only on the token request |
| `AZURE_AD_TENANT_ID` | Tenant segment of the Entra authorize and token URLs |
| `AUTH_SECRET` or `NEXTAUTH_SECRET` | Signs the JWT session cookie |
