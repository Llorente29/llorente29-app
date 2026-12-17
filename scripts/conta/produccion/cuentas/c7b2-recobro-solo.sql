-- scripts/conta/produccion/cuentas/c7b2-recobro-solo.sql
--
-- C7b PR 2 · El recobro arranca solo (1330) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1330 no cambia filas que existan: cambia funciones, añade una columna con nulo y un reloj. Se mide que los ajustes del recobro,
-- los avisos de impagado, las suspensiones, las tarjetas de Cobros y sus tareas no se mueven: por cuenta (regla 9; también las que
-- tienen cero).
-- quieta: el ajuste del recobro solo lo cambia un administrador.
select 'cuenta ' || c.id || ' · ajustes del recobro' as clave, count(a.company_id)::text as valor
  from public.accounts c
  left join public.conta_recobro_ajuste a on a.account_id = c.id
 group by c.id
union all
-- quieta: los avisos de impagado, hasta antes de la tanda.
select 'cuenta ' || c.id || ' · avisos de impagado', count(a.id)::text
  from public.accounts c
  left join public.conta_recobro_aviso a on a.account_id = c.id and a.creado_at < timestamptz '2026-12-17 14:00:00+01'
 group by c.id
union all
-- quieta: las suspensiones de cliente, hasta antes de la tanda.
select 'cuenta ' || c.id || ' · clientes suspendidos', count(s.id)::text
  from public.accounts c
  left join public.conta_cliente_suspension s on s.account_id = c.id and s.desde_at < timestamptz '2026-12-17 14:00:00+01'
 group by c.id
union all
-- quieta: las tarjetas de Cobros, hasta antes de la tanda (el encendido de una empresa trae las suyas).
select 'cuenta ' || c.id || ' · tarjetas de Cobros', count(x.id)::text
  from public.accounts c
  left join public.conta_crm_registro x on x.account_id = c.id and x.externo_crm = 'sumied_cobros' and x.creado_at < timestamptz '2026-12-17 14:00:00+01'
 group by c.id
union all
-- quieta: las notas de cargo (recibos), que solo crea «Preparar el cobro».
select 'cuenta ' || c.id || ' · notas de cargo (recibos)', count(r.id)::text
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id
 group by c.id
 order by 1;
