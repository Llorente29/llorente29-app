-- supabase/vuelta-atras/20261217T0901_e7b_seleccion_con_erp10.down.sql
--
-- E7b · Vuelta atrás de la 0901: conta_seleccion_empresas_de vuelve a la de la E7a2 desde su respaldo (byte a byte), con
-- su comentario de antes. No hay filas que devolver. Va antes que la de la 0900 (la de la E7b lee sus columnas).
select public._restaurar_funcion('public.conta_seleccion_empresas_de(uuid)', '20261217T0901_e7b_seleccion_con_erp10');
comment on function public.conta_seleccion_empresas_de(uuid) is
  'E7a2 · La lista de «Selección de empresa» de UN despacho de quien entra (p_despacho; nulo: el de la cuenta abierta o el primero de los suyos; sin despacho, las empresas de sus cuentas), con lo de cada persona (fijada, última vez abierta). Y, para las pestañas: sus despachos con cuántas empresas activas tienen y sus cuentas cuyas empresas cuelgan todas de la lista de un despacho suyo.';
