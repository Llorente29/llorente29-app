-- scripts/conta/produccion/cuentas/espera-y-envio-automatico.sql
--
-- La 2200 (días de espera antes de facturar una nota y envío automático con su botón) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- No hace ni manda ninguna factura: se mide que los recibos facturados, los envíos y las llaves de la emisión sola no se mueven, por cuenta
-- (regla 9; también las que tienen cero). La única fila que cambia es el ajuste de la empresa de Anny (los 5 días).
-- quieta: un recibo solo se factura al seguir el cobro tras una lectura de GoCardless, de madrugada; y hoy ninguno está cobrado.
select 'cuenta ' || c.id || ' · recibos facturados' as clave, count(r.id)::text as valor
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id and r.invoice_id is not null
 group by c.id
union all
-- quieta: hasta la hora de la medida; lo que se envíe a mano después no entra.
select 'cuenta ' || c.id || ' · envíos de facturas antes del 26/12', count(e.id)::text
  from public.accounts c
  left join public.conta_factura_envio e on e.account_id = c.id and e.creado_at < timestamptz '2026-12-25 20:00:00+01'
 group by c.id
union all
-- quieta: las llaves solo las mueve una persona.
select 'cuenta ' || c.id || ' · llaves de la emisión sola encendidas', (count(*) filter (where q.emitir) + count(*) filter (where q.enviar))::text
  from public.accounts c
  left join public.conta_qbo_solo q on q.account_id = c.id
 group by c.id
 order by 1;
