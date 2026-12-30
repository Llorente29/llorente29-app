-- scripts/conta/produccion/cuentas/ret4-base-de-la-retencion-d6f82e.sql
--
-- RET4 · LO QUE CUENTA LA TANDA (2200), antes y después. SOLO LEE. La función cambia una vez; sus permisos y las nueve facturas que retienen sobre parte de la base, no.
select clave, valor from (
  select 1 o, 'conta_erp10_recibidas_por_salir: da la base de la retención' clave,
    (strpos(pg_get_functiondef('public.conta_erp10_recibidas_por_salir(uuid, date)'::regprocedure), '''baseRetencion'', l.withholding_base') > 0)::text valor union all
  select 2, 'conta_erp10_recibidas_por_salir: cuántas hay con ese nombre', (select count(*)::text from pg_proc where proname = 'conta_erp10_recibidas_por_salir' and pronamespace = 'public'::regnamespace) union all
  select 3, 'conta_erp10_recibidas_por_salir: sus permisos', (select md5(coalesce(proacl::text, ''))::text from pg_proc where oid = 'public.conta_erp10_recibidas_por_salir(uuid, date)'::regprocedure) union all
  -- quieta: nueve asientos fijos ya validados, por su id (en staging no están: 0 · 0.00)
  select 4, 'Las nueve facturas: lo retenido y su base', (select count(*) || ' · ' || coalesce(sum(l.credit), 0) || ' · ' || coalesce(sum(l.withholding_base), 0) from public.journal_line l
     where l.withholding_model = '111' and l.entry_id in ('859a7677-48b5-4069-90e8-73fa90e3420c', '78d46f0c-5446-43c1-bc16-0bf4d0524f94', 'cf2d5ca3-e6cc-4409-a4f2-b71b1d4066ab', '5d5b41e6-1f71-46d0-a951-fb56c43daf8a',
       '804519e9-2b07-4052-a25a-5d21c6f72744', 'c727dd05-3b6b-45e7-a26e-254d51e1a06b', '804eefdd-bbee-436a-8be5-1d14f5f85170', 'f15f07b9-5067-4565-8130-c5af9cfacd1d', 'ca1c3417-56c7-4d66-a968-579d7fad852c'))
) t order by o;
