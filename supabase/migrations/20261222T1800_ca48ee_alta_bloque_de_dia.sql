-- supabase/migrations/20261222T1800_ca48ee_alta_bloque_de_dia.sql
-- cambia: public._conta_alta_bloque_en_ventana · prueba: supabase/staging/sql/20261222_ca48ee_alta_bloque_de_dia_prueba.sql
-- cambia: public.conta_alta_bloque_prueba_dia_vuelta · prueba: supabase/staging/sql/20261222_ca48ee_alta_bloque_de_dia_prueba.sql
-- cambia: public.conta_alta_bloque_crear · prueba: supabase/staging/sql/20261222_ca48ee_alta_bloque_de_dia_prueba.sql
--
-- Julio, 22/12: «si la prueba del día ha ido bien, hay que continuar». El alta en bloque de ERP10 corre de 07:30 a 02:45 de Madrid. De 02:45 a
-- 07:30 no corre nunca: es el cuadre con ERP10 (03:00) y su revisión (07:10).
-- De 07:30 a 20:00 (horario de trabajo) siguen los frenos de la prueba: cada 3 minutos se mide y, si salta uno, no sube más HASTA LAS 20:00 de
-- ese día; al día siguiente vuelve a intentarlo. La vara es lo medido el 22/12 antes de subir nada. De noche, como siempre.
-- Vuelta atrás: supabase/vuelta-atras/20261222T1800_ca48ee_alta_bloque_de_dia.down.sql
select public._respaldar_funcion('public._conta_alta_bloque_en_ventana(timestamptz)', '20261222T1800_ca48ee_alta_bloque_de_dia');
create or replace function public._conta_alta_bloque_en_ventana(p_ahora timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select (p_ahora at time zone 'Europe/Madrid')::time < time '02:45'
      or (p_ahora at time zone 'Europe/Madrid')::time >= time '20:00'
      -- De día, salvo que un freno haya saltado hoy.
      or ((p_ahora at time zone 'Europe/Madrid')::time >= time '07:30'
          and not exists (select 1 from public.conta_alta_bloque_prueba_dia d
                           where (d.parada_en at time zone 'Europe/Madrid')::date = (p_ahora at time zone 'Europe/Madrid')::date));
$$;

-- La vuelta del día: mide, frena y despierta. Misma firma; ya no mira la ventana de la prueba sino el horario de trabajo.
select public._respaldar_funcion('public.conta_alta_bloque_prueba_dia_vuelta()', '20261222T1800_ca48ee_alta_bloque_de_dia');
create or replace function public.conta_alta_bloque_prueba_dia_vuelta()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_ahora timestamptz := clock_timestamp();
  v_madrid timestamp := clock_timestamp() at time zone 'Europe/Madrid';
  v_ant public.conta_alta_bloque_prueba_medida;
  v_llam bigint; v_ms numeric; v_media numeric; v_antes numeric;
  v_con int; v_esp int; v_proc int; v_fallos int; v_lentas int;
  v_motivo text;
begin
  if v_madrid::time < time '07:30' or v_madrid::time >= time '20:00' or not public._conta_alta_bloque_en_ventana(v_ahora) then return; end if;
  -- Sin nada en cola no se mide ni se despierta a nadie.
  if not exists (select 1 from public.conta_alta_bloque_item i join public.conta_alta_bloque b on b.id = i.lote_id
                  where b.estado in ('esperando', 'en_marcha') and i.estado in ('pendiente', 'en_curso')) then return; end if;

  begin
    execute 'select sum(s.calls)::bigint, sum(s.total_exec_time)::numeric from extensions.pg_stat_statements s
              where s.userid = (select oid from pg_roles where rolname = ''authenticated'')' into v_llam, v_ms;
  exception when others then v_llam := null; v_ms := null;
  end;
  -- La media del tramo, solo contra una medida de hace un momento (la primera de la mañana no se compara con la de ayer).
  select * into v_ant from public.conta_alta_bloque_prueba_medida where en > v_ahora - interval '10 minutes' order by en desc limit 1;
  if v_llam > v_ant.usuarios_llamadas and v_ms >= v_ant.usuarios_ms then
    v_media := round((v_ms - v_ant.usuarios_ms) / (v_llam - v_ant.usuarios_llamadas), 2);
  end if;
  select count(*), count(*) filter (where wait_event_type = 'Lock') into v_con, v_esp from pg_stat_activity where backend_type = 'client backend';
  -- Lo de hoy: los que fallan del todo, y los rechazos pasajeros si son muchos a la vez.
  select count(*) filter (where i.estado in ('en_prueba', 'fallo', 'saltado')),
         count(*) filter (where i.estado = 'fallo' and i.causa in ('erp10_tarde', 'erp10_5xx', 'erp10_claves', 'base_caida', 'cortada'))
           + case when count(*) filter (where i.estado = 'pendiente' and i.causa in ('erp10_tarde', 'erp10_5xx', 'base_caida', 'cortada')) >= 8 then 3 else 0 end
    into v_proc, v_fallos from public.conta_alta_bloque_item i
   where i.actualizado_en >= greatest((v_madrid::date + time '07:30') at time zone 'Europe/Madrid', (select max(d.hasta) from public.conta_alta_bloque_prueba_dia d where d.hasta <= v_ahora));

  insert into public.conta_alta_bloque_prueba_medida (en, fase, usuarios_llamadas, usuarios_ms, media_ms, conexiones, esperando_cierre, procesados, fallos_erp10_o_base)
  values (v_ahora, 'durante', v_llam, v_ms, v_media, v_con, v_esp, v_proc, v_fallos);

  select avg(media_ms) into v_antes from public.conta_alta_bloque_prueba_medida where fase = 'antes';
  select count(*) into v_lentas from (select media_ms from public.conta_alta_bloque_prueba_medida where fase = 'durante' order by en desc limit 2) x
   where x.media_ms > 2 * v_antes and x.media_ms > v_antes + 50;
  v_motivo := case
    when v_antes is null then 'sin medida de antes'
    when v_lentas = 2 then 'Sumied va a más del doble que antes'
    when v_con > 0.65 * current_setting('max_connections')::int then 'demasiadas conexiones'
    when v_esp >= 5 then 'consultas esperando un cierre'
    when v_fallos >= 3 then 'ERP10 o la base fallan'
  end;
  if v_motivo is not null then
    update public.conta_alta_bloque_prueba_dia set parada_en = v_ahora, parada_motivo = v_motivo where id = 1;
    return;
  end if;
  perform public.conta_alta_bloque_despertar();
end $$;
comment on function public.conta_alta_bloque_prueba_dia_vuelta() is
  'El alta en bloque de 07:30 a 20:00: cada 3 minutos mide, se para hasta las 20:00 si Sumied o ERP10 van mal y, si no, despierta a la subida.';

-- La frase con la que contesta al preparar un lote, con la hora nueva.
do $$
declare
  v_firma constant text := 'public.conta_alta_bloque_crear(uuid,jsonb,text)'; v_def text := pg_get_functiondef(to_regprocedure(v_firma));
  v_de constant text := 'Empieza esta noche (20:00–02:45); los que no quepan siguen las noches siguientes.';
  v_a constant text := 'Empieza enseguida (de 07:30 a 02:45); los que no quepan siguen los días siguientes.';
begin
  if strpos(v_def, v_a) > 0 then return; end if;   -- ya pasó
  if strpos(v_def, v_de) = 0 then raise exception 'conta_alta_bloque_crear no es la medida: no se toca.'; end if;
  perform public._respaldar_funcion(v_firma, '20261222T1800_ca48ee_alta_bloque_de_dia');
  execute replace(v_def, v_de, v_a);
end $$;

-- Julio, 22/12, 16:14: «También de día, con frenos», que sigue hoy mismo. Se levanta solo la parada de la prueba (15:45, conexiones); una
-- posterior a las 15:50 no se toca.
update public.conta_alta_bloque_prueba_dia set parada_en = null, parada_motivo = null
 where id = 1 and parada_en < timestamptz '2026-12-22 15:50:00+01';
