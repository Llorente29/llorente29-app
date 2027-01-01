-- supabase/migrations/20261231T1000_fw01mj_lec1_plazos_y_clientes.sql
--
-- LEC1 · Lo que ha salido al medir las cartas pendientes contra sus documentos (31/12):
--   1. El plazo de la carta: la reclamación de deuda de la Seguridad Social (día 5 y día 20 del mes siguiente) se contaba con la regla de Hacienda;
--      «durante el presente mes de…» no se entendía; y el mes para recurrir, que es opcional, se proponía como si fuera obligatorio.
--   2. El buzón da ya la fecha calculada de cada carta por revisar, si es segura (casi nunca se sabe qué día se notificó, solo cuándo llegó el
--      correo) y si, contando desde ese correo, ya habría pasado.
--   3. El cliente se busca también entre los del CRM, y el NIF que la Seguridad Social escribe con un cero delante se entiende.
--      Las recogidas sin cliente guardan el NIF leído, y conta-cyn-correo vuelve a mirar una vez las que ya estaban sin él.
--
-- No pone ningún plazo, no cambia el cliente que ya tenga una carta, no envía nada y no avisa a nadie. Nada en el camino del pedido.
-- cambia: public.conta_cyn_plazo_carta(text,date) · prueba: supabase/staging/sql/20261231_lec1_plazos_y_clientes_prueba.sql
-- cambia: public.conta_cyn_buzon(uuid,boolean) · prueba: supabase/staging/sql/20261231_lec1_plazos_y_clientes_prueba.sql
-- cambia: public._conta_msnotifica_cliente(uuid,text[]) · prueba: supabase/staging/sql/20261231_lec1_plazos_y_clientes_prueba.sql
-- cambia: public._conta_msnotifica_cliente_nombre(uuid,text) · prueba: supabase/staging/sql/20261231_lec1_plazos_y_clientes_prueba.sql
-- cambia: public.conta_cyn_correo_apuntar(uuid,uuid,text,jsonb,jsonb) · prueba: supabase/staging/sql/20261231_lec1_plazos_y_clientes_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261231T1000_fw01mj_lec1_plazos_y_clientes.down.sql

select public._respaldar_funcion('public.conta_cyn_plazo_carta(text, date)', '20261231T1000_fw01mj_lec1_plazos_y_clientes');
select public._respaldar_funcion('public.conta_cyn_buzon(uuid, boolean)', '20261231T1000_fw01mj_lec1_plazos_y_clientes');
select public._respaldar_funcion('public._conta_msnotifica_cliente(uuid, text[])', '20261231T1000_fw01mj_lec1_plazos_y_clientes');
select public._respaldar_funcion('public._conta_msnotifica_cliente_nombre(uuid, text)', '20261231T1000_fw01mj_lec1_plazos_y_clientes');
select public._respaldar_funcion('public.conta_cyn_correo_apuntar(uuid, uuid, text, jsonb, jsonb)', '20261231T1000_fw01mj_lec1_plazos_y_clientes');

-- ── 1 · El plazo ─────────────────────────────────────────────────────────────────────────────────────────────────────

-- El último día de una sola frase, ya sin tildes ni mayúsculas. Nulo si no se entiende seguro.
create or replace function public._conta_cyn_plazo_frase(t text, p_desde date) returns date
language plpgsql stable security invoker set search_path = public as $$
declare
  c constant jsonb := '{"un": 1, "uno": 1, "una": 1, "dos": 2, "tres": 3, "cinco": 5, "diez": 10, "quince": 15, "veinte": 20, "treinta": 30}';
  meses constant text[] := array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  m text[]; v_n integer; v_mes date := date_trunc('month', p_desde)::date; v_primera boolean := extract(day from p_desde) <= 15; v date; v_5 integer; v_20 integer;
begin
  -- Por quincenas: la fecha depende de en qué mitad del mes se notificó.
  if t ~ 'quincena|(entre|del) (el |los )?(dias? )?(1|uno|primero) (y|al) (el )?15' then
    v_5 := nullif(regexp_instr(t, '\m5 del? (mes )?(siguiente|posterior)'), 0); v_20 := nullif(regexp_instr(t, '\m20 del?\M'), 0);
    -- Reclamación de deuda de la Seguridad Social: del 1 al 15, el 5 del mes siguiente; del 16 al último, el 20 del mes siguiente.
    if v_5 < v_20 and t ~ '\m20 del? (mes )?(siguiente|posterior)' then v := (v_mes + interval '1 month')::date + case when v_primera then 4 else 19 end;
    -- Apremio (art. 62.5 LGT): el 20 del mismo mes o el 5 del siguiente. Pago voluntario (62.2): un mes más tarde.
    elsif t ~ '\m20 del? (mismo|dicho|ese|este|propio)' then v := case when v_primera then v_mes + 19 else (v_mes + interval '1 month')::date + 4 end;
    elsif t ~ '\m20 del? (mes )?(posterior|siguiente|inmediato)' then v := case when v_primera then (v_mes + interval '1 month')::date + 19 else (v_mes + interval '2 months')::date + 4 end;
    else return null; end if;
    return (public._conta_crm_habiles(v - 1, 1));
  end if;
  -- «Durante el presente mes de diciembre»: su último día, sin pasarlo al siguiente. El año, el que deje ese mes más cerca del día en que llegó.
  m := regexp_match(t, 'durante el (?:presente |mismo |propio )?mes(?: de(?: [a-z]+)?)? ?[«"(]?(' || array_to_string(meses, '|') || ')\M');
  if m is not null then
    select f into v from (select (make_date(extract(year from p_desde)::int + i, array_position(meses, m[1]), 1) + interval '1 month')::date - 1 f from generate_series(-1, 1) i) x order by abs(f - p_desde) limit 1;
    return v;
  end if;
  -- Días o meses, solo si se cuentan desde que se recibe: «tres meses desde que terminó la fase» daría una fecha falsa.
  m := regexp_match(t, '\m(?:desde|a partir del?|a contar|contad[oa]s?|tras|despues del?)\M([^.;]*)');
  if m is not null then if m[1] !~ 'notific|recep|recib|comunicacion' then return null; end if;
  elsif t ~ '\m(antes de|previ[oa]s?|anterior(es)? a)\M' then return null; end if;
  m := regexp_match(t, '\m(\d{1,2}|un|uno|una|dos|tres|cinco|diez|quince|veinte|treinta)\s*(?:\(\s*[a-z0-9]+\s*\)\s*)?(dias?|mes|meses)\M(?:\s+(habiles|naturales))?');
  if m is null then return null; end if;
  v_n := coalesce((c ->> m[1])::integer, case when m[1] ~ '^\d+$' then m[1]::integer end);
  if v_n is null or v_n = 0 or (m[2] like 'mes%' and v_n > 6) then return null; end if;
  if m[2] like 'mes%' then v := (p_desde + make_interval(months => v_n))::date;
  elsif coalesce(m[3], 'habiles') = 'habiles' then v := public._conta_crm_habiles(p_desde, v_n);
  else v := p_desde + v_n; end if;
  return public._conta_crm_habiles(v - 1, 1);
end $$;

-- Hasta cuándo, con las palabras de la carta: {que: obligacion | recurso, hasta, recurso}. «hasta» es lo que hay que hacer (contestar, pagar);
-- «recurso», hasta cuándo se puede recurrir, que es opcional. Lo que no se entiende seguro no viene.
create or replace function public.conta_cyn_plazo_carta(p_texto text, p_desde date) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  t text := translate(lower(coalesce(p_texto, '')), 'áéíóúü', 'aeiouu'); r constant text := 'recurso|recurrir|reclamacion (previa|econom)|no esta conforme';
  f text; v_hasta date; v_recurso date; v_que text;
begin
  if p_desde is null or btrim(t) = '' then return null; end if;
  foreach f in array regexp_split_to_array(regexp_replace(t, ';\s*(?=(el |un )?(recurso|para recurrir|reclamacion (previa|econom)|si no esta conforme))', '. ', 'g'), '\.\s+') loop
    if btrim(f) = '' then continue; end if;
    if f ~ r then v_recurso := coalesce(v_recurso, public._conta_cyn_plazo_frase(f, p_desde)); v_que := coalesce(v_que, 'recurso');
    else v_hasta := coalesce(v_hasta, public._conta_cyn_plazo_frase(f, p_desde)); v_que := 'obligacion'; end if;
  end loop;
  if v_que is null or (v_que = 'recurso' and v_recurso is null) then return null; end if;
  return jsonb_strip_nulls(jsonb_build_object('que', v_que, 'hasta', v_hasta, 'recurso', v_recurso));
end $$;

-- Lo calculado de una carta por revisar: lo anterior, más si la fecha es segura y si ya habría pasado. Nulo si la carta no dice ningún plazo.
create or replace function public._conta_cyn_calculo(p_propuesta jsonb, p_puesta timestamptz) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_desde date := coalesce((p_propuesta ->> 'abierta')::date, (p_puesta at time zone 'Europe/Madrid')::date); v_fija date := (p_propuesta ->> 'hasta')::date;
  c jsonb := public.conta_cyn_plazo_carta(p_propuesta ->> 'plazo', v_desde); v_hasta date := coalesce(v_fija, (c ->> 'hasta')::date);
begin
  if v_hasta is null and c is null and nullif(btrim(p_propuesta ->> 'plazo'), '') is null then return null; end if;
  return jsonb_strip_nulls(jsonb_build_object('que', case when v_hasta is null then coalesce(c ->> 'que', 'obligacion') else 'obligacion' end, 'hasta', v_hasta, 'recurso', c -> 'recurso', 'desde', v_desde,
    'segura', v_fija is not null or coalesce((p_propuesta ->> 'segura')::boolean, false),
    'pasada', coalesce(v_hasta < (now() at time zone 'Europe/Madrid')::date, false)));
end $$;

create or replace function public.conta_cyn_buzon(p_cuenta uuid, p_todo boolean default false) returns jsonb
language sql stable security invoker set search_path = public as $$
  with n as (
    select x.*, public._conta_cyn_estado_ver(x.estado, x.abrir_hasta, x.origen) ver,
           (x.estado in ('sin_abrir', 'abierta') or p_todo or x.puesta_at >= now() - interval '90 days') sale
      from public.conta_cyn_notificacion x where x.account_id = p_cuenta)
  select jsonb_build_object(
    'anteriores', (select count(*) from n where not sale),
    'filas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', n.id, 'party_id', n.party_id, 'cliente', p.name, 'nif', p.tax_id, 'notificado', n.notificado, 'organismo', n.organismo, 'via', n.via,
        'tipo', n.tipo, 'asunto', n.asunto, 'detalle', n.detalle, 'referencia', n.referencia, 'puesta_at', n.puesta_at, 'abrir_hasta', n.abrir_hasta,
        'estado', n.ver, 'estado_origen', n.estado_origen, 'abierta_at', n.abierta_at,
        'abierta_por', case when n.abierta_por is not null then public._conta_crm_persona_nombre(n.account_id, n.abierta_por) end,
        'plazo_hasta', n.plazo_hasta, 'contestada_at', n.contestada_at, 'responsable_id', n.responsable_id,
        'responsable', case when n.responsable_id is not null then public._conta_crm_persona_nombre(n.account_id, n.responsable_id) end,
        'propuesta', n.propuesta, 'calculo', case when n.ver = 'por_revisar' and n.propuesta is not null then public._conta_cyn_calculo(n.propuesta, n.puesta_at) end,
        'tarea_id', n.tarea_id, 'origen', n.origen, 'creado_at', n.creado_at,
        'documentos', (select count(*) from public.conta_crm_archivo a where a.objeto = 'notificacion' and a.objeto_id = n.id and a.borrado_at is null))
        order by n.puesta_at desc, n.id)
      from n left join public.party p on p.id = n.party_id and p.account_id = p_cuenta where n.sale), '[]'))
$$;

-- ── 2 · El cliente ───────────────────────────────────────────────────────────────────────────────────────────────────

-- La Seguridad Social escribe «0Y1234567X»: el NIF, con un cero delante.
create or replace function public._conta_cyn_nif(p text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(public.conta_nif_normal(p), '^(0|ES)(?=[A-Z0-9]{9}$)', '')
$$;

-- Todos los clientes entre los que se puede elegir a mano: los de la gestoría y los del CRM. Sin los archivados del CRM.
create or replace function public._conta_cyn_clientes(p_cuenta uuid) returns table (party_id uuid, nombre text, nif text, gestoria boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.tax_id, exists (select 1 from public.conta_gestoria_cliente g where g.party_id = p.id and g.account_id = p_cuenta)
    from public.party p
   where p.account_id = p_cuenta
     and (exists (select 1 from public.conta_gestoria_cliente g where g.party_id = p.id and g.account_id = p_cuenta)
          or (p.archived_at is null and exists (select 1 from public.conta_crm_cliente_estado e where e.party_id = p.id and e.account_id = p_cuenta)))
$$;

-- Uno y solo uno. Si entre los de la gestoría hay uno, ese; si no hay ninguno, el único del CRM.
create or replace function public._conta_msnotifica_cliente(p_cuenta uuid, p_nifs text[]) returns uuid
language sql stable security definer set search_path = public as $$
  with x as (
    select c.party_id, c.gestoria from public._conta_cyn_clientes(p_cuenta) c
     where public.conta_nif_normal(c.nif) = any (select public._conta_cyn_nif(n) from unnest(p_nifs) n)
       and not exists (select 1 from public.company e where e.account_id = p_cuenta and public.conta_nif_normal(e.tax_id) = public.conta_nif_normal(c.nif)))
  select case when count(*) filter (where gestoria) = 1 then (min(party_id::text) filter (where gestoria))::uuid when count(*) = 1 then min(party_id::text)::uuid end from x
$$;
create or replace function public._conta_msnotifica_cliente_nombre(p_cuenta uuid, p_nombre text) returns uuid
language sql stable security definer set search_path = public as $$
  with k as materialized (select public._conta_msnotifica_clave_nombre(p_nombre) k), x as (
    select c.party_id, c.gestoria from k, public._conta_cyn_clientes(p_cuenta) c where public._conta_msnotifica_clave_nombre(c.nombre) = k.k)
  select case when count(*) filter (where gestoria) = 1 then (min(party_id::text) filter (where gestoria))::uuid when count(*) = 1 then min(party_id::text)::uuid end from x
$$;

create or replace function public.conta_cyn_correo_apuntar(p_cuenta uuid, p_buzon uuid, p_huella text, p_dato jsonb, p_archivos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_party uuid; v_por text := 'NIF'; v_ref text := 'correo:' || p_huella; v_via text; v_tipo text := coalesce(p_dato ->> 'tipo', 'otra');
  v_correo timestamptz := least(coalesce((p_dato ->> 'correo_at')::timestamptz, now()), now()); v_puesta timestamptz;
  v_org text := coalesce(left(nullif(btrim(p_dato ->> 'organismo'), ''), 200), 'Organismo sin decir');
  v_num text := left(nullif(btrim(p_dato ->> 'referencia'), ''), 120); v_notificada date := (p_dato ->> 'notificada')::date;
begin
  if auth.uid() is not null then raise exception 'Solo el servidor apunta lo que recoge del correo.' using errcode = '42501'; end if;
  if not exists (select 1 from public.conta_cyn_correo where buzon_id = p_buzon and account_id = p_cuenta) then
    raise exception 'Ese buzón no es de esta cuenta.' using errcode = '42501';
  end if;
  if exists (select 1 from jsonb_array_elements(p_archivos) a where coalesce(a ->> 'ruta', '') not like p_cuenta::text || '/%') then
    raise exception 'La ruta de un documento no es de esta cuenta.' using errcode = '42501';
  end if;

  if nullif(btrim(p_dato ->> 'nif'), '') is not null then v_party := public._conta_msnotifica_cliente(p_cuenta, array[p_dato ->> 'nif']); end if;
  if v_party is null and nullif(btrim(p_dato ->> 'nombre'), '') is not null then
    v_party := public._conta_msnotifica_cliente_nombre(p_cuenta, p_dato ->> 'nombre'); v_por := 'nombre';
  end if;
  -- La que alguien ha mandado a contacto@ (no la que reenvió el despacho) solo entra si es de un cliente reconocido.
  if v_party is null and coalesce((p_dato ->> 'recibido')::boolean, false) then return jsonb_build_object('resultado', 'no_es'); end if;
  -- El mismo documento, o el mismo acto en otro PDF (misma referencia, tipo, cliente y día).
  select n.id into v_id from public.conta_cyn_notificacion n
   where n.account_id = p_cuenta and n.origen = 'correo'
     and (n.origen_ref = v_ref or (v_party is not null and v_num is not null and v_notificada is not null and n.party_id = v_party and n.referencia = v_num and n.tipo = v_tipo
                                   and (n.propuesta ->> 'abierta')::date = v_notificada))
   order by n.creado_at limit 1;
  if v_id is not null then return jsonb_build_object('resultado', 'repetida', 'notificacion_id', v_id); end if;

  v_via := case when v_org ~* '(seguridad social|tgss|inss)' then 'seg_social' else 'otra' end;
  v_puesta := least(coalesce((coalesce((p_dato ->> 'puesta')::date, v_notificada) + time '09:00') at time zone 'Europe/Madrid', v_correo), v_correo);
  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, via, tipo, asunto, detalle, referencia, puesta_at, abrir_hasta, responsable_id, origen, origen_ref, notificado, propuesta)
  values (p_cuenta, v_party, v_org, v_via, v_tipo, coalesce(left(nullif(btrim(p_dato ->> 'asunto'), ''), 300), 'Notificación sin asunto'),
          left(replace(concat_ws(E'\n\n',
            'Recogida del correo de contacto@ del ' || to_char(v_correo at time zone 'Europe/Madrid', 'DD/MM/YYYY') || coalesce(', «' || left(nullif(btrim(p_dato ->> 'correo_asunto'), ''), 200) || '»', '') || '.',
            case when coalesce((p_dato ->> 'leido')::boolean, true) then null else 'Sumied no ha podido leer el documento: los datos salen del asunto del correo.' end,
            case when v_party is null then 'Sumied no ha podido saber de qué cliente es: míralo en el documento.'
                 else 'Cliente encontrado por su ' || v_por || ': compruébalo con el documento.' end,
            'Plazo que dice el documento: ' || nullif(btrim(p_dato ->> 'plazo'), ''),
            nullif(btrim(p_dato ->> 'resumen'), '')), '-----BEGIN', ''), 1000),
          v_num, v_puesta, v_puesta + interval '10 days', public._conta_cyn_responsable(p_cuenta, v_party, v_via), 'correo', v_ref,
          left(nullif(btrim(p_dato ->> 'nombre'), ''), 200),
          nullif(jsonb_strip_nulls(jsonb_build_object('abierta', v_notificada, 'hasta', (p_dato ->> 'hasta')::date, 'plazo', left(nullif(btrim(p_dato ->> 'plazo'), ''), 300),
            -- LEC1 · «segura»: el propio documento dice qué día se notificó. El NIF, solo mientras no se sepa de quién es.
            'segura', case when (p_dato ->> 'segura')::boolean then true end, 'nif', case when v_party is null then public._conta_cyn_nif(p_dato ->> 'nif') end)), '{}'::jsonb))
  returning id into v_id;
  perform public._conta_msnotifica_colgar(p_cuenta, v_id, p_archivos);
  return jsonb_build_object('resultado', 'traida', 'notificacion_id', v_id, 'con_cliente', v_party is not null);
end $$;

-- Las recogidas del correo que siguen sin cliente y sin haberse vuelto a mirar: {id, ruta} de su primer PDF. Una vez cada una.
create or replace function public.conta_cyn_correo_sin_cliente(p_cuenta uuid, p_tope integer default 8) returns table (id uuid, ruta text, asunto text, correo_at timestamptz)
language sql stable security definer set search_path = public as $$
  select n.id, a.ruta, n.asunto, n.creado_at
    from public.conta_cyn_notificacion n
    join lateral (select y.ruta from public.conta_crm_archivo y where y.objeto = 'notificacion' and y.objeto_id = n.id and y.borrado_at is null and y.ruta like p_cuenta::text || '/correo/%' order by y.ruta limit 1) a on true
   where n.account_id = p_cuenta and n.origen = 'correo' and n.estado = 'sin_abrir' and n.party_id is null and not coalesce(n.propuesta ? 'repasada', false)
   order by n.puesta_at desc, n.id limit least(greatest(p_tope, 0), 50)
$$;

-- Apunta lo que se ha vuelto a leer. Solo pone el cliente si sigue sin él: lo que haya dicho una persona no se toca. Dice si lo ha encontrado.
create or replace function public.conta_cyn_correo_poner_cliente(p_notificacion uuid, p_nif text, p_nombre text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n public.conta_cyn_notificacion; v_party uuid; v_por text := 'NIF';
begin
  if auth.uid() is not null then raise exception 'Solo el servidor repasa lo que recoge del correo.' using errcode = '42501'; end if;
  select * into n from public.conta_cyn_notificacion where id = p_notificacion and origen = 'correo' and estado = 'sin_abrir' and party_id is null for update;
  if n.id is null then return false; end if;
  if nullif(btrim(p_nif), '') is not null then v_party := public._conta_msnotifica_cliente(n.account_id, array[p_nif]); end if;
  if v_party is null and coalesce(nullif(btrim(p_nombre), ''), n.notificado) is not null then
    v_party := public._conta_msnotifica_cliente_nombre(n.account_id, coalesce(nullif(btrim(p_nombre), ''), n.notificado)); v_por := 'nombre';
  end if;
  update public.conta_cyn_notificacion
     set party_id = v_party, responsable_id = coalesce(responsable_id, case when v_party is not null then public._conta_cyn_responsable(n.account_id, v_party, n.via) end),
         propuesta = jsonb_strip_nulls(coalesce(propuesta, '{}') || jsonb_build_object('repasada', true, 'nif', case when v_party is null then coalesce(public._conta_cyn_nif(p_nif), propuesta ->> 'nif') end)),
         detalle = case when v_party is null then detalle
                        else replace(detalle, 'Sumied no ha podido saber de qué cliente es: míralo en el documento.', 'Cliente encontrado por su ' || v_por || ': compruébalo con el documento.') end
   where id = n.id;
  return v_party is not null;
end $$;

revoke all on function public._conta_cyn_plazo_frase(text, date), public._conta_cyn_calculo(jsonb, timestamptz), public._conta_cyn_nif(text), public._conta_cyn_clientes(uuid),
  public.conta_cyn_correo_sin_cliente(uuid, integer), public.conta_cyn_correo_poner_cliente(uuid, text, text) from public, anon, authenticated;
grant execute on function public._conta_cyn_plazo_frase(text, date), public._conta_cyn_calculo(jsonb, timestamptz) to authenticated, service_role;
grant execute on function public.conta_cyn_correo_sin_cliente(uuid, integer), public.conta_cyn_correo_poner_cliente(uuid, text, text) to service_role;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
