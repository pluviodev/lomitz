# Lomitz – Spielewochenende-Portal

Anmelde- und Orga-Portal für das jährliche Brettspiel-Wochenende im LOMIZIL (Lomitz, Wendland).
Einladungslinks, Account ohne Passwort, Spiele-Pool mit BoardGameGeek, Infoseite + Ablaufplan,
Admin- und Orga-Bereich.

- **Aktueller Stand + nächste Schritte:** [`docs/STAND.md`](docs/STAND.md)
- Design/Spec: [`docs/superpowers/specs/2026-12-07-lomitz-event-portal-design.md`](docs/superpowers/specs/2026-12-07-lomitz-event-portal-design.md)
- Stack: Svelte + Vite (GitHub Pages) · Supabase (Auth, Postgres/RLS, Edge Functions)

**Live:** https://pluviodev.github.io/lomitz/

## Entwickeln

    npm install
    cp .env.example .env.local   # URL + Publishable Key eintragen
    npm run dev                  # http://localhost:5173/lomitz/
    npm test                     # Logik-Tests
    npm run test:rls             # Zugriffsregeln (braucht .env.test.local mit Secret Key)
    npm run smoke -- <url> [text]
    npm run deploy:functions     # Edge Functions (register, set-status, delete-account)
    node --env-file=.env.test.local tools/e2e-invite.mjs [basis-url]          # Anmelde-Flow im Browser
    node --env-file=.env.test.local tools/shot-as.mjs <rolle> <url> <png>     # Screenshot als Wegwerf-Nutzer

Datenbank-Änderungen nur als neue Datei in `supabase/migrations/`, einspielen mit `npx supabase db push --remote`.
Neue Tabellen dort ausdrücklich an `authenticated`/`service_role` granten (Supabase macht das nicht mehr automatisch).

Mails: Gmail-SMTP über Function-Secrets `SMTP_USER`/`SMTP_PASS` (Port 465). Ohne Secrets wird nichts verschickt, `mail_log` vermerkt „SMTP nicht eingerichtet“. `@example.com` wird nie verschickt.
