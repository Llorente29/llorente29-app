-- scripts/conta/produccion/cuentas/c7a-embudo-cobros.sql
--
-- C7a · El embudo «Cobros» del CRM (0920) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0920 no cambia filas que existan: crea el ajuste por empresa (apagado de serie, sin filas) y añade disparadores que
-- solo actúan cuando una empresa lo enciende. Se mide que las notas, sus eventos, los avisos, las suspensiones, las
-- fichas y las tareas del CRM no se mueven: por cuenta (regla 9; también las que tienen cero).
-- quieta: un recibo solo lo crea «Preparar el cobro» (lo pulsa una persona), nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · notas de cargo (recibos)' as clave, count(r.id)::text as valor
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id
 group by c.id
union all
-- quieta: los eventos se cuentan hasta antes de la tanda (los nuevos los escribe el cobro).
select 'cuenta ' || c.id || ' · eventos de las notas', count(e.id)::text
  from public.accounts c
  left join public.conta_recibo_evento e on e.account_id = c.id and e.cuando < timestamptz '2026-12-17 09:00:00+01'
 group by c.id
union all
-- quieta: los avisos de impagado, hasta antes de la tanda.
select 'cuenta ' || c.id || ' · avisos de impagado', count(a.id)::text
  from public.accounts c
  left join public.conta_recobro_aviso a on a.account_id = c.id and a.creado_at < timestamptz '2026-12-17 09:00:00+01'
 group by c.id
union all
-- quieta: las suspensiones de cliente, hasta antes de la tanda.
select 'cuenta ' || c.id || ' · clientes suspendidos', count(s.id)::text
  from public.accounts c
  left join public.conta_cliente_suspension s on s.account_id = c.id and s.desde_at < timestamptz '2026-12-17 09:00:00+01'
 group by c.id
union all
-- quieta: las fichas del CRM creadas antes de la tanda (la copia de Bitrix crea más: se corta por fecha).
select 'cuenta ' || c.id || ' · fichas del CRM', count(x.id)::text
  from public.accounts c
  left join public.conta_crm_registro x on x.account_id = c.id and x.creado_at < timestamptz '2026-12-17 09:00:00+01'
 group by c.id
union all
-- quieta: las tareas del CRM creadas antes de la tanda.
select 'cuenta ' || c.id || ' · tareas del CRM', count(t.id)::text
  from public.accounts c
  left join public.conta_crm_tarea t on t.account_id = c.id and t.creado_at < timestamptz '2026-12-17 09:00:00+01'
 group by c.id
 order by 1;
