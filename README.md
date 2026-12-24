# LifeDrop Blood Donation API (CAT_0002)

Express + TypeScript + MongoDB backend for the LifeDrop blood donation platform.

- **API (live):** https://api.blood.sraboni.dev
- **Frontend (live):** https://lifedrop.sraboni.dev
- **Client repository:** https://github.com/nafisasraboni/blood-donation-client
- **Server repository:** https://github.com/nafisasraboni/blood-donation-server
- **Author:** Nafisa Tabassum Sraboni

## Purpose

The API powers authentication, role-based permissions, donor search, donation request workflows, user management, platform statistics, SSLCommerz funding, and the DeepSeek blood donation chatbot.

## Admin Account

The admin account is created with:

```bash
npm run seed:admin
```

`ADMIN_EMAIL` and `ADMIN_PASSWORD` are read from environment variables; no admin password is committed to this repository. Use a strong, unique password in production.

## Features

- BetterAuth with the official MongoDB adapter (`@better-auth/mongo-adapter`)
- `jwt` + `bearer` plugins; domain APIs verify BetterAuth-issued JWTs and reload the user from MongoDB for fresh role/status
- Blocked users get `403`, cannot sign in (blocked at the sign-in hook), and sessions are deleted when blocked
- Roles: `donor`, `volunteer`, `admin`
- Donation request CRUD, status transitions, accepted-donor tracking, filtering and pagination
- Admin user management: block/unblock, make volunteer, make admin
- Public donor search by blood group, district, and upazila
- Dashboard stats: donors, funding, requests + daily/weekly/monthly chart data
- SSLCommerz initiation, browser callback, IPN, and authenticated validation endpoints
- DeepSeek chatbot with a medical-advice disclaimer
- CORS allow-list, security headers, request validation, and friendly API error responses

## Tech Stack & npm Packages

- **Runtime:** Node.js 20+, Express 5, TypeScript
- **Database:** MongoDB (`mongodb`)
- **Auth:** `better-auth`, `@better-auth/mongo-adapter`
- **Utilities:** `cors`, `dotenv`
- **Development:** `tsx`, `@types/express`, `@types/cors`, `@types/node`, `typescript`

## Environment Variables

Copy `.env.example` to `.env` and fill in:

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB Atlas URI |
| `BETTER_AUTH_SECRET` | Yes | Long random secret for BetterAuth/JWT/JWKS encryption |
| `SERVER_BASE_URL` | Yes | Public API URL, e.g. `https://api.blood.sraboni.dev` |
| `CLIENT_URL` | Yes | Public frontend URL, e.g. `https://lifedrop.sraboni.dev` |
| `CORS_ORIGIN` | Yes | Comma-separated allowed origins |
| `SSLCOMMERZ_STORE_ID` | Funding | SSLCommerz store ID |
| `SSLCOMMERZ_STORE_PASSWORD` | Funding | SSLCommerz store password |
| `SSLCOMMERZ_IS_SANDBOX` | No | `true` for sandbox, `false` for live |
| `DEEPSEEK_API_KEY` | Chatbot | DeepSeek API key |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Seed | Credentials used by the admin seed script |
| `PORT` | No | Defaults to `5000`; Render injects its own |

## API Endpoints

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `*` | `/api/auth/*` | Public/Private | BetterAuth (sign-up, sign-in, session, JWT token, sign-out) |
| `GET` | `/api/health` | Public | Health check |
| `GET` | `/api/donation-requests/public` | Public | Pending requests (public fields only) |
| `GET` | `/api/donation-requests` | Auth | Own requests; `scope=all` for admin/volunteer; filter + pagination |
| `POST` | `/api/donation-requests` | Auth | Create a request |
| `GET` | `/api/donation-requests/:id` | Auth | Request details |
| `PATCH` | `/api/donation-requests/:id` | Auth | Edit fields or update status by role |
| `DELETE` | `/api/donation-requests/:id` | Owner/Admin | Delete a request |
| `POST` | `/api/donation-requests/:id/donate` | Donor/Admin | Accept a pending request (`pending → inprogress`) |
| `GET` | `/api/donors` | Public | Search active donors by blood group, district, upazila |
| `GET` | `/api/users` | Admin | Paginated user list with status filter |
| `GET/PATCH` | `/api/users/me` | Auth | Read/update own profile (email locked) |
| `PATCH` | `/api/users/:id` | Admin | Block/unblock user and change role |
| `GET` | `/api/stats` | Admin/Volunteer | Totals + daily/weekly/monthly chart |
| `GET` | `/api/funding` | Auth | Successful funding history |
| `POST` | `/api/funding/initiate` | Auth | Start SSLCommerz checkout |
| `POST` | `/api/funding/validate` | Auth | Validate/confirm a contribution |
| `POST` | `/api/funding/ipn` | SSLCommerz | Gateway IPN handler |
| `POST/GET` | `/api/funding/callback/:result` | SSLCommerz | Browser redirect handler |
| `POST` | `/api/chatbot` | Public | DeepSeek blood donation assistant |

## Getting Started

```bash
npm install
cp .env.example .env
# Fill environment variables
npm run dev
```

Seed the admin account once the database is reachable:

```bash
npm run seed:admin
```

## Scripts

```bash
npm run dev              # tsx watch src/index.ts
npm run build            # compile TypeScript to dist/
npm start                # node dist/src/index.js
npm run typecheck        # tsc --noEmit
npm run seed:admin       # create/ensure admin from .env
npm run seed:admin:prod  # run compiled seed script after build
```

## Deployment (Cloudflare Workers)

The Express app runs on Cloudflare Workers through the native Node compatibility
layer (`cloudflare:node`), with a request-scoped MongoDB connection per request.

```bash
npm install
npx wrangler secret put MONGODB_URI
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put DEEPSEEK_API_KEY
npx wrangler secret put SSLCOMMERZ_STORE_ID
npx wrangler secret put SSLCOMMERZ_STORE_PASSWORD
npm run deploy
```

The custom domain `api.blood.sraboni.dev` is configured in `wrangler.jsonc`.
Local Worker development uses `npm run dev:worker` (with `.dev.vars`) and the
plain Node server still runs with `npm run dev` / `npm start`.

A `render.yaml` blueprint is also included for a traditional Node host. Build and start commands:

```bash
npm install && npm run build
npm start
```

Health check: `/api/health`

Production variables should include:

```env
SERVER_BASE_URL=https://api.blood.sraboni.dev
CLIENT_URL=https://lifedrop.sraboni.dev
CORS_ORIGIN=https://lifedrop.sraboni.dev
SSLCOMMERZ_IS_SANDBOX=true
```

After deploying, run the seed command once from a Render shell (or locally against the same `MONGODB_URI`) and verify `/api/health` plus a preflight from the frontend origin.

## Security Notes

- Never commit `.env`; all secrets are provided through environment variables.
- Private endpoints verify BetterAuth JWTs and re-check the current user's role/status in MongoDB.
- Funding success is only recorded after SSLCommerz server-side validation checks `tran_id`, amount, and currency.
- Chatbot replies always include a reminder to consult a healthcare professional.
