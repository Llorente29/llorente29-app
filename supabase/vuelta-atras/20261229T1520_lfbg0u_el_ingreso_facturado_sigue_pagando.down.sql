-- supabase/vuelta-atras/20261229T1520_lfbg0u_el_ingreso_facturado_sigue_pagando.down.sql
--
-- Vuelta atrás de la 20261229T1520: la función, desde su respaldo; y los ingresos que casó, como estaban (sin las cuotas que añadió).
-- OJO: con la función de antes, la pasada siguiente del banco vuelve a soltar las cuotas de los ingresos facturados el 29/12.
select public._restaurar_funcion('public.conta_banco_cobros_datos(uuid)', '20261229T1520_lfbg0u_el_ingreso_facturado_sigue_pagando');
delete from public.conta_banco_cobro_recibo x using public.conta_respaldo_lfbg0u_ingresos s where x.movement_id = s.movement_id and x.gc_id = any (s.recibos);
update public.conta_banco_cobro b set estado = a.estado, party_id = a.party_id, recargo = a.recargo, cobro = a.cobro, paga_facturas = a.paga_facturas, porque = a.porque, calculado_en = a.calculado_en
  from public.conta_respaldo_lfbg0u_ingresos s cross join lateral jsonb_populate_record(null::public.conta_banco_cobro, s.antes) a where b.movement_id = s.movement_id;
drop table public.conta_respaldo_lfbg0u_ingresos;
