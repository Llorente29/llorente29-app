-- supabase/vuelta-atras/20261224T1100_fpf90x_emb9_presupuesto_por_servicios_y_plantillas.down.sql
-- Vuelta atrás de EMB9. Se niega si ya se ha mandado un presupuesto con líneas o hay una plantilla escrita: se perderían.
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_presupuesto' and column_name = 'lineas') then
    if exists (select 1 from public.conta_crm_presupuesto where lineas <> '[]' and enviado_at is not null) then raise exception 'EMB9 vuelta atrás: hay presupuestos mandados con líneas. Hay que mirarlos a mano antes.'; end if;
  end if;
  if to_regclass('public.conta_crm_documento_plantilla') is not null then
    if exists (select 1 from public.conta_crm_documento_plantilla where archivado_at is null) then raise exception 'EMB9 vuelta atrás: hay plantillas de documento escritas. Hay que mirarlas a mano antes.'; end if;
  end if;
  if to_regclass('public.conta_crm_documento_firma') is not null then
    if exists (select 1 from public.conta_crm_documento_firma) then raise exception 'EMB9 vuelta atrás: hay firmas de empresa puestas. Hay que mirarlas a mano antes.'; end if;
  end if;
end $$;
drop function if exists public.conta_crm_documento_firma_guardar(uuid, jsonb);
drop table if exists public.conta_crm_documento_firma;
drop function if exists public.conta_crm_documento_plantilla_guardar(uuid, jsonb);
drop table if exists public.conta_crm_documento_plantilla;
drop function if exists public.conta_crm_presupuesto_detalle(text);
drop function if exists public.conta_crm_presupuesto_preparar_lineas(uuid, uuid, text, jsonb, text);
drop function if exists public.conta_crm_tarifa(uuid);
drop function if exists public._emb9_total(jsonb);
alter table public.conta_crm_presupuesto drop column if exists lineas;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
