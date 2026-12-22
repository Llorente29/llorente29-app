-- supabase/migrations/20261222T1400_ca48ee_alta_bloque_prueba_de_dia.sql
-- cambia: public.conta_alta_bloque_reservar · prueba: supabase/staging/sql/20261222_ca48ee_alta_bloque_prueba_de_dia_prueba.sql
-- cambia: public.conta_alta_bloque_despertar · prueba: supabase/staging/sql/20261222_ca48ee_alta_bloque_prueba_de_dia_prueba.sql
--
-- Julio, 22/12: «¿y si probamos a que esté activo ahora y vemos que se satura?». UNA prueba del alta en bloque en horario de trabajo:
--   · 10 minutos de medir sin subir nada (la vara de «antes») y 90 de subida. Caduca sola: el horario de siempre (00:00–02:45) no cambia, y
--     de 02:45 a 07:30 no corre nunca (el cuadre de las 03:00 y su revisión de las 07:10).
--   · Cada 3 minutos se apunta cuánto tarda la base en contestar a los usuarios (rol authenticated en pg_stat_statements; la subida va con
--     service_role y no cuenta), las conexiones, las consultas que esperan un cierre y lo que lleva la subida.
--   · Se para sola si: dos medidas seguidas van a más del doble que antes (y 50 ms más), pasa del 65 % de las conexiones, hay 5 o más
--     consultas esperando un cierre, o ERP10 o la base fallan 3 veces en la prueba. Pararse no toca el lote: sigue por la noche.
-- Añade dos tablas, dos funciones y un cron; cambia una línea de dos funciones, con respaldo. En ERP10 solo se lee, como de noche.
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261222T1400_ca48ee_alta_bloque_prueba_de_dia.down.sql

create table if not exists public.conta_alta_bloque_prueba_dia (
  id smallint primary key default 1 check (id = 1),   -- una sola prueba
  antes_desde timestamptz not null,
  desde timestamptz not null,
  hasta timestamptz not null,
  parada_en timestamptz,
  parada_motivo text,
  check (antes_desde < desde and desde < hasta)
);
create table if not exists public.conta_alta_bloque_prueba_medida (
  en timestamptz primary key,
  fase text not null check (fase in ('antes', 'durante')),
  usuarios_llamadas bigint,   -- acumulado de pg_stat_statements: la media de un tramo sale de restar dos medidas
  usuarios_ms numeric,
  media_ms numeric,           -- la de este tramo (nula en la primera medida, o si el contador se puso a cero)
  conexiones integer not null,
  esperando_cierre integer not null,
  procesados integer not null,
  fallos_erp10_o_base integer not null
);
alter table public.conta_alta_bloque_prueba_dia enable row level security;
alter table public.conta_alta_bloque_prueba_medida enable row level security;
revoke all on public.conta_alta_bloque_prueba_dia, public.conta_alta_bloque_prueba_medida from public, anon, authenticated;
comment on table public.conta_alta_bloque_prueba_dia is 'La prueba del alta en bloque en horario de trabajo (Julio, 22/12). Sin políticas: solo la usan sus funciones.';
comment on table public.conta_alta_bloque_prueba_medida is 'Lo medido cada 3 minutos en la prueba de día del alta en bloque. Solo recuentos y tiempos.';

-- ¿Puede correr ahora el alta en bloque? De noche, como siempre; de día, solo dentro de la prueba y si no se ha parado.
create or replace function public._conta_alta_bloque_en_ventana(p_ahora timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select (p_ahora at time zone 'Europe/Madrid')::time < time '02:45'
      or ((p_ahora at time zone 'Europe/Madrid')::time >= time '07:30'
          and exists (select 1 from public.conta_alta_bloque_prueba_dia d where d.parada_en is null and p_ahora >= d.desde and p_ahora < d.hasta));
$$;
revoke all on function public._conta_alta_bloque_en_ventana(timestamptz) from public, anon, authenticated;
grant execute on function public._conta_alta_bloque_en_ventana(timestamptz) to service_role;

-- Una línea en cada una de las dos que miraban la hora, sobre la definición que hay en la base.
create or replace function pg_temp.prueba_dia_cambiar(p_firma text, p_de text, p_a text) returns void language plpgsql as $$
declare v_def text; v_n int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'Prueba de día: no está %.', p_firma; end if;
  if strpos(v_def, '_conta_alta_bloque_en_ventana') > 0 then return; end if;   -- ya pasó
  v_n := (length(v_def) - length(replace(v_def, p_de, ''))) / length(p_de);
  if v_n <> 1 then raise exception 'Prueba de día: % no es la medida («%» sale % veces, y era 1): no se toca.', p_firma, p_de, v_n; end if;
  perform public._respaldar_funcion(p_firma, '20261222T1400_ca48ee_alta_bloque_prueba_de_dia');
  execute replace(v_def, p_de, p_a);
end $$;
select pg_temp.prueba_dia_cambiar('public.conta_alta_bloque_reservar(timestamptz)',
  'if v_hora >= time ''02:45'' then return null; end if;', 'if not public._conta_alta_bloque_en_ventana(v_ahora) then return null; end if;');
select pg_temp.prueba_dia_cambiar('public.conta_alta_bloque_despertar()',
  'if v_hora >= time ''02:45'' then return; end if;', 'if not public._conta_alta_bloque_en_ventana(v_ahora) then return; end if;');

-- Cada 3 minutos: medir, frenar si hace falta y, dentro de la prueba, despertar a la subida.
create or replace function public.conta_alta_bloque_prueba_dia_vuelta()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_ahora timestamptz := clock_timestamp();
  v_d public.conta_alta_bloque_prueba_dia;
  v_ant public.conta_alta_bloque_prueba_medida;
  v_llam bigint; v_ms numeric; v_media numeric; v_antes numeric;
  v_con int; v_esp int; v_proc int; v_fallos int; v_lentas int;
  v_motivo text;
begin
  select * into v_d from public.conta_alta_bloque_prueba_dia;
  if not found or v_d.parada_en is not null or v_ahora < v_d.antes_desde or v_ahora >= v_d.hasta then return; end if;

  -- Lo que tardan las consultas de las personas. Sin pg_stat_statements no hay vara: no se sube nada a ciegas (abajo).
  begin
    execute 'select sum(s.calls)::bigint, sum(s.total_exec_time)::numeric from extensions.pg_stat_statements s
              where s.userid = (select oid from pg_roles where rolname = ''authenticated'')' into v_llam, v_ms;
  exception when others then v_llam := null; v_ms := null;
  end;
  select * into v_ant from public.conta_alta_bloque_prueba_medida order by en desc limit 1;
  if v_llam > v_ant.usuarios_llamadas and v_ms >= v_ant.usuarios_ms then
    v_media := round((v_ms - v_ant.usuarios_ms) / (v_llam - v_ant.usuarios_llamadas), 2);
  end if;
  select count(*), count(*) filter (where wait_event_type = 'Lock') into v_con, v_esp from pg_stat_activity where backend_type = 'client backend';
  select count(*) filter (where i.estado in ('en_prueba', 'fallo', 'saltado')),
         count(*) filter (where i.causa in ('erp10_tarde', 'erp10_5xx', 'erp10_claves', 'base_caida', 'cortada'))
    into v_proc, v_fallos from public.conta_alta_bloque_item i where i.actualizado_en >= v_d.desde;

  insert into public.conta_alta_bloque_prueba_medida (en, fase, usuarios_llamadas, usuarios_ms, media_ms, conexiones, esperando_cierre, procesados, fallos_erp10_o_base)
  values (v_ahora, case when v_ahora < v_d.desde then 'antes' else 'durante' end, v_llam, v_ms, v_media, v_con, v_esp, v_proc, v_fallos);
  if v_ahora < v_d.desde then return; end if;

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
    update public.conta_alta_bloque_prueba_dia set parada_en = v_ahora, parada_motivo = v_motivo where id = v_d.id;
    return;
  end if;
  perform public.conta_alta_bloque_despertar();
end $$;
comment on function public.conta_alta_bloque_prueba_dia_vuelta() is
  'Prueba de día del alta en bloque (Julio, 22/12): mide, se para sola si Sumied o ERP10 van mal y, si no, despierta a la subida. Fuera de su ventana no hace nada.';
revoke all on function public.conta_alta_bloque_prueba_dia_vuelta() from public, anon, authenticated;

-- La ventana: 10 minutos de medir y 90 de subir, desde que se aplica. Si se pasa dos veces, se queda la primera.
insert into public.conta_alta_bloque_prueba_dia (id, antes_desde, desde, hasta)
values (1, now(), now() + interval '10 minutes', now() + interval '100 minutes') on conflict (id) do nothing;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'conta-alta-bloque-prueba-dia') then
      perform cron.schedule('conta-alta-bloque-prueba-dia', '*/3 * * * *', $cron$select public.conta_alta_bloque_prueba_dia_vuelta()$cron$);
    end if;
  end if;
end $$;
