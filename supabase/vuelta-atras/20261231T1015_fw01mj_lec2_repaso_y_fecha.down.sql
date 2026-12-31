-- LEC2 · vuelta atrás: las tres funciones, como las dejó LEC1, y fuera la nueva.
select public._restaurar_funcion('public._conta_cyn_calculo(jsonb, timestamptz)', '20261231T1015_fw01mj_lec2_repaso_y_fecha');
select public._restaurar_funcion('public.conta_cyn_correo_sin_cliente(uuid, integer)', '20261231T1015_fw01mj_lec2_repaso_y_fecha');
select public._restaurar_funcion('public.conta_cyn_correo_poner_cliente(uuid, text, text)', '20261231T1015_fw01mj_lec2_repaso_y_fecha');
drop function if exists public.conta_cyn_correo_repaso_fallo(uuid, text);
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
