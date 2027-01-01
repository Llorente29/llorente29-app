-- LEC4 · vuelta atrás: la función, como estaba, y fuera la nueva. Los clientes ya puestos se quedan.
drop function if exists public.conta_cyn_correo_casar(uuid);
select public._restaurar_funcion('public._conta_msnotifica_cliente(uuid, text[])', '20270101T1000_fw01mj_lec4_cliente_con_empresa');
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
