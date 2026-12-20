-- FAQ & Haus aufräumen (jh 20.12.): Platzvergabe nach M6, Anreise → Mitfahrbörse, Doppeltes raus (ausführlichere Fassung bleibt),
-- Hausordnung + Spülmaschine (gelten fürs Pastorenhaus) und Checkliste vor der Abreise gelöscht. Nur Ausgabe 2027.

update public.info_sections set body_md = $md$Es gibt 37 Plätze. Mit deinem Einladungslink meldest du dich erst einmal **vorab** an. Zu einem festen Zeitpunkt (steht auf **Mein Lomitz**) wird die verbindliche Anmeldung freigeschaltet – du bekommst eine Mail und tippst auf „Ich bin wirklich dabei“. Wer zuerst tippt, bekommt einen Platz; sind alle vergeben, kommst du auf die Warteliste und rückst automatisch nach, wenn jemand absagt.

Mit Platz hast du eine Woche Zeit für deine Eckdaten (An- und Abreise, Mitfahrt, Dienst, mindestens ein Spiel) – danach bist du dabei. Tipp: Trag die Eckdaten schon vorab ein, dann bist du beim Tippen sofort dabei.$md$
where id = '0d37b2ee-c981-4f2b-b94e-247854033f73';

update public.info_sections set body_md = $md$Adresse: **Alte Dorfstraße 24, 29491 Prezelle**. Bitte bildet so viele Fahrgemeinschaften wie möglich! Unter **Mitfahren** im Portal siehst du, wer mit dem Auto kommt und noch Plätze frei hat oder wer eine Mitfahrt sucht – dort fragst du an und sprichst alles per Nachricht ab.

Einkaufen am besten unterwegs (großes Kaufland in Wittenberge, 40 Minuten vor Lomitz). Fahrt bitte schön vorsichtig und langsam!$md$
where id = '8339a943-41c7-4bd3-9ebc-8ea52a4056db';

update public.info_sections set body_md = $md$Sobald du dabei bist, stehen Betrag, Bankverbindung und Verwendungszweck auf **Mein Lomitz** und in der Mail.$md$
where id = 'ad9896d0-d92a-49ca-9c3b-95458ae7ea04';

-- Saunahandtuch aus der gelöschten FAQ „Was muss ich mitbringen?“ übernehmen
update public.info_sections set body_md = replace(body_md, E'- Handtücher\n', E'- Handtücher (und ein Saunahandtuch, wenn du in die Sauna willst)\n')
where id = '555f4fa6-fdc6-4747-b79b-701a9f03d600';

delete from public.info_sections where id in (
  '1814d978-ad5b-4c44-934a-e1113d034a8d', -- Spielregel „Anreise & Fahrgemeinschaften“ → steckt jetzt in FAQ „Wie komme ich hin?“
  '9a30723d-8a00-474b-b421-c88e53ab8b98', -- FAQ „Was muss ich mitbringen?“ → „Schlafen & Mitbringen“
  '8ade2abf-b1e6-485e-a515-b2a8c311f731', -- FAQ „Brauche ich Bettwäsche …“ → „Schlafen & Mitbringen“
  'd4a13eff-2ab3-4b04-a5d4-deaa72e555ee', -- FAQ „Gibt es Getränke vor Ort?“ → „Essen & Getränke“
  '97590188-70a3-4f1e-a42c-2fb25d0fa9cb', -- FAQ „Darf ich im Haus rauchen?“ → „Alkohol & Rauchen“
  '52cf1926-e38a-402a-80ca-e38d02e9a74e', -- FAQ „Darf ich meinen Hund mitbringen?“ → „Umgebung & Einkaufen“ (Tiere)
  '85ff817b-12af-486c-b296-db347ba0fdd2', -- Hausordnung (Pastorenhaus)
  'cc0189d1-28fc-4201-a01b-2a2711de47e7', -- Spülmaschine (Pastorenhaus)
  '52ad7859-9fa1-46c3-9e51-7a253ed6e590'  -- Checkliste vor der Abreise
);
