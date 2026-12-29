# outbound.ing

Standalone, multi-tenant domain outbound SaaS built with **Next.js 16**, **React 19**, **Tailwind CSS v4**, **Prisma + PostgreSQL**, **NextAuth v5**, and **Stripe**.

## Features

- **Portfolio Management**: Bulk paste or upload CSV/TXT domain lists, plus 1-click API sync from **Spaceship SellerHub** and **Afternic v3**.
- **8-Scope Autonomous Buyer Discovery**: Taken TLDs, crt.sh Certificate Transparency variants, GitHub, Hacker News, App Store, Software Directories, Local Businesses (OpenStreetMap), and Web Keywords.
- **Zero-Bounce Email Verification**: Syntax/disposable/trap filtering, MX validation, optional port-25 SMTP check or ZeroBounce/Abstract/Reacher, and multi-candidate fallback rescue.
- **AI Domain Analysis & Pitch Generation**: Supports Gemini, Groq (with auto-fallback), OpenRouter, OpenAI, and Ollama, with deterministic fallback templates.
- **BYO Encrypted SMTP/IMAP Mailboxes**: Connect Gmail/Google Workspace App Passwords, Outlook, Zoho, Fastmail, or custom SMTP/IMAP. Credentials are encrypted at rest with AES-256-GCM.
- **24/7 In-Process Worker & Portfolio Autopilot**: Automatically pauses sold/delisted domains, rotates across connected mailboxes, enforces per-user daily caps and send gaps, detects bounces/replies/opt-outs via read-only IMAP (`EXAMINE` + `BODY.PEEK`), and sends timed follow-ups.
- **Stripe SaaS Plans**: Free ($0/mo), Starter ($5/mo), and Pro ($12/mo) with hard usage limits and Billing Portal.

## Quick Start (Local)

```bash
cp .env.example .env
# Fill DATABASE_URL, AUTH_SECRET, ENCRYPTION_KEY, and at least one LLM key
npm install
npm run db:push
npm run dev
```

Generate secrets:
```bash
openssl rand -base64 32
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Coolify / Docker Deployment

1. Create a PostgreSQL database in Coolify and grab its `DATABASE_URL`.
2. Deploy this repo using the included `Dockerfile` (port `3000`).
3. Set `AUTH_URL=https://outbound.ing`, `NEXT_PUBLIC_APP_URL=https://outbound.ing`, `AUTH_SECRET`, `ENCRYPTION_KEY`, `DATABASE_URL`, and LLM API keys (`GEMINI_API_KEY` or `GROQ_API_KEY`).
4. Point DNS A record for `outbound.ing` to your VPS IP and enable TLS in Coolify/Traefik.
5. Verify health at `GET /api/health`.

## Stripe Webhook

Configure a Stripe webhook pointing to:
```
https://outbound.ing/api/billing/webhook
```
Events to listen for:
- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`

Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER_MONTHLY`, and `STRIPE_PRICE_PRO_MONTHLY`.

## Transactional Emails (Brevo SMTP)

Verify `outbound.ing` as a sending domain in Brevo (SPF/DKIM), then set:

- `BREVO_SMTP_HOST` (default `smtp-relay.brevo.com`)
- `BREVO_SMTP_PORT` (default `587`)
- `BREVO_SMTP_USER`
- `BREVO_SMTP_PASS`
- `BREVO_FROM_NAME` (default `outbound.ing`)
- `BREVO_FROM_ADDRESS` (default `notifications@outbound.ing`)
- `BREVO_REPLY_TO` (default `support@outbound.ing`)

Sends branded welcome emails, 1-hour password reset links (`/forgot-password`), plan upgrade confirmations, and instant buyer reply alerts when IMAP sync detects a reply.

## Cloudflare Turnstile (Bot Protection)

Create a Turnstile widget in Cloudflare for `outbound.ing`, then set:

- `TURNSTILE_SITE_KEY`
- `TURNSTILE_SECRET_KEY`

Evaluated dynamically at runtime — automatically enabled on `/signup` and `/forgot-password` once both keys are present.
