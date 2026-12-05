-- supabase/migrations/20261209T2200_a21d_fuera_dos_asientos.sql
--
-- A21d · QBO, lo traído de ERP10 de 2026 (la carga 8b1f275b, en prueba): dos asientos que la conexión de ERP10 devuelve
-- pero que ERP10 NO cuenta en su mayor ni en su sumas y saldos (medido el 04/12 con el mayor de la 62900015 que sacó
-- Julio): el 3/2289 (14/05, «LIC 13036», 43,45) y el 3/2597 (02/07, «LICENCIA TAXI Nç», 32,25). Juntos, los 75,70 que
-- impedían darla por buena (572 y 62900015). En ERP10 se quedan como están (Julio, 04/12: «no podemos borrar nada»).
-- En Sumied quedan fuera de lo traído, igual que fuera de los libros de ERP10: el asiento y sus líneas se guardan enteros
-- en conta_traer_fuera (con el porqué) y salen de la carga. Se pueden ver; no suman.
-- cambia: journal_entry (2 en borrador de la carga) · prueba: supabase/staging/sql/20261209_a21d_fuera_dos_asientos_prueba.sql

create table if not exists public.conta_traer_fuera (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  carga uuid not null,
  entry_id uuid not null,
  asiento jsonb not null,
  lineas jsonb not null,
  porque text not null,
  quien text not null,
  el timestamptz not null default now()
);
alter table public.conta_traer_fuera enable row level security;
revoke all on public.conta_traer_fuera from anon, authenticated;

do $$
declare
  v_ids uuid[];
begin
  if not exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then return; end if;
  if (select status from public.import_run where id = '8b1f275b-f03e-4313-bf3c-cf0e46def7a6') is distinct from 'en_prueba' then
    raise exception 'A21d: la carga de 2026 de QBO ya no está en prueba.';
  end if;
  select array_agg(e.id) into v_ids from public.journal_entry e
   where e.import_run_id = '8b1f275b-f03e-4313-bf3c-cf0e46def7a6' and e.source_type = 'migrated' and e.status = 'borrador'
     and e.external_series = '3' and e.external_year = '2026'
     and ((e.external_number = '2289' and e.entry_date = date '2026-05-14') or (e.external_number = '2597' and e.entry_date = date '2026-07-02'));
  if coalesce(array_length(v_ids, 1), 0) <> 2 then
    raise exception 'A21d: esperaba los 3/2289 y 3/2597 en borrador en la carga; hay %.', coalesce(array_length(v_ids, 1), 0);
  end if;
  if (select sum(l.debit) from public.journal_line l where l.entry_id = any(v_ids)) <> 75.70 then
    raise exception 'A21d: los dos asientos no suman 75,70.';
  end if;
  insert into public.conta_traer_fuera (company_id, carga, entry_id, asiento, lineas, porque, quien)
  select e.company_id, e.import_run_id, e.id, to_jsonb(e),
         (select jsonb_agg(to_jsonb(l) order by l.position) from public.journal_line l where l.entry_id = e.id),
         'ERP10 lo devuelve por la conexión, pero no lo cuenta en su mayor ni en su sumas y saldos (medido el 04/12 con el mayor de la 62900015). En ERP10 se queda como está.',
         'Julio Gª Colón (A21d)'
    from public.journal_entry e where e.id = any(v_ids);
  delete from public.journal_entry where id = any(v_ids);
end $$;
