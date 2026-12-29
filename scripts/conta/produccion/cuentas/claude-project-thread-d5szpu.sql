-- scripts/conta/produccion/cuentas/claude-project-thread-d5szpu.sql
--
-- ALT13 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE: ninguna cuenta contable cambia de madre.
select clave, valor from (
  select 1 o, 'todas las cuentas · subcuentas bajo una cuenta con hijas' clave, count(*)::text valor from public.company_account c
    join public.pgc_account p on p.plan = c.plan and p.code = c.template_code and p.valid_to is null and not p.is_leaf where c.created_at < timestamptz '2026-12-29 17:30:00+01'
  union all
  select 2, 'funciones ' || p.proname, count(*)::text from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('conta_alta_sociedad_comprobar', 'conta_traer_cargar', '_conta_traer_lo_nuevo') group by p.proname
) t order by o, clave;
