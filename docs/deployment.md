# Deployment

The live system runs on three free hosting services, deployed by GitHub Actions:

| Part                   | Host                     | Address                                         |
| ---------------------- | ------------------------ | ----------------------------------------------- |
| Web app (static files) | GitHub Pages             | https://adrianhuertap.github.io/medical-center/ |
| API (Node 24)          | Render, free web service | https://medical-center-api-57xw.onrender.com    |
| Database (PostgreSQL)  | Neon, free plan          | (private connection string)                     |

The pipeline is `.github/workflows/ci.yml`. Nothing deploys unless every check passes.

## The pipeline

```mermaid
flowchart LR
  pr["Pull request"] --> check
  push["Push to main"] --> check
  check["check<br/>npm ci, lint, type-check,<br/>backend tests on Postgres 17,<br/>build web and API"]
  check -- "main only,<br/>if check passed" --> web["deploy-web<br/>build for Pages,<br/>publish to GitHub Pages"]
  check -- "main only,<br/>if check passed" --> api["deploy-api<br/>call Render's deploy hook"]
  api --> render["Render builds and starts the API:<br/>migrate, seed if empty, fill slot window"]
```

- **`check`** runs on every pull request and every push to `main`. The backend tests use a
  PostgreSQL 17 service container, so they exercise the real constraints and locks. A newer
  push to the same pull request cancels the run in progress.
- **`deploy-web`** builds the web app with `VITE_BASE=/medical-center/` (the repository's Pages
  path) and `VITE_API_BASE_URL` from the repository variable `API_BASE_URL`. It copies
  `index.html` to `404.html`, so a deep link such as `/medical-center/admin` loads the app
  instead of Pages' error page, and publishes `apps/web/dist` to Pages.
- **`deploy-api`** calls Render's deploy hook. Render's own auto-deploy is off, so a failing
  check also stops the API from deploying.
- Both deploy jobs fail with a clear message if their variable or secret is missing, instead
  of deploying something broken.
- The end-to-end tests aren't in the pipeline (see the
  [README](../README.md#how-ci-runs) for where they would go).

## One-time setup

### 1. Neon (database)

1. Create a project in a US East region, close to the Render service.
2. Under **Connect**, turn **Connection pooling off** and copy the **direct** connection string
   (`postgresql://…neon.tech/neondb?sslmode=require`). The API keeps its own small pool of
   connections and runs migrations at startup; a direct connection avoids the restrictions of
   Neon's transaction-mode pooler.
3. Keep the string secret. It goes into Render only.

The API creates the tables and the demo data itself on first start; nothing needs to be run
against Neon by hand.

### 2. Render (API)

Create a **Web Service** from the GitHub repository:

| Field                        | Value                                              |
| ---------------------------- | -------------------------------------------------- |
| Name                         | `medical-center-api`                               |
| Region                       | Virginia (US East)                                 |
| Branch                       | `main`                                             |
| Runtime                      | Node (the version comes from `.nvmrc`: 24)         |
| Build command                | `npm ci --include=dev && npm run build -w @mc/api` |
| Start command                | `npm run start -w @mc/api`                         |
| Instance type                | Free                                               |
| Health check path (Advanced) | `/api/health`                                      |
| Auto-Deploy (Advanced)       | **Off**: CI deploys through the hook               |

`--include=dev` matters: with `NODE_ENV=production` set, `npm ci` would skip development
packages, including the build tool.

Environment variables:

| Variable                    | Value                             | Notes                                                                  |
| --------------------------- | --------------------------------- | ---------------------------------------------------------------------- |
| `NODE_ENV`                  | `production`                      |                                                                        |
| `DATABASE_URL`              | Neon's direct connection string   | Required. Startup stops if missing.                                    |
| `JWT_SECRET`                | use Render's **Generate** button  | Required. Signs login tokens; changing it signs everyone out.          |
| `CORS_ORIGINS`              | `https://adrianhuertap.github.io` | The site's origin: no path, no trailing slash. Comma-separate several. |
| `CLINIC_TIMEZONE`           | `America/New_York`                | Any IANA zone; startup stops on an invalid one.                        |
| `TRUST_PROXY_HOPS`          | `3`                               | Measured for Render; see [below](#re-measuring-trust_proxy_hops).      |
| `LOG_LEVEL`                 | optional, default `info`          |                                                                        |
| `LOGIN_ATTEMPTS_PER_MINUTE` | optional, default `10`            | Per client address.                                                    |

Render sets `PORT` itself. After creating the service, open **Settings → Deploy Hook** and copy
the URL. It is a secret: anyone holding it can trigger a deploy.

### 3. GitHub (repository settings)

| Setting                         | Where                                                  | Value                                                              |
| ------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------ |
| Pages source                    | Settings → Pages                                       | **GitHub Actions**                                                 |
| Secret `RENDER_DEPLOY_HOOK_URL` | Settings → Secrets and variables → Actions → Secrets   | the Render deploy hook URL                                         |
| Variable `API_BASE_URL`         | Settings → Secrets and variables → Actions → Variables | `https://medical-center-api-57xw.onrender.com` (no trailing slash) |

The secret can also be set from a terminal, which prompts for the value so it never lands in
the shell history:

```bash
gh secret set RENDER_DEPLOY_HOOK_URL --repo adrianhuertap/medical-center
gh variable set API_BASE_URL --repo adrianhuertap/medical-center --body https://medical-center-api-57xw.onrender.com
```

## What happens when the API starts

Each step is safe to repeat, so a restart or redeploy never needs manual database work:

1. **Migrations** bring the schema up to date (`apps/api/drizzle/`).
2. **Seed**: if the database is empty, the demo data is created: the doctors from
   `apps/api/seed/medical-center-slots.json`, four patients, their accounts and an admin.
   Otherwise nothing happens.
3. **Slot window**: slots are generated for the previous, current and next three weeks. Slots
   that already exist are skipped. A timer repeats this every 6 hours while the server runs,
   and every start does it again, so the window moves forward even though the free instance
   sleeps.
4. The server starts listening. On `SIGTERM` (a redeploy) it finishes requests in flight and
   closes its database connections before exiting.

## Re-measuring `TRUST_PROXY_HOPS`

The login rate limit counts attempts per client address. Behind Render, the address the API
sees is a proxy's, so the real one is read from the `X-Forwarded-For` header. That header is a
list: entries on the right were added by Render's proxies and can be trusted; entries on the
left were sent by the client and can be anything. `TRUST_PROXY_HOPS` says how many proxies to
trust, so the API takes the first address it can't trust as the client's.

- **Too low:** the API takes one of Render's proxies as the client. Unrelated users share one
  limit, and the remaining count jumps between values as different proxies handle requests.
- **Too high:** the API takes an address the client wrote. Anyone can get around the limit by
  sending a new made-up address with each attempt.

Render doesn't document its proxy chain, so the value is measured. Send 11 failed logins, each
with different made-up addresses (from the ranges reserved for documentation):

```bash
API=https://medical-center-api-57xw.onrender.com
for attempt in $(seq 1 11); do
  curl -s -o /dev/null -D - -X POST "$API/api/auth/login" \
    -H 'Content-Type: application/json' \
    -H "X-Forwarded-For: 203.0.113.$attempt, 198.51.100.$attempt" \
    -d '{"email":"nobody@clinic.test","password":"wrong"}' \
    | grep -i -E '^HTTP/|^x-ratelimit-remaining'
done
```

**With the right value**, `x-ratelimit-remaining` counts down 9, 8 … 0 whatever addresses were
written into the header, and the 11th attempt gets `429`. If the count resets to 9 on each
attempt, the value is too high; if it jumps around, it's too low. Change the variable in
Render, wait for the restart, wait a minute for the limit to clear, and run it again. The
current value, 3, was measured this way: 1 jumped between proxies, and 4 trusted the
client-written entry.

Re-measure if Render changes its network setup or the service moves behind another proxy or
CDN.

## Why `.npmrc` pins the public registry

The repository's `.npmrc` sets `registry=https://registry.npmjs.org/`. Without it, `npm install`
on a machine configured for a private registry writes that registry's addresses into
`package-lock.json`, and `npm ci` then fails in CI and on Render, which can't reach it.

## Day-to-day operations

- **Deploy:** merge to `main`. Pages updates within about a minute; Render takes a few minutes
  to build and restart. The workflow run shows both.
- **Roll back:** revert the commit on `main` and let the pipeline redeploy. In an emergency,
  Render's dashboard (Deploys → Rollback) can roll the API back at once; the free plan keeps
  the two most recent previous deploys for this. Migrations only move
  forward, so a change to the schema should stay compatible with the previous code (add
  first, remove in a later release); then an API rollback stays safe.
- **Logs:** Render's dashboard → Logs. Each line is JSON with a `reqId`; the same id is returned
  as `requestId` in every error response, so a user's error can be traced to its log line.
- **Reset the demo data:** this wipes every table and seeds fresh data. From a local checkout,
  with the Neon string in the environment (it takes precedence over `apps/api/.env`):

  ```bash
  DATABASE_URL='postgresql://…neon.tech/neondb?sslmode=require' npm run db:reset -w @mc/api
  ```

  The script refuses to run where `NODE_ENV=production`, so it can't run on the server by
  accident.

- **Rotate `JWT_SECRET`:** generate a new value in Render. Every user is signed out at once.
