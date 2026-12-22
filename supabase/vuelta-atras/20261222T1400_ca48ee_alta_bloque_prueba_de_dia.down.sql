-- supabase/vuelta-atras/20261222T1400_ca48ee_alta_bloque_prueba_de_dia.down.sql
-- La prueba de día del alta en bloque, fuera: su cron, las dos funciones como estaban (del respaldo) y lo que se añadió. Los lotes no se tocan.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-alta-bloque-prueba-dia') then perform cron.unschedule('conta-alta-bloque-prueba-dia'); end if;
  end if;
end $$;
select public._restaurar_funcion('public.conta_alta_bloque_despertar()', '20261222T1400_ca48ee_alta_bloque_prueba_de_dia');
select public._restaurar_funcion('public.conta_alta_bloque_reservar(timestamptz)', '20261222T1400_ca48ee_alta_bloque_prueba_de_dia');
drop function if exists public.conta_alta_bloque_prueba_dia_vuelta();
drop function if exists public._conta_alta_bloque_en_ventana(timestamptz);
drop table if exists public.conta_alta_bloque_prueba_medida;
drop table if exists public.conta_alta_bloque_prueba_dia;
