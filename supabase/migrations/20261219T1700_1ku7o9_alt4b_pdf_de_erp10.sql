-- supabase/migrations/20261219T1700_1ku7o9_alt4b_pdf_de_erp10.sql
--
-- ALT4b · LO TRAÍDO DE ERP10 ENTRA CON SU PDF (Julio, 19/12 00:23: «que entren con sus PDF»). Solo AÑADE: una tabla, tres funciones
-- de la cola, un recuento y el despertador. Nada del camino del pedido; nada sobre lo que ya hay.
--
--   1. conta_estimacion_erp10_pdf: una fila por documento traído de ERP10 (emitida o recibida de estimación) con su clave de ERP10
--      (ejercicio, actividad, número), dónde quedó su PDF en conta-documentos y en qué estado va (pendiente, guardado, sin_pdf,
--      fallo) con su reintento. Única por empresa + libro + ejercicio + actividad + número.
--   2. La cola se alimenta SOLA desde conta_estimacion_erp10: todo documento traído (o casado) de ERP10 que NO tiene ya su PDF en
--      Sumied (recibida sin raw_document_url, emitida sin pdf_path). Así entran el alta de una empresa nueva, cada «Traer» y Anny,
--      sin tocar sus funciones. conta_estimacion_erp10_pdf_reclamar apunta lo que falta,
--      coge una tanda y la aparta 10 minutos.
--   3. conta_estimacion_erp10_pdf_apuntar: guardado (comprueba que el PDF está subido, su huella y su tamaño), sin_pdf (ERP10 no
--      lo tiene: no es un fallo) o fallo (reintento con espera creciente; a los 6 intentos se queda en «fallo» con su motivo).
--   4. conta_estimacion_erp10_pdf_recuento(empresa): «19 de 19 emitidas, 170 de 172 recibidas» para la comprobación del alta.
--   5. conta_estimacion_erp10_pdf_despertar y su cron de un minuto (solo en producción, con el cron_secret del Vault).
-- Nunca se sube nada a ERP10 desde aquí.

create table if not exists public.conta_estimacion_erp10_pdf (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  libro text not null check (libro in ('emitida', 'recibida')),
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  actividad integer not null check (actividad between 0 and 9999),
  numero integer not null check (numero > 0),
  -- customer_invoice.id (emitida) o supplier_invoice.id (recibida): lo que la pantalla tiene en la mano.
  documento_id uuid not null,
  storage_path text,
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  bytes integer check (bytes is null or bytes > 0),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'guardado', 'sin_pdf', 'fallo')),
  intentos integer not null default 0,
  ultimo_error text,
  siguiente_intento timestamptz,
  creado_en timestamptz not null default now(),
  cambiado_en timestamptz not null default now(),
  unique (company_id, libro, ejercicio, actividad, numero),
  constraint conta_estimacion_erp10_pdf_completo check ((estado = 'guardado') = (storage_path is not null and sha256 is not null and bytes is not null))
);
create index if not exists conta_estimacion_erp10_pdf_documento on public.conta_estimacion_erp10_pdf (documento_id);
create index if not exists conta_estimacion_erp10_pdf_pendiente on public.conta_estimacion_erp10_pdf (siguiente_intento) where estado = 'pendiente';
comment on table public.conta_estimacion_erp10_pdf is
  'ALT4b · El PDF que cada documento traído de ERP10 (emitida o recibida de estimación) tiene allí: dónde quedó en conta-documentos, o por qué no (sin_pdf: ERP10 no lo tiene; fallo: no se pudo tras 6 intentos). La alimenta conta_estimacion_erp10_pdf_reclamar; la baja conta-erp10-pdf. Nunca se sube nada a ERP10.';
alter table public.conta_estimacion_erp10_pdf enable row level security;
revoke all on public.conta_estimacion_erp10_pdf from public, anon, authenticated;
grant select on public.conta_estimacion_erp10_pdf to authenticated;
grant all on public.conta_estimacion_erp10_pdf to service_role;
drop policy if exists conta_estimacion_erp10_pdf_leer on public.conta_estimacion_erp10_pdf;
create policy conta_estimacion_erp10_pdf_leer on public.conta_estimacion_erp10_pdf for select to authenticated
  using (public.belongs_to_account(account_id));

create or replace function public.conta_estimacion_erp10_pdf_faltan()
returns table (account_id uuid, company_id uuid, tipo text, ejercicio integer, actividad integer, numero integer, documento_id uuid)
language sql stable security definer set search_path = public as $$
  select k.account_id, k.company_id, k.tipo, k.ejercicio, k.actividad, k.numero, k.documento_id
    from public.conta_estimacion_erp10 k
   where k.tipo in ('emitida', 'recibida')
     and not exists (select 1 from public.conta_estimacion_erp10_pdf p where p.company_id = k.company_id and p.libro = k.tipo
                      and p.ejercicio = k.ejercicio and p.actividad = k.actividad and p.numero = k.numero)
     and not exists (select 1 from public.supplier_invoice si where k.tipo = 'recibida' and si.id = k.documento_id and nullif(btrim(si.raw_document_url), '') is not null)
     and not exists (select 1 from public.customer_invoice ci where k.tipo = 'emitida' and ci.id = k.documento_id and nullif(btrim(ci.pdf_path), '') is not null)
$$;
comment on function public.conta_estimacion_erp10_pdf_faltan() is
  'ALT4b · Los documentos traídos o casados de ERP10 que aún no están en la cola y no tienen ya su PDF en Sumied.';
revoke all on function public.conta_estimacion_erp10_pdf_faltan() from public, anon, authenticated;
grant execute on function public.conta_estimacion_erp10_pdf_faltan() to service_role;

-- 2. Apuntar lo que falta y coger una tanda ------------------------------------------------------------------------------------
create or replace function public.conta_estimacion_erp10_pdf_reclamar(p_limite integer default 15)
returns table (company_id uuid, account_id uuid, libro text, ejercicio integer, actividad integer, numero integer)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform pg_advisory_xact_lock(hashtext('conta_estimacion_erp10_pdf_reclamar'));
  insert into public.conta_estimacion_erp10_pdf (account_id, company_id, libro, ejercicio, actividad, numero, documento_id, siguiente_intento)
  select f.account_id, f.company_id, f.tipo, f.ejercicio, f.actividad, f.numero, f.documento_id, now() from public.conta_estimacion_erp10_pdf_faltan() f
  on conflict (company_id, libro, ejercicio, actividad, numero) do nothing;
  return query
  with c as (
    select p.id from public.conta_estimacion_erp10_pdf p
     where p.estado = 'pendiente' and coalesce(p.siguiente_intento, now()) <= now()
     order by p.ejercicio desc, p.numero desc limit greatest(1, least(coalesce(p_limite, 15), 50))
     for update skip locked)
  update public.conta_estimacion_erp10_pdf p set siguiente_intento = now() + interval '10 minutes', cambiado_en = now()
    from c where p.id = c.id
  returning p.company_id, p.account_id, p.libro, p.ejercicio, p.actividad, p.numero;
end $$;
comment on function public.conta_estimacion_erp10_pdf_reclamar(integer) is
  'ALT4b · Apunta como pendientes los documentos de ERP10 que no tienen su PDF en Sumied (conta_estimacion_erp10_pdf_faltan), coge una tanda y la aparta 10 minutos. Solo el servidor (conta-erp10-pdf).';
revoke all on function public.conta_estimacion_erp10_pdf_reclamar(integer) from public, anon, authenticated;
grant execute on function public.conta_estimacion_erp10_pdf_reclamar(integer) to service_role;

-- 3. Lo hecho, lo que ERP10 no tiene y lo que ha fallado -----------------------------------------------------------------------
create or replace function public.conta_estimacion_erp10_pdf_apuntar(
  p_company uuid, p_libro text, p_ejercicio integer, p_actividad integer, p_numero integer,
  p_estado text, p_ruta text default null, p_sha256 text default null, p_bytes integer default null, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public, storage as $$
declare
  v_p public.conta_estimacion_erp10_pdf;
  v_obj record;
  v_n integer;
begin
  if p_estado not in ('guardado', 'sin_pdf', 'fallo') then raise exception 'Estado no válido: %.', p_estado using errcode = '22023'; end if;
  select * into v_p from public.conta_estimacion_erp10_pdf
   where company_id = p_company and libro = p_libro and ejercicio = p_ejercicio and actividad = p_actividad and numero = p_numero for update;
  if v_p.id is null then raise exception 'Ese documento no está en la cola de PDF.' using errcode = 'P0002'; end if;
  if v_p.estado = 'guardado' then return jsonb_build_object('estado', 'guardado', 'ya_estaba', true); end if;
  if p_estado = 'guardado' then
    if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'La huella del PDF no es un sha256.' using errcode = '22023'; end if;
    if p_ruta is distinct from format('%s/%s/erp10/%s/%s/%s/%s.pdf', v_p.account_id, v_p.company_id, v_p.libro, v_p.ejercicio, v_p.actividad, v_p.numero) then
      raise exception 'La ruta del PDF no es la de este documento.' using errcode = '22023';
    end if;
    select o.name, (o.metadata ->> 'size')::bigint as bytes into v_obj from storage.objects o where o.bucket_id = 'conta-documentos' and o.name = p_ruta;
    if v_obj.name is null then raise exception 'El PDF no está subido: no se apunta nada.' using errcode = 'P0002'; end if;
    if v_obj.bytes is not null and v_obj.bytes <> p_bytes then raise exception 'El PDF subido tiene % bytes y se dijeron %.', v_obj.bytes, p_bytes using errcode = '22023'; end if;
    update public.conta_estimacion_erp10_pdf set estado = 'guardado', storage_path = p_ruta, sha256 = p_sha256, bytes = p_bytes, ultimo_error = null,
           siguiente_intento = null, cambiado_en = now() where id = v_p.id;
    return jsonb_build_object('estado', 'guardado', 'ya_estaba', false);
  elsif p_estado = 'sin_pdf' then
    update public.conta_estimacion_erp10_pdf set estado = 'sin_pdf', ultimo_error = left(p_motivo, 200), siguiente_intento = null, cambiado_en = now() where id = v_p.id;
    return jsonb_build_object('estado', 'sin_pdf');
  end if;
  -- fallo: otra vez más tarde (10, 20, 30… minutos); a los 6 intentos se queda en «fallo» y se ve.
  v_n := v_p.intentos + 1;
  if v_n >= 6 then
    update public.conta_estimacion_erp10_pdf set estado = 'fallo', intentos = v_n, ultimo_error = left(p_motivo, 200), siguiente_intento = null, cambiado_en = now() where id = v_p.id;
    return jsonb_build_object('estado', 'fallo', 'intentos', v_n);
  end if;
  update public.conta_estimacion_erp10_pdf set intentos = v_n, ultimo_error = left(p_motivo, 200), siguiente_intento = now() + make_interval(mins => 10 * v_n), cambiado_en = now() where id = v_p.id;
  return jsonb_build_object('estado', 'pendiente', 'intentos', v_n);
end $$;
comment on function public.conta_estimacion_erp10_pdf_apuntar(uuid, text, integer, integer, integer, text, text, text, integer, text) is
  'ALT4b · Apunta el resultado de bajar un PDF de ERP10: guardado (comprueba ruta, tamaño y que está subido), sin_pdf o fallo (reintento con espera; a los 6, fallo). No cambia uno ya guardado. Solo el servidor.';
revoke all on function public.conta_estimacion_erp10_pdf_apuntar(uuid, text, integer, integer, integer, text, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.conta_estimacion_erp10_pdf_apuntar(uuid, text, integer, integer, integer, text, text, text, integer, text) to service_role;

-- 4. El recuento por libro, para la comprobación del alta ----------------------------------------------------------------------
create or replace function public.conta_estimacion_erp10_pdf_recuento(p_company uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(l.libro, l.r), '{}'::jsonb) from (
    select libro, jsonb_build_object('total', count(*), 'guardado', count(*) filter (where estado = 'guardado'),
           'pendiente', count(*) filter (where estado = 'pendiente'), 'sin_pdf', count(*) filter (where estado = 'sin_pdf'),
           'fallo', count(*) filter (where estado = 'fallo')) as r
      from public.conta_estimacion_erp10_pdf p
     where p.company_id = p_company and (auth.role() = 'service_role' or public.belongs_to_account(p.account_id))
     group by libro) l
$$;
comment on function public.conta_estimacion_erp10_pdf_recuento(uuid) is 'ALT4b · Cuántos PDF de ERP10 hay por libro y estado en una empresa. Para la comprobación del alta (regla 8).';
revoke all on function public.conta_estimacion_erp10_pdf_recuento(uuid) from public, anon;
grant execute on function public.conta_estimacion_erp10_pdf_recuento(uuid) to authenticated, service_role;

-- 5. Despertar al servidor cuando hay algo que hacer ---------------------------------------------------------------------------
create or replace function public.conta_estimacion_erp10_pdf_despertar()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_secreto text;
begin
  if not exists (select 1 from public.conta_estimacion_erp10_pdf p where p.estado = 'pendiente' and coalesce(p.siguiente_intento, now()) <= now())
     and not exists (select 1 from public.conta_estimacion_erp10_pdf_faltan())
  then
    return;
  end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-pdf.' using errcode = '55000'; end if;
  perform net.http_post(
    url := 'https://xzmpnchlguibclvxyynt.supabase.co/functions/v1/conta-erp10-pdf',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := '{}'::jsonb, timeout_milliseconds := 150000);
end $$;
comment on function public.conta_estimacion_erp10_pdf_despertar() is
  'ALT4b · Cada minuto (cron conta-erp10-pdf-despertar, solo en producción): si hay un PDF de ERP10 por bajar, llama a conta-erp10-pdf. Si falta el secreto, falla (cron lo apunta), no calla.';
revoke all on function public.conta_estimacion_erp10_pdf_despertar() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from vault.secrets where name = 'cron_secret') then
    if exists (select 1 from cron.job where jobname = 'conta-erp10-pdf-despertar') then perform cron.unschedule('conta-erp10-pdf-despertar'); end if;
    perform cron.schedule('conta-erp10-pdf-despertar', '* * * * *', $cron$select public.conta_estimacion_erp10_pdf_despertar()$cron$);
  end if;
end $$;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'conta_lectura') then grant select on table public.conta_estimacion_erp10_pdf to conta_lectura; end if;
end $$;
