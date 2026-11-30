-- supabase/vuelta-atras/20261130T1600_r23f_relacion_del_mes.down.sql
--
-- Vuelta atrás de 20261130T1600_r23f_relacion_del_mes. Si ya hay alguna relación guardada, para: lo guardado es la
-- prueba de lo que se facturó y no se borra. Si no hay ninguna: fuera la tabla y las cuatro funciones nuevas. No había
-- nada antes que restaurar.

do $$ begin
  if to_regclass('public.conta_qbo_relacion_guardada') is not null and exists (select 1 from public.conta_qbo_relacion_guardada) then
    raise exception 'R23f: ya hay relaciones de cobros y facturas guardadas: son la prueba de lo facturado y no se borran. No se deshace.';
  end if;
end $$;

drop function if exists public.conta_qbo_relacion_guardar(uuid, date);
drop function if exists public.conta_qbo_relacion_del_mes(uuid, date);
drop function if exists public._conta_qbo_clave_tpv(timestamptz, numeric);
drop table if exists public.conta_qbo_relacion_guardada;
drop function if exists public._conta_qbo_relacion_no_cambia();
