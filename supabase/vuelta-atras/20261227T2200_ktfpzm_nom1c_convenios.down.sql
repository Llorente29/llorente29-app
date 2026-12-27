-- Vuelta atrás de 20261227T2200 (NOM1c, convenios): quita las versiones y deja las seis funciones como estaban. Lo que trajo Cegid (lab_convenio y lab_convenio_tabla) no se ha tocado y se queda.
-- Se para si un despacho ya tiene una versión suya: no se borra lo que ha hecho una persona.
set local lock_timeout = '10s';
do $$ declare n bigint; begin
  if to_regclass('public.lab_convenio_version') is not null then
    execute 'select count(*) from public.lab_convenio_version where account_id is not null and origen <> ''cegid''' into n;
    if n > 0 then raise exception 'NOM1c: hay % versiones de convenio hechas en Sumied. No se quita.', n; end if;
  end if;
end $$;
select public._restaurar_funcion('public._nom_personas(uuid,uuid,integer,integer,uuid[])', '20261227T2200');
select public._restaurar_funcion('public._nom_motor()', '20261227T2200');
select public._restaurar_funcion('public.lab_ficha(uuid)', '20261227T2200');
select public._restaurar_funcion('public.lab_ficha_guardar(uuid,jsonb)', '20261227T2200');
select public._restaurar_funcion('public.lab_poner_categoria(uuid,text,text)', '20261227T2200');
select public._restaurar_funcion('public.lab_alta_guardar(jsonb)', '20261227T2200');
drop trigger if exists lab_convenio_a_version on public.lab_convenio;
drop trigger if exists lab_convenio_tabla_entra on public.lab_convenio_tabla;
drop trigger if exists lab_convenio_tabla_cambia on public.lab_convenio_tabla;
drop trigger if exists lab_convenio_tabla_sale on public.lab_convenio_tabla;
drop function if exists public.lab_convenio_copiar(uuid, text, date, numeric);
drop function if exists public.lab_convenio_guardar(uuid, jsonb);
drop function if exists public.lab_convenio_comparar(uuid);
drop function if exists public.lab_convenio_activar(uuid, boolean);
drop function if exists public.lab_convenio_quitar(uuid);
drop function if exists public._lab_convenio_al_traer();
drop function if exists public._lab_convenio_de_cegid(uuid, text);
drop function if exists public._lab_convenio_cabecera(uuid, text);
drop function if exists public._lab_convenio_poner(uuid, jsonb);
drop function if exists public._lab_convenio_dudas(uuid);
drop function if exists public._lab_convenio_anual(uuid, uuid);
drop function if exists public._lab_convenio_raices(uuid, date);
drop function if exists public._lab_convenio_campos(jsonb);
drop function if exists public._lab_convenio_horas_dia(uuid, text, date);
drop function if exists public._lab_convenio_mesdia(text, text);
drop function if exists public._lab_convenio_fecha(text);
drop function if exists public._lab_convenio_tablas(uuid, text, text, date, date);
drop function if exists public._lab_convenio_filas(uuid);
drop function if exists public._lab_convenio_version_en(uuid, text, date);
drop function if exists public._lab_convenio_de(uuid, uuid, uuid, text);
drop view if exists public.lab_convenio_vigente;
drop table if exists public.lab_convenio_regla;
drop table if exists public.lab_convenio_paga;
drop table if exists public.lab_convenio_importe;
drop table if exists public.lab_convenio_version;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
