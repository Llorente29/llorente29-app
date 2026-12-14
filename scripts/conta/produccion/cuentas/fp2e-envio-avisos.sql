-- scripts/conta/produccion/cuentas/fp2e-envio-avisos.sql
--
-- FP2e · Envío de los avisos (1352) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1352 no cambia filas: añade una columna que admite nulos, dos tablas vacías y tres funciones. Se mide que los avisos
-- de recobro no se mueven: por cuenta (regla 9; también las que tienen cero, para que siempre haya medida), con corte fijo:
-- lo creado antes del 14/12/2026 a las 00:00 de Madrid.
select 'cuenta ' || c.id || ' · avisos de recobro' as clave, count(a.id)::text as valor
  from public.accounts c
  left join public.conta_recobro_aviso a on a.account_id = c.id and a.creado_at < timestamptz '2026-12-14 00:00:00+01'
 group by c.id
 order by 1;
