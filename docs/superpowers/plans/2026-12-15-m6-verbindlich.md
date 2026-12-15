# Meilenstein 6 – Vorab-Anmeldung + verbindliche Anmeldung mit Eckdaten

> jh-Vorgabe: keine Subagents → Ausführung **inline**.

**Ziel (jh 15.12.26):** Anmeldung über den Link wird zur **Vorab-Anmeldung** (Account + Portal, unverbindlich → Orga sieht früh, mit wie vielen sie rechnen muss). Pro Link stellt der Admin einen **Freischalt-Zeitpunkt** ein (jederzeit änderbar). Ab dann gibt es im Portal „**Ich bin wirklich dabei**“ – first come, first served. Wer einen Platz bekommt, hat ihn **48 h reserviert** und muss in der Zeit seine **Eckdaten** eintragen: Anreisetag, Abreisetag, pro Tag einen Dienst (oder nichts), **Lieblingsspiel, das man auf jeden Fall mitbringt** (Pflicht – damit jeder mindestens eins dabei hat). Erst danach „Dabei“ + Mail mit Beitrag/Kontodaten. Ohne Eckdaten nach 48 h verfällt der Platz → nächster auf der Warteliste rückt nach (wieder 48 h).

## Entscheidungen (mit jh geklärt)

- First come first served; ist alles voll → Warteliste in Klick-Reihenfolge.
- Verfallen = raus (Status „Verfallen“), wieder rein nur über die Orga.
- Beitrag/Kontodaten erst nach den Eckdaten.
- Dienste pflegt die Orga im Tool. Ein Dienst pro Tag (oder nichts). **Nur Angaben, keine Höchstzahl** (jh: „wir sammeln nur die Infos, die Pläne machen wir später“).
- **Eckdaten schon vorab ausfüllbar** (als Vorangemeldeter/auf der Warteliste). Wer sie beim Klick schon vollständig hat, ist sofort „Dabei“ (auch beim Nachrücken).
- Lieblingsspiel = mindestens ein mitgebrachtes Spiel ist Pflicht, keine Markierung. „Meine Sammlung“ + Wünsche raus aus der Oberfläche (Daten bleiben), Spiele-Seite zeigt nur Spiele von „Dabei“, Duplikate einmal.
- Kochhilfe-Frage im Anmeldeformular 2027 ausgeschaltet (Dienste ersetzen sie).
- Anreise- und Abreisetag (Tage der Ausgabe).
- Mail an alle Vorangemeldeten des Links, sobald die Freischaltung erreicht ist.
- Orga-Team-Link: sofort dabei (wie bisher), Eckdaten trotzdem eintragen, aber ohne Frist.
- Eckdaten bleiben änderbar (solange der Dienst an dem Tag nicht voll ist).
- Freischaltung verschieben: wer schon geklickt hat, behält Platz/Wartelistenplatz. Wird ein Zeitpunkt in die Zukunft gesetzt, geht die Freischalt-Mail zum neuen Zeitpunkt (erneut) raus.

## Datenmodell (Migration `20261215000014_verbindlich.sql`)

- `invites.opens_at timestamptz` (null = noch nicht festgelegt), `invites.open_mail_sent_at timestamptz`.
- `registrations.status` + `reserved`, `expired`; neue Spalten `committed_at`, `reserved_until`, `arrival_day date`, `departure_day date`, `details_done_at`, `favorite_collection_id → collection_games`.
- `duties (id, edition_id, name, sort)`, `duty_choices (registration_id, day, duty_id null = nichts)`.
- Sicht `my_opening` (eigene Freischaltung, über auth.uid()). `pool_games` zeigt anderen nur „Dabei“. `participants_public` unverändert (nur `confirmed`).
- RPCs (nur service_role): `commit_registration(p_profile)`, `save_details(p_profile, p_arrival, p_departure, p_choices)`, `admission_tick()` (Verfall + Nachrücken + fällige Freischaltungen, gibt Mail-Liste zurück). Platzvergabe mit `for update` auf der Ausgabe → keine Doppelvergabe.
- Wächter: `committed_at`, `reserved_until`, `details_done_at`, An-/Abreise, Lieblingsspiel nur über RPC/Admin.
- `new_edition` kopiert die Dienste.
- Cron `lomitz-admission` alle 5 Minuten → Function `admission`.

## Functions

- `register`: Mail „Vorab-Anmeldung“ mit Platzhalter `{freischaltung}`.
- Neu `admission` (Teilnehmer: `commit`, `details`; Cron: Tick). Mails: `open`, `reserved`, `waitlist`, `confirmed`, `expired`.
- `set-status`: Admin-„Dabei“ wie bisher, außerdem `reserved` (48 h neu) zulassen.

## Oberfläche

- **Mein Lomitz:** Zustände vorangemeldet (Termin / Countdown / Knopf mit Bestätigung), reserviert (Frist + Eckdaten-Formular), Warteliste, verfallen, dabei (Eckdaten-Zusammenfassung „ändern“).
- **Admin Einladungen:** Freischaltung beim Anlegen + je Link bearbeiten; Anzeige „Mail raus“.
- **Admin Dienste** (neuer Reiter): Dienste anlegen/umbenennen/löschen, Übersicht „Wer will wann was machen“ (vorab-Angaben markiert).
- **Zusagen:** Gruppen Dabei / Reserviert (Frist) / Warteliste (Klick-Reihenfolge) / Vorangemeldet / Verfallen / Abgesagt.
- **Teilnehmerliste + CSV:** An-/Abreise, Dienste, Lieblingsspiel.
- **Einstellungen:** Mail-Texte für die neuen Mails.

## Tests

Zusätzlich Lasttest `tests/functions/load.test.ts`: 50 gleichzeitige Klicks → keine Doppelvergabe.

Core-Logik (Tage, Freischalt-Status, Formular-Prüfung, Dienst-Belegung, CSV) mit Vitest; RLS/Function-Tests gegen das echte Projekt nur mit `@example.com`-Nutzern, aufräumen. Handy-Check der geänderten Seiten.
