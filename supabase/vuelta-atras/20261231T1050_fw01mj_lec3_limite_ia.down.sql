-- LEC3 · vuelta atrás: las dos funciones, como estaban.
select public._restaurar_funcion('public.conta_cyn_correo_mirados(uuid, text[])', '20261231T1050_fw01mj_lec3_limite_ia');
select public._restaurar_funcion('public.conta_cyn_correo_sin_cliente(uuid, integer)', '20261231T1050_fw01mj_lec3_limite_ia');
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
