-- supabase/vuelta-atras/20261222T1600_ca48ee_prueba_de_dia_acabada.down.sql
-- Vuelve el cron de la prueba de día (sin una prueba abierta no hace nada).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'conta-alta-bloque-prueba-dia') then
      perform cron.schedule('conta-alta-bloque-prueba-dia', '*/3 * * * *', $cron$select public.conta_alta_bloque_prueba_dia_vuelta()$cron$);
    end if;
  end if;
end $$;
