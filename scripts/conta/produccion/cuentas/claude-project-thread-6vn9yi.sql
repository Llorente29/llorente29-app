-- scripts/conta/produccion/cuentas/claude-project-thread-6vn9yi.sql
--
-- UEV1 (1130) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Añade una columna nula a conta_estimacion_emitida y cambia dos funciones (misma firma). Ninguna fila se mueve. Se cuentan, por cuenta
-- (regla 9) y con un corte fijo (21/12/2026 a las 12:00 de Madrid): las emitidas traídas de ERP10 (filas · suma de bases), que no deben
-- cambiar, y cuántas funciones hay con cada nombre (mismo número: sin sobrecargas).
select clave, valor from (
  select 1 o, 'cuenta ' || e.account_id || ' · emitidas traídas de ERP10 (filas · suma de bases)' clave, count(*)::text || ' · ' || coalesce(sum(e.base), 0)::text valor
    from public.conta_estimacion_emitida e
   where e.creado_en < timestamptz '2026-12-21 12:00:00+01' group by e.account_id
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_impuesto_303_apuntes', 'conta_estimacion_traer_erp10_ingresos') group by p.proname
) t order by o, clave;
