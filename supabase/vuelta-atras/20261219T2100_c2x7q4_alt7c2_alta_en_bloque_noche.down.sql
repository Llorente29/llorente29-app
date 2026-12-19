-- supabase/vuelta-atras/20261219T2100_c2x7q4_alt7c2_alta_en_bloque_noche.down.sql
--
-- ALT7c2 · Vuelta atrás: se quitan los dos cron y las dos funciones. Solo quita lo que añadió la 2100; no toca lotes ni ítems.
set local lock_timeout = '20s';
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-alta-bloque-despertar') then perform cron.unschedule('conta-alta-bloque-despertar'); end if;
    if exists (select 1 from cron.job where jobname = 'conta-alta-bloque-revisar-cuadre') then perform cron.unschedule('conta-alta-bloque-revisar-cuadre'); end if;
  end if;
end $$;
drop function if exists public.conta_alta_bloque_revisar_cuadre(timestamptz);
drop function if exists public.conta_alta_bloque_despertar();
