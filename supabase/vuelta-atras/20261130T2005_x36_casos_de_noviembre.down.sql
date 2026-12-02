-- X36 · vuelta atrás de 20261130T2005: las seis funciones desde su respaldo (las de la 1955) y fuera las tres nuevas
-- (la 430 por código, las facturas de Sumied del mes y los suplidos recibidos del mes) y el resumen de la relación. No
-- toca ninguna fila: los asientos de cobro ya preparados se quedan (los mira la vuelta atrás de la 1955).
select public._restaurar_funcion('public._conta_erp10_factura_frenada(uuid,uuid)', '20261130T2005_x36_casos_de_noviembre');
select public._restaurar_funcion('public.conta_erp10_facturas_fuera_del_mes(uuid,date)', '20261130T2005_x36_casos_de_noviembre');
select public._restaurar_funcion('public._conta_x36_cobros_plan(uuid,date)', '20261130T2005_x36_casos_de_noviembre');
select public._restaurar_funcion('public._conta_x36_lo_del_mes(uuid,date)', '20261130T2005_x36_casos_de_noviembre');
select public._restaurar_funcion('public._conta_x36_cuadra(uuid,date)', '20261130T2005_x36_casos_de_noviembre');
select public._restaurar_funcion('public.conta_x36_del_mes(uuid,date)', '20261130T2005_x36_casos_de_noviembre');
drop function if exists public._conta_x36_relacion_resumen(jsonb);
drop function if exists public._conta_x36_suplidos(uuid, date);
drop function if exists public._conta_x36_facturas(uuid, date);
drop function if exists public._conta_x36_cuenta_codigo(uuid, int);
