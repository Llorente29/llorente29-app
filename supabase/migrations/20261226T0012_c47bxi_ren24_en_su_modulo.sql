-- supabase/migrations/20261226T0012_c47bxi_ren24_en_su_modulo.sql
--
-- REN24 · La tabla y las funciones de 20261226T0010_c47bxi_ren24_lista_para_presentar.sql, en el módulo de Renta. Aparte, para que aquella solo añada.
-- No cambia nada más. Vuelta atrás: supabase/vuelta-atras/20261226T0012_c47bxi_ren24_en_su_modulo.down.sql
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null and exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'conta_renta_envio') then
    perform public._acc_politica_poner('conta_renta_envio');
  end if;
end $$;
