-- cambia: conta_acceso_recurso · prueba: supabase/staging/sql/20270102_16slzu_lab_envio_prueba.sql
-- supabase/migrations/20270102T1600_16slzu_lab_envio.sql
--
-- A1 · LABORAL · La bandeja de envíos: lo que va a la Seguridad Social o al SEPE, con sus estados. Solo AÑADE. NO SE ENVÍA NADA: la puerta nace
-- cerrada para todos, no hay ningún fichero y no existe todavía quien hable con un organismo (supabase/functions/conta-laboral-envio).
--
-- UN ENVÍO es un trámite de una empresa (y, casi siempre, de una persona). Va en un solo sentido:
--   preparado → confirmado (una persona, viendo lo que se manda) → sale → enviado (recogido, sin respuesta) → aceptado | rechazado
--   · AL SALIR queda en «no_se_sabe» ANTES de llamar, y solo la respuesta lo cambia. Si algo se corta a medias, ya dice la verdad: no se sabe.
--   · De «no_se_sabe» no se sale enviando otra vez. O contesta el organismo, o una persona lo comprueba allí y lo dice, con su nota.
--   · Un rechazado no se corrige: se prepara otro. Uno vivo por trámite y clave, para no mandar lo mismo dos veces.
-- LA PUERTA (lab_envio_puerta) se abre por empresa y trámite, con quién lo autorizó, y solo desde una tanda: no hay botón ni función. Sin su fila, un
-- envío de verdad no pasa de «preparado». Lo vigila un disparador, también contra el servidor.
-- LAS PRUEBAS (pruebas = true) recorren lo mismo contra un doble que contesta lo que se elija. Un envío nace de prueba o de verdad, y no cambia.
--
-- Sin clave ajena a accounts, company, employees ni auth.users: borrarla en la vuelta atrás las cerraría (ensayos), y lo presentado no se borra con la ficha.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1600_16slzu_lab_envio.down.sql
set local lock_timeout = '5s';

-- ═════════ 1 · Tablas ═════════
create table if not exists public.lab_envio_tramite (
  codigo    text primary key check (codigo ~ '^[a-z_]{3,40}$'),
  nombre    text not null,
  organismo text not null,
  via       text not null check (via in ('fichero', 'servicio')),
  orden     int  not null
);
comment on table public.lab_envio_tramite is 'A1 (2/01/2027). Los trámites laborales que puede llevar la bandeja de envíos. via: fichero (SILTRA, Contrat@) o servicio (servicio web).';
insert into public.lab_envio_tramite (codigo, nombre, organismo, via, orden) values
  ('cambio_cno',          'Código de ocupación (CNO)',      'Seguridad Social', 'fichero',  10),
  ('alta',                'Alta de un trabajador',          'Seguridad Social', 'fichero',  20),
  ('baja',                'Baja de un trabajador',          'Seguridad Social', 'fichero',  30),
  ('variacion',           'Cambio de datos del contrato',   'Seguridad Social', 'fichero',  40),
  ('contrato',            'Comunicación de un contrato',    'SEPE',             'fichero',  50),
  ('certificado_empresa', 'Certificado de empresa',         'SEPE',             'servicio', 60)
on conflict (codigo) do nothing;

create table if not exists public.lab_envio_puerta (
  account_id     uuid not null,
  company_id     uuid not null,
  tramite        text not null references public.lab_envio_tramite(codigo),
  autorizado_por text not null check (btrim(autorizado_por) <> ''),
  abierta_en     timestamptz not null default now(),
  cerrada_en     timestamptz,
  primary key (account_id, company_id, tramite)
);
comment on table public.lab_envio_puerta is 'A1 (2/01/2027). Qué empresa puede mandar de verdad qué trámite. Sin fila, o con cerrada_en, no. Solo se escribe desde una tanda, con quién lo autorizó y dónde.';

create table if not exists public.lab_envio (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null,
  company_id     uuid not null,
  tramite        text not null references public.lab_envio_tramite(codigo),
  clave          text not null check (btrim(clave) <> ''),
  employee_id    uuid,
  persona        text,
  titulo         text not null check (btrim(titulo) <> ''),
  contenido      jsonb not null check (jsonb_typeof(contenido) = 'object'),
  huella         text generated always as (md5(contenido::text)) stored,
  plazo          date,
  pruebas        boolean not null default false,
  escenario      text check (escenario in ('aceptado', 'tarda', 'rechazado', 'sin_respuesta', 'no_sale')),
  estado         text not null default 'preparado' check (estado in ('preparado', 'confirmado', 'no_se_sabe', 'enviado', 'aceptado', 'rechazado', 'anulado')),
  texto          text,
  referencia     text,
  intento        int not null default 0,
  salio_en       timestamptz,
  volvio_en      timestamptz,
  preparado_por  uuid,
  preparado_en   timestamptz not null default now(),
  confirmado_por uuid,
  confirmado_en  timestamptz,
  cambiado_en    timestamptz not null default now(),
  check (pruebas = (escenario is not null))
);
comment on table public.lab_envio is 'A1 (2/01/2027). Un envío laboral a un organismo. Solo se lee y se escribe por las funciones lab_envio*. «no_se_sabe»: salió, o pudo salir, y no consta respuesta.';
comment on column public.lab_envio.clave is 'Qué se comunica, igual siempre para lo mismo (p. ej. el contrato y la fecha). Solo hay uno vivo por cuenta, empresa, trámite y clave.';
comment on column public.lab_envio.volvio_en is 'Cuándo acabó el último intento. Nulo con salio_en puesto: está saliendo, o se cortó.';
create unique index if not exists lab_envio_uno_vivo on public.lab_envio (account_id, company_id, tramite, clave, pruebas) where estado not in ('rechazado', 'anulado');
create index if not exists lab_envio_cuenta on public.lab_envio (account_id, pruebas, cambiado_en desc);

create table if not exists public.lab_envio_paso (
  id        bigint generated always as identity primary key,
  envio_id  uuid not null references public.lab_envio(id) on delete cascade,
  en        timestamptz not null default clock_timestamp(),
  por       uuid,
  estado    text not null,
  texto     text not null,
  detalle   jsonb
);
comment on table public.lab_envio_paso is 'A1 (2/01/2027). Todo lo que le ha pasado a un envío: quién, cuándo, en qué quedó y qué contestó el organismo. Solo se añade.';
create index if not exists lab_envio_paso_envio on public.lab_envio_paso (envio_id, id);

alter table public.lab_envio_tramite enable row level security;
alter table public.lab_envio_puerta  enable row level security;
alter table public.lab_envio         enable row level security;
alter table public.lab_envio_paso    enable row level security;
revoke all on public.lab_envio_tramite, public.lab_envio_puerta, public.lab_envio, public.lab_envio_paso from public, anon, authenticated, service_role;

-- ═════════ 2 · La puerta y el camino, en un disparador ═════════
create or replace function public._lab_envio_abierta(p_account uuid, p_company uuid, p_tramite text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.lab_envio_puerta p
                  where p.account_id = p_account and p.company_id = p_company and p.tramite = p_tramite and p.cerrada_en is null)
$$;

create or replace function public._lab_envio_guarda() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if not old.pruebas then raise exception 'ENVIO_NO_SE_BORRA' using errcode = '23514'; end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.estado <> 'preparado' or new.intento <> 0 then raise exception 'ENVIO_NACE_PREPARADO' using errcode = '23514'; end if;
    return new;
  end if;
  if (new.id, new.account_id, new.company_id, new.tramite, new.clave, new.pruebas, new.escenario, new.employee_id)
     is distinct from (old.id, old.account_id, old.company_id, old.tramite, old.clave, old.pruebas, old.escenario, old.employee_id)
     or (old.estado <> 'preparado' and (new.contenido is distinct from old.contenido or new.titulo is distinct from old.titulo)) then
    raise exception 'ENVIO_YA_CONFIRMADO' using errcode = '23514';
  end if;
  if new.estado is distinct from old.estado and not (case old.estado
       when 'preparado'  then new.estado in ('confirmado', 'anulado')
       when 'confirmado' then new.estado in ('no_se_sabe', 'anulado')
       when 'no_se_sabe' then new.estado in ('enviado', 'aceptado', 'rechazado', 'confirmado', 'preparado')
       when 'enviado'    then new.estado in ('aceptado', 'rechazado')
       else false end) then
    raise exception 'ENVIO_PASO_IMPOSIBLE: de % a %', old.estado, new.estado using errcode = '23514';
  end if;
  -- De verdad, ni se confirma ni sale con la puerta cerrada. Lo que ya salió sí puede apuntar su respuesta.
  if not new.pruebas and (old.estado, new.estado) in (('preparado', 'confirmado'), ('confirmado', 'no_se_sabe'))
     and not public._lab_envio_abierta(new.account_id, new.company_id, new.tramite) then
    raise exception 'ENVIO_PUERTA_CERRADA' using errcode = '23514';
  end if;
  new.cambiado_en := now();
  return new;
end $$;
drop trigger if exists lab_envio_guarda on public.lab_envio;
create trigger lab_envio_guarda before insert or update or delete on public.lab_envio for each row execute function public._lab_envio_guarda();

-- ═════════ 3 · Piezas de dentro ═════════
-- ¿Puede quien llama? La cuenta abierta, con marca: administrador sin límites, o Laboral con ese nivel en esa empresa.
create or replace function public._lab_envio_puede(p_account uuid, p_company uuid, p_nivel int) returns boolean
language sql stable security definer set search_path = public as $$
  select p_account = public._cuenta_activa()
     and exists (select 1 from public.accounts a where a.id = p_account and a.product_brand is not null)
     and ((public.current_user_is_admin_of(p_account) and public._acc_libre()) or public._lab_puede(p_account, p_company, p_nivel))
$$;

-- El envío, cogido para cambiarlo, si quien llama puede.
create or replace function public._lab_envio_coger(p_id uuid) returns public.lab_envio
language plpgsql security definer set search_path = public as $$
declare e public.lab_envio;
begin
  select * into e from public.lab_envio x where x.id = p_id for update;
  if e.id is null or not coalesce(public._lab_envio_puede(e.account_id, e.company_id, 2), false) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501';
  end if;
  return e;
end $$;

create or replace function public._lab_envio_apuntar(p_id uuid, p_por uuid, p_texto text, p_detalle jsonb default null) returns void
language sql security definer set search_path = public as $$
  insert into public.lab_envio_paso (envio_id, por, estado, texto, detalle)
  select e.id, p_por, e.estado, p_texto, p_detalle from public.lab_envio e where e.id = p_id
$$;

-- PREPARAR · por aquí entran todos los trámites (A3, B1…): los llama su función, que ya ha mirado el permiso y los datos.
-- Si ya hay uno preparado para lo mismo, lo pone al día; si ya está confirmado o más allá, no lo toca y lo dice.
create or replace function public._lab_envio_preparar(p_company uuid, p_tramite text, p_clave text, p_titulo text, p_contenido jsonb,
  p_employee uuid default null, p_plazo date default null, p_escenario text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_persona text; e public.lab_envio; v_id uuid;
begin
  select c.account_id into v_cuenta from public.company c where c.id = p_company and c.is_active;
  if v_cuenta is null then raise exception 'ENVIO_SIN_EMPRESA' using errcode = '22023'; end if;
  if p_employee is not null then
    select g.name into v_persona from public.employees g where g.id = p_employee and g.account_id = v_cuenta and g.company_id = p_company;
    if not found then raise exception 'ENVIO_PERSONA_DE_OTRA_EMPRESA' using errcode = '22023'; end if;
  end if;
  insert into public.lab_envio (account_id, company_id, tramite, clave, employee_id, persona, titulo, contenido, plazo, pruebas, escenario, preparado_por)
  values (v_cuenta, p_company, p_tramite, p_clave, p_employee, v_persona, p_titulo, p_contenido, p_plazo, p_escenario is not null, p_escenario, auth.uid())
  on conflict (account_id, company_id, tramite, clave, pruebas) where estado not in ('rechazado', 'anulado') do nothing
  returning id into v_id;
  if v_id is not null then
    perform public._lab_envio_apuntar(v_id, auth.uid(), 'Preparado.');
    return v_id;
  end if;
  select * into e from public.lab_envio x
   where x.account_id = v_cuenta and x.company_id = p_company and x.tramite = p_tramite and x.clave = p_clave and x.pruebas = (p_escenario is not null)
     and x.estado not in ('rechazado', 'anulado') for update;
  if e.id is null or e.estado <> 'preparado' then raise exception 'ENVIO_YA_EN_MARCHA' using errcode = '55006'; end if;
  if (e.contenido, e.titulo, e.plazo) is distinct from (p_contenido, p_titulo, p_plazo) then
    update public.lab_envio set contenido = p_contenido, titulo = p_titulo, plazo = p_plazo, persona = v_persona where id = e.id;
    perform public._lab_envio_apuntar(e.id, auth.uid(), 'Puesto al día con los datos de ahora.');
  end if;
  return e.id;
end $$;

-- ═════════ 4 · Lo que usa la pantalla ═════════
create or replace function public.lab_envios(p_pruebas boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid := public._cuenta_activa(); v_libre boolean; r jsonb;
begin
  v_libre := public._acc_libre() and public.current_user_is_admin_of(v_acc);
  if v_acc is null or not (v_libre or public._lab_en_cuenta(v_acc, 1))
     or not exists (select 1 from public.accounts a where a.id = v_acc and a.product_brand is not null) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'hoy', (now() at time zone 'Europe/Madrid')::date,
    'puede', v_libre or public._lab_en_cuenta(v_acc, 2),
    'tramites', (select jsonb_agg(jsonb_build_object('codigo', t.codigo, 'nombre', t.nombre, 'organismo', t.organismo) order by t.orden) from public.lab_envio_tramite t),
    'filas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'tramite', e.tramite, 'tramite_nombre', t.nombre, 'organismo', t.organismo, 'titulo', e.titulo, 'persona', e.persona,
               'company_id', e.company_id, 'empresa', c.legal_name, 'estado', e.estado, 'texto', e.texto, 'referencia', e.referencia, 'plazo', e.plazo,
               'saliendo', e.estado = 'no_se_sabe' and e.volvio_en is null and e.salio_en > now() - interval '5 minutes',
               'abierta', e.pruebas or public._lab_envio_abierta(e.account_id, e.company_id, e.tramite),
               'cambiado_en', e.cambiado_en) order by e.cambiado_en desc, e.id)
        from public.lab_envio e
        join public.lab_envio_tramite t on t.codigo = e.tramite
        left join public.company c on c.id = e.company_id
       where e.account_id = v_acc and e.pruebas = coalesce(p_pruebas, false) and (v_libre or public._acc_ve_empresa(e.company_id))), '[]'::jsonb)
  ) into r;
  return r;
end $$;

-- Uno, con lo que se manda y todo lo que le ha pasado. La huella es la de lo que se está viendo: se confirma eso y no otra cosa.
create or replace function public.lab_envio_ver(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e public.lab_envio;
begin
  select * into e from public.lab_envio x where x.id = p_id;
  if e.id is null or not coalesce(public._lab_envio_puede(e.account_id, e.company_id, 1), false) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  return jsonb_build_object('id', e.id, 'contenido', e.contenido, 'huella', e.huella, 'pruebas', e.pruebas, 'pasos', (
    select jsonb_agg(jsonb_build_object('en', p.en, 'estado', p.estado, 'texto', p.texto,
             'quien', (select u.display_name from public.user_profiles u where u.user_id = p.por and u.account_id = e.account_id limit 1)) order by p.id)
      from public.lab_envio_paso p where p.envio_id = e.id));
end $$;

create or replace function public.lab_envio_confirmar(p_id uuid, p_huella text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.lab_envio := public._lab_envio_coger(p_id);
begin
  if e.estado <> 'preparado' or e.huella is distinct from p_huella then raise exception 'ENVIO_CAMBIADO' using errcode = '40001'; end if;
  update public.lab_envio set estado = 'confirmado', confirmado_por = auth.uid(), confirmado_en = now(), texto = null where id = e.id;
  perform public._lab_envio_apuntar(e.id, auth.uid(), 'Confirmado para enviar.', jsonb_build_object('huella', e.huella));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.lab_envio_anular(p_id uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.lab_envio := public._lab_envio_coger(p_id); v_motivo text := nullif(btrim(left(coalesce(p_motivo, ''), 500)), '');
begin
  if v_motivo is null then raise exception 'ENVIO_SIN_MOTIVO' using errcode = '22023'; end if;
  if e.estado not in ('preparado', 'confirmado') then raise exception 'ENVIO_CAMBIADO' using errcode = '40001'; end if;
  update public.lab_envio set estado = 'anulado', texto = v_motivo where id = e.id;
  perform public._lab_envio_apuntar(e.id, auth.uid(), 'Anulado: ' || v_motivo);
  return jsonb_build_object('ok', true);
end $$;

-- «No se sabe»: una persona lo ha mirado en el organismo. Consta → enviado. No consta → preparado, y hay que volver a confirmarlo.
create or replace function public.lab_envio_aclarar(p_id uuid, p_consta boolean, p_nota text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.lab_envio := public._lab_envio_coger(p_id); v_nota text := nullif(btrim(left(coalesce(p_nota, ''), 500)), '');
begin
  if v_nota is null or p_consta is null then raise exception 'ENVIO_SIN_MOTIVO' using errcode = '22023'; end if;
  if e.estado <> 'no_se_sabe' then raise exception 'ENVIO_CAMBIADO' using errcode = '40001'; end if;
  if e.volvio_en is null and e.salio_en > now() - interval '5 minutes' then raise exception 'ENVIO_SALIENDO' using errcode = '55006'; end if;
  update public.lab_envio set estado = case when p_consta then 'enviado' else 'preparado' end, texto = v_nota, volvio_en = coalesce(volvio_en, now()) where id = e.id;
  perform public._lab_envio_apuntar(e.id, auth.uid(), case when p_consta then 'Comprobado: consta en el organismo. ' else 'Comprobado: no consta en el organismo. ' end || v_nota);
  return jsonb_build_object('ok', true);
end $$;

-- Un envío de prueba, con datos inventados: recorre la bandeja entera contra el doble.
create or replace function public.lab_envio_probar(p_company uuid, p_tramite text, p_escenario text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid := (select c.account_id from public.company c where c.id = p_company); v_id uuid;
begin
  if v_cuenta is null or not coalesce(public._lab_envio_puede(v_cuenta, p_company, 2), false) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if p_escenario is null or p_escenario not in ('aceptado', 'tarda', 'rechazado', 'sin_respuesta', 'no_sale')
     or not exists (select 1 from public.lab_envio_tramite t where t.codigo = p_tramite) then
    raise exception 'DATOS_MAL_FORMADOS' using errcode = '22023';
  end if;
  v_id := public._lab_envio_preparar(p_company, p_tramite, 'prueba:' || gen_random_uuid(), 'Persona Inventada',
            jsonb_build_object('Trabajador', 'Persona Inventada', 'Dato', 'Es una prueba: no sale de Sumied'), null, null, p_escenario);
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- ═════════ 5 · Lo que usa el servidor (conta-laboral-envio) ═════════
-- Con la sesión de la persona, antes de nada: ¿puede mandarlo?
create or replace function public.lab_envio_puedo(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e public.lab_envio;
begin
  select * into e from public.lab_envio x where x.id = p_id;
  if e.id is null or not coalesce(public._lab_envio_puede(e.account_id, e.company_id, 2), false) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  return jsonb_build_object('cuenta', e.account_id, 'tramite', e.tramite, 'pruebas', e.pruebas, 'escenario', e.escenario, 'estado', e.estado,
                            'intento', e.intento, 'referencia', e.referencia);
end $$;

-- Sale: queda en «no se sabe» hasta que vuelva la respuesta. Dos a la vez: el segundo ya no lo encuentra confirmado.
create or replace function public.lab_envio_salir(p_id uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.lab_envio;
begin
  update public.lab_envio x set estado = 'no_se_sabe', intento = x.intento + 1, salio_en = now(), volvio_en = null, referencia = null,
         texto = 'Salió y no consta la respuesta.'
   where x.id = p_id and x.estado = 'confirmado' returning * into e;
  if e.id is null then raise exception 'ENVIO_CAMBIADO' using errcode = '40001'; end if;
  perform public._lab_envio_apuntar(e.id, p_user, 'Sale hacia el organismo.', jsonb_build_object('intento', e.intento, 'huella', e.huella));
  return jsonb_build_object('tramite', e.tramite, 'pruebas', e.pruebas, 'escenario', e.escenario, 'intento', e.intento, 'contenido', e.contenido, 'referencia', e.referencia);
end $$;

-- La respuesta de ese intento. no_salio: seguro que no llegó a salir, se puede repetir. no_consta: el organismo no lo tiene; decide una persona.
create or replace function public.lab_envio_volver(p_id uuid, p_intento int, p_user uuid, p_resultado text, p_texto text, p_referencia text default null, p_respuesta jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.lab_envio; v_estado text;
begin
  select * into e from public.lab_envio x where x.id = p_id for update;
  if e.id is null or e.intento is distinct from p_intento or e.estado not in ('no_se_sabe', 'enviado') then raise exception 'ENVIO_CAMBIADO' using errcode = '40001'; end if;
  if p_resultado is null or p_resultado not in ('enviado', 'aceptado', 'rechazado', 'no_salio', 'no_consta', 'no_se_sabe') or nullif(btrim(p_texto), '') is null then
    raise exception 'DATOS_MAL_FORMADOS' using errcode = '22023';
  end if;
  -- Lo ya recogido no vuelve atrás: una consulta sin respuesta lo deja como está.
  v_estado := case when p_resultado in ('enviado', 'aceptado', 'rechazado') then p_resultado
                   when e.estado = 'enviado' then 'enviado'
                   when p_resultado = 'no_salio' then 'confirmado' else 'no_se_sabe' end;
  update public.lab_envio set estado = v_estado, texto = p_texto, referencia = coalesce(p_referencia, referencia), volvio_en = now() where id = e.id;
  perform public._lab_envio_apuntar(e.id, p_user, p_texto, jsonb_build_object('resultado', p_resultado, 'intento', p_intento, 'referencia', p_referencia, 'respuesta', p_respuesta));
  return jsonb_build_object('estado', v_estado);
end $$;

-- ═════════ 6 · Permisos ═════════
revoke all on function public._lab_envio_abierta(uuid, uuid, text), public._lab_envio_guarda(), public._lab_envio_puede(uuid, uuid, int), public._lab_envio_coger(uuid),
  public._lab_envio_apuntar(uuid, uuid, text, jsonb), public._lab_envio_preparar(uuid, text, text, text, jsonb, uuid, date, text),
  public.lab_envio_salir(uuid, uuid), public.lab_envio_volver(uuid, int, uuid, text, text, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.lab_envio_salir(uuid, uuid), public.lab_envio_volver(uuid, int, uuid, text, text, text, jsonb) to service_role;
revoke all on function public.lab_envios(boolean), public.lab_envio_ver(uuid), public.lab_envio_confirmar(uuid, text), public.lab_envio_anular(uuid, text),
  public.lab_envio_aclarar(uuid, boolean, text), public.lab_envio_probar(uuid, text, text), public.lab_envio_puedo(uuid) from public, anon;
grant execute on function public.lab_envios(boolean), public.lab_envio_ver(uuid), public.lab_envio_confirmar(uuid, text), public.lab_envio_anular(uuid, text),
  public.lab_envio_aclarar(uuid, boolean, text), public.lab_envio_probar(uuid, text, text), public.lab_envio_puedo(uuid) to authenticated;

insert into public.conta_acceso_recurso (tipo, recurso, modulo, apartado, nivel, origen) values
  ('rpc', 'lab_envios', 'personal', 'laboral', 1, 'mano'), ('rpc', 'lab_envio_ver', 'personal', 'laboral', 1, 'mano'),
  ('rpc', 'lab_envio_confirmar', 'personal', 'laboral', 2, 'mano'), ('rpc', 'lab_envio_anular', 'personal', 'laboral', 2, 'mano'),
  ('rpc', 'lab_envio_aclarar', 'personal', 'laboral', 2, 'mano'), ('rpc', 'lab_envio_probar', 'personal', 'laboral', 2, 'mano'),
  ('rpc', 'lab_envio_puedo', 'personal', 'laboral', 2, 'mano')
on conflict (tipo, recurso) do nothing;
