# Gym management SaaS

Multi-tenant gym management for small and mid-size gyms in India. Phase 1 covers members, plans, payments, receipts, attendance, renewals, dashboard, and Super Admin billing.

**Stack:** Next.js (App Router), TypeScript, Supabase (Postgres), Drizzle ORM, Better Auth, Tailwind + shadcn/ui, Zod, next-intl, Cloudinary, Vitest, Playwright.

## Run it locally

You need Node.js 22 or newer. Docker is not needed: a real Postgres 17 runs from `node_modules`.

```bash
npm install
cp .env.example .env.local        # then set BETTER_AUTH_SECRET: openssl rand -base64 32
npm run db:start                  # local Postgres on port 54329
npm run db:migrate
npm run db:seed                   # optional demo data: 2 gyms, 50 members each
npm run dev                       # http://localhost:3000
```

If npm skipped install scripts and `db:start` fails, run `npm rebuild @embedded-postgres/darwin-arm64` (use your platform's package).

Demo logins (password `password123`): `admin@example.com` (Super Admin), `owner1@example.com`, `staff1@example.com`, `owner2@example.com`, `staff2@example.com`.

Without SMTP settings, emails are saved in `.local/mail`. Without Cloudinary keys, everything works except photos and logos.

## Tests

```bash
npm run typecheck && npm run lint
npm test                          # unit + integration (uses its own local database, gym_test)
npx playwright install webkit     # once
npm run build && npm run test:e2e # browser flows on the Safari engine (database gym_e2e)
```

Tests always use local databases. They never touch the database in `.env.local`.

## Use Supabase

1. Create a project at supabase.com in the Mumbai region (ap-south-1).
2. Open **Connect** and copy the two pooler connection strings.
3. Set these in `.env.local` or in your hosting provider's settings:
   - `DATABASE_ADMIN_URL`: the **session pooler** string (port 5432), user `postgres.<project>`.
   - `DATABASE_URL`: the **transaction pooler** string (port 6543), but with user `app_user.<project>` and a new strong password you choose.
4. Run `npm run db:migrate`. It creates `app_user` with that password, all tables, and the security rules.
5. Run `npm run admin:create -- you@example.com "Your Name"` and open the link it prints.

The Supabase public API (`anon` and `authenticated` roles) has no access to any table. You can also turn off the Data API in the project settings.

## Deploy

1. Push the code to a Git host and import it into Vercel, or any Node.js host, close to the database region.
2. Add every variable from `.env.example`. `APP_URL` must be the real `https://` address. The camera scanner and secure cookies need HTTPS.
3. Run `npm run db:migrate` against production before each deploy that adds migrations.
4. Check `https://your-app/api/health`.

The login limiter reads the visitor's IP address from `x-forwarded-for`. Your host must set that header itself, as Vercel does. If you run your own proxy, make it overwrite the header.

## Backup and restore

Supabase paid plans take daily backups; point-in-time recovery is an add-on. The free plan has no automatic backups, so do not run real gyms on it. Also keep your own copy:

```bash
# Back up (needs PostgreSQL client tools, version 17 or newer)
pg_dump "$DATABASE_ADMIN_URL" --schema=public --schema=drizzle --no-owner --format=custom --file="gym-$(date +%F).dump"

# Restore into a NEW, empty Supabase project
#   1. Create the app role first, because the backup's security rules refer to it:
psql "$NEW_ADMIN_URL" -c "create role app_user login password 'choose-a-strong-password'"
#   2. Restore:
pg_restore --dbname="$NEW_ADMIN_URL" --no-owner --clean --if-exists "gym-2026-12-23.dump"
#   3. Point both database variables at the new project and run: npm run db:migrate
```

Practise a restore before you go live. Photos are stored in Cloudinary and are not in the database backup.

## How the important rules work

- **Tenant isolation:** `withGym()` in `src/lib/tenant.ts` opens a transaction locked to the session's gym. Row Level Security hides other gyms, and two-column foreign keys stop links between gyms.
- **Permissions:** every change goes through `gymWrite()`: role, input check, subscription check, then one transaction. Roles are in `src/lib/permissions.ts`.
- **Money:** integer paise. Payments are append-only, enforced by a database trigger. A void reopens the due; a refund does not.
- **Dates:** `src/lib/dates.ts`. End dates are inclusive and "today" is always India time.
- **Status and dues:** calculated in SQL (`membership_status`, `membership_balances`, `member_overview`), never stored.
- **Languages:** all text is in `src/messages/en.json`. Copy it to `hi.json`, translate it, and choose the locale in `src/i18n/request.ts`.
- **Schema changes:** edit `src/db/schema.ts`, run `npm run db:generate`, then `npm run db:migrate`. A new gym table also needs Row Level Security and grants, as in `0001_security.sql`.
