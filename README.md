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

## CI/CD (GitHub Actions)

Workflow file:

- `.github/workflows/deploy.yml`

Flow:

1. Runs on push to `main` (or manual dispatch).
2. Installs dependencies and runs lint + build.
3. Syncs `out/` to S3.
4. Creates CloudFront invalidation.

Required repository configuration:

- Secret:
  - `AWS_DEPLOY_ROLE_ARN` (OIDC role to assume)
- Variables:
  - `AWS_REGION`
  - `AWS_S3_BUCKET`
  - `AWS_CLOUDFRONT_DISTRIBUTION_ID`

## Production Setup

Use the full production runbook for AWS + Wolverine + DNS:

- [PROD_SETUP.md](./PROD_SETUP.md)

## Environment

Copy `.env.example` to `.env.local` and set the API URL values for your environment.
