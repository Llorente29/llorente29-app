-- scripts/conta/produccion/cuentas/fd12a-obligaciones.sql
--
-- FD12a · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1340 solo añade tablas y funciones nuevas: se mide que
-- el calendario de I01a que reutiliza (reglas de plazo y festivos) no se mueve, y las filas de las tablas nuevas (si
-- existen). Los catálogos son globales (sin account_id, regla 9): una fila con todo.
select clave, valor from (
  select 0 o, 'tax_form_deadline: filas · huella' clave,
         count(*) || ' · ' || left(md5(string_agg(concat_ws('|', form_code, cadence, period, months_after, day, direct_debit), ';' order by form_code, cadence, period)), 12) valor
    -- quieta: catálogo global sin created_at; solo lo escriben migraciones (I01a), nunca un proceso de la app
    from public.tax_form_deadline
  union all
  select 1, 'tax_holiday: filas · huella',
         count(*) || ' · ' || left(md5(string_agg(concat_ws('|', day, scope), ';' order by day, scope)), 12)
    -- quieta: catálogo global sin created_at; solo lo escribe la migración de festivos (scripts/conta/i01/festivos.mjs)
    from public.tax_holiday
  union all
  select 2, 'tablas nuevas de la FD12a: ' || coalesce(string_agg(c.relname, ', ' order by c.relname), 'ninguna todavía'),
         count(*)::text
    from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
   where c.relkind = 'r' and c.relname in ('conta_crm_cliente_modelo', 'conta_crm_cliente_modelo_periodo', 'conta_crm_plazo_regla', 'conta_crm_plazo_aeat')
) t order by o;
