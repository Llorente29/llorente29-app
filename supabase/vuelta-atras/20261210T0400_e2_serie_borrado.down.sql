-- supabase/vuelta-atras/20261210T0400_e2_serie_borrado.down.sql
-- E2 · vuelta atrás de la 0400: conta_factura_descartar desde su respaldo; las funciones nuevas y la tabla del borrado, fuera.
-- Lo ya borrado (descartado o anulado con su contraasiento) se queda como está.
select public._restaurar_funcion('public.conta_factura_descartar(uuid,text,text)', '20261210T0400_e2_serie_borrado');
drop function if exists public.conta_documento_borrado_deshacer(uuid, text);
drop function if exists public.conta_asiento_borrar(uuid, text, text, text);
drop function if exists public.conta_asiento_por_que_no_borrar(uuid);
drop function if exists public.conta_serie_documentos(uuid, smallint, int, date, date, int, int);
drop table if exists public.conta_documento_borrado;
