-- supabase/vuelta-atras/20261223T0920_wdpn13_cn5c_faltan_en_los_dos.down.sql
-- CN5c · La vuelta atrás: el correo, de su respaldo; fuera la función nueva. Ningún dato cambia.
select public._restaurar_funcion('public.conta_erp10_cuadre_avisar(date, boolean)', '20261223T0920_wdpn13_cn5c_faltan_en_los_dos');
drop function if exists public.conta_erp10_cuadre_sociedad_cegid(uuid, integer[]);
