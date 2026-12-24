-- NOT2 · vuelta atrás: el buzón vuelve a la última regla (Contabilidad).
delete from public.conta_acceso_regla where orden = 52 and patron = '^(conta_cyn|conta_msnotifica)_';
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
