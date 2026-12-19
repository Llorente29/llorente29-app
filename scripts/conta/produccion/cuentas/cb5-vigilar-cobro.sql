-- scripts/conta/produccion/cuentas/cb5-vigilar-cobro.sql
--
-- CB5 (1800) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Añade 2 tablas, 1 función y 1 cron; no mueve ninguna fila de cobro.
select clave, valor from (
  select 1 o, 'tablas de CB5 (2 después)' clave, count(*)::text valor from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relname in ('conta_cobro_vigilancia_config', 'conta_cobro_vigilancia_foto')
  union all
  select 2, 'conta_cobro_vigilar (1 después)', count(*)::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_cobro_vigilar'
  union all
  select 3, 'fichas con cuota en enero de Anny (la vara de CB1, 59 medidas el 19/12)', coalesce((select count(*)::text from jsonb_array_elements(
    public._conta_cobro_comprobar_filas((select id from public.company where id::text like 'dc43e21d-%' and account_id <> '00000000-0000-0000-0000-000000000001' and created_at < timestamptz '2026-12-19 00:00:00+00' limit 1), '2027-01', null))), '0')
) q order by o;
