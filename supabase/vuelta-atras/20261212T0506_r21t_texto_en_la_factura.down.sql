-- supabase/vuelta-atras/20261212T0506_r21t_texto_en_la_factura.down.sql
--
-- Vuelta atrás de la 0506 (R21t · texto en la factura): fuera la función de cinco parámetros y vuelve la de cuatro, la de
-- antes, byte a byte (de su respaldo), con sus permisos; fuera las dos columnas del texto. Los conceptos elegidos se quedan
-- (sin su texto). Va ANTES de fusionar: conta-cegid-mandar de esta rama escribe texto_factura en la incidencia.

set local lock_timeout = '3s';

drop function if exists public.conta_cegid_elegir_concepto(uuid, text, text, text, text);
select public._restaurar_funcion('public.conta_cegid_elegir_concepto(uuid,text,text,text)', '20261212T0506_r21t_texto_en_la_factura');
revoke all on function public.conta_cegid_elegir_concepto(uuid, text, text, text) from public, anon;
grant execute on function public.conta_cegid_elegir_concepto(uuid, text, text, text) to authenticated;

alter table public.conta_cegid_concepto_elegido drop constraint if exists conta_cegid_concepto_elegido_texto_factura_largo;
alter table public.conta_cegid_concepto_elegido drop column if exists texto_factura;
alter table public.conta_cegid_incidencia drop column if exists texto_factura;
