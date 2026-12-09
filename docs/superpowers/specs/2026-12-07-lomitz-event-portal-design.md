# Lomitz Event-Portal — Design

**Stand:** 07.12.2026 · **Projekt:** privat, Pluvio Dev (`pluviodev`) · **Ordner:** `C:\Users\jh\Desktop\Claude Projects\Lomitz`

## 1. Ziel

Ein Web-Portal für das jährliche **Brettspiel-Wochenende in Lomitz** (2027: Do 11. – So 14. März, LOMIZIL, Lomitz/Wendland). Es ersetzt das bisherige Google-Formular und den Mailverkehr per Hand:

- Anmeldung nur über **Einladungslinks**, danach hat jede Person einen kleinen **Account**
- Teilnehmer tragen ein, **welche Spiele sie mitbringen**, und sehen, was die anderen mitbringen
- **Infoseite + Ablaufplan** hinter dem Login
- Kommunikation per Mail (automatisch + Rundmail) und Neuigkeiten auf der Seite
- **Alles über den Admin-Account pflegbar**, nichts fest im Code (Preise, Plätze, Fristen, Texte, Fragen)

**Erfolg heißt:** Der Orga-Chef kann die Ausgabe 2027 komplett allein aufsetzen, Einladungen verschicken, Zu- und Absagen sowie Zahlungen verwalten, ohne Code anzufassen. Teilnehmer melden sich ohne Passwort an und finden alles an einem Ort.

### Bisherige Regeln (Formular 2025), jetzt als Einstellungen

- 35 Plätze. Wer **im Vorjahr dabei war und sich bis 31.01. anmeldet**, hat Vorrang. Danach gilt die Anmeldezeit, der Rest landet auf der Warteliste.
- 80 € pauschal, egal wann man anreist (3 Übernachtungen + 3 warme vegetarische Mahlzeiten). Bleibt Geld übrig, wählt jeder: zurück oder spenden.
- Absage nach dem **01.03.** ohne Ersatzperson bedeutet: Beteiligung an den schon angefallenen Kosten.
- Nach der Anmeldung schickt die Orga eine Nachricht „dabei“ oder „Warteliste“, bei „dabei“ mit Überweisungsdaten.
- Abgefragt wurden: Mail, Name, „Vorjahr dabei?“, Kochhilfe, Student*in, Kinder (keins/1/2/3/Sonstiges), Anmerkungen (Unverträglichkeiten).

## 2. Rollen

| Rolle | Darf |
|---|---|
| **Teilnehmer** | eigenen Status, eigene Angaben und Spiele pflegen. Sieht Info, Ablauf, alle Spiele, Teilnehmernamen und Neuigkeiten. Kann absagen. |
| **Orga-Helfer** | zusätzlich: alle Teilnehmer mit allen Angaben sehen und exportieren, Bezahlt-Haken setzen, Neuigkeiten posten |
| **Admin** (Orga-Chef) | zusätzlich: Einstellungen, Einladungslinks, Status setzen (dabei/Warteliste), Rundmails, Rollen vergeben, Ablaufplan, neue Ausgabe anlegen |

Rollen gelten global, also über die Jahre hinweg. Den ersten Admin trägt jh beim Aufsetzen ein.

## 3. Seiten und Abläufe

### Öffentlich (ohne Login)
- **Portal** (`/`): LOMIZIL-Foto im Duoton, darauf ein grüner Block „LOMITZ 2027“ mit Termin, E-Mail-Feld und Knopf „Login-Link schicken“. Hinweis: Anmeldung nur per Einladungslink. Sonst keine Inhalte.
- **Anmeldung** (`/#/einladung/<code>`): Formular mit Name, Mail, festen Feldern und den Zusatzfragen des Admins. Ist der Code ungültig, gesperrt oder aufgebraucht, erscheint eine freundliche Fehlerseite.

### Ablauf für Teilnehmer
1. Einladungslink öffnen und Formular abschicken.
2. Die Funktion `register` prüft den Code, legt Profil und Anmeldung an (Status **angemeldet**, Stammgast-Flag kommt vom Link-Typ) und schickt Login-Link plus Bestätigungsmail.
3. Die Orga setzt den Status auf **dabei** oder **Warteliste**. Die passende Mail geht automatisch raus (bei „dabei“ mit Betrag und Überweisungsdaten).
4. Bei einer Absage wird der Status **abgesagt**, und die Orga bekommt einen Nachrücker-Vorschlag. Nach dem Stichtag zeigt die Seite vorher einen Hinweis auf die Kostenregel.

### Nach dem Login
- **Mein Lomitz**: Kopfbild mit dem verwaschenen Spielabend-Foto und „Moin <Name>!“, Status-Kachel (Status, Zeitraum, Betrag, bezahlt, Überweisungsdaten sobald „dabei“), „Meine Spiele“ mit Knopf „+ Spiel eintragen“, Knopf „Absagen“. Nach dem Event: Auswahl „Restgeld zurück oder spenden“.
- **Meine Angaben**: Formularantworten ansehen und ändern. Account löschen ist möglich.
- **Info**: Infotext (Markdown, vom Admin gepflegt), Anfahrt, FAQ, Ablaufplan. Knopf **Kalender-Datei (.ics)**.
- **Spiele**: alle mitgebrachten Spiele mit BGG-Bild, Spielerzahl, Dauer und Komplexität. Filter nach Spielerzahl, maximaler Dauer und Komplexität. Doppelt mitgebrachte Spiele werden markiert („2× da: Mara, Tobi“). Pro Spiel gibt es die Knöpfe **„will ich spielen“** und **„kann ich erklären“** mit Zähler und Namen.
- **Teilnehmer**: Namen aller mit Status „dabei“.
- **Neuigkeiten**: Beiträge der Orga, neueste zuerst.

### Orga-Bereich (Helfer + Admin)
- **Teilnehmerliste**: alle Anmeldungen mit allen Angaben, filterbar nach Status, bezahlt, Kochhilfe, Kinder. Bezahlt-Haken. Export als CSV/XLSX, z. B. als Kochliste mit Unverträglichkeiten.
- **Neuigkeit schreiben**.

### Nur Admin
- **Einstellungen** der aktuellen Ausgabe: Titel, Termin (Start/Ende), Ort/Adresse, Plätze, Preise (normal + optional ermäßigt mit Bezeichnung, z. B. „Studierende“), Stammgast-Frist, Absage-Stichtag, Bankdaten (Empfänger, IBAN, Verwendungszweck-Muster), Infotext, FAQ, Erinnerung X Tage vorher.
- **Formularfragen**: feste Fragen an/aus (Kochhilfe, Kinder, Ermäßigung, Anmerkungen) und eigene Fragen hinzufügen (Typ: Text, Ja/Nein, Auswahl).
- **Ablaufplan**: Einträge mit Tag, Uhrzeit, Titel, Beschreibung anlegen, sortieren, löschen.
- **Einladungslinks**: anlegen (Bezeichnung, Typ Stammgast/normal, maximale Nutzung oder unbegrenzt), Link kopieren, Nutzung sehen, sperren.
- **Zusagen**: Anmeldungen vorsortiert nach der Wartelisten-Regel, mit Anzeige „frei: X von Y“. Status per Klick setzen, Mail geht automatisch raus. Bei einer Absage wird der Nächste vorgeschlagen.
- **Rundmail**: Empfängergruppe wählen (alle Angemeldeten, dabei, Warteliste, unbezahlt, Kochhelfer, Orga), Betreff und Text schreiben, Vorschau, senden. Rundmails erscheinen optional zusätzlich als Neuigkeit.
- **Rollen**: Personen zu Orga-Helfer oder Admin machen.
- **Neue Ausgabe**: kopiert die Einstellungen, den Ablaufplan als Vorlage und die Formularfragen in eine neue Ausgabe, die dann aktiv ist. Accounts und Rollen bleiben, Anmeldungen und Spiele-Listen starten leer. Alte Ausgaben bleiben nur für den Admin lesbar.

### Meine Sammlung (jh 09.12.26, Meilenstein 4b)
- Jeder Account hat eine **private Spielesammlung**, unabhängig von der Ausgabe (bleibt über die Jahre). Spiele kommen wie bisher per BGG-Suche oder freiem Namen hinein. **Kein Import** der BGG-Sammlung per Benutzername (jh: braucht man nicht).
- Für das Wochenende wählt man aus der Sammlung, **was man mitbringt**. Nur das landet im Spiele-Pool. Direkt eintragen ohne Sammlung bleibt möglich und legt das Spiel zugleich in der Sammlung an.
- **Einstellung pro Person:** „Meine Sammlung ist für andere sichtbar“ (ja/nein, Standard nein). Ist sie sichtbar, können andere Angemeldete sie ansehen und sich ein Spiel wünschen („Bring bitte … mit“). Der Besitzer sieht die Wünsche und entscheidet selbst.

**Später möglich, nicht in Version 1:** Zimmer- und Bettenverteilung. Das Datenmodell lässt das zu, weil sich eine Zuordnung an `registrations` hängen lässt.

## 4. Look

- **Richtung:** angelehnt an SPIEL Essen (eine Signalfarbe, sehr fette Schrift, große Bildfläche), aber eigenständig.
- **Farben:** Wendland-Grün `#CFE84A` (Signal), Waldgrün `#17352A` (Schrift, Navigation, Knöpfe), Weiß für Inhaltsflächen.
- **Logo:** Wortmarke LOMITZ in Outfit 900, das **O ist ein Würfel** (Fünf), das **I eine Mensch-ärgere-dich-nicht-Figur** (jh 07.12.). Komponente `src/components/Logo.svelte`, Favicon = Würfel.
- **Schrift:** Outfit (800/900 für Überschriften in Großbuchstaben, 400–600 für Text), selbst gehostet.
- **Fotos:** eigene Fotos im **Duoton** Waldgrün → Wendland-Grün.
  - Portal: LOMIZIL-Außenansicht.
  - Innen: Spielabend-Foto, so stark weichgezeichnet (Gauß-Radius 14 bei 1800 px), dass keine Person erkennbar ist.
  - Spieletisch-Foto für die Spiele-Seite.
  - Originale in `assets/fotos-original/`, aufbereitet per Skript (Graustufen, Autokontrast, `colorize`).
- **Kein** generischer Baukasten-Look: keine Lila-Verläufe, keine Emoji-Kacheln, keine weichen Schatten-Karten. Kanten, Linien und Farbflächen tragen das Layout.
- Mobil zuerst, weil die meisten den Link am Handy öffnen.
- Abgestimmte Mockups liegen nur lokal (`.superpowers/brainstorm/…/content/portal-innen-v2.html`, gitignored). Aufbereitete Fotos im Repo: `assets/fotos/` (Portal = LOMIZIL, Spieletisch, Spielabend verwaschen), Skript `tools/duotone.py`. Originale mit erkennbaren Personen (`assets/fotos-original/`) kommen **nie** ins öffentliche Repo.

## 5. Technik

### Aufbau
- **Frontend:** Svelte 5 + Vite + TypeScript, Single-Page-App mit **Hash-Routing** (`/#/…`), weil GitHub Pages keinen SPA-Fallback hat. Repo `pluviodev/lomitz`. Eine GitHub Action baut bei jedem Push auf `main` und deployt nach **GitHub Pages** (`pluviodev.github.io/lomitz`).
- **Backend:** eigenes, kostenloses **Supabase**-Projekt (Account pluviodev) mit Postgres, Auth, Edge Functions (Deno) und pg_cron.
- **Auth:** Supabase Magic-Link; **optional Passwort** (jh 07.12.): in „Meine Angaben“ festlegen, im Portal „Mit Passwort einloggen“. Passwort vergessen = per Login-Link rein und neu setzen. **Custom SMTP = Gmail-Konto der Orga** (smtp.gmail.com, App-Passwort), weil der eingebaute Supabase-Versand nur etwa 2 Mails pro Stunde schafft. Redirect-URL ist die Pages-Adresse.
- **Mails:** alle über dasselbe Gmail-Konto, also auch Antworten landen im Orga-Postfach. Gmail-Limit 500 pro Tag reicht.
- **Keepalive:** eine GitHub Action mit wöchentlichem Cron macht eine Leseabfrage auf das Projekt, weil kostenlose Projekte nach 7 Tagen Inaktivität pausieren.

### Datenmodell (Postgres)

```
editions        id, slug ('2027'), title, starts_on, ends_on, location, address,
                capacity, price_regular, price_reduced (null = keine Ermäßigung),
                reduced_label, returning_deadline, cancel_fee_after, bank_recipient,
                bank_iban, payment_reference_pattern, info_md, faq_md,
                reminder_days_before, form_config (jsonb: feste Felder an/aus +
                eigene Fragen), is_active, created_at
schedule_items  id, edition_id, day (date), time (text), title, description, sort
profiles        id (= auth.users.id), name, email, role ('participant'|'helper'|'admin'),
                collection_public (Standard false), created_at
invites         id, edition_id, code (zufällig, 10+ Zeichen), label, kind ('returning'|'normal'),
                max_uses (null = unbegrenzt), use_count, disabled, created_at
registrations   id, edition_id, profile_id, invite_id, is_returning, registered_at,
                status ('registered'|'confirmed'|'waitlist'|'cancelled'),
                price_category ('regular'|'reduced'), amount, paid, paid_at,
                answers (jsonb), cancelled_at, leftover_choice ('refund'|'donate'|null)
                UNIQUE(edition_id, profile_id)
games           bgg_id PK, name, year, image_url, thumb_url, min_players, max_players,
                playing_time, weight, fetched_at
collection_games id, profile_id, bgg_id (oder free_name ohne BGG-Treffer), note, created_at
                (Sammlung, ohne Ausgabe; ein BGG-Spiel einmal pro Person)
brought_games   id, registration_id, collection_id, created_at (Spieldaten aus der Sammlung)
game_wishes     collection_game_id, edition_id, profile_id, created_at
game_interest   brought_game_id, profile_id, kind ('play'|'teach'), PK über alle drei
news            id, edition_id, title, body_md, author_id, created_at
mail_log        id, edition_id, kind, to_profile_id, subject, sent_at, error
```

Die aktive Ausgabe ist die mit `is_active = true` (genau eine).

### Zugriffsregeln (RLS)
- Helfer: `is_orga()` = Rolle `helper` oder `admin`. Admin: `is_admin()`.
- `registrations`: eigene Zeile voll lesen. Orga liest alle. Für Teilnehmer gibt es die Sicht **`participants_public`** (nur Name + Status `confirmed`) ohne Antworten oder Bezahlstatus.
- Änderungen an `registrations`: Teilnehmer nur an `answers` und `leftover_choice` der eigenen Zeile sowie Absagen. `paid` setzt die Orga, `status` nur der Admin (über `set-status`).
- `brought_games` / `game_interest`: alle Angemeldeten lesen. Schreiben nur eigene Zeilen.
- `editions`, `schedule_items`, `invites`, `profiles.role`: lesen alle mit Login (`invites` nur Admin), schreiben nur Admin.
- `news`: alle lesen, Orga schreibt.
- Anonym (ohne Login): kein Tabellenzugriff. Die Eckdaten fürs Portal (Titel, Termin) liefert die Sicht `portal_info`.

### Edge Functions (Secrets nur dort, nie im Client oder Repo)
- **`register`** (öffentlich): Code prüfen (existiert, aktiv, nicht aufgebraucht, Ausgabe aktiv), Eingaben prüfen, Profil anlegen oder finden, Anmeldung anlegen, `use_count` hochzählen (in einer Transaktion, damit ein knapper Link nicht doppelt vergeben wird), Magic-Link + Bestätigungsmail.
- **`set-status`** (Admin): Status setzen und Mail auslösen (dabei / Warteliste / nachgerückt). Liefert danach den Nachrücker-Vorschlag.
- **`broadcast`** (Admin): Rundmail an eine Gruppe, einzeln verschickt (keine offenen Empfängerlisten), protokolliert in `mail_log`.
- **`bgg`** (angemeldet): Suche und Details von BoardGameGeek (XML-API mit registriertem App-Token), Ergebnis in `games` gespeichert. Gleiche `bgg_id` wird höchstens alle 30 Tage neu geladen.
- **`reminder`** (pg_cron, täglich): verschickt einmalig `reminder_days_before` Tage vor `starts_on` eine Erinnerung an alle mit „dabei“.
- Mailversand: SMTP über Gmail, Mail-Vorlagen als Markdown-Texte in der Ausgabe (Admin kann sie anpassen), Platzhalter wie `{name}`, `{betrag}`, `{iban}`, `{verwendungszweck}`.

### Reine Logik (gemeinsames TS-Modul `src/lib/core/`, ohne Abhängigkeit von UI oder DB, getestet)
- `sortForAdmission(regs, edition)`: Stammgast mit `registered_at ≤ returning_deadline` zuerst, dann alle nach `registered_at`.
- `nextFromWaitlist(regs, edition)`: Nachrücker-Vorschlag.
- `freeSeats(regs, edition)`.
- `amountFor(category, edition)`, `paymentReference(pattern, profile, edition)`.
- `cancelFeeApplies(now, edition)`.
- `findDuplicates(broughtGames)`, `filterGames(games, {players, maxTime, maxWeight})`.
- `buildIcs(edition, scheduleItems)`.
- `validateInvite(invite, now)`, `renderTemplate(tpl, vars)`.

## 6. Fehlerfälle

- **Ungültiger, gesperrter oder aufgebrauchter Link:** eigene Seite „Dieser Einladungslink gilt nicht (mehr) – melde dich bei der Orga“. Keine Rückschlüsse darauf, ob ein Code existiert.
- **Mail schon angemeldet (gleiche Ausgabe):** Hinweis „Du bist schon angemeldet – hier Login-Link anfordern“. Keine zweite Anmeldung.
- **Login-Link für unbekannte Mail:** dieselbe neutrale Meldung wie bei einer bekannten Mail („Falls es einen Account gibt, kommt gleich eine Mail“).
- **Mailversand schlägt fehl:** wird in `mail_log.error` festgehalten. Der Admin sieht in der Liste ein Warnzeichen und kann die Mail erneut senden. Die Statusänderung bleibt trotzdem bestehen.
- **BGG nicht erreichbar oder kein Treffer:** Spiel kann mit freiem Namen eingetragen werden (ohne Bild/Metadaten). Später lässt es sich mit BGG verknüpfen.
- **Supabase pausiert** (Keepalive versagt): Das Portal zeigt „Gerade nicht erreichbar“ statt einer weißen Seite. Die Wiederherstellung macht jh im Dashboard.

## 7. Tests

- **Vitest** für die reine Logik in `src/lib/core/` (Wartelisten-Regel inkl. Grenzfälle an der Frist, Nachrücker, Preise, Absage-Stichtag, Duplikate, Filter, ICS, Einladungsprüfung, Platzhalter). Geschrieben nach TDD.
- **RLS-Tests:** Node-Skript mit drei Test-Accounts (Teilnehmer, Helfer, Admin) gegen eine eigene **Test-Ausgabe** im Supabase-Projekt. Prüft, dass jede Rolle genau sieht und ändern darf, was sie soll (vor allem: Teilnehmer sehen keine fremden Antworten oder Bezahlstatus). Räumt hinterher auf.
- **Edge Functions:** Kernlogik als reine Funktionen getestet (Deno-Test bzw. aus `core` importiert). Danach ein echter Aufruf gegen das Projekt (falscher Code → 4xx, gültiger Code → Anmeldung).
- **Smoke-Test im Browser:** headless Chrome per CDP (vorhandenes Tooling): Portal lädt, Einladungs-Flow mit Test-Code, „Mein Lomitz“ rendert, Spiel eintragen, Admin setzt Status. Keine Konsolenfehler.
- **Build** in der GitHub Action, `svelte-check` + Vitest laufen vor jedem Deploy.

## 8. Inbetriebnahme (was von außen kommen muss)

| Was | Wer |
|---|---|
| Neues **Gmail-Konto** der Orga + **App-Passwort** (2FA nötig) | Orga / jh, direkt als Supabase-Secret eingetragen |
| **BGG-App-Registrierung** (Token für die XML-API) | jh |
| Neues **Supabase-Projekt** unter pluviodev | jh im Dashboard; Schema, Funktionen und Regeln kommen per Migration/CLI von mir |
| Repo `pluviodev/lomitz` + Pages aktivieren | ich (Push via GCM-Login pluviodev) |
| Ersten **Admin** (Orga-Chef) eintragen | jh nennt die Mail, danach vergibt der Admin die Rollen selbst |
| Echte Einladungen verschicken / echte Daten | **Orga**, nicht ich (ich baue nur die Funktionen und teste mit Test-Ausgabe/Test-Accounts) |

## 9. Bau-Reihenfolge (Meilensteine)

1. **Gerüst:** Repo, Vite/Svelte, Design-Grundlagen (Farben, Outfit, Duoton-Bilder), Pages-Deploy, Supabase-Projekt, Schema + RLS, Portal + Magic-Link-Login, Keepalive.
2. **Anmeldung:** Einladungslinks, `register`, Formular inkl. Admin-Fragen, „Mein Lomitz“, Meine Angaben, Absagen, Statusverwaltung + `set-status`-Mails, Wartelisten-Logik.
3. **Spiele:** BGG-Funktion + Cache, Spiele eintragen, Spiele-Seite mit Filtern, Duplikaten, „will spielen / kann erklären“.
4. **Orga & Admin:** Einstellungen, Ablaufplan, Info/FAQ, Neuigkeiten, Teilnehmerliste + Export, Bezahlt-Haken, Rundmail, Rollen.
4b. **Meine Sammlung:** private Sammlung, Mitbringen daraus wählen, Sichtbarkeit pro Person, Wünsche.
5. **Rund machen:** Erinnerungsmail, ICS, neue Ausgabe, Restgeld-Wahl, Fehlerseiten, Smoke-Test, Übergabe an den Orga-Chef.
