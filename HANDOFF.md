# منقذ (Munqez) — Project Handoff

Blood-donation matching site in Egyptian Arabic (RTL). Connects patients who
need blood with nearby registered donors. Static front end + Supabase backend.
No build step, no frameworks, no npm.

## Structure

- `index.html` — homepage: live stats, request-a-donation form, donor
  registration form, FAQ. This is the main page.
- `eligibility.html`, `terms.html`, `privacy.html`, `feedback.html` — content
  pages + public feedback form.
- `admin.html` + `admin.js` + `admin.css` — the admin dashboard
  (donor/request/feedback management). Marked noindex in `_headers`.
- `styles.css` — all public-site styles. Palette: red `#C4060A`, navy
  `#0A2247`, near-white background. Flat, no gradients. Red is accent/CTA
  only; navy for headings. Change colors in the `:root` CSS variables.
- `app.js` — public-site logic (stats, forms, Supabase calls).
- `donor.js` — donor self-service page logic (personal token links).
- `hero.js` — the animated hero artwork (canvas).
- `cities.js`, `social.js` — Egypt governorate/city data, footer social links.
- Logo/branding: `logo-h.{png,webp}` (header lockup), `logo-v.{png,webp}`
  (square mark), `icon-*.png`, `favicon.ico`, `maskable-512.png`, `og.png`.
  Never recolor or distort the logo files.
- `manifest.webmanifest` — PWA manifest (icons + theme already set).
- `_headers` — Cloudflare Pages headers (admin noindex, og cache).
- `robots.txt`, `sitemap.xml`, `404.html`.

## Backend (Supabase)

Everything is plain client-side JS calling Supabase directly (RLS + RPC
functions do the security; there is no server code).

- Project URL: `https://csuspnpjdwyymwwjtjcr.supabase.co`
- The publishable anon key lives inline in `app.js` (`SUPA_KEY`), `admin.js`
  and `feedback.html`. It is public by design and safe to ship — Supabase RLS
  protects the data. Replace it only if you move to a new Supabase project.
- Tables: `profiles`, `donors`, `requests`, `responses`, `feedback`,
  `social_links`.
- Key RPC functions (all in the SQL files): `register_donor`,
  `donor_by_token`, `update_donor_by_token`, `public_stats`, plus
  `admin_*` functions used by the dashboard.
- To recreate the database on a new Supabase project, run, in order:
  `supabase-schema.sql` → `supabase-migration-features.sql` →
  `supabase-migration-donors-v2.sql` (SQL editor in the Supabase dashboard).

## Admin login

Supabase Auth, email + password, via `admin.html`. Create users in the
Supabase dashboard (Authentication → Users), then set their role in
`profiles.role`: `مدير` (full), `مشرف` (moderate), `مشاهد` (read-only).
The dashboard refuses anyone without a role row.

## Deploys (Cloudflare Pages)

- The Pages project deploys the git repo's `main` branch automatically.
- Build settings: **no build command**, output directory = repo root (`/`).
- Canonical host is `https://munqez.pages.dev`. If you move hosts, update:
  the redirect script at the top of each HTML file's `<head>` (list of legacy
  hostnames), `canonical`/`og:url`/`og:image` meta tags, the JSON-LD block,
  `sitemap.xml`, and `robots.txt`.
- `_headers` and `robots.txt` are picked up by Pages automatically.

## Secrets

This repo intentionally contains **no secrets** — no service-role key, no
passwords. Never commit the Supabase `service_role` key anywhere; if server
code ever needs it, it belongs in environment variables you supply yourself.
