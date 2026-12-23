-- supabase/vuelta-atras/20261224T0230_fpf90x_emb7_firma_documento.down.sql
-- Vuelta atrás de EMB7: fuera la firma de documentos. Si ya se ha mandado alguno a un cliente, se niega: se perdería su firma o su enlace.
do $$ begin
  if to_regclass('public.conta_crm_firma') is not null and exists (select 1 from public.conta_crm_firma where enviado_at is not null) then
    raise exception 'EMB7 vuelta atrás: hay documentos mandados a firmar. Hay que mirarlos a mano antes.';
  end if;
end $$;
drop function if exists public.conta_crm_firmar(text, text, text, text, text, boolean);
drop function if exists public.conta_crm_firma_ver(text);
drop function if exists public.conta_crm_firmas(uuid);
drop function if exists public.conta_crm_firma_sin_efecto(uuid);
drop function if exists public.conta_crm_firma_mandar(uuid, text[], text, text, uuid, uuid);
drop function if exists public.conta_crm_firma_preparar(uuid, uuid, text, text, text);
drop table if exists public.conta_crm_firma;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
