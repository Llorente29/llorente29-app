-- supabase/vuelta-atras/20261130T2230_r23n_facturas_simplificadas.down.sql
--
-- Vuelta atrás de la 2230 (R23n): conta_venta_emitir y la relación del mes como estaban (desde su respaldo), fuera las
-- funciones nuevas, el disparador, la tabla de las simplificadas emitidas y la nota, y la decisión vuelve a sus cuatro
-- valores. PARA si ya hay alguna simplificada (decidida o emitida): primero la vuelta atrás de la 2231.

do $vuelta$ begin
  if exists (select 1 from public.conta_banco_decision where decision = 'simplificada')
     or (to_regclass('public.conta_qbo_simplificada_emitida') is not null and exists (select 1 from public.conta_qbo_simplificada_emitida)) then
    raise exception 'R23n · 2230 vuelta atrás: ya hay facturas simplificadas apuntadas o emitidas: primero la vuelta atrás de la 2231. No se quita nada.';
  end if;
  if to_regclass('public.conta_factura_pago_anterior') is not null and exists (select 1 from public.conta_factura_pago_anterior) then
    raise exception 'R23n · 2230 vuelta atrás: ya hay pagos anteriores apuntados: primero la vuelta atrás de la 2231. No se quita nada.';
  end if;
end $vuelta$;
select public._restaurar_funcion('public.conta_venta_emitir(uuid,text)', '20261130T2230_r23n_facturas_simplificadas');
select public._restaurar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261130T2230_r23n_facturas_simplificadas');
drop function if exists public.conta_qbo_simplificadas_emitir(uuid, text, jsonb, text);
drop function if exists public._conta_qbo_asiento_breve(uuid, uuid);
drop function if exists public._conta_qbo_clientes_varios(uuid);
drop function if exists public.conta_banco_simplificada_nota(uuid, text, text);
drop function if exists public.conta_banco_simplificada_deshacer(uuid, text);
drop function if exists public.conta_banco_simplificada(uuid, text, text, text, text);
drop function if exists public._conta_qbo_cobro_de(uuid, text);
drop function if exists public.conta_qbo_simplificadas_del_mes(uuid, text);
drop function if exists public._conta_qbo_simplificadas(uuid, date);
drop trigger if exists conta_banco_decision_simplificada_fija on public.conta_banco_decision;
drop function if exists public._conta_qbo_simplificada_fija();
drop table if exists public.conta_qbo_simplificada_emitida;
drop table if exists public.conta_factura_pago_anterior;
alter table public.conta_banco_decision drop constraint if exists conta_banco_decision_simplificada_check;
alter table public.conta_banco_decision drop constraint if exists conta_banco_decision_decision_check;
alter table public.conta_banco_decision add constraint conta_banco_decision_decision_check
  check (decision = any (array['paga_factura', 'facturar', 'no_es_cobro', 'suplido_recibido']));
alter table public.conta_banco_decision drop column if exists nota;
