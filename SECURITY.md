# Security and Role Operations

## Why Firebase apiKey is visible in browser

For Firebase web apps, `apiKey`, `authDomain`, and related config values are public client configuration and are expected to appear in browser source.
They are not authentication secrets by themselves.

Security must be enforced by:
- Firestore Security Rules
- Firebase Authentication
- Firebase App Check
- API key restrictions in Google Cloud Console

## Is apiKey secret?

For Firebase web clients, `apiKey` is a public project identifier, not a private credential like a database password.
It is expected to be visible in browser source and network traffic.

What happens if key controls are weak:
- Attackers can script requests to your Firebase project endpoints.
- They cannot bypass strict Firestore/Auth rules with `apiKey` alone.
- They can still attempt abuse (signup spam, quota/billing abuse) if App Check and API restrictions are not enforced.

What must stay truly secret:
- Service account keys
- Backend API secrets
- Private signing keys
- Any credential that grants server-side trust

## What is now enforced in this app

- Three runtime roles: `super-admin`, `admin`, `user`
- `superAdmins/{uid}` controls super-admin role
- `adminUsers/{uid}` controls admin role
- Users not in either collection are standard users
- `/admin-users` route is super-admin only
- Firestore rules restrict privileged role management to super admins
- Notification rules are role-scoped more tightly
- Optional App Check initialization is enabled when `VITE_FIREBASE_APPCHECK_SITE_KEY` is provided
- Baseline security headers added in Vercel config

## Role bootstrap and usage

1. Create first super admin manually in Firestore Console:
- Collection: `superAdmins`
- Document ID: `<firebase-auth-uid>`
- Fields: `uid`, `name`, `email`, `createdAt`, `updatedAt`

2. Sign in as that user.

3. Open `/admin-users` and create:
- Admin accounts (`role = admin`)
- Additional super admins (`role = super-admin`)

4. Verify role in UI:
- Navbar/Sidebar now display current role label.

## Environment variables

Use local-only files (`.env.local`) and hosted env vars.

Required for this hardening:
- `VITE_FIREBASE_APPCHECK_SITE_KEY` (recommended)

Optional:
- `VITE_LOGIN_IDENTIFIER_EMAIL_MAP`

Warning:
- Any `VITE_*` variable is bundled into client code.
- Do not place private secrets in `VITE_*` values.

## Firebase and GCP Hardening Checklist

Use this as a copy-paste operational checklist for each environment.

1. Firebase App Check
- Open Firebase Console -> Build -> App Check.
- Register the web app.
- Add your production domain and localhost for development.
- Set `VITE_FIREBASE_APPCHECK_SITE_KEY` in hosting env vars.
- Enforce App Check for Firestore.
- Enforce App Check for Authentication.

2. Firebase Authentication safety
- Open Firebase Console -> Authentication -> Settings -> Authorized domains.
- Keep only required domains.
- Remove old test domains.
- Enable only sign-in providers you actually use.

3. Firestore Rules
- Confirm rules deployment from source-controlled `firestore.rules`.
- Verify no broad allow rules exist.
- Verify role collections enforce super-admin-only privileged writes.

4. Google Cloud API key restrictions
- Open Google Cloud Console -> APIs and Services -> Credentials -> your web API key.
- Set Application restrictions to HTTP referrers.
- Add only allowed origins, for example:
	- `https://muscle-factory.vercel.app/*`
	- local dev origin if needed.
- Set API restrictions to only APIs the app needs.
- Save and test login, Firestore reads, and writes.

5. Monitoring and alerting
- Configure budget alerts in GCP Billing.
- Review Firebase usage dashboards weekly.
- Track failed auth attempts and unusual spikes.

## Security Test Procedure (Manual)

Run this test set before releases and after security-related changes.

1. Prepare test accounts
- One `super-admin` account (uid in `superAdmins`).
- One `admin` account (uid in `adminUsers`, not in `superAdmins`).
- One regular `user` account (uid in neither collection).

2. Route-level RBAC test
- Sign in as regular user.
- Try opening `/admin-control` and `/admin-users` directly.
- Expected: redirected away from admin-only pages.
- Sign in as admin.
- Try opening `/admin-users`.
- Expected: blocked (super-admin only).
- Sign in as super-admin.
- Open `/admin-users`.
- Expected: access allowed.

3. Firestore privilege test (critical)
- Sign in as admin (not super-admin).
- Try to create or delete docs in `superAdmins` collection via app functionality or console SDK call.
- Expected: permission denied.
- Try to delete another admin from `adminUsers`.
- Expected: permission denied.
- Sign in as super-admin and repeat privileged operations.
- Expected: allowed.

4. Notification scoping test
- Ensure super-admin-only notifications are not visible to regular admin.
- Ensure admin notifications are not visible to regular user.
- Ensure `all` notifications are visible to everyone signed in.

5. Unauthenticated access test
- Open app in private window without login.
- Confirm protected pages redirect to login.
- Confirm no protected Firestore data is loaded.

6. API abuse resistance smoke test
- In browser DevTools, capture a Firestore request.
- Repeat with no auth token (or logged-out state).
- Expected: `PERMISSION_DENIED`.
- Repeat as regular user against admin-targeted paths.
- Expected: `PERMISSION_DENIED`.

7. Dependency security test
- Run `npm audit --omit=dev`.
- Expected: no high/critical production vulnerabilities.

8. Source secret hygiene test
- Run tracked-file scan:

```bash
git grep -nE "AIza[0-9A-Za-z_-]{20,}|-----BEGIN (RSA|EC|OPENSSH|DSA) PRIVATE KEY-----|sk_live_|pk_live_|xox[baprs]-|ghp_[A-Za-z0-9]{30,}|DATABASE_URL|ACCESS_TOKEN|PRIVATE_KEY|SECRET_KEY"
```

- Expected: no private keys, tokens, or backend secrets.

9. Build and deploy verification
- Run production build locally.
- Deploy to staging/preview first.
- Re-run RBAC and Firestore checks in deployed environment.

## Multi-repo deployment guidance

Recommended split:
- Frontend repo: Vite app (this repo), deployed to Vercel
- Infra/security repo: Firebase rules/indexes deployment
- Optional auth-service repo: if you need truly secret identifier login resolution

### Frontend deployment (Vercel)

1. Configure env vars in Vercel project settings
2. Deploy frontend

### Firebase rules deployment (infra repo)

1. Keep `firestore.rules` and firebase config in infra repo
2. Deploy with Firebase CLI:

```bash
firebase deploy --only firestore:rules
```

3. Use separate CI credentials and restricted deploy permissions

## If you need secret identifier-to-email login mapping

Client-only apps cannot keep identifier mapping secret.
If mapping must remain private, move identifier authentication to a backend service and keep mapping server-side only.

## Security checks to run regularly

```bash
npm audit --omit=dev
```

Optional tracked-file secret scan:

```bash
git grep -nE "AIza[0-9A-Za-z_-]{20,}|-----BEGIN (RSA|EC|OPENSSH|DSA) PRIVATE KEY-----|sk_live_|pk_live_|xox[baprs]-|ghp_[A-Za-z0-9]{30,}|DATABASE_URL|ACCESS_TOKEN|PRIVATE_KEY|SECRET_KEY"
```
