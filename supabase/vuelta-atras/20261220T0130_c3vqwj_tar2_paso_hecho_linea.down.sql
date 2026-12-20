-- supabase/vuelta-atras/20261220T0130_c3vqwj_tar2_paso_hecho_linea.down.sql
-- TAR2 · Quita el disparador y la función de la línea «marcó hecho el paso N». Las líneas ya escritas se quedan en el chat.
set local lock_timeout = '20s';
drop trigger if exists conta_crm_punto_hecho_despues on public.conta_crm_tarea_punto;
drop function if exists public._conta_crm_punto_hecho_despues();
