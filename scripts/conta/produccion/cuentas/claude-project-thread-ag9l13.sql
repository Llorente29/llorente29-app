-- scripts/conta/produccion/cuentas/claude-project-thread-ag9l13.sql
--
-- VEN1 · Lo que se ha copiado de ERP10 y lo que toca la tanda. SOLO LEE. Solo recuentos y sumas (T11), siempre las mismas filas. Con corte de fecha
-- (lo que entró antes del 26/12/2026 a las 8:00 de Madrid), para que lo que entra solo cada día no pare el ensayo. La huella de las compras copiadas
-- cuenta todas menos la que se corrige: antes y después tiene que ser la misma.
with compras as materialized (
  select s.id, s.tax_base_total b, s.tax_total c, s.grand_total t, s.id = '4f389611-c851-4a9c-8138-9fc640ad135d' la_270
    from public.supplier_invoice s where s.source = 'traida' and s.created_at < timestamptz '2026-12-26 07:00:00+00'),
ventas as materialized (
  select e.id, e.base, e.iva, e.total, e.grupo from public.conta_estimacion_emitida e where e.creado_en < timestamptz '2026-12-26 07:00:00+00')
select clave, valor from (
  select 1 o, 'compras copiadas de ERP10 (sin la 270)' clave, count(*)::text valor from compras where not la_270
  union all select 2, 'su cuota, sumada', sum(c)::text from compras where not la_270
  union all select 3, 'huella de base, cuota y total de todas ellas', md5(string_agg(concat_ws('|', id, b, c, t), ',' order by id)) from compras where not la_270
  union all select 4, 'cuota de la 270', max(c)::text from compras where la_270
  union all select 5, 'ventas copiadas de ERP10', count(*)::text from ventas
  union all select 6, 'huella de base, cuota, total y grupo de todas ellas', md5(string_agg(concat_ws('|', id, base, iva, total, grupo), ',' order by id)) from ventas
  union all  -- quieta: el catálogo de grupos de ERP10 solo lo cambian las migraciones
  select 7, 'grupo 06 de ingresos: casilla y si no computa', max(coalesce(casilla_130, '-') || ' ' || no_computa::text) from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = '06'
) t order by o;
