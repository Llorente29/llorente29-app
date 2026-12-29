-- scripts/conta/produccion/cuentas/qbo-espera-devoluciones.sql
--
-- La 1000 (QBO espera a las devoluciones antes de facturar solo) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- No hace ni manda ninguna factura ni enciende nada: se mide que las llaves de la emisión sola y las facturas que ha hecho ella no se mueven, por
-- cuenta (regla 9; también las que tienen cero). La única fila que cambia es el ajuste de QBO (los 5 días).
-- quieta: las llaves solo las mueve una persona.
select 'cuenta ' || c.id || ' · llaves de la emisión sola encendidas' as clave, (count(*) filter (where q.emitir) + count(*) filter (where q.enviar))::text as valor
  from public.accounts c
  left join public.conta_qbo_solo q on q.account_id = c.id
 group by c.id
union all
-- quieta: con la llave de emitir apagada no pide ninguna.
select 'cuenta ' || c.id || ' · emisiones pedidas por la vuelta sola', count(e.id)::text
  from public.accounts c
  left join public.conta_qbo_emision e on e.account_id = c.id and e.plan->>'solo' = 'true'
 group by c.id
 order by 1;
