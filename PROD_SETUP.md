# Production Setup Runbook (`reseller.cloudsweet.net`)

This runbook sets up the reseller portal exactly as discussed:

- Static UI on S3 + CloudFront
- Backend auth/reporting from Wolverine
- Same-domain API calls via CloudFront behavior (`/api/*`)

## 1) Repo + CI/CD

Use `reseller-portal` as its own repository.

Required GitHub repo configuration:

- Secret:
  - `AWS_DEPLOY_ROLE_ARN`
- Variables:
  - `AWS_REGION`
  - `AWS_S3_BUCKET`
  - `AWS_CLOUDFRONT_DISTRIBUTION_ID`

Workflow used:

- `.github/workflows/deploy.yml`

## 2) S3 Bucket (Static Hosting Origin)

Create a private bucket for portal assets, for example:

- `reseller-cloudsweet-net-ui`

Use CloudFront Origin Access Control (OAC) so the bucket is not public.

## 3) CloudFront Distribution

Create two origins:

1. `ui-origin` -> S3 bucket (with OAC)
2. `api-origin` -> Wolverine HTTPS endpoint (ALB/API host)

### Behaviors

- Default behavior (`*`)
  - Origin: `ui-origin`
  - Viewer protocol policy: `Redirect HTTP to HTTPS`
  - Cache policy: `CachingOptimized` (or equivalent static caching)

- API behavior (`/api/*`) **required**
  - Origin: `api-origin`
  - Allowed methods: `GET, HEAD, OPTIONS, PUT, PATCH, POST, DELETE`
  - Cache policy: `CachingDisabled` (or equivalent)
  - Origin request policy: forward cookies + query strings + needed headers
  - Viewer protocol policy: `Redirect HTTP to HTTPS`

### Domain + TLS

- Alternate domain name (CNAME): `reseller.cloudsweet.net`
- ACM certificate (in `us-east-1`) covering `reseller.cloudsweet.net`
- Route53 alias: `reseller.cloudsweet.net` -> CloudFront distribution

## 4) Backend (Wolverine) Production Settings

Set reseller backend environment values:

- `RESELLER_ALLOWED_ORIGINS=https://reseller.cloudsweet.net`
- `SECURE_COOKIES=true`

If you need local and prod:

- `RESELLER_ALLOWED_ORIGINS=https://reseller.cloudsweet.net,http://localhost:3001`

## 5) Frontend Runtime Configuration

Recommended production mode (same-domain API through CloudFront `/api/*`):

- `NEXT_PUBLIC_RESELLER_API_BASE` = empty

With empty API base, frontend calls remain relative (`/api/...`) and avoid cross-origin cookie/CORS complexity.

## 6) Deploy

On push to `main`, the workflow:

1. Installs dependencies
2. Builds static output (`out/`)
3. Syncs `out/` to S3
4. Invalidates CloudFront

Manual deploy is also available via `workflow_dispatch`.

## 7) Production Verification Checklist

1. `https://reseller.cloudsweet.net/login` loads.
2. Login succeeds and sets cookie.
3. Dashboard usage loads from `/api/accounting/hours`.
4. Export works from `/api/accounting/export`.
5. Login-as-Customer works from `/api/reseller/sites/:id/login-as`.
6. Logout clears session and returns to `/login`.

## 8) Common Gotchas

- If login works but dashboard API fails:
  - Check CloudFront `/api/*` behavior routes to Wolverine.
  - Check API behavior forwards cookies/query strings.

- If you see CORS/cookie issues:
  - Confirm `RESELLER_ALLOWED_ORIGINS` includes `https://reseller.cloudsweet.net`.
  - Confirm `SECURE_COOKIES=true`.

- If static pages 404:
  - Confirm deploy uploaded `out/` contents to the S3 bucket root.
