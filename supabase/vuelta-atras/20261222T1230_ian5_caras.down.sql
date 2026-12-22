-- supabase/vuelta-atras/20261222T1230_ian5_caras.down.sql
-- IAN5 · Los agentes vuelven a la cara de la casa. Se pierden los nombres, frases y fotos que haya puesto el despacho.
drop function if exists public.conta_crm_agente_cara_poner(uuid, text, text, text, text, text);
drop function if exists public.conta_crm_agente_caras(uuid);
drop table if exists public.conta_crm_agente_cara;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
