-- scripts/conta/produccion/cuentas/x38-erp10.sql
--
-- X38 · Lo que sale a ERP10, atado a su empresa de ERP10 (2310) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE, y
-- solo columnas que existen antes de la tanda. Por cuenta (regla 9). Corte fijo (W06): lo creado antes del 02/12/2026 a
-- las 23:00 de Madrid.
--   1. Regla 31: los envíos a ERP10, los lotes y la salida de cada empresa (código y encendida). La tanda no cambia ninguno:
--      añade dos columnas que admiten nulos, una tabla, dos disparadores (solo al insertar) y cambia salida_poner.
--   0. Y las tablas enteras, etiquetadas como tales (regla 9): dan su fila aunque estén vacías.
select clave, valor from (
  select 0 o, 'tabla entera · envíos a ERP10 (cuántos · huella)' clave,
         count(*) || ' · ' || coalesce(md5(string_agg(concat_ws('|', v.id, v.entry_id, v.clase, v.estado, v.erp10_serie, v.erp10_documento, v.lote_id), ',' order by v.id)), 'ninguno') valor
    from public.conta_erp10_envio v where v.creado_en < timestamptz '2026-12-02 23:00:00+01'
  union all
  select 0 o, 'tabla entera · lotes de la salida a ERP10 (cuántos · huella)' clave,
         count(*) || ' · ' || coalesce(md5(string_agg(concat_ws('|', l.id, l.company_id, l.mes, l.emitidas, l.recibidas, l.asientos), ',' order by l.id)), 'ninguno') valor
    from public.conta_erp10_salida_lote l where l.creado_en < timestamptz '2026-12-02 23:00:00+01'
  union all
  -- quieta: solo la escriben Ajustes › Salida a ERP10 (encender, código), que nadie toca durante el ensayo ni el real
  select 1 o, 'cuenta ' || z.account_id || ' · salida a ERP10 (empresas · encendidas · huella de código y largo)' clave,
         count(*) || ' · ' || count(*) filter (where z.encendida) || ' · ' || md5(string_agg(concat_ws('|', z.company_id, z.encendida, z.codigo_erp10, z.largo_subcuenta, z.desde), ',' order by z.company_id)) valor
    from public.conta_erp10_salida_empresa z group by z.account_id
) t order by o, clave;
