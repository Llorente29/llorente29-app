-- scripts/conta/produccion/cuentas/a31-devuelto-despues.sql
-- A31 (0300 y 0310) · LO QUE CUENTA LA TANDA. SOLO LEE. Las tres funciones que cambian, la columna nueva y los cobros que
-- la 0310 deja con su día de devolución; y que lo cobrado de noviembre en QBO, al cerrarse, da lo de sus asientos.
select clave, valor from (
  -- quietas: solo las cambia esta tanda
  select 1 o, 'Huella de conta_qbo_relacion_del_mes' clave, md5(pg_get_functiondef('public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure)) valor
  union all
  select 2, 'Huella de _conta_gc_asientos_plan', md5(pg_get_functiondef('public._conta_gc_asientos_plan(uuid,date)'::regprocedure))
  union all
  select 3, 'Huella de conta_gc_asientos_preparar', md5(pg_get_functiondef('public.conta_gc_asientos_preparar(uuid,date,text)'::regprocedure))
  union all
  select 4, 'Columna devuelto_el de conta_gc_cobro',
         case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_gc_cobro' and column_name = 'devuelto_el') then 'está' else 'no está' end
  union all
  select 5, 'Disparador de la A31 en conta_gc_cobro',
         case when exists (select 1 from pg_trigger where tgname = 'a31_conta_gc_cobro_devuelto_el') then 'está' else 'no está' end
  union all
  -- quieta: solo la pone esta tanda (y después, el lector)
  select 6, 'Cobros devueltos o fallidos con su día de devolución (todas las empresas)',
         (select count(*)::text from public.conta_gc_cobro where estado not in ('confirmed', 'paid_out')
            and to_jsonb(conta_gc_cobro) ? 'devuelto_el' and to_jsonb(conta_gc_cobro)->>'devuelto_el' is not null)
  union all
  select 7, 'QBO · noviembre: GoCardless cobrado hoy (€)',
         (select coalesce(sum(importe), 0)::text from public.conta_gc_cobro where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
            and fecha >= '2026-11-01' and fecha < '2026-12-01' and estado in ('confirmed', 'paid_out'))
  union all
  select 8, 'QBO · noviembre: GoCardless cobrado al cerrarse (€)',
         (select coalesce(sum(importe), 0)::text from public.conta_gc_cobro g where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
            and g.fecha >= '2026-11-01' and g.fecha < '2026-12-01'
            and (g.estado in ('confirmed', 'paid_out') or (to_jsonb(g)->>'devuelto_el')::date >= date '2026-12-01'))
  union all
  -- quieta: los asientos de noviembre no se tocan
  select 9, 'QBO · noviembre: cobros de sus asientos (céntimos, _conta_x36_lo_del_mes)',
         public._conta_x36_lo_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', '2026-11-01')->>'cobros_cent'
) q order by o;
