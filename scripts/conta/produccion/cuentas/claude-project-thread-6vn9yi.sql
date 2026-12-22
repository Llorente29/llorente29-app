-- scripts/conta/produccion/cuentas/claude-project-thread-6vn9yi.sql
--
-- UEV2 (1900) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Cambia tres funciones del 349 (misma firma). Ninguna fila se mueve. Se cuentan, por cuenta (regla 9) y con un corte fijo
-- (22/12/2026 a las 19:00 de Madrid): las líneas de 349 guardadas (filas · suma de bases), que no deben cambiar, y cuántas funciones
-- hay con cada nombre (mismo número: sin sobrecargas).
select clave, valor from (
  select 1 o, 'cuenta ' || r.account_id || ' · líneas de 349 (filas · suma de bases)' clave, count(l.id)::text || ' · ' || coalesce(sum(case when l.frozen->>'base' ~ '^-?[0-9.]+$' then (l.frozen->>'base')::numeric end), 0)::text valor
    from public.tax_return r join public.tax_return_line l on l.tax_return_id = r.id
   where r.form_code = '349' and r.created_at < timestamptz '2026-12-22 19:00:00+01' group by r.account_id
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('_conta_349_lineas', 'conta_impuesto_349_calcular', 'conta_impuesto_349_fichero') group by p.proname
) t order by o, clave;
