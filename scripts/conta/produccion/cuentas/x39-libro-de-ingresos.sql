-- scripts/conta/produccion/cuentas/x39-libro-de-ingresos.sql
--
-- X39 · Cómo lleva ERP10 la contabilidad de cada empresa (plan general o libro de ingresos) · LO QUE CUENTA LA TANDA,
-- antes y después. SOLO LEE. La 1840 añade una tabla nueva y su función, y apunta en ella a la autónoma: no escribe en
-- ninguna tabla que ya exista. Se mide que no se mueve nada de la salida a ERP10 (el interruptor de cada empresa, los
-- lotes y las partidas), por cuenta (regla 9), y siempre una fila con todas las cuentas juntas. Corte fijo: lo cambiado
-- o creado antes del 02/12/2026 a las 18:40 de Madrid.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · salida a ERP10 por empresa: filas · huella (encendida, código, largo, desde)' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', z.account_id, z.company_id, z.encendida, z.codigo_erp10, z.largo_subcuenta, z.desde), ';' order by z.account_id, z.company_id)), 12), 'ninguna') valor
    from public.conta_erp10_salida_empresa z where z.cambiado_en < timestamptz '2026-12-02 18:40:00+01'
  union all
  select 0, null, 'todas las cuentas · lotes de la salida a ERP10: filas',
         count(*)::text from public.conta_erp10_salida_lote l where l.creado_en < timestamptz '2026-12-02 18:40:00+01'
  union all
  select 1, p.account_id, 'cuenta ' || p.account_id || ' · partidas salidas a ERP10: filas · huella (estado)',
         count(*) || ' · ' || left(md5(string_agg(concat_ws('|', p.id, p.estado), ';' order by p.id)), 12)
    from public.conta_erp10_salida_partida p
    join public.conta_erp10_salida_lote l on l.id = p.lote_id and l.creado_en < timestamptz '2026-12-02 18:40:00+01'
   group by p.account_id
) t order by o, account_id, clave;
