-- supabase/migrations/20261224T0230_fpf90x_emb7_firma_documento.sql
--
-- EMB7 · FIRMAR UN DOCUMENTO DE LA FICHA DESDE UN ENLACE (Julio, 23/12: «Sí, prepárala»): la hoja de encargo, o cualquier otro PDF que esté en
-- Documentos. Lo manda siempre una persona, viendo antes el mensaje entero; ninguna automatización lo manda.
--
--   · AÑADE conta_crm_firma: qué documento, con la huella SHA-256 de su contenido, a quién se pide, en qué está (borrador, enviado, firmado,
--     anulado) y, firmado, quién, con qué documento de identidad, cuándo, desde qué dirección y con qué navegador (como los mandatos SEPA).
--   · AÑADE conta_crm_firma_preparar (el borrador y su enlace; no manda nada), _mandar (el mensaje tal y como se ha visto, por
--     conta_crm_mandar_mensaje), _sin_efecto, conta_crm_firmas (las de una ficha) y las dos de la página pública: conta_crm_firma_ver y
--     conta_crm_firmar, que solo valen con el enlace, de 64 cifras al azar, y caducan a los 60 días.
--   · AL FIRMAR: queda en el historial, se avisa a quien lleva la ficha y la ficha abierta pasa al paso que se eligió al mandarla.
-- El PDF no se toca: está en el almacén privado conta-crm, donde nadie puede cambiarlo, y la página comprueba su huella antes de dejar firmar.
-- Es una firma electrónica SIMPLE. No manda nada al aplicarse ni cambia ninguna fila ni ninguna función que ya exista.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0230_fpf90x_emb7_firma_documento.down.sql

create table if not exists public.conta_crm_firma (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  registro_id uuid not null references public.conta_crm_registro(id) on delete cascade,
  archivo_id uuid references public.conta_crm_archivo(id) on delete set null,
  ruta text not null,
  archivo_nombre text not null,
  titulo text not null check (length(btrim(titulo)) between 1 and 200),
  huella text not null check (huella ~ '^[0-9a-f]{64}$'),
  descarga text not null check (length(descarga) <= 2000 and descarga ~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  estado text not null default 'borrador' check (estado in ('borrador', 'enviado', 'firmado', 'anulado')),
  canales text[] not null default '{}',
  paso_al_firmar uuid references public.conta_crm_paso(id) on delete set null,
  creado_por uuid,
  creado_at timestamptz not null default now(),
  enviado_at timestamptz,
  caduca_at timestamptz not null default now() + interval '60 days',
  aperturas integer not null default 0,
  abierto_at timestamptz,
  firmado_at timestamptz,
  firmante_nombre text,
  firmante_documento text,
  firmante_cargo text,
  firmante_ip text,
  firmante_navegador text,
  texto_version text,
  constraint conta_crm_firma_firmado check (estado <> 'firmado' or (firmado_at is not null and firmante_nombre is not null and firmante_documento is not null))
);
comment on table public.conta_crm_firma is 'EMB7 · Un documento de una ficha del CRM que se manda a firmar con un enlace, y la constancia de su firma. Se escribe solo por sus funciones.';
comment on column public.conta_crm_firma.descarga is 'EMB7 · La llave de descarga del almacén, solo para este documento, que caduca con el enlace.';
create unique index if not exists conta_crm_firma_viva on public.conta_crm_firma (archivo_id, estado) where estado in ('borrador', 'enviado');
create index if not exists conta_crm_firma_registro on public.conta_crm_firma (registro_id, creado_at desc);
alter table public.conta_crm_firma enable row level security;
-- Nadie la lee directamente (lleva las llaves): solo por sus funciones.
revoke all on public.conta_crm_firma from public, anon, authenticated;
grant all on public.conta_crm_firma to service_role;

create or replace function public.conta_crm_firma_preparar(p_archivo uuid, p_empresa uuid, p_titulo text, p_huella text, p_descarga text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.conta_crm_archivo; g public.conta_crm_registro; f public.conta_crm_firma;
begin
  select * into a from public.conta_crm_archivo where id = p_archivo and objeto = 'registro' and borrado_at is null;
  select * into g from public.conta_crm_registro where id = a.objeto_id and archivado_at is null for update;
  if g.id is null or not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, true) then raise exception 'Ese documento no está, o no puedes mandarlo a firmar.' using errcode = '42501'; end if;
  if g.externo_crm = 'bitrix24' then raise exception 'Esta ficha es la copia de Bitrix24: aquí solo se lee.' using errcode = '22023'; end if;
  if a.tipo_mime is distinct from 'application/pdf' then raise exception 'Solo se puede firmar un PDF.' using errcode = '22023'; end if;
  if not exists (select 1 from public.company c where c.id = p_empresa and c.account_id = g.account_id) then raise exception 'Elige qué empresa lo manda.' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_titulo, '')), '') is null then raise exception 'Escribe qué documento es.' using errcode = '22023'; end if;
  select * into f from public.conta_crm_firma where archivo_id = a.id and estado = 'borrador' for update;
  if f.id is not null then
    update public.conta_crm_firma set company_id = p_empresa, titulo = btrim(p_titulo), huella = p_huella, descarga = p_descarga, creado_por = auth.uid(), creado_at = now(), caduca_at = now() + interval '60 days'
     where id = f.id returning * into f;
  else
    insert into public.conta_crm_firma (account_id, company_id, registro_id, archivo_id, ruta, archivo_nombre, titulo, huella, descarga, token, creado_por)
    values (g.account_id, p_empresa, g.id, a.id, a.ruta, a.nombre, btrim(p_titulo), p_huella, p_descarga, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), auth.uid()) returning * into f;
  end if;
  return jsonb_build_object('id', f.id, 'token', f.token, 'caduca_at', f.caduca_at);
end $$;
revoke all on function public.conta_crm_firma_preparar(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.conta_crm_firma_preparar(uuid, uuid, text, text, text) to authenticated;

create or replace function public.conta_crm_firma_mandar(p_firma uuid, p_canales text[], p_asunto text, p_texto text, p_paso uuid default null, p_paso_al_firmar uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f public.conta_crm_firma; g public.conta_crm_registro; c text; v_no_pasa text;
begin
  if auth.uid() is null then raise exception 'Un documento a firmar lo manda siempre una persona.' using errcode = '42501'; end if;
  select * into f from public.conta_crm_firma where id = p_firma for update;
  select * into g from public.conta_crm_registro where id = f.registro_id;
  if g.id is null or not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, true) then raise exception 'Ese documento no está, o no puedes mandarlo.' using errcode = '42501'; end if;
  if f.estado <> 'borrador' then raise exception 'Ese documento ya se ha mandado (está %).', f.estado using errcode = '22023'; end if;
  if coalesce(cardinality(p_canales), 0) = 0 or not p_canales <@ array['correo', 'whatsapp'] then raise exception 'Elige por dónde se manda: correo o WhatsApp.' using errcode = '22023'; end if;
  if position('/firmar.html?t=' || f.token in regexp_replace(coalesce(p_texto, ''), '\s', '', 'g')) = 0 then raise exception 'Al mensaje le falta el enlace para firmar.' using errcode = '22023'; end if;
  if p_paso_al_firmar is not null and not exists (select 1 from public.conta_crm_paso s where s.id = p_paso_al_firmar and s.embudo_id = g.embudo_id and s.archivado_at is null and s.cierre is distinct from 'perdido') then
    raise exception 'El paso al que pasa al firmar no es de este embudo.' using errcode = '22023';
  end if;
  -- El enlace de antes de ESTE documento deja de valer.
  update public.conta_crm_firma set estado = 'anulado' where archivo_id = f.archivo_id and estado = 'enviado';
  foreach c in array (select array_agg(distinct x) from unnest(p_canales) x) loop
    perform public.conta_crm_mandar_mensaje(f.registro_id, c, case when c = 'correo' then jsonb_build_object('asunto', nullif(btrim(coalesce(p_asunto, '')), '')) end, p_texto);
  end loop;
  update public.conta_crm_firma set estado = 'enviado', enviado_at = now(), canales = p_canales, paso_al_firmar = p_paso_al_firmar where id = f.id;
  if p_paso is not null and p_paso is distinct from g.paso_id then
    begin perform public.conta_crm_mover(g.id, p_paso); exception when others then v_no_pasa := sqlerrm; end;
  end if;
  return jsonb_build_object('no_pasa', v_no_pasa);
end $$;
revoke all on function public.conta_crm_firma_mandar(uuid, text[], text, text, uuid, uuid) from public, anon;
grant execute on function public.conta_crm_firma_mandar(uuid, text[], text, text, uuid, uuid) to authenticated;

create or replace function public.conta_crm_firma_sin_efecto(p_firma uuid) returns void
language plpgsql security definer set search_path = public as $$
declare f public.conta_crm_firma; g public.conta_crm_registro;
begin
  select * into f from public.conta_crm_firma where id = p_firma for update;
  select * into g from public.conta_crm_registro where id = f.registro_id;
  if g.id is null or not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, true) then raise exception 'Ese documento no está, o no puedes cambiarlo.' using errcode = '42501'; end if;
  if f.estado not in ('borrador', 'enviado') then raise exception 'Ese documento ya está %.', f.estado using errcode = '22023'; end if;
  update public.conta_crm_firma set estado = 'anulado' where id = f.id;
  if f.estado = 'enviado' then
    perform public.conta_crm_registrar_actividad(f.account_id, f.registro_id, 'nota', jsonb_build_object('texto', format('El enlace para firmar «%s» ya no vale.', f.titulo)), 'pantalla');
  end if;
end $$;
revoke all on function public.conta_crm_firma_sin_efecto(uuid) from public, anon;
grant execute on function public.conta_crm_firma_sin_efecto(uuid) to authenticated;

create or replace function public.conta_crm_firmas(p_registro uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare g public.conta_crm_registro;
begin
  select * into g from public.conta_crm_registro where id = p_registro;
  if g.id is null or not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, false) then raise exception 'Esa ficha no está, o no puedes verla.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'archivo_id', f.archivo_id, 'ruta', f.ruta, 'archivo_nombre', f.archivo_nombre, 'titulo', f.titulo, 'huella', f.huella, 'estado', f.estado,
           'empresa', coalesce(nullif(c.legal_name, ''), c.trade_name), 'canales', to_jsonb(f.canales), 'enviado_at', f.enviado_at, 'caduca_at', f.caduca_at, 'aperturas', f.aperturas, 'abierto_at', f.abierto_at,
           'token', case when f.estado = 'enviado' and f.caduca_at > now() then f.token end, 'firmado_at', f.firmado_at, 'nombre', f.firmante_nombre, 'documento', f.firmante_documento, 'cargo', f.firmante_cargo,
           'ip', f.firmante_ip, 'navegador', f.firmante_navegador) order by f.enviado_at desc)
      from public.conta_crm_firma f join public.company c on c.id = f.company_id where f.registro_id = g.id and f.enviado_at is not null), '[]'::jsonb);
end $$;
revoke all on function public.conta_crm_firmas(uuid) from public, anon;
grant execute on function public.conta_crm_firmas(uuid) to authenticated;

-- ── La página pública ──
create or replace function public.conta_crm_firma_ver(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.conta_crm_firma; co public.company; v_estado text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into f from public.conta_crm_firma where token = p_token;
  if f.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into co from public.company where id = f.company_id;
  v_estado := case when f.estado in ('firmado', 'anulado') then f.estado when f.caduca_at < now() then 'caducado' when f.estado = 'borrador' then 'borrador' else 'por_firmar' end;
  if v_estado = 'por_firmar' then update public.conta_crm_firma set aperturas = aperturas + 1, abierto_at = now() where id = f.id; end if;
  return jsonb_build_object('estado', v_estado, 'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color)
    || case when v_estado in ('por_firmar', 'borrador', 'firmado') then jsonb_build_object('titulo', f.titulo, 'archivo', f.archivo_nombre, 'huella', f.huella, 'caduca', f.caduca_at,
         -- La llave caduca con el enlace: pasado el plazo, la constancia se sigue viendo sin el documento.
         'ruta', case when f.caduca_at > now() then f.ruta end, 'descarga', case when f.caduca_at > now() then f.descarga end) else '{}'::jsonb end
    || case when v_estado = 'firmado' then jsonb_build_object('firmado', jsonb_build_object('at', f.firmado_at, 'nombre', f.firmante_nombre, 'documento', f.firmante_documento, 'cargo', f.firmante_cargo)) else '{}'::jsonb end;
end $$;
revoke all on function public.conta_crm_firma_ver(text) from public;
grant execute on function public.conta_crm_firma_ver(text) to anon, authenticated, service_role;

create or replace function public.conta_crm_firmar(p_token text, p_nombre text, p_documento text, p_cargo text, p_huella text, p_acepto boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f public.conta_crm_firma; g public.conta_crm_registro; v_quien uuid; v_h json; v_antes text := current_setting('conta_crm.origen', true);
  v_nombre text := left(regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g'), 140); v_doc text := upper(regexp_replace(coalesce(p_documento, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'Este enlace no está completo. Ábrelo otra vez desde el mensaje.' using errcode = '22023'; end if;
  select * into f from public.conta_crm_firma where token = p_token for update;
  if f.id is null then raise exception 'Este enlace no existe. Ábrelo otra vez desde el mensaje.' using errcode = 'P0002'; end if;
  if f.estado = 'firmado' then raise exception 'Este documento ya está firmado.' using errcode = '22023'; end if;
  if f.estado <> 'enviado' then raise exception 'Este documento ya no se puede firmar.' using errcode = '22023'; end if;
  if f.caduca_at < now() then raise exception 'Este enlace ha caducado. Pide otro a quien te lo mandó.' using errcode = '22023'; end if;
  if length(v_nombre) < 3 then raise exception 'Escribe el nombre y los apellidos de quien firma.' using errcode = '22023'; end if;
  if v_doc !~ '^[A-Z0-9]{5,20}$' or v_doc !~ '[0-9]' then raise exception 'Escribe el DNI, NIE o pasaporte de quien firma.' using errcode = '22023'; end if;
  if p_acepto is not true then raise exception 'Para firmar, marca que has leído el documento y lo aceptas.' using errcode = '22023'; end if;
  if p_huella is distinct from f.huella then raise exception 'El documento que has abierto no es el que te mandaron. No se ha firmado nada: avisa a quien te lo mandó.' using errcode = '22023'; end if;
  begin v_h := nullif(current_setting('request.headers', true), '')::json; exception when others then v_h := null; end;
  update public.conta_crm_firma set estado = 'firmado', firmado_at = now(), firmante_nombre = v_nombre, firmante_documento = v_doc, firmante_cargo = left(nullif(btrim(coalesce(p_cargo, '')), ''), 100),
         firmante_ip = left(btrim(split_part(coalesce(v_h->>'x-forwarded-for', v_h->>'x-real-ip', ''), ',', 1)), 64), firmante_navegador = left(v_h->>'user-agent', 300), texto_version = 'documento-es-1'
   where id = f.id;
  select * into g from public.conta_crm_registro where id = f.registro_id;
  v_quien := coalesce(g.responsable_id, f.creado_por);
  perform set_config('conta_crm.origen', 'automatizacion', true);
  insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen)
  values (f.account_id, f.registro_id, 'sistema', jsonb_build_object('firma', f.id, 'texto', format('%s ha firmado «%s» desde su enlace.', v_nombre, f.titulo)), 'firma');
  if v_quien is not null then
    perform public._conta_crm_avisar(f.account_id, v_quien, format('%s: %s ha firmado «%s».', g.titulo, v_nombre, f.titulo), 'registro', g.id, g.id);
  end if;
  -- Al paso elegido, solo hacia delante y si la ficha sigue abierta en ese embudo. La firma ya está: un dato que falte no la para.
  if g.archivado_at is null and exists (select 1 from public.conta_crm_paso d join public.conta_crm_paso h on h.embudo_id = d.embudo_id and h.id = g.paso_id
      where d.id = f.paso_al_firmar and d.archivado_at is null and h.cierre is null and (d.cierre = 'ganado' or d.orden > h.orden)) then
    begin perform public.conta_crm_mover(g.id, f.paso_al_firmar);
    exception when others then
      insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen) values (f.account_id, f.registro_id, 'sistema', jsonb_build_object('texto', 'Ha firmado, pero no se ha podido pasar de paso: ' || sqlerrm), 'firma');
    end;
  end if;
  perform set_config('conta_crm.origen', coalesce(v_antes, ''), true);
  return public.conta_crm_firma_ver(p_token);
end $$;
revoke all on function public.conta_crm_firmar(text, text, text, text, text, boolean) from public;
-- La llama la página pública: solo vale con el enlace, de 64 cifras al azar.
grant execute on function public.conta_crm_firmar(text, text, text, text, text, boolean) to anon, authenticated, service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
