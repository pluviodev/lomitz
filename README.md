# Lomitz – Spielewochenende-Portal

Anmelde- und Orga-Portal für das jährliche Brettspiel-Wochenende im LOMIZIL (Lomitz, Wendland).
Einladungslinks, Account ohne Passwort, Spiele-Pool mit BoardGameGeek, Infoseite + Ablaufplan,
Admin- und Orga-Bereich.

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

Datenbank-Änderungen nur als neue Datei in `supabase/migrations/`, einspielen mit `npx supabase db push --remote`.
Neue Tabellen dort ausdrücklich an `authenticated`/`service_role` granten (Supabase macht das nicht mehr automatisch).
