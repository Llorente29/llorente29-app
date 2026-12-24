-- supabase/vuelta-atras/20261224T1100_o73d4i_soc1_alta_sociedades.down.sql
-- SOC1 · La vuelta atrás: _conta_traer_comparar y conta_alta_bloque_reservar desde su respaldo, y fuera las funciones y las dos tablas nuevas. Las empresas que ya hayan entrado se
-- quedan, con sus libros.
-- Con alguna a medias (empresa creada y sin activar) no sigue: se quedaría sin su código y sin poder acabarse. Primero se anulan.
do $$ declare v text; begin
  if to_regclass('public.conta_alta_sociedad') is null then return; end if;
  execute 'select string_agg(codigo, '', '' order by orden) from public.conta_alta_sociedad where company_id is not null and estado <> ''dentro''' into v;
  if v is not null then raise exception 'Hay sociedades a medias: %. Anúlalas (conta_alta_sociedad_anular) antes de volver atrás.', v; end if;
end $$;
select public._restaurar_funcion('public.conta_alta_bloque_reservar(timestamp with time zone)', '20261224T1100_o73d4i_soc1_alta_sociedades');
select public._restaurar_funcion('public._conta_traer_comparar(uuid)', '20261224T1100_o73d4i_soc1_alta_sociedades');
drop function if exists public.conta_alta_sociedad_crear(uuid, text[], text, jsonb);
drop function if exists public.conta_alta_sociedad_seguir(uuid, uuid[]);
drop function if exists public.conta_alta_sociedad_anular(uuid, uuid[]);
drop function if exists public.conta_alta_sociedad_reservar(timestamptz);
drop function if exists public.conta_alta_sociedad_empezar(uuid, uuid, jsonb, jsonb);
drop function if exists public.conta_alta_sociedad_pagina_guardar(uuid, uuid, jsonb, jsonb);
drop function if exists public.conta_alta_sociedad_comprobar(uuid, uuid);
drop function if exists public.conta_alta_sociedad_empresa(uuid, uuid, jsonb);
drop function if exists public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb);
drop function if exists public.conta_alta_sociedad_activar(uuid, uuid, jsonb, jsonb);
drop function if exists public.conta_alta_sociedad_sigo(uuid, uuid);
drop function if exists public.conta_alta_sociedad_apuntar(uuid, uuid, jsonb);
drop function if exists public._conta_alta_sociedad_sumas(uuid, date, date);
drop function if exists public._conta_alta_sociedad_empresa_quitar(public.conta_alta_sociedad, text);
drop function if exists public._conta_alta_sociedad_avisar(uuid);
drop function if exists public._conta_alta_sociedad_nif_dentro(uuid, text);
drop function if exists public._conta_alta_sociedad_es_persona(text);
drop function if exists public._conta_alta_sociedad_ejercicios(date, date);
drop function if exists public._conta_alta_sociedad_como_antes(text[]);
drop function if exists public._conta_alta_sociedad_como(public.conta_alta_sociedad);
drop function if exists public._conta_alta_sociedad_de(uuid, uuid);
drop function if exists public._conta_alta_sociedad_frenada(uuid);
drop function if exists public._conta_alta_sociedad_inicio(date);
drop table if exists public.conta_alta_sociedad_pagina;
drop table if exists public.conta_alta_sociedad;
