# Reseller Portal

Static Next.js + Tailwind frontend for the reseller dashboard.

## Architecture (v1)

- Hosting: S3 + CloudFront (`reseller.cloudsweet.net`)
- Frontend: Next.js App Router with static export
- Backend: Wolverine reseller/auth endpoints
- Auth model: handled by backend API (not by static hosting layer)

## Local development

```bash
npm install
npm run dev
```

## Build for deploy

```bash
npm run build
```

The static output will be generated in `out/` because `next.config.ts` uses `output: 'export'`.

## Environment

Copy `.env.example` to `.env.local` and set the API URL values for your environment.
