-- supabase/vuelta-atras/20261218T1100_prom1_promesa_pausa_recobro.down.sql
-- Vuelta atrás de PROM1: las dos funciones, byte a byte como estaban; fuera las dos nuevas.
select public._restaurar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261218T1100_prom1_promesa_pausa_recobro');
select public._restaurar_funcion('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)', '20261218T1100_prom1_promesa_pausa_recobro');
drop function if exists public.conta_recobro_promesas(uuid);
drop function if exists public._conta_recobro_promesa(uuid, uuid);
