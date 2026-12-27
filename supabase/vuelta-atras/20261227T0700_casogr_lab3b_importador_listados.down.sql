-- supabase/vuelta-atras/20261227T0700_casogr_lab3b_importador_listados.down.sql
-- Vuelta atrás de la LAB3b. Si algún listado ya ha traído gente, PARA: primero se deshace (lab_listado_deshacer), porque aquí se pierde lo que había antes.
set local lock_timeout = '10s';
do $$ begin
  if exists (select 1 from public.lab_import_lote where formato = 'listado' and estado = 'aplicado') then
    raise exception 'LAB3b: hay listados con gente traída. Deshazlos antes de la vuelta atrás.';
  end if;
end $$;
select public._restaurar_funcion('public.trg_assign_onboarding_training_on_employee_insert()', '20261227T0700_casogr_lab3b_importador_listados');
select public._restaurar_funcion('public.trg_assign_onboarding_training_on_employee_update()', '20261227T0700_casogr_lab3b_importador_listados');
drop trigger if exists trg_zz_lab3b_codigo on public.lab_persona;
drop function if exists public._lab_codigo_libre(), public.lab_listado_centro(uuid, uuid, text, uuid), public._lab_listado_num(text, boolean), public.lab_listado_esperan(), public.lab_listado_deshacer(uuid), public.lab_listado_aplicar(uuid, jsonb), public.lab_listado_ensayar(uuid, int),
  public.lab_listado_elegir(uuid, uuid, text, text[]), public.lab_listado_mapear(uuid, jsonb), public.lab_listado_cargar(uuid, jsonb, boolean),
  public.lab_listado_abrir(text, text, jsonb, text), public._lab_sin_acceso_en_despacho(uuid, uuid), public._lab_listado_usadas(uuid[]), public._lab_listado_mirar(uuid),
  public._lab_listado_lote(uuid, text[]), public._lab_listado_cuenta(), public._lab_listado_como_se_creo(text, uuid, jsonb), public._lab_listado_creado(text, uuid, int),
  public._lab_listado_poner(text, uuid, jsonb, int), public._lab_listado_comparar(text, jsonb, jsonb, jsonb), public._lab_listado_igual(text, text, text),
  public._lab_listado_datos(), public._lab_listado_leer(jsonb, jsonb), public._lab_listado_fecha(text), public._lab_naf_valido(text), public._lab_listado_nif(text);
drop index if exists public.lab_persona_codigo_uq;
drop function if exists public._lab_cod(text);
drop table if exists public.lab_import_mapeo;
delete from public.lab_import_lote where formato = 'listado';
drop index if exists public.lab_import_fila_esperan;
alter table public.lab_import_fila drop column if exists antes, drop column if exists elegido, drop column if exists plan, drop column if exists accion,
  drop column if exists party_id, drop column if exists company_id;
alter table public.lab_import_lote drop constraint if exists lab_import_lote_formato_check;
alter table public.lab_import_lote drop constraint if exists lab_import_lote_estado_check;
alter table public.lab_import_lote add constraint lab_import_lote_estado_check check (estado in ('leido', 'validado', 'aplicado', 'deshecho', 'descartado'));
alter table public.lab_import_lote drop column if exists mapeo, drop column if exists cabeceras, drop column if exists via, drop column if exists formato;
