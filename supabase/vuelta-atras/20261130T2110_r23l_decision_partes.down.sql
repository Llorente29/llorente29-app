-- supabase/vuelta-atras/20261130T2110_r23l_decision_partes.down.sql
--
-- Vuelta atrás de la 2110 (R23l): conta_qbo_relacion_del_mes como la dejó el R23k (desde su respaldo) y fuera la tabla de
-- las partes. PARA si ya hay alguna parte apuntada: sin la relación nueva, ese cobro no saldría en sus facturas; primero
-- la vuelta atrás de la tanda que las puso (la 2111).

do $vuelta$ begin
  if to_regclass('public.conta_banco_decision_parte') is not null and exists (select 1 from public.conta_banco_decision_parte) then
    raise exception 'R23l · 2110 vuelta atrás: ya hay partes apuntadas (lo que un cobro paga de cada factura): primero la vuelta atrás de la 2111. No se quita nada.';
  end if;
end $vuelta$;
select public._restaurar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261130T2110_r23l_decision_partes');
drop table if exists public.conta_banco_decision_parte;
