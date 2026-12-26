-- supabase/migrations/20261226T1500_lzr0vh_bcop_borrado_y_comentarios.sql
--
-- BCOP · LO BORRADO EN BITRIX24 Y LOS COMENTARIOS DE SUS FICHAS (Julio, 26/12/2026). Solo se LEE Bitrix24: aquí no hay nada que lo cambie.
--   · conta_crm_bitrix_faltan: de un tramo de fichas leído entero en Bitrix24, cuáles tiene la copia y allí no están. Las que estaban
--     dadas por borradas y vuelven a estar, se recuperan;
--   · conta_crm_bitrix_guardar: si llega una ficha que se había dado por borrada, deja de estarlo (antes se quedaba borrada para siempre);
--   · conta_crm_bitrix_comentarios_pendientes / _guardar: qué fichas toca mirar y lo que se trae. Cada comentario entra UNA vez en la
--     actividad de su ficha, con su fecha y su autor, como «sistema» de la copia: no despierta automatizaciones ni avisa a nadie, y no
--     mueve la última actividad de la ficha.
-- AÑADE dos tablas y cuatro funciones; CAMBIA una función, con su respaldo. No toca ninguna fila al aplicarla. Nada en el camino del pedido.
-- Se puede pasar dos veces.
-- cambia: public.conta_crm_bitrix_guardar · prueba: supabase/staging/sql/20261226_bcop_borrado_y_comentarios_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261226T1500_lzr0vh_bcop_borrado_y_comentarios.down.sql

select public._respaldar_funcion('public.conta_crm_bitrix_guardar(uuid,text,jsonb)', '20261226T1500_lzr0vh_bcop_borrado_y_comentarios');

create table if not exists public.conta_crm_bitrix_ficha_mirada (
  account_id uuid not null references public.accounts(id) on delete cascade,
  ficha text not null check (ficha ~ '^[a-z][a-z0-9_]{0,39}:[0-9]+$'),
  mirada_at timestamptz not null default now(),
  primary key (account_id, ficha)
);
comment on table public.conta_crm_bitrix_ficha_mirada is 'BCOP · Cuándo se leyeron por última vez los comentarios de cada ficha de Bitrix24.';

create table if not exists public.conta_crm_bitrix_comentario (
  account_id uuid not null references public.accounts(id) on delete cascade,
  registro_id uuid not null references public.conta_crm_registro(id) on delete cascade,
  bitrix_id bigint not null,
  traido_at timestamptz not null default now(),
  primary key (registro_id, bitrix_id)
);
create index if not exists conta_crm_bitrix_comentario_cuenta_idx on public.conta_crm_bitrix_comentario (account_id);
comment on table public.conta_crm_bitrix_comentario is 'BCOP · Qué comentarios de Bitrix24 ya están en la actividad de su ficha, para no traerlos dos veces.';

-- Las dos son del servidor: ninguna persona las lee ni las escribe.
alter table public.conta_crm_bitrix_ficha_mirada enable row level security;
alter table public.conta_crm_bitrix_comentario enable row level security;
revoke all on public.conta_crm_bitrix_ficha_mirada, public.conta_crm_bitrix_comentario from public, anon, authenticated;
grant all on public.conta_crm_bitrix_ficha_mirada, public.conta_crm_bitrix_comentario to service_role;

-- ── 1 · Lo borrado ──
create or replace function public.conta_crm_bitrix_guardar(p_cuenta uuid, p_tipo text, p_filas jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_nuevas int := 0; v_cambiadas int := 0; v_total int;
begin
  if jsonb_typeof(p_filas) <> 'array' then raise exception 'p_filas: una lista.' using errcode = '22023'; end if;
  v_total := jsonb_array_length(p_filas);
  with f as (
    select x ->> 'id' as id, coalesce(x -> 'n', '{}') as n, coalesce(x -> 'datos', '{}') as datos,
           (x ->> 'modificado')::timestamptz as modificado, coalesce((x ->> 'borrado')::boolean, false) as borrado,
           md5(coalesce(x -> 'n', '{}')::text || coalesce(x -> 'datos', '{}')::text || coalesce(x ->> 'borrado', 'false')) as huella
      from jsonb_array_elements(p_filas) x
     where nullif(x ->> 'id', '') is not null
  ), ins as (
    insert into public.conta_crm_bitrix_crudo as c (account_id, tipo, bitrix_id, n, datos, huella, modificado_bitrix, borrado_bitrix_at)
    select p_cuenta, p_tipo, f.id, f.n, f.datos, f.huella, f.modificado, case when f.borrado then now() end from f
    on conflict (account_id, tipo, bitrix_id) do update
       set n = case when excluded.borrado_bitrix_at is not null then c.n else excluded.n end,
           datos = case when excluded.borrado_bitrix_at is not null then c.datos else excluded.datos end,
           huella = excluded.huella, modificado_bitrix = coalesce(excluded.modificado_bitrix, c.modificado_bitrix),
           -- BCOP · Si llega viva, deja de estar borrada.
           leido_at = now(), borrado_bitrix_at = case when excluded.borrado_bitrix_at is null then null else coalesce(c.borrado_bitrix_at, excluded.borrado_bitrix_at) end
     where c.huella is distinct from excluded.huella
    returning (xmax = 0) as nueva
  )
  select count(*) filter (where nueva), count(*) filter (where not nueva) into v_nuevas, v_cambiadas from ins;
  return jsonb_build_object('nuevas', v_nuevas, 'cambiadas', v_cambiadas, 'iguales', v_total - v_nuevas - v_cambiadas);
end $$;

create or replace function public.conta_crm_bitrix_vivas(p_cuenta uuid, p_tipo text) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.conta_crm_bitrix_crudo where account_id = p_cuenta and tipo = p_tipo and borrado_bitrix_at is null
$$;
revoke all on function public.conta_crm_bitrix_vivas(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_crm_bitrix_vivas(uuid, text) to service_role;

-- El tramo es (p_desde, p_hasta]; p_hasta null, hasta el final. p_ids, TODO lo que hay en Bitrix24 en ese tramo.
create or replace function public.conta_crm_bitrix_faltan(p_cuenta uuid, p_tipo text, p_desde bigint, p_hasta bigint, p_ids text[]) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_faltan jsonb; v_vuelven int;
begin
  if p_tipo !~ '^(lead|deal|contact|company|t[0-9]+)$' then raise exception 'Solo se buscan fichas borradas.' using errcode = '22023'; end if;
  update public.conta_crm_bitrix_crudo set borrado_bitrix_at = null, huella = md5('vuelve' || now()::text || bitrix_id), leido_at = now()
   where account_id = p_cuenta and tipo = p_tipo and borrado_bitrix_at is not null and bitrix_id = any (p_ids);
  get diagnostics v_vuelven = row_count;
  select coalesce(jsonb_agg(x.bitrix_id order by x.bitrix_id::bigint), '[]') into v_faltan
    from (select bitrix_id from public.conta_crm_bitrix_crudo
           where account_id = p_cuenta and tipo = p_tipo and borrado_bitrix_at is null and bitrix_id ~ '^[0-9]{1,18}$') x
   where x.bitrix_id::bigint > p_desde and (p_hasta is null or x.bitrix_id::bigint <= p_hasta) and not (x.bitrix_id = any (p_ids));
  return jsonb_build_object('faltan', v_faltan, 'vuelven', v_vuelven);
end $$;
revoke all on function public.conta_crm_bitrix_faltan(uuid, text, bigint, bigint, text[]) from public, anon, authenticated;
grant execute on function public.conta_crm_bitrix_faltan(uuid, text, bigint, bigint, text[]) to service_role;

-- ── 2 · Los comentarios de las fichas ──
-- Primero las que han cambiado desde que se miraron, luego las que nunca se han mirado (las más recientes antes) y luego las de hace más de 6 horas.
create or replace function public.conta_crm_bitrix_comentarios_pendientes(p_cuenta uuid, p_max integer) returns jsonb
language sql stable security definer set search_path = public as $$
  with p as (
    select r.id, r.externo_id as ficha, m.mirada_at, c.modificado_bitrix,
           case when m.mirada_at is null then 1 when c.modificado_bitrix > m.mirada_at then 0 else 2 end as orden
      from public.conta_crm_registro r
      join public.conta_crm_bitrix_crudo c on c.account_id = r.account_id and c.tipo = split_part(r.externo_id, ':', 1) and c.bitrix_id = split_part(r.externo_id, ':', 2)
      left join public.conta_crm_bitrix_ficha_mirada m on m.account_id = r.account_id and m.ficha = r.externo_id
     where r.account_id = p_cuenta and r.externo_crm = 'bitrix24' and r.archivado_at is null and c.borrado_bitrix_at is null
       and r.externo_id ~ '^(lead|deal|contact|company|t[0-9]+):[0-9]+$'
       and (m.mirada_at is null or c.modificado_bitrix > m.mirada_at or m.mirada_at < now() - interval '6 hours')
  ), e as (
    select * from p order by orden, mirada_at nulls first, modificado_bitrix desc nulls last, ficha limit greatest(1, least(p_max, 2000))
  )
  select jsonb_build_object('quedan', (select count(*) from p), 'sin_mirar', (select count(*) from p where orden = 1),
    'fichas', coalesce((select jsonb_agg(jsonb_build_object('ficha', e.ficha,
       'ultimo', coalesce((select max(k.bitrix_id) from public.conta_crm_bitrix_comentario k where k.registro_id = e.id), 0))
       order by e.orden, e.mirada_at nulls first, e.modificado_bitrix desc nulls last, e.ficha) from e), '[]'))
$$;
revoke all on function public.conta_crm_bitrix_comentarios_pendientes(uuid, integer) from public, anon, authenticated;
grant execute on function public.conta_crm_bitrix_comentarios_pendientes(uuid, integer) to service_role;

-- p_filas: [{ficha: 'deal:12', comentarios: [{id, at, autor, texto, ficheros}]}]. Las fichas sin comentarios también: así consta que se miraron.
create or replace function public.conta_crm_bitrix_comentarios_guardar(p_cuenta uuid, p_filas jsonb) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare v_nuevos int;
begin
  if jsonb_typeof(p_filas) <> 'array' then raise exception 'p_filas: una lista.' using errcode = '22023'; end if;
  with f as (
    select r.id as registro, (k ->> 'id')::bigint as bx, (k ->> 'at')::timestamptz as at, k ->> 'autor' as autor, k ->> 'texto' as texto, coalesce((k ->> 'ficheros')::int, 0) as ficheros
      from jsonb_array_elements(p_filas) x
      join public.conta_crm_registro r on r.account_id = p_cuenta and r.externo_crm = 'bitrix24' and r.externo_id = x ->> 'ficha'
      cross join lateral jsonb_array_elements(coalesce(x -> 'comentarios', '[]')) k
     where k ->> 'id' ~ '^[0-9]{1,18}$' and nullif(k ->> 'at', '') is not null
  ), t as (
    insert into public.conta_crm_bitrix_comentario (account_id, registro_id, bitrix_id)
    select p_cuenta, registro, bx from f on conflict do nothing returning registro_id, bitrix_id
  ), a as (
    insert into public.conta_crm_actividad (account_id, registro_id, tipo, origen, at, datos)
    select p_cuenta, f.registro, 'sistema', 'copia_bitrix', least(f.at, now()),
           jsonb_strip_nulls(jsonb_build_object('comentario_bitrix', f.bx, 'texto', f.texto, 'autor', u.nombre, 'ficheros', nullif(f.ficheros, 0)))
      from t join f on f.registro = t.registro_id and f.bx = t.bitrix_id
      left join public.conta_crm_bitrix_usuario u on u.account_id = p_cuenta and u.bitrix_id = f.autor
    returning 1
  )
  select count(*) into v_nuevos from a;
  insert into public.conta_crm_bitrix_ficha_mirada (account_id, ficha, mirada_at)
  select distinct p_cuenta, x ->> 'ficha', now() from jsonb_array_elements(p_filas) x
  on conflict (account_id, ficha) do update set mirada_at = excluded.mirada_at;
  return v_nuevos;
end $$;
revoke all on function public.conta_crm_bitrix_comentarios_guardar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_bitrix_comentarios_guardar(uuid, jsonb) to service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
