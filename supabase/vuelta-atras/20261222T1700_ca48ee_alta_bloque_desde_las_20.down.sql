-- supabase/vuelta-atras/20261222T1700_ca48ee_alta_bloque_desde_las_20.down.sql
-- El alta en bloque, otra vez solo de 00:00 a 02:45.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-alta-bloque-despertar') then
      perform cron.unschedule('conta-alta-bloque-despertar');
      perform cron.schedule('conta-alta-bloque-despertar', '*/3 22,23,0,1 * * *', $cron$select public.conta_alta_bloque_despertar()$cron$);
    end if;
  end if;
end $$;
select public._restaurar_funcion('public._conta_alta_bloque_en_ventana(timestamptz)', '20261222T1700_ca48ee_alta_bloque_desde_las_20');
select public._restaurar_funcion('public.conta_alta_bloque_crear(uuid,jsonb,text)', '20261222T1700_ca48ee_alta_bloque_desde_las_20');
