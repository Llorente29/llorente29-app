-- scripts/conta/produccion/cuentas/claude-project-thread-d5szpu.sql
--
-- SOC4 · El plan y los enlaces de las sociedades ya dadas de alta, antes y después. SOLO LEE. Con corte de fecha, para que lo que entra solo no pare el ensayo.
with e as materialized (select s.company_id c, s.codigo from public.conta_alta_sociedad s where s.estado = 'dentro' and s.dentro_en < timestamptz '2026-12-26 10:30:00+00')
select clave, valor from (
  select 1 o, 'sociedades ya dentro' clave, count(*)::text valor from e
  union all select 2, 'sus cuentas del plan', count(*)::text from public.company_account a join e on e.c = a.company_id where a.created_at < timestamptz '2026-12-26 10:30:00+00'
  union all select 3, 'sus enlaces y los de proveedor', count(*) || ' · ' || count(*) filter (where l.entity = 'supplier') from public.company_account_link l join e on e.c = l.company_id where l.created_at < timestamptz '2026-12-26 10:30:00+00'
) t order by o;
