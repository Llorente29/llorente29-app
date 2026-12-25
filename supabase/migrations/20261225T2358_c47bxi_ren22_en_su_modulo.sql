-- supabase/migrations/20261225T2358_c47bxi_ren22_en_su_modulo.sql
--
-- REN22 · La tabla y las funciones de 20261225T2355_c47bxi_ren22_datos_de_hacienda.sql, en el módulo de Renta. Aparte, para que aquella solo añada.
-- No cambia nada más. Vuelta atrás: supabase/vuelta-atras/20261225T2358_c47bxi_ren22_en_su_modulo.down.sql
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null and exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'conta_renta_fiscal') then
    perform public._acc_politica_poner('conta_renta_fiscal');
  end if;
end $$;
