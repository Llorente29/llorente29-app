-- supabase/vuelta-atras/20261221T2100_rix03v_uc3_lista_estado_crm.down.sql
--
-- UC3 · Vuelta atrás: conta_seleccion_empresas_de vuelve a la de la E7b desde su respaldo (byte a byte), con su comentario
-- de antes. No hay filas que devolver.
select public._restaurar_funcion('public.conta_seleccion_empresas_de(uuid)', '20261221T2100_rix03v_uc3_lista_estado_crm');
comment on function public.conta_seleccion_empresas_de(uuid) is
  'E7a2 y E7b · La lista de «Selección de empresa» de UN despacho de quien entra (p_despacho; nulo: el de la cuenta abierta o el primero de los suyos; sin despacho, las empresas de sus cuentas), con lo de cada persona (fijada, última vez abierta). Y, para las pestañas: sus despachos con cuántas empresas activas tienen y sus cuentas cuyas empresas cuelgan todas de la lista de un despacho suyo. E7b: con lo leído de ERP10 (sus datos, lo que le lleva el despacho, baja y si ya no está) y, en el despacho, su conexión y su última lectura.';
