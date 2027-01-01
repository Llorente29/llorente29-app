-- NIF1 · la vuelta atrás: las dos funciones, como las dejó GRE1 (20261226T1400), y sin el disparador. No toca ninguna fila.
drop trigger if exists company_nif_en_otra_cuenta on public.company;
drop function if exists public._company_nif_en_otra_cuenta();
select public._restaurar_funcion('public.conta_grupos()', '20261231T2100_y4tueh_nif1_una_empresa_por_nif');
select public._restaurar_funcion('public.conta_grupo_guardar(uuid,text,uuid[])', '20261231T2100_y4tueh_nif1_una_empresa_por_nif');
notify pgrst, 'reload schema';
