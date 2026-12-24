-- supabase/vuelta-atras/20261224T1100_o73d4i_soc1_alta_sociedades.down.sql
-- SOC1 · La vuelta atrás: _conta_traer_comparar desde su respaldo, y fuera las funciones y las dos tablas nuevas. Las empresas que ya hayan entrado se
-- quedan, con sus libros.
select public._restaurar_funcion('public._conta_traer_comparar(uuid)', '20261224T1100_o73d4i_soc1_alta_sociedades');
drop function if exists public.conta_alta_sociedad_crear(uuid, text[], text);
drop function if exists public.conta_alta_sociedad_seguir(uuid, uuid[]);
drop function if exists public.conta_alta_sociedad_anular(uuid, uuid[]);
drop function if exists public.conta_alta_sociedad_reservar(timestamptz);
drop function if exists public.conta_alta_sociedad_empezar(uuid, uuid, jsonb, jsonb);
drop function if exists public.conta_alta_sociedad_pagina_guardar(uuid, uuid, jsonb, jsonb);
drop function if exists public.conta_alta_sociedad_comprobar(uuid, uuid);
drop function if exists public.conta_alta_sociedad_empresa(uuid, uuid, jsonb);
drop function if exists public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb);
drop function if exists public.conta_alta_sociedad_activar(uuid, uuid);
drop function if exists public.conta_alta_sociedad_apuntar(uuid, uuid, jsonb);
drop function if exists public._conta_alta_sociedad_sumas(uuid, date, date);
drop function if exists public._conta_alta_sociedad_como_antes(text[]);
drop function if exists public._conta_alta_sociedad_como(public.conta_alta_sociedad);
drop function if exists public._conta_alta_sociedad_de(uuid, uuid);
drop function if exists public._conta_alta_sociedad_frenada(uuid);
drop function if exists public._conta_alta_sociedad_inicio(date);
drop table if exists public.conta_alta_sociedad_pagina;
drop table if exists public.conta_alta_sociedad;
