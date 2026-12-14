-- supabase/vuelta-atras/20261214T1621_imp4_empresa_existente.down.sql
--
-- IMP4 · Vuelta atrás de la 1621: conta_importar_empresa_erp10_alta, la de antes, desde su respaldo (funcion_respaldo, guardado
-- por la 1621 antes de tocarla). Lo traído a empresas que ya existían se queda (es de esas empresas). Va ANTES de la de la 1620.
select public._restaurar_funcion('public.conta_importar_empresa_erp10_alta(uuid,jsonb,uuid,text)', '20261214T1621_imp4_empresa_existente');
