-- supabase/vuelta-atras/20261130T2120_r23m_suplido_recibido_y_lineas.down.sql
--
-- Vuelta atrás de la 2120 (R23m): las tres funciones como estaban (desde su respaldo), fuera las funciones nuevas, la tabla
-- de las líneas y las columnas del suplido recibido, y la decisión vuelve a sus tres valores. PARA si ya hay alguna línea,
-- algún suplido recibido (decisión o «No se factura») o alguna decisión con cuenta: primero la vuelta atrás de la 2121.

do $vuelta$ begin
  if to_regclass('public.conta_banco_decision_linea') is not null and exists (select 1 from public.conta_banco_decision_linea) then
    raise exception 'R23m · 2120 vuelta atrás: ya hay cobros con varias líneas: primero la vuelta atrás de la 2121. No se quita nada.';
  end if;
  if exists (select 1 from public.conta_banco_decision where decision = 'suplido_recibido')
     or exists (select 1 from public.conta_factura_correccion where tipo = 'no_se_factura' and datos->>'motivo' = 'suplido_recibido' and deshecho_at is null) then
    raise exception 'R23m · 2120 vuelta atrás: ya hay suplidos recibidos apuntados: primero deshacerlos. No se quita nada.';
  end if;
end $vuelta$;
select public._restaurar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261130T2120_r23m_suplido_recibido_y_lineas');
select public._restaurar_funcion('public.conta_factura_correccion_guardar(uuid,date,text,integer,text,text,jsonb)', '20261130T2120_r23m_suplido_recibido_y_lineas');
select public._restaurar_funcion('public.conta_factura_correccion_deshacer(uuid,date,text,int,text,text)', '20261130T2120_r23m_suplido_recibido_y_lineas');
drop function if exists public.conta_banco_suplido_recibido_deshacer(uuid, text);
drop function if exists public.conta_banco_suplido_recibido(uuid, text, text, uuid);
drop function if exists public._conta_qbo_suplido_asiento_quitar(uuid);
drop function if exists public._conta_qbo_suplido_asiento(uuid, text, bigint, uuid, text, text);
drop function if exists public.conta_qbo_cuentas_555(uuid, text);
drop function if exists public._conta_qbo_cuenta_555(uuid, text, uuid, boolean, text);
drop function if exists public._conta_qbo_cuentas_555(uuid, text);
drop table if exists public.conta_banco_decision_linea;
alter table public.conta_banco_decision drop constraint if exists conta_banco_decision_suplido_check;
alter table public.conta_banco_decision drop constraint if exists conta_banco_decision_decision_check;
alter table public.conta_banco_decision add constraint conta_banco_decision_decision_check check (decision = any (array['paga_factura', 'facturar', 'no_es_cobro']));
alter table public.conta_banco_decision drop column if exists asiento_id;
alter table public.conta_banco_decision drop column if exists titular;
alter table public.conta_banco_decision drop column if exists cuenta_id;
