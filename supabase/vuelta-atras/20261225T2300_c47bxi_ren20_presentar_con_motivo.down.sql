-- supabase/vuelta-atras/20261225T2300_c47bxi_ren20_presentar_con_motivo.down.sql
--
-- REN20 · la vuelta atrás. Se niega si ya hay algún motivo apuntado.
do $$ begin
  if exists (select 1 from public.conta_renta_declaracion where presentada_sin_visto is not null) then raise exception 'REN20: hay motivos apuntados. No se quitan.'; end if;
end $$;
drop function if exists public.conta_renta_presentar(uuid, uuid, date, bigint, text, text);
alter table public.conta_renta_declaracion drop column if exists presentada_sin_visto;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
