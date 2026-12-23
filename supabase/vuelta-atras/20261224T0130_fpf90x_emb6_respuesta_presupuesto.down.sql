-- supabase/vuelta-atras/20261224T0130_fpf90x_emb6_respuesta_presupuesto.down.sql
-- Vuelta atrás de EMB6: las funciones del presupuesto, byte a byte como estaban, y fuera la respuesta del cliente.
-- Si algún cliente ha contestado, o tiene un enlace de un presupuesto por transferencia, se niega: se perdería lo que ha dicho.
do $$ begin
  if exists (select 1 from public.conta_crm_presupuesto where respuestas > 0)
     or exists (select 1 from public.conta_enlace_pago e join public.conta_crm_presupuesto b on b.id = e.presupuesto_id where b.forma = 'transferencia' and b.enviado_at is not null) then
    raise exception 'EMB6 vuelta atrás: hay clientes que ya han contestado o tienen su enlace. Hay que mirarlos a mano antes.';
  end if;
end $$;
select public._restaurar_funcion('public.conta_enlace_pago_ver(text)', '20261224T0130_fpf90x_emb6_respuesta_presupuesto');
select public._restaurar_funcion('public.conta_crm_presupuestos(uuid)', '20261224T0130_fpf90x_emb6_respuesta_presupuesto');
select public._restaurar_funcion('public.conta_crm_presupuesto_preparar(uuid,uuid,text,integer,text)', '20261224T0130_fpf90x_emb6_respuesta_presupuesto');
select public._restaurar_funcion('public._emb5_cobrado(uuid,integer,text)', '20261224T0130_fpf90x_emb6_respuesta_presupuesto');
drop function if exists public.conta_crm_presupuesto_responder(text, text, text);
drop function if exists public._emb6_dicho(uuid);
drop function if exists public._emb6_tarea(uuid, text);
delete from public.conta_enlace_pago e using public.conta_crm_presupuesto b where b.id = e.presupuesto_id and b.forma = 'transferencia' and b.enviado_at is null;
alter table public.conta_crm_presupuesto drop column if exists aceptado_at, drop column if exists rechazado_at, drop column if exists rechazo_motivo, drop column if exists respuestas;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
