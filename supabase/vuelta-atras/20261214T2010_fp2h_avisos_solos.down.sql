-- supabase/vuelta-atras/20261214T2010_fp2h_avisos_solos.down.sql
--
-- FP2h · Vuelta atrás de la 2010: se quita el reloj, las funciones, la tabla de pasadas y las columnas del interruptor.
-- Ningún aviso sale solo; los de siempre siguen saliendo a mano desde «Hoy toca».
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from cron.job where jobname = 'conta-recobro-auto') then
    perform cron.unschedule('conta-recobro-auto');
  end if;
end $$;
drop function if exists public._conta_recobro_auto_despertar();
drop function if exists public.conta_recobro_auto_estado(uuid);
drop function if exists public._conta_recobro_auto_pasada_apuntar(uuid, integer, integer, jsonb);
drop function if exists public._conta_recobro_auto_empezar(uuid);
drop function if exists public._conta_recobro_auto_pendientes();
drop function if exists public._conta_recobro_auto_motivo(uuid);
drop function if exists public._conta_recobro_referencia(uuid);
drop function if exists public.conta_recobro_avisos_solos(uuid, boolean, text);
drop table if exists public.conta_recobro_auto_pasada;
alter table public.conta_recobro_ajuste drop column if exists avisos_solos_por;
alter table public.conta_recobro_ajuste drop column if exists avisos_solos_at;
alter table public.conta_recobro_ajuste drop column if exists avisos_solos;
