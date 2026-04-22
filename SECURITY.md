# Security and Role Operations

## Why Firebase apiKey is visible in browser

For Firebase web apps, `apiKey`, `authDomain`, and related config values are public client configuration and are expected to appear in browser source.
They are not authentication secrets by themselves.

Security must be enforced by:
- Firestore Security Rules
- Firebase Authentication
- Firebase App Check
- API key restrictions in Google Cloud Console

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
