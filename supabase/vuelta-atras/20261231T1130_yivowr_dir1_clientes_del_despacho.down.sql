-- DIR1 · vuelta atrás: las cuatro funciones, como estaban, y fuera las dos nuevas. Las filas quitadas del Directorio y de la lista de empresas son
-- calculadas: el motor de antes las vuelve a poner en su siguiente pasada (cada 10 minutos).
select public._restaurar_funcion('public.conta_crm_identidad_calcular(uuid)', '20261231T1130_yivowr_dir1_clientes_del_despacho');
select public._restaurar_funcion('public.conta_crm_agente_clientes(uuid)', '20261231T1130_yivowr_dir1_clientes_del_despacho');
select public._restaurar_funcion('public.conta_crm_agente_fiscal_base(uuid)', '20261231T1130_yivowr_dir1_clientes_del_despacho');
select public._restaurar_funcion('public.conta_crm_conector_buscar(uuid,text)', '20261231T1130_yivowr_dir1_clientes_del_despacho');
drop function if exists public._conta_clientes_del_despacho(uuid);
drop function if exists public._conta_despacho_empresas_que_facturan(uuid);
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
