-- scripts/conta/produccion/cuentas/fp2d-calendario-suspension.sql
--
-- FP2d · Calendario y suspensión (1305) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1305 no cambia filas: añade una columna que admite nulos y dos funciones. Se mide que los ajustes de recobro no se
-- mueven: por cuenta (regla 9; también las que tienen cero, para que siempre haya medida), con corte fijo: lo cambiado
-- antes del 14/12/2026 a las 00:00 de Madrid.
select 'cuenta ' || c.id || ' · ajustes de recobro' as clave, count(a.company_id)::text as valor
  from public.accounts c
  left join public.conta_recobro_ajuste a on a.account_id = c.id and a.cambiado_at < timestamptz '2026-12-14 00:00:00+01'
 group by c.id
 order by 1;
