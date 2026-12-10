-- supabase/vuelta-atras/20261210T0533_a19b_cuota_devuelta.down.sql
--
-- A19b · Vuelta atrás de la 20261210T0533, en orden inverso:
--   5. los recibos de diciembre de 2026 en adelante como estaban, fila a fila, desde su respaldo: fuera el historial que no
--      estaba, fuera los recibos que no estaban y los demás con sus valores de antes; y fuera los dos respaldos;
--   4. conta_impagados, la de antes, desde su respaldo (byte a byte);
--   3. la función de igualar, la de antes, desde su respaldo (byte a byte);
--   2 y 1. fuera las dos funciones nuevas.
-- PARA si falta el respaldo: sin él no se puede dejar como estaba.

do $$ begin
  if to_regclass('public.conta_recibo_control_a19b_respaldo') is null or to_regclass('public.conta_recibo_control_evento_a19b_respaldo') is null then
    raise exception 'A19b · vuelta atrás: falta el respaldo (conta_recibo_control_a19b_respaldo). No se toca nada.';
  end if;
end $$;

-- 5 · Los recibos de diciembre en adelante, como estaban
delete from public.conta_recibo_control_evento e
  using public.conta_recibo_control r
  where r.id = e.recibo_id and r.mes >= '2026-12'
    and not exists (select 1 from public.conta_recibo_control_evento_a19b_respaldo b where b.id = e.id);
delete from public.conta_recibo_control r
  where r.mes >= '2026-12'
    and not exists (select 1 from public.conta_recibo_control_a19b_respaldo b where b.id = r.id);
update public.conta_recibo_control r set
    account_id = b.account_id, company_id = b.company_id, party_id = b.party_id, mes = b.mes, estado = b.estado,
    previsto_cent = b.previsto_cent, mandado_cent = b.mandado_cent, cobrado_cent = b.cobrado_cent, devuelto_cent = b.devuelto_cent,
    sin_cargo = b.sin_cargo, devuelto_el = b.devuelto_el, motivo_devuelto = b.motivo_devuelto, lineas = b.lineas,
    igualado_at = b.igualado_at, cambiado_at = b.cambiado_at, forma_pago = b.forma_pago, arrastrado_cent = b.arrastrado_cent,
    recargo_cent = b.recargo_cent, cobrado_el = b.cobrado_el, anulado_motivo = b.anulado_motivo
  from public.conta_recibo_control_a19b_respaldo b
  where b.id = r.id;
do $$ begin
  if (select count(*) from public.conta_recibo_control where mes >= '2026-12') <> (select count(*) from public.conta_recibo_control_a19b_respaldo) then
    raise exception 'A19b · vuelta atrás: los recibos de diciembre en adelante no han quedado como en el respaldo.';
  end if;
end $$;
drop table public.conta_recibo_control_evento_a19b_respaldo;
drop table public.conta_recibo_control_a19b_respaldo;

-- 4 · Impagados, la de antes
select public._restaurar_funcion('public.conta_impagados(uuid,date)', '20261210T0533_a19b_cuota_devuelta');

-- 3 · Igualar, la de antes
select public._restaurar_funcion('public.conta_recibos_control_igualar(uuid,text)', '20261210T0533_a19b_cuota_devuelta');

-- 2 y 1 · Las dos funciones nuevas (ya no las usa nadie)
drop function if exists public._conta_recibo_lo_que_tenia(public.conta_recibo_control);
drop function if exists public._conta_cuota_devuelta_pagada(uuid, text);
