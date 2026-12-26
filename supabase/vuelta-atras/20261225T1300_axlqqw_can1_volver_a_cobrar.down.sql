-- supabase/vuelta-atras/20261225T1300_axlqqw_can1_volver_a_cobrar.down.sql
-- Vuelta atrás de CAN1: las cuatro funciones byte a byte como estaban y fuera lo nuevo. Con alguna nota ya vuelta a cobrar se niega: sin su intento, su
-- clave volvería a ser la del cargo cancelado.
do $$ begin
  if exists (select 1 from public.conta_recibo where cargo_intento > 0) then
    raise exception 'CAN1 vuelta atrás: hay notas vueltas a cobrar tras cancelarse su cargo. Mira antes qué se hace con ellas.';
  end if;
end $$;
select public._restaurar_funcion('public._conta_cobro_factura_porque(uuid,text)', '20261225T1300_axlqqw_can1_volver_a_cobrar');
select public._restaurar_funcion('public._conta_cobro_cerrados(uuid,text)', '20261225T1300_axlqqw_can1_volver_a_cobrar');
select public._restaurar_funcion('public.conta_cobro_para_enviar(uuid,text)', '20261225T1300_axlqqw_can1_volver_a_cobrar');
select public._restaurar_funcion('public._conta_trabajo_extra_pausar_tras_devolucion()', '20261225T1300_axlqqw_can1_volver_a_cobrar');
drop function if exists public.conta_cobro_reabrir_cancelado(uuid, text, text);
alter table public.conta_recibo drop column if exists cargo_intento;
