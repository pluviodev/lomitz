-- Dienst „flexibel“ für alle, die noch nicht wissen, wobei sie helfen: steht in der Auswahl zuerst
-- und gilt an allen Tagen, an denen bisher ein Dienst gebraucht wird (in „Dienste“ änderbar).
insert into public.duties (edition_id, name, sort, days)
select e.id, 'flexibel', (select coalesce(min(sort), 0) - 1 from public.duties where edition_id = e.id),
  (select array_agg(distinct x order by x) from public.duties d, unnest(d.days) x where d.edition_id = e.id)
from public.editions e
where e.is_active
  and not exists (select 1 from public.duties where edition_id = e.id and lower(name) = 'flexibel');
