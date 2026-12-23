-- scripts/conta/produccion/cuentas/rs4-plazos.sql
--
-- RS4 · Pago a plazos (20261222T2100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2100 no escribe ninguna fila: no se mueve ningún ajuste, aviso ni suspensión. Por cuenta (regla 9; también las que tienen cero).
-- quieta: el ajuste del recobro solo lo cambia un administrador.
select 'cuenta ' || c.id || ' · ajustes del recobro' as clave, count(a.company_id)::text as valor
  from public.accounts c
  left join public.conta_recobro_ajuste a on a.account_id = c.id
 group by c.id
union all
-- quieta: los avisos de antes de la tanda.
select 'cuenta ' || c.id || ' · avisos', count(s.id)::text
  from public.accounts c
  left join public.conta_recobro_aviso s on s.account_id = c.id and s.creado_at < timestamptz '2026-12-22 21:00:00+01'
 group by c.id
union all
-- quieta: las suspensiones de antes de la tanda.
select 'cuenta ' || c.id || ' · suspensiones', count(s.id)::text
  from public.accounts c
  left join public.conta_recobro_suspension s on s.account_id = c.id and s.creado_at < timestamptz '2026-12-22 21:00:00+01'
 group by c.id
 order by 1;
