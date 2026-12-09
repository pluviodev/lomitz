# Stand – Lomitz-Portal

**Zuletzt aktualisiert:** 09.12.2026 · **Live:** https://pluviodev.github.io/lomitz/

## Fertig und live

| Meilenstein | Inhalt | Plan |
|---|---|---|
| M1 Gerüst | Svelte-App auf GitHub Pages, Supabase-Schema + Zugriffsregeln, Login-Portal, Keepalive | `docs/superpowers/plans/2026-12-07-m1-geruest.md` |
| M2 Anmeldung | Einladungslinks, Anmeldeformular, Mein Lomitz (Status, Beitrag, Überweisung, Absagen), Meine Angaben, Admin: Einladungen + Zusagen, Mails über Gmail | `…/2026-12-07-m2-anmeldung.md` |
| M3 Spiele | Spiele eintragen (BGG-Suche oder Name), Spiele-Seite mit Filtern, Duplikaten, „will spielen / kann erklären“ | `…/2026-12-07-m3-spiele.md` |
| M4 Orga & Admin | Info-Seite (Infotext, Ort, Ablaufplan, FAQ, wer ist dabei), Neuigkeiten, Teilnehmerliste für die Orga (Filter, Bezahlt-Haken, CSV-Export), Admin-Einstellungen (Ausgabe, Preise, Bank, Texte, Formularfragen, Mail-Texte), Ablaufplan pflegen, Rollen vergeben, Rundmail (Edge Function `broadcast`) | `…/2026-12-09-m4-orga-admin.md` |
| M4b Meine Sammlung | Eigene Spielesammlung je Account (bleibt über die Jahre), Mitbringen per Haken, Sammlung für andere sichtbar schalten (Standard privat), andere wünschen sich Spiele | `…/2026-12-09-m4b-sammlung.md` |

Zusätzlich (nach Wunsch jh): optionales Passwort, Logo (O = Würfel, I = Spielfigur), Link-Kategorie **Orga-Team** (automatisch dabei, steht zuerst), Admin kann Links und Anmeldungen löschen.

**Accounts:** jh (Admin), Lukas (Admin). Keine Links, keine Anmeldungen (Testdaten gelöscht).

## Nächste Schritte

1. **M5 Rund machen** – Erinnerungsmail, Kalender-Datei (.ics), neue Ausgabe anlegen, Restgeld-Wahl, Übergabe an den Orga-Chef.
2. Kleinkram: Zusage-Mail einmal echt testen; deutsche Login-Mail-Vorlage (`supabase/templates/magic-link.html`) im Supabase-Dashboard unter Authentication → Emails → Magic Link einfügen.

## Wo was liegt

- **Spec:** `docs/superpowers/specs/2026-12-07-lomitz-event-portal-design.md`
- **Supabase-Projekt:** Ref `pfoyyhgxpkjibhuoexiu` (Account pluviodev). Secrets dort: `SMTP_USER`, `SMTP_PASS`, `SITE_URL` `BGG_TOKEN` (seit 09.12., BGG-Suche live geprüft).
- **Gmail der Orga:** lomitz.orga@gmail.com (App-Passwort nur als Secret).
- **GitHub-Variablen:** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (öffentlich).

## Auf einem anderen Rechner weitermachen

    gh auth switch --user pluviodev
    gh repo clone pluviodev/lomitz
    cd lomitz && npm install
    cp .env.example .env.local        # URL + Publishable Key eintragen (stehen in den GitHub-Variablen)

Für Datenbank/Functions/Tests zusätzlich (nicht im Repo, selbst anlegen):
- Supabase-CLI-Token in `~/.supabase/access-token` (supabase.com → Account → Access Tokens), dann `npx supabase link --project-ref pfoyyhgxpkjibhuoexiu`
- `.env.test.local` mit `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (Dashboard → API Keys)

## Fallen

- Neue Tabellen/Sichten in Migrationen **ausdrücklich granten** (Supabase macht das bei neuen Projekten nicht mehr); Sichten nur `select`. Migrationen fortlaufend nummerieren (zuletzt `…0011`).
- `npx supabase db push --remote --yes` · Abfragen: `npx supabase db query --remote --read-only "<eine Anweisung>"`.
- Edge Functions: `npm run deploy:functions` (`--no-verify-jwt`, Functions prüfen Login selbst). Gmail nur über Port 465.
- Push mit Workflow-Dateien: `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push` (als pluviodev).
- Svelte-Komponenten brauchen einen `<script>`-Block (sonst Fehler in svelte-check); TypeScript höchstens Version 6.
- Originalfotos (`assets/fotos-original/`) niemals committen.
