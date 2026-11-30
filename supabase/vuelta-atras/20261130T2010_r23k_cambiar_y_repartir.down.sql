-- supabase/vuelta-atras/20261130T2010_r23k_cambiar_y_repartir.down.sql
--
-- Vuelta atrás de la 2010 (R23k): conta_qbo_relacion_del_mes como la dejó el R23f (desde su respaldo) y fuera las dos
-- funciones internas y la tabla de lo cambiado. PARA si ya hay algún cobro repartido o algún cambio apuntado: sin la
-- relación nueva, un cobro repartido no cuadraría; eso se deshace antes, a mano y con su porqué.

do $vuelta$ begin
  if to_regclass('public.conta_qbo_cambio_cliente') is not null and exists (select 1 from public.conta_qbo_cambio_cliente) then
    raise exception 'R23k · 2010 vuelta atrás: ya hay cambios de cliente o repartos apuntados: no se quita nada.';
  end if;
  if exists (select 1 from public.conta_cegid_incidencia where gc_cobro_id like '%:reparto' and estado in ('mandando', 'mandada', 'facturada')) then
    raise exception 'R23k · 2010 vuelta atrás: hay cobros repartidos vivos: no se quita nada.';
  end if;
end $vuelta$;
select public._restaurar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261130T2010_r23k_cambiar_y_repartir');
drop function if exists public._conta_qbo_partir_linea(uuid, bigint, bigint, int, bigint, bigint, text);
drop function if exists public._conta_qbo_cambio_apuntar(uuid, text, text, text, int, int, text[], bigint, text);
drop table if exists public.conta_qbo_cambio_cliente;
