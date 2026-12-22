-- supabase/migrations/20261222T1700_ca48ee_alta_bloque_desde_las_20.sql
-- cambia: public._conta_alta_bloque_en_ventana · prueba: supabase/staging/sql/20261222_ca48ee_alta_bloque_desde_las_20_prueba.sql
-- cambia: public.conta_alta_bloque_crear · prueba: supabase/staging/sql/20261222_ca48ee_alta_bloque_desde_las_20_prueba.sql
--
-- El alta en bloque de ERP10 corre cada noche de 20:00 a 02:45 de Madrid (antes, de 00:00 a 02:45): 6 h 45 min en vez de 2 h 45 min. El hueco del
-- cuadre (03:00) y de su revisión (07:10) no cambia, y los frenos tampoco. Lo que entra antes de medianoche se cuadra esa misma madrugada.
-- Vuelta atrás: supabase/vuelta-atras/20261222T1700_ca48ee_alta_bloque_desde_las_20.down.sql
select public._respaldar_funcion('public._conta_alta_bloque_en_ventana(timestamptz)', '20261222T1700_ca48ee_alta_bloque_desde_las_20');
create or replace function public._conta_alta_bloque_en_ventana(p_ahora timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select (p_ahora at time zone 'Europe/Madrid')::time < time '02:45'
      or (p_ahora at time zone 'Europe/Madrid')::time >= time '20:00'
      or ((p_ahora at time zone 'Europe/Madrid')::time >= time '07:30'
          and exists (select 1 from public.conta_alta_bloque_prueba_dia d where d.parada_en is null and p_ahora >= d.desde and p_ahora < d.hasta));
$$;
-- El cron va en UTC: de 18 a 01, y la función afina con la hora de Madrid (verano e invierno).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-alta-bloque-despertar') then
      perform cron.unschedule('conta-alta-bloque-despertar');
      perform cron.schedule('conta-alta-bloque-despertar', '*/3 18-23,0,1 * * *', $cron$select public.conta_alta_bloque_despertar()$cron$);
    end if;
  end if;
end $$;
-- Y la frase con la que contesta al preparar un lote, con la hora nueva.
do $$
declare v_firma constant text := 'public.conta_alta_bloque_crear(uuid,jsonb,text)'; v_def text := pg_get_functiondef(to_regprocedure(v_firma));
begin
  if strpos(v_def, 'Empieza esta noche (20:00–02:45)') > 0 then return; end if;   -- ya pasó
  if strpos(v_def, 'Empieza esta noche (00:00–02:45)') = 0 then raise exception 'conta_alta_bloque_crear no es la medida: no se toca.'; end if;
  perform public._respaldar_funcion(v_firma, '20261222T1700_ca48ee_alta_bloque_desde_las_20');
  execute replace(v_def, 'Empieza esta noche (00:00–02:45)', 'Empieza esta noche (20:00–02:45)');
end $$;
