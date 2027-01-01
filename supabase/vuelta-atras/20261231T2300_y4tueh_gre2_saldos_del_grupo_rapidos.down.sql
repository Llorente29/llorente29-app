-- GRE2 · la vuelta atrás: las dos funciones, como estaban. No toca ninguna fila.
select public._restaurar_funcion('public.conta_saldos_cuentas(uuid,date,date,boolean)', '20261231T2300_y4tueh_gre2_saldos_del_grupo_rapidos');
select public._restaurar_funcion('public._conta_grupo_entre(uuid,uuid,date,date)', '20261231T2300_y4tueh_gre2_saldos_del_grupo_rapidos');
notify pgrst, 'reload schema';
