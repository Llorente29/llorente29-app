-- supabase/migrations/20261224T1000_fpf90x_emb8_formularios_y_repetir.sql
--
-- cambia: public._conta_crm_regla_antes() · prueba: supabase/staging/sql/20261224_emb8_formularios_y_repetir_prueba.sql
-- cambia: public._conta_crm_hacer(public.conta_crm_ejecucion,public.conta_crm_regla,jsonb) · prueba: supabase/staging/sql/20261224_emb8_formularios_y_repetir_prueba.sql
-- cambia: public._conta_crm_ejecutar(uuid) · prueba: supabase/staging/sql/20261224_emb8_formularios_y_repetir_prueba.sql
--
-- EMB8 · FORMULARIOS QUE CREAN O MUEVEN LA FICHA, Y CORREOS QUE SE REPITEN HASTA QUE CONTESTE (Julio, 23/12: «organiza tú»; es lo que su
-- Bitrix24 hace en Prospectos y en Declaraciones informativas).
--   · AÑADE conta_crm_formulario (qué pregunta y a qué paso lleva), _enlace (el de una ficha) y _envio (lo que han contestado).
--   · Un formulario tiene un enlace para cualquiera y otro por ficha. Por el de una ficha, lo que contesta va a esa ficha. Por el de cualquiera,
--     va a la ficha abierta de ese embudo con su teléfono o su correo, y si no hay, se crea. Ahí NUNCA se pisa un dato que ya estaba, y la página
--     no enseña nada de la ficha: quien lo rellena puede ser cualquiera.
--   · Al contestar: historial, aviso a quien la lleva y al paso elegido, solo hacia delante. Tope por hora, por formulario y por conexión.
--   · EL MOTOR: «mandar mensaje» admite asunto y «{formulario}», y una automatización puede decir «hasta que conteste»: se para sola en cuanto el
--     cliente escribe, contesta al presupuesto, paga, firma o rellena un formulario. Y dos arreglos suyos: desde el reloj no podía mandar (el envío
--     pide sesión), y su tope por hora no contaba.
-- Una automatización de hoy hace lo mismo que hoy. Los mensajes automáticos siguen con su interruptor, APAGADO de serie: aplicar esto no manda nada.
-- No cambia ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T1000_fpf90x_emb8_formularios_y_repetir.down.sql

-- ── 0 · Copia de lo que se cambia, para la vuelta atrás ──
select public._respaldar_funcion('public._conta_crm_regla_antes()', '20261224T1000_fpf90x_emb8_formularios_y_repetir');
select public._respaldar_funcion('public._conta_crm_hacer(public.conta_crm_ejecucion,public.conta_crm_regla,jsonb)', '20261224T1000_fpf90x_emb8_formularios_y_repetir');
select public._respaldar_funcion('public._conta_crm_ejecutar(uuid)', '20261224T1000_fpf90x_emb8_formularios_y_repetir');

-- ── 1 · Las tablas ──
create table if not exists public.conta_crm_formulario (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  embudo_id uuid not null references public.conta_crm_embudo(id) on delete cascade,
  -- El paso al que va la ficha al contestar.
  paso_id uuid not null references public.conta_crm_paso(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 80),
  titulo text not null check (length(btrim(titulo)) between 1 and 120),
  texto text check (length(texto) <= 1000),
  gracias text check (length(gracias) <= 500),
  -- [{"campo": "titulo" | "telefono" | "correo" | "nif" | "mensaje" | "datos.<clave>", "etiqueta", "obligatorio"}]
  campos jsonb not null check (jsonb_typeof(campos) = 'array'),
  -- A quien le toca una ficha nueva; sin nadie, queda sin responsable.
  responsable_id uuid,
  token text not null unique default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[0-9a-f]{32}$'),
  activo boolean not null default true,
  creado_por uuid,
  creado_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now(),
  archivado_at timestamptz
);
create index if not exists conta_crm_formulario_cuenta on public.conta_crm_formulario (account_id) where archivado_at is null;
comment on table public.conta_crm_formulario is 'EMB8 · Los formularios que rellena un cliente desde un enlace: qué preguntan y a qué paso llevan su ficha.';

create table if not exists public.conta_crm_formulario_enlace (
  formulario_id uuid not null references public.conta_crm_formulario(id) on delete cascade,
  registro_id uuid not null references public.conta_crm_registro(id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text, '-', '') check (token ~ '^[0-9a-f]{32}$'),
  creado_at timestamptz not null default now(),
  primary key (formulario_id, registro_id)
);
comment on table public.conta_crm_formulario_enlace is 'EMB8 · El enlace de un formulario para una ficha concreta: lo que conteste va a ella.';

create table if not exists public.conta_crm_formulario_envio (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  formulario_id uuid not null references public.conta_crm_formulario(id) on delete cascade,
  registro_id uuid references public.conta_crm_registro(id) on delete set null,
  respuestas jsonb not null,
  acepto_at timestamptz not null default now(),
  ip text,
  navegador text,
  at timestamptz not null default now()
);
create index if not exists conta_crm_formulario_envio_hora on public.conta_crm_formulario_envio (formulario_id, at desc);
create index if not exists conta_crm_formulario_envio_registro on public.conta_crm_formulario_envio (registro_id);
comment on table public.conta_crm_formulario_envio is 'EMB8 · Cada vez que alguien contesta un formulario: qué dijo, cuándo, desde dónde y a qué ficha fue.';

-- Nadie las lee directamente (llevan enlaces y lo que ha escrito el cliente): solo por sus funciones.
alter table public.conta_crm_formulario enable row level security;
alter table public.conta_crm_formulario_enlace enable row level security;
alter table public.conta_crm_formulario_envio enable row level security;
revoke all on public.conta_crm_formulario, public.conta_crm_formulario_enlace, public.conta_crm_formulario_envio from public, anon, authenticated;
grant all on public.conta_crm_formulario, public.conta_crm_formulario_enlace, public.conta_crm_formulario_envio to service_role;

-- ── 2 · Para el despacho ──
create or replace function public.conta_crm_formularios(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es la tuya.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'nombre', f.nombre, 'titulo', f.titulo, 'texto', f.texto, 'gracias', f.gracias, 'campos', f.campos, 'empresa_id', f.company_id,
           'embudo_id', f.embudo_id, 'paso_id', f.paso_id, 'responsable_id', f.responsable_id, 'token', f.token, 'activo', f.activo,
           'envios', (select count(*) from public.conta_crm_formulario_envio e where e.formulario_id = f.id),
           'ultimo_at', (select max(e.at) from public.conta_crm_formulario_envio e where e.formulario_id = f.id)) order by f.creado_at)
      from public.conta_crm_formulario f where f.account_id = p_cuenta and f.archivado_at is null), '[]'::jsonb);
end $$;
revoke all on function public.conta_crm_formularios(uuid) from public, anon;
grant execute on function public.conta_crm_formularios(uuid) to authenticated;

-- Crear, cambiar, apagar ({"activo": false}) o quitar ({"id", "quitar": true}). Solo un administrador del CRM, como los embudos.
create or replace function public.conta_crm_formulario_guardar(p_cuenta uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p ->> 'id')::uuid; v_objeto uuid; c jsonb; v_campos jsonb := '[]'; v_k text; v_vistos text[] := '{}';
begin
  if not public._conta_crm_es_admin(p_cuenta) then raise exception 'Solo un administrador del CRM cambia los formularios.' using errcode = '42501'; end if;
  if v_id is not null then
    perform 1 from public.conta_crm_formulario f where f.id = v_id and f.account_id = p_cuenta and f.archivado_at is null for update;
    if not found then raise exception 'Ese formulario ya no está.' using errcode = 'P0002'; end if;
  end if;
  if (p ->> 'quitar')::boolean then
    if exists (select 1 from public.conta_crm_regla g where g.account_id = p_cuenta and g.archivado_at is null and g.activa and g.acciones @> jsonb_build_array(jsonb_build_object('formulario_id', v_id))) then
      raise exception 'Una automatización encendida manda este formulario. Quítalo antes de ella.' using errcode = '22023';
    end if;
    update public.conta_crm_formulario set archivado_at = now(), activo = false where id = v_id;
    return v_id;
  end if;
  if length(btrim(coalesce(p ->> 'nombre', ''))) not between 1 and 80 then raise exception 'Ponle un nombre al formulario, de hasta 80 letras.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p ->> 'titulo', ''))) not between 1 and 120 then raise exception 'Escribe el título que verá el cliente, de hasta 120 letras.' using errcode = '22023'; end if;
  if not exists (select 1 from public.company co where co.id = (p ->> 'empresa_id')::uuid and co.account_id = p_cuenta) then raise exception 'Elige qué empresa lo pide.' using errcode = '22023'; end if;
  select e.objeto_id into v_objeto from public.conta_crm_embudo e join public.conta_crm_paso s on s.embudo_id = e.id
   where e.id = (p ->> 'embudo_id')::uuid and e.account_id = p_cuenta and e.archivado_at is null and s.id = (p ->> 'paso_id')::uuid and s.archivado_at is null and s.cierre is distinct from 'perdido';
  if v_objeto is null then raise exception 'Elige a qué paso va la ficha al contestar.' using errcode = '22023'; end if;
  if p ->> 'responsable_id' is not null and not exists (select 1 from public.user_profiles u where u.user_id = (p ->> 'responsable_id')::uuid and u.account_id = p_cuenta) then
    raise exception 'Quien lo lleva tiene que ser de esta cuenta.' using errcode = '22023';
  end if;
  if jsonb_typeof(p -> 'campos') is distinct from 'array' or jsonb_array_length(p -> 'campos') > 40 then raise exception 'Un formulario tiene hasta 40 preguntas.' using errcode = '22023'; end if;
  for c in select x from jsonb_array_elements(p -> 'campos') x loop
    v_k := c ->> 'campo';
    if v_k = any (v_vistos) then raise exception 'Hay una pregunta repetida: %.', coalesce(c ->> 'etiqueta', v_k) using errcode = '22023'; end if;
    if length(btrim(coalesce(c ->> 'etiqueta', ''))) not between 1 and 200 then raise exception 'A una pregunta le falta el texto.' using errcode = '22023'; end if;
    if v_k is null or not (v_k in ('titulo', 'telefono', 'correo', 'nif', 'mensaje') or exists (
         select 1 from public.conta_crm_atributo t where t.objeto_id = v_objeto and t.archivado_at is null and 'datos.' || t.clave = v_k
            and t.tipo in ('texto', 'texto_largo', 'numero', 'importe', 'fecha', 'si_no', 'lista', 'lista_multiple', 'telefono', 'correo'))) then
      raise exception 'La pregunta «%» es de un dato que ya no está en la ficha.', c ->> 'etiqueta' using errcode = '22023';
    end if;
    v_vistos := v_vistos || v_k;
    v_campos := v_campos || jsonb_build_array(jsonb_build_object('campo', v_k, 'etiqueta', btrim(c ->> 'etiqueta'), 'obligatorio', v_k = 'titulo' or coalesce((c ->> 'obligatorio')::boolean, false)));
  end loop;
  if not 'titulo' = any (v_vistos) or not v_vistos && array['telefono', 'correo'] then
    raise exception 'El formulario tiene que pedir el nombre, y el correo o el teléfono: sin eso no se sabe de quién es.' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.conta_crm_formulario (account_id, company_id, embudo_id, paso_id, nombre, titulo, texto, gracias, campos, responsable_id, activo, creado_por)
    values (p_cuenta, (p ->> 'empresa_id')::uuid, (p ->> 'embudo_id')::uuid, (p ->> 'paso_id')::uuid, btrim(p ->> 'nombre'), btrim(p ->> 'titulo'), nullif(btrim(p ->> 'texto'), ''), nullif(btrim(p ->> 'gracias'), ''),
            v_campos, (p ->> 'responsable_id')::uuid, coalesce((p ->> 'activo')::boolean, true), auth.uid()) returning id into v_id;
  else
    update public.conta_crm_formulario set company_id = (p ->> 'empresa_id')::uuid, embudo_id = (p ->> 'embudo_id')::uuid, paso_id = (p ->> 'paso_id')::uuid, nombre = btrim(p ->> 'nombre'), titulo = btrim(p ->> 'titulo'),
           texto = nullif(btrim(p ->> 'texto'), ''), gracias = nullif(btrim(p ->> 'gracias'), ''), campos = v_campos, responsable_id = (p ->> 'responsable_id')::uuid, activo = coalesce((p ->> 'activo')::boolean, activo),
           actualizado_at = now() where id = v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.conta_crm_formulario_guardar(uuid, jsonb) from public, anon;
grant execute on function public.conta_crm_formulario_guardar(uuid, jsonb) to authenticated;

-- El enlace de un formulario para una ficha: siempre el mismo.
create or replace function public._emb8_enlace(p_formulario uuid, p_registro uuid) returns text
language plpgsql security definer set search_path = public as $$
declare f public.conta_crm_formulario; v_token text;
begin
  select x.* into f from public.conta_crm_formulario x join public.conta_crm_registro g on g.id = p_registro and g.account_id = x.account_id where x.id = p_formulario and x.archivado_at is null;
  if f.id is null then raise exception 'Ese formulario ya no está.' using errcode = 'P0002'; end if;
  if not f.activo then raise exception 'El formulario «%» está apagado.', f.nombre using errcode = '22023'; end if;
  insert into public.conta_crm_formulario_enlace (formulario_id, registro_id) values (f.id, p_registro) on conflict (formulario_id, registro_id) do nothing;
  select e.token into v_token from public.conta_crm_formulario_enlace e where e.formulario_id = f.id and e.registro_id = p_registro;
  return '/formulario.html?t=' || f.token || '&f=' || v_token;
end $$;
revoke all on function public._emb8_enlace(uuid, uuid) from public, anon, authenticated;

create or replace function public.conta_crm_formulario_para(p_formulario uuid, p_registro uuid) returns text
language plpgsql security definer set search_path = public as $$
declare g public.conta_crm_registro;
begin
  select * into g from public.conta_crm_registro where id = p_registro;
  if g.id is null or not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, true) then raise exception 'Esa ficha no está, o no puedes escribirle.' using errcode = '42501'; end if;
  return public._emb8_enlace(p_formulario, p_registro);
end $$;
revoke all on function public.conta_crm_formulario_para(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_formulario_para(uuid, uuid) to authenticated;

-- ── 3 · La página pública ──
create or replace function public.conta_crm_formulario_ver(p_token text, p_ficha text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare f public.conta_crm_formulario; co public.company;
begin
  select * into f from public.conta_crm_formulario where token = p_token and archivado_at is null;
  if f.id is null or (p_ficha is not null and not exists (select 1 from public.conta_crm_formulario_enlace e where e.token = p_ficha and e.formulario_id = f.id)) then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into co from public.company where id = f.company_id;
  return jsonb_build_object('estado', case when f.activo then 'abierto' else 'cerrado' end, 'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color)
    || case when not f.activo then '{}'::jsonb else jsonb_build_object('titulo', f.titulo, 'texto', f.texto, 'campos', (
         select coalesce(jsonb_agg(jsonb_build_object('campo', x.c ->> 'campo', 'etiqueta', x.c ->> 'etiqueta', 'obligatorio', (x.c ->> 'obligatorio')::boolean,
                  'tipo', case x.c ->> 'campo' when 'titulo' then 'texto' when 'nif' then 'texto' when 'mensaje' then 'texto_largo' when 'telefono' then 'telefono' when 'correo' then 'correo' else t.tipo end,
                  -- De una lista, solo el nombre de cada opción: su precio es del despacho.
                  'opciones', case when t.tipo in ('lista', 'lista_multiple') then (select jsonb_agg(jsonb_build_object('clave', o ->> 'clave', 'nombre', o ->> 'nombre')) from jsonb_array_elements(t.opciones -> 'opciones') o where o ->> 'fuera' is distinct from 'true') end) order by x.n), '[]')
           from jsonb_array_elements(f.campos) with ordinality x(c, n)
           join public.conta_crm_embudo e on e.id = f.embudo_id
           left join public.conta_crm_atributo t on t.objeto_id = e.objeto_id and t.archivado_at is null and 'datos.' || t.clave = x.c ->> 'campo'
          where x.c ->> 'campo' not like 'datos.%' or t.id is not null)) end;
end $$;
revoke all on function public.conta_crm_formulario_ver(text, text) from public;
grant execute on function public.conta_crm_formulario_ver(text, text) to anon, authenticated, service_role;

-- p_datos: {"<campo>": valor}. p_trampa: una casilla que una persona no ve; si viene escrita, es un robot y no se guarda nada.
create or replace function public.conta_crm_formulario_enviar(p_token text, p_datos jsonb, p_acepto boolean, p_ficha text default null, p_trampa text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f public.conta_crm_formulario; g public.conta_crm_registro; e public.conta_crm_embudo; t public.conta_crm_atributo; c jsonb; x jsonb; k text; s text; v_h json; v_ip text; v_quien uuid; v_antes text := current_setting('conta_crm.origen', true);
  v_datos jsonb := '{}'; v_resp jsonb := '[]'; v_tel text; v_correo text; v_nif text; v_titulo text; v_dice text; v_tipo text; v_hay text[]; v_es_nueva boolean := false; v_directo boolean := false; v_envio uuid; v_paso public.conta_crm_paso;
begin
  select * into f from public.conta_crm_formulario where token = p_token and archivado_at is null;
  if f.id is null then raise exception 'Este formulario no existe. Ábrelo otra vez desde el mensaje.' using errcode = 'P0002'; end if;
  if not f.activo then raise exception 'Este formulario ya no está abierto.' using errcode = '22023'; end if;
  if coalesce(p_trampa, '') <> '' then return jsonb_build_object('gracias', f.gracias); end if;
  if p_acepto is not true then raise exception 'Marca que aceptas que tratemos tus datos para atenderte.' using errcode = '22023'; end if;
  if jsonb_typeof(p_datos) is distinct from 'object' or length(p_datos::text) > 40000 then raise exception 'Lo que has escrito es demasiado largo.' using errcode = '22023'; end if;
  begin v_h := nullif(current_setting('request.headers', true), '')::json; exception when others then v_h := null; end;
  v_ip := nullif(left(btrim(split_part(coalesce(v_h->>'x-forwarded-for', v_h->>'x-real-ip', ''), ',', 1)), 64), '');
  if (select count(*) from public.conta_crm_formulario_envio n where n.formulario_id = f.id and n.at > now() - interval '1 hour') >= 120
     or (v_ip is not null and (select count(*) from public.conta_crm_formulario_envio n where n.formulario_id = f.id and n.ip = v_ip and n.at > now() - interval '1 hour') >= 10) then
    raise exception 'Ahora mismo no podemos recibir más. Prueba dentro de una hora.' using errcode = '53400';
  end if;
  select * into e from public.conta_crm_embudo where id = f.embudo_id;

  -- Lo que ha contestado, pregunta a pregunta: solo lo que el formulario pregunta.
  for c in select y from jsonb_array_elements(f.campos) y loop
    k := c ->> 'campo'; x := p_datos -> k; t := null;
    if k like 'datos.%' then
      select * into t from public.conta_crm_atributo a where a.objeto_id = e.objeto_id and a.archivado_at is null and 'datos.' || a.clave = k;
      if t.id is null then continue; end if;
    end if;
    v_tipo := coalesce(t.tipo, k);
    if x is null or x = 'null' or x = '""' or x = '[]' or btrim(x #>> '{}') = '' then
      if (c ->> 'obligatorio')::boolean then raise exception 'Falta contestar: %.', c ->> 'etiqueta' using errcode = '22023'; end if;
      continue;
    end if;
    if jsonb_typeof(x) = 'object' or (jsonb_typeof(x) = 'array') is distinct from (v_tipo = 'lista_multiple') then raise exception 'Revisa esto: %.', c ->> 'etiqueta' using errcode = '22023'; end if;
    s := left(btrim(x #>> '{}'), 4000); v_dice := s;
    if v_tipo = 'telefono' then
      s := public._conta_crm_tel(s);
      if s is null or s !~ '^\+[0-9]{8,15}$' then raise exception 'Revisa el teléfono: %.', c ->> 'etiqueta' using errcode = '22023'; end if;
      v_dice := s;
    elsif v_tipo = 'correo' then
      s := public._conta_crm_correo(s);
      if s !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' or length(s) > 200 then raise exception 'Revisa el correo: %.', c ->> 'etiqueta' using errcode = '22023'; end if;
      v_dice := s;
    elsif v_tipo = 'nif' then
      s := upper(regexp_replace(s, '[^0-9A-Za-z]', '', 'g'));
      if s !~ '^[A-Z0-9]{5,20}$' or s !~ '[0-9]' then raise exception 'Revisa esto: %.', c ->> 'etiqueta' using errcode = '22023'; end if;
      v_dice := s;
    elsif v_tipo in ('numero', 'importe') then
      if s !~ '^-?[0-9]{1,12}(\.[0-9]{1,4})?$' then raise exception 'Tiene que ser un número: %.', c ->> 'etiqueta' using errcode = '22023'; end if;
      x := to_jsonb(s::numeric); v_dice := replace(s, '.', ',') || case when v_tipo = 'importe' then ' €' else '' end;
    elsif v_tipo = 'fecha' then
      begin v_dice := to_char(s::date, 'DD/MM/YYYY'); exception when others then s := null; end;
      if s is null or s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Revisa la fecha: %.', c ->> 'etiqueta' using errcode = '22023'; end if;
    elsif v_tipo = 'si_no' then
      if s not in ('true', 'false') then raise exception 'Contesta sí o no: %.', c ->> 'etiqueta' using errcode = '22023'; end if;
      x := to_jsonb(s::boolean); v_dice := case when s::boolean then 'Sí' else 'No' end;
    elsif v_tipo in ('lista', 'lista_multiple') then
      select array_agg(o ->> 'nombre' order by i.n), count(*) filter (where o is null) into v_hay, s
        from jsonb_array_elements_text(case when v_tipo = 'lista' then jsonb_build_array(x) else x end) with ordinality i(v, n)
        left join jsonb_array_elements(coalesce(t.opciones -> 'opciones', '[]')) o on o ->> 'clave' = i.v and o ->> 'fuera' is distinct from 'true';
      if s::int > 0 then raise exception 'Elige una de las opciones: %.', c ->> 'etiqueta' using errcode = '22023'; end if;
      v_dice := array_to_string(v_hay, ', ');
    end if;
    if v_tipo not in ('numero', 'importe', 'si_no', 'lista_multiple') then x := to_jsonb(s); end if;
    if v_tipo = 'lista' then x := p_datos -> k; end if;
    case k when 'titulo' then v_titulo := left(regexp_replace(v_dice, '\s+', ' ', 'g'), 200); when 'telefono' then v_tel := s; when 'correo' then v_correo := s; when 'nif' then v_nif := s; when 'mensaje' then null;
      else v_datos := v_datos || jsonb_build_object(substr(k, 7), x); end case;
    v_resp := v_resp || jsonb_build_array(jsonb_build_object('pregunta', c ->> 'etiqueta', 'dice', case when t.sensible then 'Está en sus datos' else v_dice end));
  end loop;
  if length(v_titulo) < 2 then raise exception 'Escribe tu nombre.' using errcode = '22023'; end if;

  -- De quién es: el de su enlace; si no, la ficha abierta de este embudo con su teléfono o su correo; si no, una nueva.
  perform pg_advisory_xact_lock(hashtextextended('emb8:' || f.id || coalesce(v_tel, v_correo, ''), 0));
  if p_ficha is not null then
    select r.* into g from public.conta_crm_formulario_enlace n join public.conta_crm_registro r on r.id = n.registro_id where n.token = p_ficha and n.formulario_id = f.id and r.archivado_at is null for update of r;
    if g.id is null then raise exception 'Este enlace ya no vale. Pide otro a quien te lo mandó.' using errcode = '22023'; end if;
    v_directo := true;
  else
    if v_tel is null and v_correo is null then raise exception 'Escribe tu correo o tu teléfono, para poder contestarte.' using errcode = '22023'; end if;
    select r.* into g from public.conta_crm_registro r join public.conta_crm_paso p on p.id = r.paso_id
     where r.account_id = f.account_id and r.embudo_id = f.embudo_id and r.archivado_at is null and p.cierre is null and (r.telefono = v_tel or r.correo = v_correo)
     order by r.ultima_actividad_at desc limit 1 for update of r;
  end if;
  perform set_config('conta_crm.origen', 'automatizacion', true);
  if g.id is null then
    insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, telefono, correo, nif, origen, responsable_id, datos)
    values (f.account_id, e.objeto_id, f.embudo_id, f.paso_id, v_titulo, v_tel, v_correo, v_nif, 'formulario', f.responsable_id, v_datos) returning * into g;
    v_es_nueva := true;
  else
    -- Por su enlace, sus datos mandan. Por el de cualquiera solo se rellena lo vacío: lo que ya estaba no lo cambia quien pase.
    update public.conta_crm_registro set telefono = coalesce(telefono, v_tel), correo = coalesce(correo, v_correo), nif = coalesce(nif, v_nif),
           datos = case when v_directo then datos || v_datos else v_datos || jsonb_strip_nulls(datos) end where id = g.id;
  end if;
  insert into public.conta_crm_formulario_envio (account_id, formulario_id, registro_id, respuestas, ip, navegador)
  values (f.account_id, f.id, g.id, v_resp, v_ip, left(v_h->>'user-agent', 300)) returning id into v_envio;
  insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen)
  values (f.account_id, g.id, 'sistema', jsonb_build_object('formulario', f.id, 'envio', v_envio, 'texto', format('%s ha rellenado «%s».', v_titulo, f.nombre), 'respuestas', v_resp), 'formulario');
  v_quien := coalesce(g.responsable_id, f.responsable_id, f.creado_por);
  if v_quien is not null then
    perform public._conta_crm_avisar(f.account_id, v_quien, format('%s: ha rellenado «%s»%s', g.titulo, f.nombre, case when v_es_nueva then '. Es una ficha nueva.' else '.' end), 'registro', g.id, g.id);
  end if;
  -- Al paso elegido, solo hacia delante. Lo contestado ya está guardado: un dato que falte no lo para.
  if not v_es_nueva and exists (select 1 from public.conta_crm_paso d join public.conta_crm_paso h on h.embudo_id = d.embudo_id and h.id = g.paso_id
      where d.id = f.paso_id and d.archivado_at is null and h.cierre is null and (d.cierre = 'ganado' or d.orden > h.orden)) then
    begin perform public.conta_crm_mover(g.id, f.paso_id);
    exception when others then
      insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen) values (f.account_id, g.id, 'sistema', jsonb_build_object('texto', 'Ha rellenado el formulario, pero no se ha podido pasar de paso: ' || sqlerrm), 'formulario');
    end;
  end if;
  perform set_config('conta_crm.origen', coalesce(v_antes, ''), true);
  return jsonb_build_object('gracias', f.gracias);
end $$;
revoke all on function public.conta_crm_formulario_enviar(text, jsonb, boolean, text, text) from public;
-- La llama la página pública. Quien la llama solo puede dejar datos: no devuelve nada de ninguna ficha.
grant execute on function public.conta_crm_formulario_enviar(text, jsonb, boolean, text, text) to anon, authenticated, service_role;

-- ── 4 · El motor: correos que se repiten hasta que conteste ──
create or replace function public._conta_crm_regla_antes() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  a jsonb;
  c jsonb;
  d jsonb := new.disparador;
begin
  if not exists (select 1 from public.conta_crm_objeto o where o.id = new.objeto_id and o.account_id = new.account_id) then
    raise exception 'CRM: ese tipo de ficha no es de esta cuenta.' using errcode = '23503';
  end if;
  if d ->> 'tipo' = 'entra_paso' and not exists (
       select 1 from public.conta_crm_paso p join public.conta_crm_embudo e on e.id = p.embudo_id
        where p.id::text = d ->> 'paso_id' and e.objeto_id = new.objeto_id) then
    raise exception 'CRM: «entra en el paso» necesita un paso de este tipo de ficha.' using errcode = '22023';
  end if;
  if d ->> 'tipo' = 'cambia_campo' and coalesce(d ->> 'campo', '') = '' then
    raise exception 'CRM: «cambia un campo» necesita el campo.' using errcode = '22023';
  end if;
  if d ->> 'tipo' = 'dias_sin_actividad' and coalesce((d ->> 'dias')::int, 0) not between 1 and 365 then
    raise exception 'CRM: «días sin actividad» va de 1 a 365.' using errcode = '22023';
  end if;
  if d ->> 'tipo' = 'llega_fecha' and coalesce(d ->> 'campo', '') = '' then
    raise exception 'CRM: «llega una fecha» necesita el campo de la fecha.' using errcode = '22023';
  end if;
  for c in select x from jsonb_array_elements(new.condiciones) x loop
    if coalesce(c ->> 'campo', '') = '' or coalesce(c ->> 'op', '') not in ('igual', 'distinto', 'vacio', 'no_vacio', 'mayor', 'menor', 'contiene') then
      raise exception 'CRM: una condición necesita su campo y una de estas: igual, distinto, vacio, no_vacio, mayor, menor, contiene.' using errcode = '22023';
    end if;
  end loop;
  for a in select x from jsonb_array_elements(new.acciones) x loop
    case a ->> 'tipo'
      when 'crear_tarea' then
        if coalesce(trim(a ->> 'titulo'), '') = '' then raise exception 'CRM: «crear tarea» necesita el título.' using errcode = '22023'; end if;
        if a ->> 'plantilla_id' is not null and not exists (
             select 1 from public.conta_crm_tarea_plantilla t where t.id::text = a ->> 'plantilla_id' and t.account_id = new.account_id) then
          raise exception 'CRM: esa lista de puntos no es de esta cuenta.' using errcode = '22023';
        end if;
        if exists (select 1 from jsonb_array_elements_text(coalesce(a -> 'colaboradores', '[]') || coalesce(a -> 'observadores', '[]')) u
                    where not exists (select 1 from public.user_profiles p where p.user_id::text = u and p.account_id = new.account_id)) then
          raise exception 'CRM: quien participa o la sigue tiene que ser de esta cuenta.' using errcode = '22023';
        end if;
      when 'mover' then
        if not exists (select 1 from public.conta_crm_paso p join public.conta_crm_embudo e on e.id = p.embudo_id
                        where p.id::text = a ->> 'paso_id' and e.objeto_id = new.objeto_id) then
          raise exception 'CRM: «mover de paso» necesita un paso de este tipo de ficha.' using errcode = '22023';
        end if;
      when 'asignar' then
        if not exists (select 1 from public.user_profiles u where u.user_id::text = a ->> 'user_id' and u.account_id = new.account_id) then
          raise exception 'CRM: «asignar» necesita una persona de esta cuenta.' using errcode = '22023';
        end if;
      when 'esperar' then
        if coalesce((a ->> 'dias')::numeric, 0) <= 0 or (a ->> 'dias')::numeric > 365 then
          raise exception 'CRM: «esperar» va de más de 0 a 365 días.' using errcode = '22023';
        end if;
      when 'avisar' then
        if coalesce(trim(a ->> 'texto'), '') = '' then raise exception 'CRM: «avisar» necesita el texto.' using errcode = '22023'; end if;
        if a ? 'user_id' and not exists (select 1 from public.user_profiles u where u.user_id::text = a ->> 'user_id' and u.account_id = new.account_id) then
          raise exception 'CRM: «avisar» necesita una persona de esta cuenta.' using errcode = '22023';
        end if;
      when 'mandar_mensaje' then
        if coalesce(a ->> 'canal', '') not in ('whatsapp', 'correo') or (coalesce(trim(a ->> 'texto'), '') = '' and a -> 'plantilla' is null) then
          raise exception 'CRM: «mandar mensaje» necesita el canal (whatsapp o correo) y el texto o la plantilla.' using errcode = '22023';
        end if;
        -- EMB8 · El asunto del correo, y el formulario que va dentro («{formulario}»).
        if length(coalesce(a ->> 'asunto', '')) > 200 then raise exception 'CRM: el asunto del correo es demasiado largo.' using errcode = '22023'; end if;
        if (position('{formulario}' in coalesce(a ->> 'texto', '')) > 0 or a ->> 'formulario_id' is not null) and (coalesce(a ->> 'base', '') !~ '^https?://[^/[:space:]]+$' or not exists (
             select 1 from public.conta_crm_formulario f where f.id::text = a ->> 'formulario_id' and f.account_id = new.account_id and f.archivado_at is null)) then
          raise exception 'CRM: elige qué formulario va en el mensaje.' using errcode = '22023';
        end if;
      when 'cambiar_dato' then
        if coalesce(a ->> 'valor', '') = '' or not (a ->> 'campo' = 'importe' or exists (
             select 1 from public.conta_crm_atributo t where t.objeto_id = new.objeto_id and t.archivado_at is null and 'datos.' || t.clave = a ->> 'campo')) then
          raise exception 'CRM: «cambiar un dato» necesita un dato de este tipo de ficha y lo que hay que poner.' using errcode = '22023';
        end if;
        if a ->> 'campo' = 'importe' and a ->> 'valor' !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then
          raise exception 'CRM: el importe tiene que ser un número.' using errcode = '22023';
        end if;
      else
        raise exception 'CRM: acción desconocida: %.', coalesce(a ->> 'tipo', '(vacía)') using errcode = '22023';
    end case;
  end loop;
  if (select count(*) from jsonb_array_elements(new.acciones) x where x ->> 'tipo' = 'mandar_mensaje') > 6 then
    raise exception 'CRM: una automatización manda seis mensajes como mucho.' using errcode = '22023';
  end if;
  if tg_op = 'INSERT' then new.creada_por := coalesce(new.creada_por, auth.uid()); end if;
  if new.activa and (tg_op = 'INSERT' or not old.activa) then
    new.desde_evento := (select coalesce(max(x.id), 0) from public.conta_crm_evento x);
  end if;
  if tg_op = 'UPDATE' and new.account_id is distinct from old.account_id then
    raise exception 'CRM: una regla no cambia de cuenta.' using errcode = '42501';
  end if;
  new.actualizado_at := now();
  return new;
end $$;

create or replace function public._conta_crm_hacer(p_e public.conta_crm_ejecucion, p_regla public.conta_crm_regla, p_a jsonb)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  r public.conta_crm_registro;
  v_paso public.conta_crm_paso;
  v_user uuid;
  v_ajuste public.conta_crm_ajuste;
  v_enviados int;
  v_plantilla uuid;
  v_tarea uuid;
  v_vence timestamptz;
  v_puntos int;
  v_claims text;
begin
  select * into r from public.conta_crm_registro where id = p_e.registro_id;
  -- «{nombre}» en el título, el aviso o el mensaje es el nombre de la ficha.
  if p_a ? 'titulo' then p_a := p_a || jsonb_build_object('titulo', left(replace(p_a ->> 'titulo', '{nombre}', r.titulo), 200)); end if;
  if p_a ->> 'texto' is not null then p_a := p_a || jsonb_build_object('texto', replace(p_a ->> 'texto', '{nombre}', r.titulo)); end if;
  if p_a ? 'asunto' then p_a := p_a || jsonb_build_object('asunto', left(replace(p_a ->> 'asunto', '{nombre}', r.titulo), 200)); end if;
  case p_a ->> 'tipo'
    when 'crear_tarea' then
      v_user := case when coalesce(p_a ->> 'responsable', 'responsable') = 'responsable' then r.responsable_id else (p_a ->> 'responsable')::uuid end;
      v_vence := case when p_a ->> 'dias_vence' = '0' then ((now() at time zone 'Europe/Madrid')::date + time '23:59') at time zone 'Europe/Madrid'
                      when p_a ->> 'dias_vence' is not null then now() + make_interval(days => (p_a ->> 'dias_vence')::int) end;
      -- La lista sale de su plantilla, como está hoy. Si la han archivado, la tarea se crea igual, sin lista, y el rastro lo dice.
      select t.id into v_plantilla from public.conta_crm_tarea_plantilla t
       where t.id = (p_a ->> 'plantilla_id')::uuid and t.account_id = r.account_id and t.archivado_at is null;
      if v_plantilla is not null then
        v_tarea := public.conta_crm_tarea_desde_plantilla(v_plantilla, jsonb_strip_nulls(jsonb_build_object(
          'titulo', p_a ->> 'titulo', 'registro_id', r.id, 'responsable_id', v_user, 'vence_at', v_vence)));
      else
        insert into public.conta_crm_tarea (account_id, registro_id, titulo, vence_at, responsable_id, regla_id)
        values (r.account_id, r.id, p_a ->> 'titulo', v_vence, v_user, p_regla.id) returning id into v_tarea;
      end if;
      -- Las subtareas de la plantilla también las ha puesto esta automatización.
      update public.conta_crm_tarea set regla_id = p_regla.id where account_id = r.account_id and (id = v_tarea or padre_id = v_tarea) and regla_id is null;
      -- Quien participa y quien la sigue, si siguen en la cuenta. Quien la lleva ya está dentro.
      insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel)
      select v_tarea, x.u, r.account_id, min(x.papel)
        from (select t::uuid as u, 'colaborador' as papel from jsonb_array_elements_text(coalesce(p_a -> 'colaboradores', '[]')) t
              union all select t::uuid, 'observador' from jsonb_array_elements_text(coalesce(p_a -> 'observadores', '[]')) t) x
       where x.u is distinct from v_user and exists (select 1 from public.user_profiles p where p.user_id = x.u and p.account_id = r.account_id)
       group by x.u
      on conflict (tarea_id, user_id) do nothing;
      if p_a ->> 'plantilla_id' is not null then
        select count(*) into v_puntos from public.conta_crm_tarea_punto where tarea_id = v_tarea;
        return 'tarea «' || (p_a ->> 'titulo') || '», ' || case when v_plantilla is null then 'sin su lista de puntos, que ya no existe'
                                                                when v_puntos = 1 then 'con 1 punto' else 'con ' || v_puntos || ' puntos' end;
      end if;
      return 'tarea «' || (p_a ->> 'titulo') || '»';
    when 'mover' then
      select * into v_paso from public.conta_crm_paso where id = (p_a ->> 'paso_id')::uuid and archivado_at is null;
      if v_paso.id is null then raise exception 'El paso de destino ya no existe.'; end if;
      if r.paso_id is not distinct from v_paso.id then return 'ya estaba en «' || v_paso.nombre || '»'; end if;
      update public.conta_crm_registro set embudo_id = v_paso.embudo_id, paso_id = v_paso.id where id = r.id;
      return 'movida a «' || v_paso.nombre || '»';
    when 'asignar' then
      update public.conta_crm_registro set responsable_id = (p_a ->> 'user_id')::uuid where id = r.id;
      return 'asignada';
    when 'cambiar_dato' then
      if p_a ->> 'campo' = 'importe' then
        update public.conta_crm_registro set importe = (p_a ->> 'valor')::numeric where id = r.id;
      else
        update public.conta_crm_registro set datos = datos || jsonb_build_object(substr(p_a ->> 'campo', 7), p_a -> 'valor') where id = r.id;
      end if;
      return 'dato cambiado';
    when 'esperar' then
      return 'esperar:' || round((p_a ->> 'dias')::numeric * 86400)::text;
    when 'avisar' then
      v_user := coalesce((p_a ->> 'user_id')::uuid, r.responsable_id);
      if v_user is null then return 'sin nadie a quien avisar (la ficha no tiene responsable)'; end if;
      insert into public.conta_crm_aviso (account_id, user_id, registro_id, regla_id, texto)
      values (r.account_id, v_user, r.id, p_regla.id, p_a ->> 'texto');
      return 'aviso a una persona';
    when 'mandar_mensaje' then
      select * into v_ajuste from public.conta_crm_ajuste where account_id = r.account_id;
      if not coalesce(v_ajuste.mensajes_encendido, false) then
        return 'no enviado: los mensajes automáticos están apagados en esta cuenta';
      end if;
      if to_regprocedure('public.conta_crm_mandar_mensaje(uuid,text,jsonb,text)') is null then
        return 'no enviado: el envío de WhatsApp y correo aún no está instalado';
      end if;
      -- EMB8 · El tope cuenta los que ya están en la cola: la actividad se apunta al salir, y sin su regla.
      select count(*) into v_enviados from public.conta_crm_canal_mensaje m
       where m.account_id = r.account_id and m.direccion = 'salida' and m.origen = 'automatizacion' and m.momento_at > now() - interval '1 hour';
      if v_enviados >= coalesce(v_ajuste.tope_mensajes_hora, 60) then
        raise exception 'Tope de % mensajes automáticos por hora alcanzado: se reintenta más tarde.', coalesce(v_ajuste.tope_mensajes_hora, 60);
      end if;
      -- EMB8 · «{formulario}»: el enlace de esta ficha, para que lo que conteste vaya a ella.
      if position('{formulario}' in coalesce(p_a ->> 'texto', '')) > 0 then
        p_a := p_a || jsonb_build_object('texto', replace(p_a ->> 'texto', '{formulario}', (p_a ->> 'base') || public._emb8_enlace((p_a ->> 'formulario_id')::uuid, r.id)));
      end if;
      -- EMB8 · Desde el reloj no hay sesión y el envío la pide: aquí quien escribe es el servidor, y solo mientras escribe.
      v_claims := current_setting('request.jwt.claims', true);
      perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
      perform public.conta_crm_mandar_mensaje(r.id, p_a ->> 'canal',
        case when p_a ->> 'canal' = 'correo' and p_a ? 'asunto' then jsonb_build_object('asunto', nullif(btrim(p_a ->> 'asunto'), '')) else p_a -> 'plantilla' end, p_a ->> 'texto');
      perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
      return 'mensaje por ' || (p_a ->> 'canal');
    else
      raise exception 'Acción desconocida: %.', p_a ->> 'tipo';
  end case;
end $$;

create or replace function public._conta_crm_ejecutar(p_id uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  e public.conta_crm_ejecucion;
  g public.conta_crm_regla;
  r public.conta_crm_registro;
  v_nota text;
  v_i int;
  v_n int;
  v_err text;
begin
  select * into e from public.conta_crm_ejecucion where id = p_id and estado in ('pendiente', 'esperando') for update skip locked;
  if e.id is null then return 'ocupada'; end if;
  select * into g from public.conta_crm_regla where id = e.regla_id;
  select * into r from public.conta_crm_registro where id = e.registro_id;
  if r.archivado_at is not null or g.archivado_at is not null or not g.activa then
    update public.conta_crm_ejecucion set estado = 'cancelada', actualizado_at = now(),
      error = case when r.archivado_at is not null then 'La ficha está archivada.' else 'La regla está apagada o archivada.' end
     where id = e.id;
    return 'cancelada';
  end if;
  if exists (select 1 from public.conta_crm_ajuste a where a.account_id = e.account_id and a.pausadas) then return 'pausada'; end if;
  -- EMB3 · «Si sigue en el paso»: tras esperar, si la ficha ya se movió, no se hace nada.
  if e.paso > 0 and g.disparador ->> 'tipo' = 'entra_paso' and g.disparador -> 'solo_si_sigue' = 'true'::jsonb
     and r.paso_id::text is distinct from g.disparador ->> 'paso_id' then
    update public.conta_crm_ejecucion set estado = 'cancelada', actualizado_at = now(), error = 'Ya no estaba en ese paso.' where id = e.id;
    return 'cancelada';
  end if;
  -- EMB8 · «Hasta que conteste»: en cuanto escribe, contesta al presupuesto, paga, firma o rellena un formulario, no se le escribe más.
  if g.disparador -> 'hasta_que_conteste' = 'true'::jsonb and exists (
       select 1 from public.conta_crm_actividad a where a.registro_id = r.id and a.at > e.creado_at
          and (a.tipo in ('wa_entrada', 'correo_entrada', 'pago') or (a.tipo = 'sistema' and (a.datos ? 'respuesta' or a.datos ? 'firma' or a.datos ? 'formulario')))) then
    update public.conta_crm_ejecucion set estado = 'cancelada', actualizado_at = now(), error = 'Ya ha contestado.' where id = e.id;
    return 'cancelada';
  end if;
  perform set_config('conta_crm.origen', 'automatizacion', true);
  perform set_config('conta_crm.regla', g.id::text, true);
  v_n := jsonb_array_length(g.acciones);
  v_i := e.paso;
  while v_i < v_n loop
    begin
      v_nota := public._conta_crm_hacer(e, g, g.acciones -> v_i);
    exception when others then
      get stacked diagnostics v_err = message_text;
      update public.conta_crm_ejecucion
         set intentos = intentos + 1, error = v_err, actualizado_at = now(),
             estado = case when intentos + 1 >= 5 then 'revisar' else 'pendiente' end,
             despertar_at = now() + make_interval(mins => (2 ^ (intentos + 1))::int),
             paso = v_i,
             rastro = rastro || jsonb_build_array(jsonb_build_object('paso', v_i, 'tipo', g.acciones -> v_i ->> 'tipo', 'ok', false,
                                                                     'nota', v_err, 'at', now()))
       where id = e.id;
      perform set_config('conta_crm.origen', '', true);
      perform set_config('conta_crm.regla', '', true);
      return 'fallo';
    end;
    if v_nota like 'esperar:%' then
      update public.conta_crm_ejecucion
         set estado = 'esperando', paso = v_i + 1, intentos = 0, error = null, actualizado_at = now(),
             despertar_at = now() + make_interval(secs => substr(v_nota, 9)::int),
             rastro = rastro || jsonb_build_array(jsonb_build_object('paso', v_i, 'tipo', 'esperar', 'ok', true,
                                                                     'nota', 'hasta ' || to_char((now() + make_interval(secs => substr(v_nota, 9)::int)) at time zone 'Europe/Madrid', 'DD/MM HH24:MI'), 'at', now()))
       where id = e.id;
      perform set_config('conta_crm.origen', '', true);
      perform set_config('conta_crm.regla', '', true);
      return 'esperando';
    end if;
    update public.conta_crm_ejecucion
       set paso = v_i + 1, intentos = 0, error = null, actualizado_at = now(),
           rastro = rastro || jsonb_build_array(jsonb_build_object('paso', v_i, 'tipo', g.acciones -> v_i ->> 'tipo', 'ok', true, 'nota', v_nota, 'at', now()))
     where id = e.id;
    v_i := v_i + 1;
  end loop;
  update public.conta_crm_ejecucion set estado = 'hecha', actualizado_at = now() where id = e.id;
  perform set_config('conta_crm.origen', '', true);
  perform set_config('conta_crm.regla', '', true);
  return 'hecha';
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
