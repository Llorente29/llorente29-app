-- supabase/vuelta-atras/20261225T0030_yg4p2r_rev2_nuevos_y_tickets.down.sql
--
-- REV2 · Las siete funciones, como estaban, y fuera el disparador y las nuevas. Las facturas ya guardadas se quedan en los libros, y las marcadas «ticket sin N.I.F.»
-- conservan la marca y los importes de su papel (sin ella, el 303 volvería a deducir su I.V.A.: quien la quite, que lo haga desde su ficha ANTES de pasar esto).
drop trigger if exists rev2_iva_al_gasto on public.supplier_invoice;
select public._restaurar_funcion('public._conta_estimacion_recibidas_solas(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public._conta_lectura_vale(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public._conta_recibida_ue(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public.conta_estimacion_iva_al_gasto_erp10(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
select public._restaurar_funcion('public.conta_estimacion_gasto_erp10(uuid)', '20261225T0030_yg4p2r_rev2_nuevos_y_tickets');
drop function if exists public.tg_conta_iva_al_gasto();
drop function if exists public._conta_ticket_al_gasto(uuid, text);
drop function if exists public._conta_recibida_papel(uuid);
drop function if exists public._conta_actividad_de_las_compras(uuid, date);
drop function if exists public._conta_grupo_proveedor_nuevo(uuid, boolean);
drop function if exists public._conta_recibida_para_quien(uuid);
drop function if exists public._conta_iva_al_gasto(uuid);
