# Muscle Factory

Muscle Factory is a gym management platform built for fitness businesses and their members. Prospective members explore a polished marketing site highlighting locations, memberships, trainers, and contact channels, while registered users get a personal dashboard to log workouts, track nutrition, monitor progress, and manage their gym experience. Trainers and administrators have dedicated tools for client management, scheduling, and facility oversight — all wrapped in a cohesive dark-themed interface designed for clarity and ease of use.

## Features

- **Member dashboard** — log workouts, track nutrition, and monitor progress over time
- **Marketing site** — showcase locations, memberships, trainers, and contact channels
- **Authentication** — secure sign-up, sign-in, and password recovery flows
- **Client management** — trainers and admins manage members, schedules, and facility operations
- **Accessibility & hardening** — strict client-side validation, abuse guards, and safe error handling across public forms

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the development server:
   ```bash
   npm run dev
   ```
3. Build for production:
   ```bash
   npm run build
   ```

The production build outputs to `dist/`. Before deploying, configure the required environment variables for your services; never commit secrets or credentials to the repository.

## Security

Security hardening, RBAC bootstrap, and multi-repo deployment guidance are documented in [SECURITY.md](SECURITY.md).
