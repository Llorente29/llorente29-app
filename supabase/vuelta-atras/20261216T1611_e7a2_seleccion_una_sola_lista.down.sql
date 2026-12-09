-- supabase/vuelta-atras/20261216T1611_e7a2_seleccion_una_sola_lista.down.sql
--
-- E7a2 · Vuelta atrás de la 1611: conta_seleccion_empresas() y _conta_empresa_en_mi_lista vuelven a las de antes, desde su
-- respaldo (byte a byte). No hay filas que devolver. Lo fijado o abierto mientras tanto en la lista de otro despacho se
-- queda (conta_empresa_usuario).
select public._restaurar_funcion('public.conta_seleccion_empresas()', '20261216T1611_e7a2_seleccion_una_sola_lista');
comment on function public.conta_seleccion_empresas() is
  'E7a · La lista de «Selección de empresa» y de Despacho › Empresas. Con despacho: sus empresas (conta_despacho_empresa y las de su propia cuenta); sin despacho: las empresas de las cuentas de quien entra. Con lo de cada persona: fijada y última vez abierta.';
select public._restaurar_funcion('public._conta_empresa_en_mi_lista(uuid)', '20261216T1611_e7a2_seleccion_una_sola_lista');
comment on function public._conta_empresa_en_mi_lista(uuid) is null;
