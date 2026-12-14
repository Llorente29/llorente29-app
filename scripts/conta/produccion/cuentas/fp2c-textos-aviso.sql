-- scripts/conta/produccion/cuentas/fp2c-textos-aviso.sql
--
-- FP2c · Textos del aviso (1230) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1230 no cambia filas: añade una columna que admite nulos y dos funciones. Se mide que los ajustes de recobro no se
-- mueven: por cuenta (regla 9), con corte fijo: lo cambiado antes del 14/12/2026 a las 00:00 de Madrid.
select 'cuenta ' || a.account_id || ' · ajustes de recobro' as clave, count(*)::text as valor
  from public.conta_recobro_ajuste a
 where a.cambiado_at < timestamptz '2026-12-14 00:00:00+01'
 group by a.account_id
 order by 1;
