-- Vuelta atrás de 20261228T1300 (LAB3g): las tres lecturas quedan como estaban y se quitan las tablas y su cola.
-- Si ya hay nóminas leídas, sus tablas se quedan, sin que nadie las lea: no se borran sin que alguien lo decida.
-- El almacén se quita solo si está vacío; con algún PDF dentro se queda, privado y sin que nadie lo lea.
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-laboral-nominas') then perform cron.unschedule('conta-laboral-nominas'); end if;
  end if;
end $$;
select public._restaurar_funcion('public.lab_ficha_nominas(uuid)', '20261228T1300');
select public._restaurar_funcion('public.lab_ficha(uuid)', '20261228T1300');
select public._restaurar_funcion('public._nom_anio(uuid,uuid,integer,integer,uuid[])', '20261228T1300');
drop function if exists public.lab_nomina_cegid_pdf(uuid, uuid), public._lab_nominas_cegid_cola(boolean), public._lab_nominas_cegid_tomar(boolean), public._lab_nominas_cegid_indice(uuid, int, jsonb),
  public._lab_nominas_cegid_falta(uuid), public._lab_nominas_cegid_guardar(uuid, int, int, jsonb), public._lab_nominas_cegid_mes_fallo(uuid, int, int, text),
  public._lab_nominas_cegid_pdf(uuid, int, int, int, int, text, int, text), public._lab_nominas_cegid_soltar(uuid, text), public._lab_nominas_cegid_despertar(boolean),
  public._lab_nominas_cegid_filas(uuid, text);
do $$ begin
  if exists (select 1 from public.lab_nomina_cegid) then raise notice 'LAB3g: hay nóminas de Cegid guardadas: sus tablas se quedan.';
  else drop table public.lab_nomina_cegid, public.lab_nomina_cegid_mes, public.lab_nomina_cegid_empresa, public.lab_nomina_cegid_ajuste; end if;
end $$;
do $$ begin
  if to_regclass('storage.buckets') is null then return; end if;
  if exists (select 1 from storage.objects where bucket_id = 'laboral-nominas') then
    raise notice 'LAB3g: el almacén laboral-nominas tiene documentos y se queda.';
  else
    -- Sin esto, storage.protect_delete no deja quitarlo. Solo en esta transacción.
    perform set_config('storage.allow_delete_query', 'true', true);
    delete from storage.buckets where id = 'laboral-nominas';
    perform set_config('storage.allow_delete_query', 'false', true);
  end if;
end $$;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
