-- supabase/migrations/20261225T1820_clyhw4_drv3_reintentos_y_freno.sql
-- cambia: public._conta_drive_apuntar(uuid,jsonb) · prueba: supabase/staging/sql/20261225_clyhw4_drv3_reintentos_y_freno_prueba.sql
--
-- DRV3 (Julio, 25/12: «sí a las mejoras») · La lectura de Drive:
--   1. NINGÚN FICHERO SE QUEDA SIN LEER POR UN FALLO QUE NO ES SUYO. Hasta hoy, tres fallos y no se volvía a intentar, aunque fuera la lectura la que
--      estaba caída. Ahora: con la lectura caída (saldo, clave, demasiadas peticiones, el proveedor), se intenta siempre; si se agota el tiempo o no se
--      puede ni bajar, 24 veces (una por hora); y si el que no se deja leer es el documento, 3, porque cada una se paga.
--   2. AVISO por correo, una vez por fichero, de los que se dejan de intentar.
--   3. FRENO DE GASTO: 30 $ al mes por despacho (conta_drive_conexion.gasto_tope_usd) en las carpetas que lee Sumied solo. Al llegar no se manda nada más
--      hasta el mes siguiente o hasta subir el tope; lo ya mandado se recoge. Un correo al mes. Las carpetas puestas a mano no entran: siguen leyéndose.
--
-- AÑADE tres columnas (el tope, los intentos del documento y cuándo se avisó) y cuatro funciones para la clave de servicio. CAMBIA, con su respaldo,
-- _conta_drive_apuntar (misma firma): cuenta aparte los fallos del documento. No escribe en ninguna fila que exista. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1820_clyhw4_drv3_reintentos_y_freno.down.sql

alter table public.conta_drive_conexion add column if not exists gasto_tope_usd numeric not null default 30 check (gasto_tope_usd >= 0);
comment on column public.conta_drive_conexion.gasto_tope_usd is 'DRV3 · Lo más que se gasta al mes, en dólares, en leer las carpetas que encontró Sumied. Al llegar, no se manda más.';
alter table public.conta_drive_fichero add column if not exists intentos_documento integer not null default 0;
comment on column public.conta_drive_fichero.intentos_documento is 'DRV3 · Las veces que ha fallado por el propio documento (no por una caída). A las 3 no se vuelve a leer.';
alter table public.conta_drive_fichero add column if not exists avisado_at timestamptz;
comment on column public.conta_drive_fichero.avisado_at is 'DRV3 · Cuándo se avisó de que se ha dejado de intentar.';

-- ── 1 · Reintentar ──────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_drive_agotado(p_del_documento integer, p_intentos integer, p_clase text, p_causa text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(p_del_documento, 0) >= 3
      or (coalesce(p_intentos, 0) >= 24 and not (coalesce(p_clase, '') = 'caida' and coalesce(p_causa, 'tiempo') <> 'tiempo'))
$$;
revoke all on function public._conta_drive_agotado(integer, integer, text, text) from public, anon, authenticated;
grant execute on function public._conta_drive_agotado(integer, integer, text, text) to service_role;

create or replace function public._conta_drive_vistos(p_carpeta uuid)
returns table (drive_id text, md5 text, estado text, intentos integer, agotado boolean)
language sql stable security definer set search_path = public as $$
  select f.drive_id, f.md5, f.estado, f.intentos, f.estado = 'error' and public._conta_drive_agotado(f.intentos_documento, f.intentos, b.read_failure, b.read_failure_cause)
    from public.conta_drive_fichero f left join public.document_inbox b on b.id = f.inbox_id
   where f.carpeta_id = p_carpeta
$$;
revoke all on function public._conta_drive_vistos(uuid) from public, anon, authenticated;
grant execute on function public._conta_drive_vistos(uuid) to service_role;

select public._respaldar_funcion('public._conta_drive_apuntar(uuid,jsonb)', '20261225T1820_clyhw4_drv3_reintentos_y_freno');
create or replace function public._conta_drive_apuntar(p_carpeta uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_del_documento integer := 0;
begin
  -- DRV3 · El porqué del fallo lo acaba de dejar la lectura en la llegada.
  if p->>'estado' = 'error' and exists (select 1 from public.document_inbox b where b.id = nullif(p->>'inbox_id', '')::uuid
                                           and b.read_failure = 'documento' and b.read_failure_at > now() - interval '10 minutes') then
    v_del_documento := 1;
  end if;
  insert into public.conta_drive_fichero (carpeta_id, account_id, company_id, drive_id, md5, nombre, ruta, creado_en_drive, inbox_id, estado, texto, intentos_documento)
  select c.id, c.account_id, c.company_id, p->>'drive_id', coalesce(p->>'md5', ''), p->>'nombre', left(p->>'ruta', 500),
         nullif(p->>'creado', '')::timestamptz, nullif(p->>'inbox_id', '')::uuid, p->>'estado', left(p->>'texto', 1000), v_del_documento
    from public.conta_drive_carpeta c where c.id = p_carpeta
  on conflict (carpeta_id, drive_id, md5) do update
     set inbox_id = coalesce(excluded.inbox_id, conta_drive_fichero.inbox_id), estado = excluded.estado, texto = excluded.texto,
         intentos = conta_drive_fichero.intentos + 1, visto_at = now(),
         intentos_documento = conta_drive_fichero.intentos_documento + excluded.intentos_documento;
end $$;
revoke all on function public._conta_drive_apuntar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._conta_drive_apuntar(uuid, jsonb) to service_role;

-- ── 2 · El gasto ────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Lo gastado este mes (hora de Madrid) en leer las carpetas que encontró Sumied, también lo leído sin éxito, más lo que está esperando en un lote.
-- Precios en $ por millón, los de _shared/lecturaEscalado.ts (25/12); un modelo que no esté aquí cuenta como el más caro. En lote, la mitad.
create or replace function public._conta_drive_gasto(p_account uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with ses as materialized (
    select g.id, g.ai_model, g.raw_response r, g.validation v
      from public.goods_receipt_ai_session g
     where g.account_id = p_account and g.created_at >= date_trunc('month', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid'
       and split_part(g.input_files->0->>'path', '/', 2) = 'drive'
       and split_part(g.input_files->0->>'path', '/', 3) in (select k.id::text from public.conta_drive_carpeta k where k.account_id = p_account and k.automatica)),
  uso as (
    select l->>'modelo' m, l->'usage' u from ses, lateral jsonb_array_elements(case when jsonb_typeof(r->'lecturas'->'llamadas') = 'array' then r->'lecturas'->'llamadas' else '[]'::jsonb end) l
    union all select ai_model, r->'usage' from ses where jsonb_typeof(r->'lecturas'->'llamadas') is distinct from 'array'
    union all select ai_model, r->'e10_primera'->'usage' from ses where jsonb_typeof(r->'lecturas'->'llamadas') is distinct from 'array'
    union all select ai_model, v->'fallo'->'usage' from ses),
  coste as (
    select ((coalesce((u->>'input_tokens')::numeric, 0) + 1.25 * coalesce((u->>'cache_creation_input_tokens')::numeric, 0) + 0.1 * coalesce((u->>'cache_read_input_tokens')::numeric, 0))
              * case when m like 'claude-haiku-5%' then 0.1 when m like 'claude-sonnet-5%' then 2 when m like 'claude-opus-4-8%' then 5 else 8 end
            + coalesce((u->>'output_tokens')::numeric, 0) * case when m like 'claude-haiku-5%' then 0.5 when m like 'claude-sonnet-5%' then 10 when m like 'claude-opus-4-8%' then 25 else 40 end)
           * case when u->>'service_tier' = 'batch' then 0.5 else 1 end / 1e6 usd
      from uso where jsonb_typeof(u) = 'object'),
  t as (select coalesce((select sum(usd) from coste), 0) gastado, (select count(*) from ses) lecturas,
               (select count(*) from public.conta_drive_lote l where l.account_id = p_account) en_lote,
               coalesce((select x.gasto_tope_usd from public.conta_drive_conexion x where x.account_id = p_account), 30) tope)
  select jsonb_build_object('gastado', round(gastado, 4), 'lecturas', lecturas, 'en_lote', en_lote, 'esperado', round(e.usd, 4), 'tope', tope, 'frenado', e.usd >= tope)
    from t, lateral (select gastado + en_lote * greatest(0.01, case when lecturas > 0 then gastado / lecturas else 0 end) usd) e
$$;
comment on function public._conta_drive_gasto(uuid) is 'DRV3 · Lo gastado este mes en leer las carpetas de Drive que encontró Sumied, y si ha llegado a su tope. Calculado con los tokens de cada lectura.';
revoke all on function public._conta_drive_gasto(uuid) from public, anon, authenticated;
grant execute on function public._conta_drive_gasto(uuid) to service_role;

-- ── 3 · Los avisos (los pide conta-drive-gastos al acabar cada vuelta) ──────────────────────────────────────────────────
create or replace function public._conta_drive_avisar() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare x record; v_g jsonb; v_id bigint; v_hoy timestamptz := date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid'; v_frenados integer := 0; v_sin_leer integer := 0;
begin
  -- Con el techo diario de avisos lleno, encolar_alerta calla y lo apunta en aviso_callado: hoy no se vuelve a probar, mañana sí.
  for x in select c.account_id from public.conta_drive_conexion c where exists (select 1 from public.conta_drive_carpeta k where k.account_id = c.account_id and k.automatica and k.activa)
             and not exists (select 1 from public.aviso_callado q where q.kind = 'conta_drive_tope' and q.account_id = c.account_id and q.created_at >= v_hoy) loop
    v_g := public._conta_drive_gasto(x.account_id);
    if (v_g->>'frenado')::boolean then
      v_frenados := v_frenados + 1;
      perform public.encolar_alerta(p_kind => 'conta_drive_tope', p_subject => 'Drive: la lectura se ha parado por el gasto',
        p_message => format('Leer las carpetas de Drive de los clientes ha llegado a su tope de este mes: %s $ de %s $, contando %s que se están leyendo. No se manda nada más hasta el mes que viene o hasta que se suba el tope. No se pierde ningún fichero: siguen en Drive y se leerán después.',
          to_char((v_g->>'esperado')::numeric, 'FM999990.00'), to_char((v_g->>'tope')::numeric, 'FM999990.00'), v_g->>'en_lote'),
        p_debounce_kind => 'conta_drive_tope:' || left(x.account_id::text, 8) || ':' || to_char(now() at time zone 'Europe/Madrid', 'YYYYMM'), p_debounce_window => interval '32 days', p_account_id => x.account_id);
    end if;
  end loop;

  for x in select f.account_id, array_agg(f.id) ids, count(*) n, count(distinct f.company_id) c
             from public.conta_drive_fichero f left join public.document_inbox b on b.id = f.inbox_id
            where f.estado = 'error' and f.avisado_at is null and public._conta_drive_agotado(f.intentos_documento, f.intentos, b.read_failure, b.read_failure_cause)
              and not exists (select 1 from public.aviso_callado q where q.kind = 'conta_drive_sin_leer' and q.account_id = f.account_id and q.created_at >= v_hoy)
            group by f.account_id loop
    v_id := public.encolar_alerta(p_kind => 'conta_drive_sin_leer', p_subject => 'Drive: ' || case when x.n = 1 then '1 fichero no se ha podido leer' else x.n || ' ficheros no se han podido leer' end,
      p_message => format('Sumied ha dejado de intentar leer %s de %s. Hay que mirarlos a mano: están en Documentos de su empresa, y desde ahí se pueden leer otra vez o escribir a mano. Los que no se han podido ni bajar siguen solo en Drive.',
        case when x.n = 1 then '1 fichero de Drive' else x.n || ' ficheros de Drive' end, case when x.c = 1 then '1 cliente' else x.c || ' clientes' end),
      p_account_id => x.account_id);
    if v_id is not null then
      update public.conta_drive_fichero set avisado_at = now() where id = any(x.ids);
      v_sin_leer := v_sin_leer + x.n;
    end if;
  end loop;
  return jsonb_build_object('frenados', v_frenados, 'sin_leer', v_sin_leer);
end $$;
revoke all on function public._conta_drive_avisar() from public, anon, authenticated;
grant execute on function public._conta_drive_avisar() to service_role;

-- Que la cuenta funciona con los datos de verdad: se ve en el registro del ensayo. Solo lee, y solo recuentos.
do $$
declare x jsonb; t timestamptz;
begin
  for x in select public._conta_drive_gasto(c.account_id) from public.conta_drive_conexion c where c.activa loop
    raise notice 'DRV3 · gasto del mes: %', x;
  end loop;
  t := clock_timestamp();
  perform public._conta_drive_vistos(k.id) from public.conta_drive_carpeta k where k.activa;
  raise notice 'DRV3 · lo visto en todas las carpetas: % ms; ya agotados: %', round(extract(epoch from clock_timestamp() - t) * 1000),
    (select count(*) from public.conta_drive_carpeta k, lateral public._conta_drive_vistos(k.id) v where k.activa and v.agotado);
end $$;
