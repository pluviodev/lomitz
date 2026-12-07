-- Ausgangswerte = Regeln Formular 2025; der Orga-Chef ändert sie im Admin-Bereich.
insert into public.editions
  (slug, title, starts_on, ends_on, location, address, capacity, price_regular,
   returning_deadline, cancel_fee_after, is_active)
values
  ('2027', 'Lomitz 2027', '2027-03-11', '2027-03-14', 'LOMIZIL', 'Lomitz, Wendland',
   35, 80, '2027-01-31', '2027-03-01', true);
