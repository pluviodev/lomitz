# Stand – Lomitz-Portal

**Zuletzt aktualisiert:** 20.12.2026 · **Live:** https://pluviodev.github.io/lomitz/

## Fertig und live

| Meilenstein | Inhalt | Plan |
|---|---|---|
| M1 Gerüst | Svelte-App auf GitHub Pages, Supabase-Schema + Zugriffsregeln, Login-Portal, Keepalive | `docs/superpowers/plans/2026-12-07-m1-geruest.md` |
| M2 Anmeldung | Einladungslinks, Anmeldeformular, Mein Lomitz (Status, Beitrag, Überweisung, Absagen), Meine Angaben, Admin: Einladungen + Zusagen, Mails über Gmail | `…/2026-12-07-m2-anmeldung.md` |
| M3 Spiele | Spiele eintragen (BGG-Suche oder Name), Spiele-Seite mit Filtern, Duplikaten, „will spielen / kann erklären“ | `…/2026-12-07-m3-spiele.md` |
| M4 Orga & Admin | Info-Seite (Infotext, Ort, Ablaufplan, FAQ, wer ist dabei), Neuigkeiten, Teilnehmerliste für die Orga (Filter, Bezahlt-Haken, CSV-Export), Admin-Einstellungen (Ausgabe, Preise, Bank, Texte, Formularfragen, Mail-Texte), Ablaufplan pflegen, Rollen vergeben, Rundmail (Edge Function `broadcast`) | `…/2026-12-09-m4-orga-admin.md` |
| M4b Meine Sammlung | Eigene Spielesammlung je Account (bleibt über die Jahre), Mitbringen per Haken, Sammlung für andere sichtbar schalten (Standard privat), andere wünschen sich Spiele | `…/2026-12-09-m4b-sammlung.md` |
| M5 Rund machen | Erinnerungsmail automatisch (pg_cron täglich 07:00 UTC → Function `reminder`, einmal pro Ausgabe), Kalender-Datei auf „Info“, „Neue Ausgabe“ in den Einstellungen, Restgeld-Wahl nach dem Wochenende, „Mail erneut senden“ bei Versandfehlern, Handy-Check aller Seiten (`tools/mobile-check.mjs`), Anleitung `docs/ORGA-ANLEITUNG.md` | `…/2026-12-09-m5-rund-machen.md` |
| FAQ & Haus (09.12.) | Seite „FAQ & Haus“: FAQ zum Aufklappen, Hausordnung, Spülmaschine, Checkliste vor der Abreise zum Abhaken (Haken nur auf dem Handy); Pflege im Admin-Reiter „FAQ & Haus“; Tabelle `info_sections`, wandert bei neuer Ausgabe mit. Inhalte 2027 aus den Word-Dateien eingetragen (Hausordnung ohne Mailadresse), FAQ-Entwurf mit 9 Fragen | – |
| Spielregeln (09.12.) | Lukas' Regel-Mail als 8 Abschnitte unter „Spielregeln & Haus“ (Anreise, Schlafen/Mitbringen, Spiele, Essen/Getränke, Alkohol/Rauchen, Ofen, Umgebung/Einkaufen, Aufräumen/Pfand); FAQ um Anreise, Mitbringen, Getränke ergänzt, Essen jetzt „vegan“; Adresse Alte Dorfstraße 24, 29491 Prezelle | – |
| M6 Verbindlich (15.12.) | Link-Anmeldung = **Vorab-Anmeldung**; je Link **Freischalt-Zeitpunkt** (änderbar) → Mail + Knopf „Ich bin wirklich dabei“, first come first served (Sperre, Lasttest 50 gleichzeitig OK), sonst Warteliste; **reserviert** für Eckdaten (seit 20.12. eine Woche, vorher 48 h) (An-/Abreise, Dienst je Tag oder nichts, mind. 1 Spiel), dann „Dabei“ + Kontodaten-Mail; Eckdaten schon vorab möglich → sofort dabei; Verfall + Nachrücken automatisch (pg_cron alle 5 Min → Function `admission`). Dienste nur Angaben (keine Höchstzahl), Admin-Reiter „Dienste“ mit Übersicht. **Sammlung + Wünsche aus der Oberfläche entfernt** (Daten bleiben), Spiele-Seite nur „Dabei“. Kochhilfe-Frage 2027 aus. Migrationen 0014–0017 (0016: Takt-Timeout 120 s; 0017: Orga-Link läuft wie alle, setzt `is_orga` + Rolle Orga-Helfer in `register`). Plätze 2027: 37. 0018: Orga-Helfer dürfen Rundmail, Dienste, Ablaufplan, FAQ & Haus (Admin-only bleiben Zusagen, Einladungen, allg. Einstellungen, Rollen). 0019: „Wer ist dabei“ auf Info entfernt, Sicht participants_public gelöscht – Teilnehmer sehen keine Namensliste | `…/2026-12-15-m6-verbindlich.md` |
| Forum + Mitfahren (15.12.) | Seiten `#/forum` (+ `#/forum/<id>`) und `#/mitfahren`, nur für „Dabei“ (+ Orga lesen/moderieren), Namen nur Vorname, keine Mails. Mitfahrt (Auto+Ort+Plätze / sucht ab Ort / selbst) Pflicht in den Eckdaten (save_details neu mit p_ride_*); Anfragen/Zusagen über RPCs `ride_request`/`ride_answer` (Plätze unter Sperre), Nachrichten je Anfrage. Offene Anfragen als Zahl im Menü. Teilnehmerliste/CSV mit Spalte Mitfahrt. Migration 0020 (Bestands-Eckdaten ohne Mitfahrt → `details_done_at` zurückgesetzt) | – |
| Feinschliff (16.12.) | „+ Spiel eintragen“ auf Mein Lomitz und Spiele öffnet ein Fenster über der Seite (Komponente `GameSheet`), kein Seitenwechsel mehr; Liste lädt danach neu. FAQ: Eintrag „Gibt es eine Sauna?“ (nach lomizil.de/sauna, 60 € extra, zahlt die Sauna-Gruppe) + Saunahandtuch in „Was muss ich mitbringen?“, „Welche Spiele…“ ohne Sammlung (nur DB). **Orga hat keine Eckdaten-Frist** (Migration 0022: reserviert ohne `reserved_until`, verfällt nie; Mail ohne Verfall-Satz, Hinweis auf Mein Lomitz) | – |
| Feinschliff (20.12.) | **Eckdaten-Frist eine Woche** statt 48 h (Migration 0023, Funktionen wie 0022). FAQ aufgeräumt (0024): „Wer bekommt einen Platz?“ nach M6, „Wie komme ich hin?“ verweist auf Mitfahren (ersetzt Spielregel „Anreise“), Doppeltes raus (ausführlichere Fassung bleibt), Hausordnung + Spülmaschine + Checkliste gelöscht (Pastorenhaus-Erwähnungen in den Spielregeln bleiben). Jetzt 8 FAQ + 7 Spielregel-Abschnitte. **Feste Plätze (0026, 21.12.):** Orga- und Stammgast-Links halten ihre Plätze fest (`held_seats` = Vorangemeldete/Warteliste aus diesen Links + deren ungenutzte Anmeldungen); beim Anlegen/Entsperren solcher Links höchstens so viele wie frei (`unpromisedSeats`). Normale Links unbegrenzt; beim Klick und beim Nachrücken bekommen Normale nur Plätze außerhalb von `held_seats`, Feste bis zur vollen Kapazität (rücken zuerst nach). Dienst „flexibel“ (0025, steht zuerst, Tage 11.–13.3.), An-/Abreise heißen „Voraussichtliche …“ | – |

Zusätzlich (nach Wunsch jh): optionales Passwort, Logo (O = Würfel, I = Spielfigur), Link-Kategorie **Orga-Team** (automatisch dabei, steht zuerst), Admin kann Links und Anmeldungen löschen.

**Accounts:** jh (Admin), Lukas (Admin). Keine Links, keine Anmeldungen (Testdaten gelöscht).

## Nächste Schritte (alles Bauen ist fertig – jetzt nur noch Orga/jh)

1. **Einstellungen füllen** (Orga): Bankdaten, Infotext, Ablaufplan; FAQ ergänzen (Parken, WLAN fehlen noch). Ohne Bankdaten steht in der Zusage-Mail keine IBAN.
2. **Zusage-Mail einmal echt testen** (jh): eigene Test-Anmeldung über einen Link, auf „Dabei“ setzen, Mail prüfen, Anmeldung + Link wieder löschen.
3. ~~Deutsche Login-Mail-Vorlage~~ – erledigt 20.12. (per Management-API gesetzt; Link mit `token_hash`, Scanner verbrauchen ihn nicht mehr). Spam-Hinweis nach Login-Link + Anmeldung steht in der App.
4. **Anleitung** `docs/ORGA-ANLEITUNG.md` an den Orga-Chef geben.
5. Bei jeder neuen/geänderten Seite: `node --env-file=.env.test.local tools/mobile-check.mjs <url> <ordner>` (90 % nutzen das Handy).

## Wo was liegt

- **Spec:** `docs/superpowers/specs/2026-12-07-lomitz-event-portal-design.md`
- **Supabase-Projekt:** Ref `pfoyyhgxpkjibhuoexiu` (Account pluviodev). Secrets dort: `SMTP_USER`, `SMTP_PASS`, `SITE_URL`, `BGG_TOKEN`, `CRON_SECRET`. **`CRON_SECRET` muss gleich dem Vault-Secret `lomitz_cron_secret` sein** (der Cron-Job schickt es mit) – beim Erneuern beide neu setzen.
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

- Core-Dateien, die eine Function importiert (z. B. `commitment.ts` in `register`), prüft `npm run check` nicht mit – nach Function-Deploy immer kurz aufrufen (BOOT_ERROR!).
- Lasttests nicht mit vielen Einzel-Logins (Supabase bremst Logins pro IP) – `tests/functions/load.test.ts` ruft die RPC direkt.
- Neue Tabellen/Sichten in Migrationen **ausdrücklich granten** (Supabase macht das bei neuen Projekten nicht mehr); Sichten nur `select`. Migrationen fortlaufend nummerieren (zuletzt `…0028`).
- `npx supabase db push --remote --yes` · Abfragen: `npx supabase db query --remote --read-only "<eine Anweisung>"`.
- Edge Functions: `npm run deploy:functions` (`--no-verify-jwt`, Functions prüfen Login selbst). Gmail nur über Port 465.
- Push mit Workflow-Dateien: `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push` (als pluviodev).
- Svelte-Komponenten brauchen einen `<script>`-Block (sonst Fehler in svelte-check); TypeScript höchstens Version 6.
- Originalfotos (`assets/fotos-original/`) niemals committen.
