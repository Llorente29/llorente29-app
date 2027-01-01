-- LEC1 · vuelta atrás: las cinco funciones, como estaban, y fuera las nuevas. Los clientes ya encontrados se quedan (se cambian a mano en la carta).
select public._restaurar_funcion('public.conta_cyn_buzon(uuid, boolean)', '20261231T1000_fw01mj_lec1_plazos_y_clientes');
select public._restaurar_funcion('public.conta_cyn_plazo_carta(text, date)', '20261231T1000_fw01mj_lec1_plazos_y_clientes');
select public._restaurar_funcion('public._conta_msnotifica_cliente(uuid, text[])', '20261231T1000_fw01mj_lec1_plazos_y_clientes');
select public._restaurar_funcion('public._conta_msnotifica_cliente_nombre(uuid, text)', '20261231T1000_fw01mj_lec1_plazos_y_clientes');
select public._restaurar_funcion('public.conta_cyn_correo_apuntar(uuid, uuid, text, jsonb, jsonb)', '20261231T1000_fw01mj_lec1_plazos_y_clientes');
drop function if exists public._conta_cyn_calculo(jsonb, timestamptz);
drop function if exists public._conta_cyn_plazo_frase(text, date);
drop function if exists public.conta_cyn_correo_poner_cliente(uuid, text, text);
drop function if exists public.conta_cyn_correo_sin_cliente(uuid, integer);
drop function if exists public._conta_cyn_clientes(uuid);
drop function if exists public._conta_cyn_nif(text);
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
