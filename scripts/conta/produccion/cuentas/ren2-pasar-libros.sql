-- scripts/conta/produccion/cuentas/ren2-pasar-libros.sql
--
-- REN2 (1800) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1800 solo añade una función: no se mueve ningún dato.
-- Se mide, por cuenta (regla 9) y con un corte fijo (19/12/2026 a las 18:00 de Madrid), las declaraciones y los datos de Renta.
select clave, valor from (
  select 1 o, 'cuenta ' || d.account_id || ' · declaraciones de Renta' clave, count(*)::text valor
    from public.conta_renta_declaracion d where d.creado_at < timestamptz '2026-12-19 18:00:00+01' group by d.account_id
  union all
  select 2, 'cuenta ' || t.account_id || ' · datos de Renta', count(*)::text
    from public.conta_renta_dato t where t.creado_at < timestamptz '2026-12-19 18:00:00+01' group by t.account_id
  union all
  select 3, 'todas las cuentas · declaraciones de Renta', count(*)::text from public.conta_renta_declaracion where creado_at < timestamptz '2026-12-19 18:00:00+01'
) x order by o, clave;
