-- supabase/vuelta-atras/20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente.down.sql
-- ALT7b · vuelta atrás: las cuatro funciones vuelven a como estaban (del respaldo) y se quita conta_alta_bloque_traer.
-- Solo añadía un camino que antes acababa en error: quitarlo no rompe nada de lo de día. Si hay empresas en prueba, siguen apagadas.
select public._restaurar_funcion('public.conta_erp10_cuadre_reservar(date,uuid)', '20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente');
select public._restaurar_funcion('public.conta_erp10_cuadre_pendientes(date)', '20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente');
select public._restaurar_funcion('public.conta_alta_erp10_codigo(uuid,jsonb,uuid)', '20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente');
select public._restaurar_funcion('public._conta_estimacion_empresa(uuid)', '20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente');
drop function if exists public.conta_alta_bloque_traer(uuid, text, jsonb);
-- _restaurar_funcion no devuelve los comentarios: se ponen los de antes.
comment on function public.conta_alta_erp10_codigo(uuid, jsonb, uuid) is
  'ALT2 · Da de alta un autónomo del despacho con solo su código de ERP10 (ficha, perfil, actividades, conexión, salida y fila del despacho) en una transacción. Solo service_role.';
comment on function public.conta_erp10_cuadre_reservar(date, uuid) is
  'CN2a · Reserva (10 min) la siguiente empresa sin su noche cerrada, o la pedida (cuadrar ahora). Una reserva cortada cuenta como intento; a la tercera, no_se_pudo.';
