-- supabase/vuelta-atras/20261223T2100_8fw50o_dia_por_la_conexion.down.sql
-- Vuelta atrás de la 20261223T2100: las once funciones, de sus respaldos, y fuera las dos nuevas. La columna `partes` se va si está vacía; si algún día ya
-- salió repartido se queda, porque es lo único que dice qué facturas suyas hay en ERP10 (y entonces, antes de volver atrás, mirar esos días:
-- volverían a traerse como nuevas).
select public._restaurar_funcion('public.conta_erp10_clientes_tpv(uuid,date,text)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._restaurar_funcion('public.conta_erp10_dias_tpv_libro(uuid,date)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._restaurar_funcion('public.conta_erp10_lote_apuntar(uuid,date,jsonb,jsonb,text)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._restaurar_funcion('public.journal_entry_anular(uuid,text,date,text)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._restaurar_funcion('public.conta_asiento_por_que_no_borrar(uuid)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._restaurar_funcion('public.conta_erp10_cuadre_sociedad_asientos(uuid,date,date)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._restaurar_funcion('public.conta_erp10_cambios_comparar(uuid,date,date,jsonb,text[])', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._restaurar_funcion('public._conta_erp10_traida_sola_esta(uuid,text)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._restaurar_funcion('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._restaurar_funcion('public._conta_traer_lo_nuevo_conocidos(uuid,date,date)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._restaurar_funcion('public.conta_erp10_por_salir(uuid,date)', '20261223T2100_8fw50o_dia_por_la_conexion');
drop function if exists public.conta_erp10_dias_tpv_ventas(uuid, date);
drop function if exists public._conta_erp10_es_parte(uuid, text);
do $do$ begin
  if exists (select 1 from public.conta_erp10_envio where partes is not null) then
    raise notice 'R16b: hay días del TPV repartidos en ERP10; conta_erp10_envio.partes se queda.';
  else
    alter table public.conta_erp10_envio drop column if exists partes;
  end if;
end $do$;
