-- supabase/vuelta-atras/20261129T2215_x14m_dar_por_bueno_en_segundo_plano.down.sql
-- X14m · Quita «Darlo por bueno» en segundo plano: el cron, las funciones nuevas y la tabla de pedidos. Va DESPUÉS de devolver
-- conta_traer_dar_por_bueno (la 2216, que llama a _conta_traer_dar_va). Si hay un pedido sin acabar, para: se quedaría sin hacer
-- y sin que nadie lo dijera.
do $$ begin
  if exists (select 1 from public.conta_traer_dar where estado = 'pedido') then
    raise exception 'X14m: hay un «Darlo por bueno» pedido y sin acabar: espera a que acabe. No se deshace.';
  end if;
  -- Anidado: sin pg_cron (una base local) ni se mira cron.job.
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-traer-dar') then perform cron.unschedule('conta-traer-dar'); end if;
  end if;
end $$;
drop function if exists public.conta_traer_dar_trabajar(uuid);
drop function if exists public.conta_traer_dar_por_bueno_pedir(uuid, text);
drop function if exists public.conta_traer_dar_avance(uuid);
drop function if exists public._conta_traer_dar_va(uuid, integer);
drop table if exists public.conta_traer_dar;
