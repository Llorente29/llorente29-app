-- supabase/vuelta-atras/20261226T1400_gokp3x_gre1_grupos_de_empresas.down.sql
--
-- GRE1 · Fuera los grupos de empresas y sus funciones. Se pierden los grupos creados; a las empresas y a sus cuentas no les pasa nada.
drop function if exists public.conta_grupo_iva(uuid, uuid, integer, integer);
drop function if exists public.conta_grupo_saldos(uuid, uuid, date, date);
drop function if exists public._conta_grupo_entre(uuid, uuid, date, date);
drop function if exists public.conta_grupo_borrar(uuid);
drop function if exists public.conta_grupo_guardar(uuid, text, uuid[]);
drop function if exists public.conta_grupos();
drop function if exists public._conta_grupo_escribe(uuid);
drop function if exists public._conta_grupo_ve(uuid, uuid, text);
drop table if exists public.conta_grupo_empresas_miembro;
drop table if exists public.conta_grupo_empresas;
