-- supabase/migrations/20261226T0010_c47bxi_ren24_lista_para_presentar.sql
--
-- REN24 · PRESENTAR LAS RENTAS DE UNA VEZ (Julio, 25/12: «Un clic del despacho para todas»). Lo que guarda cada envío a Hacienda.
--   1. conta_renta_envio: cada fichero que alguien del despacho manda a Hacienda, quién, y qué contestó. Uno en marcha por renta: así no se presenta dos veces.
--   2. conta_renta_envio_abrir: comprueba y reserva. Sin el visto bueno del cliente a ese mismo resultado y modalidad, o sin pagar, no hay envío.
--   3. conta_renta_envio_cerrar: lo que contestó Hacienda. Con su CSV, la renta pasa a «Presentada». Si no se sabe, se queda «sin saber» y no deja repetir.
-- Las dos las llama solo el servidor (conta-renta-hacienda), con la persona que ha pulsado. Solo añade. No cambia ninguna fila, no cobra y no manda nada a nadie.
-- Vuelta atrás: supabase/vuelta-atras/20261226T0010_c47bxi_ren24_lista_para_presentar.down.sql

create table if not exists public.conta_renta_envio (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  declaracion_id uuid not null references public.conta_renta_declaracion(id) on delete restrict,
  visto_id uuid not null references public.conta_renta_visto(id) on delete restrict,
  resultado_cents bigint not null,
  modalidad text not null check (modalidad in ('individual', 'conjunta')),
  -- El fichero no se guarda: su huella, para saber cuál fue.
  huella text not null check (huella ~ '^[0-9a-f]{64}$'),
  estado text not null default 'enviando' check (estado in ('enviando', 'presentada', 'rechazada', 'sin_saber')),
  csv text check (csv is null or csv ~ '^[A-Z0-9]{8,32}$'),
  errores jsonb check (errores is null or jsonb_typeof(errores) = 'array'),
  -- El PDF de Hacienda en el almacén privado «conta-renta».
  ruta_pdf text,
  enviado_por uuid not null,
  enviado_at timestamptz not null default now(),
  cerrado_at timestamptz,
  check ((estado = 'presentada') = (csv is not null)),
  check ((estado = 'enviando') = (cerrado_at is null))
);
-- Una renta en marcha, presentada o sin saber no se vuelve a mandar.
create unique index if not exists conta_renta_envio_vivo on public.conta_renta_envio (declaracion_id) where estado <> 'rechazada';
create index if not exists conta_renta_envio_cuenta_idx on public.conta_renta_envio (account_id, enviado_at desc);
create index if not exists conta_renta_envio_visto_idx on public.conta_renta_envio (visto_id);
comment on table public.conta_renta_envio is 'REN24 · Cada envío de una renta a Hacienda: quién lo mandó y qué contestó. Sin el fichero ni datos fiscales.';
alter table public.conta_renta_envio enable row level security;
revoke all on public.conta_renta_envio from public, anon, authenticated;
grant all on public.conta_renta_envio to service_role;

-- ── Reservar ──
-- p_quien: la persona que ha pulsado, que la función ya ha comprobado que lleva Renta (conta_renta_fiscal_pedir con su sesión). Aquí se vuelve a mirar todo lo demás.
create or replace function public.conta_renta_envio_abrir(p_declaracion uuid, p_quien uuid, p_resultado_cents bigint, p_modalidad text, p_huella text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion; e public.conta_renta_envio; v uuid; v_id uuid; v_nif text; v_cobro text;
begin
  select * into d from public.conta_renta_declaracion where id = p_declaracion for update;
  if d.id is null or p_quien is null then raise exception 'RENTA · esta declaración no existe.' using errcode = '42501'; end if;
  if d.estado in ('presentada', 'rectificada') then raise exception 'RENTA · ya está presentada.' using errcode = '22023'; end if;
  select upper(regexp_replace(coalesce(p.tax_id, ''), '[^A-Za-z0-9]', '', 'g')) into v_nif from public.party p where p.id = d.titular_party_id and p.account_id = d.account_id;
  if coalesce(v_nif, '') !~ '^[A-Z0-9]{9}$' then raise exception 'RENTA · el cliente no tiene un NIF válido en su ficha.' using errcode = '22023'; end if;
  select x.* into e from public.conta_renta_envio x where x.declaracion_id = d.id and x.estado <> 'rechazada';
  -- Uno a medias: antes de mandar otra se le pregunta a Hacienda si ya la tiene.
  if e.id is not null then
    if e.estado = 'enviando' and e.enviado_at > now() - interval '5 minutes' then raise exception 'RENTA · se está presentando ahora mismo.' using errcode = '55P03'; end if;
    return jsonb_build_object('id', e.id, 'pendiente', true, 'nif', v_nif, 'ejercicio', d.ejercicio, 'cuenta', d.account_id);
  end if;
  select w.id into v from public.conta_renta_visto w where w.declaracion_id = d.id and w.retirado_at is null and w.aprobado_at is not null and w.resultado_cents = p_resultado_cents and w.modalidad = d.modalidad and p_modalidad = d.modalidad;
  if v is null then raise exception 'RENTA · no es el resultado que aprobó el cliente. Enséñasela otra vez.' using errcode = '22023'; end if;
  -- El cobro (contrato de la renta): solo se presenta pagada, o con su motivo apuntado. Mientras el cobro no exista, no se presenta ninguna.
  if to_regprocedure('public._conta_renta_cobro_estado(uuid)') is null then raise exception 'RENTA · falta el cobro de la renta: hasta que esté, no se presenta desde Sumied.' using errcode = '22023'; end if;
  execute 'select public._conta_renta_cobro_estado($1)::text' into v_cobro using d.id;
  if coalesce(v_cobro, '') not in ('pagada', 'no_hace_falta') then raise exception 'RENTA · está sin pagar.' using errcode = '22023'; end if;
  insert into public.conta_renta_envio (account_id, declaracion_id, visto_id, resultado_cents, modalidad, huella, enviado_por)
  values (d.account_id, d.id, v, p_resultado_cents, p_modalidad, p_huella, p_quien) returning id into v_id;
  return jsonb_build_object('id', v_id, 'pendiente', false, 'nif', v_nif, 'ejercicio', d.ejercicio, 'cuenta', d.account_id);
end $$;

-- ── Lo que contestó Hacienda ──
create or replace function public.conta_renta_envio_cerrar(p_envio uuid, p_estado text, p_csv text default null, p_errores jsonb default null, p_ruta_pdf text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare e public.conta_renta_envio; d public.conta_renta_declaracion; v_paso uuid;
begin
  select * into e from public.conta_renta_envio where id = p_envio for update;
  if e.id is null or e.estado not in ('enviando', 'sin_saber') then raise exception 'RENTA · ese envío ya está cerrado.' using errcode = '22023'; end if;
  if p_estado not in ('presentada', 'rechazada', 'sin_saber') or p_estado is null then raise exception 'RENTA · resultado no válido.' using errcode = '22023'; end if;
  update public.conta_renta_envio set estado = p_estado, csv = case when p_estado = 'presentada' then p_csv end, errores = p_errores, ruta_pdf = p_ruta_pdf, cerrado_at = now() where id = e.id;
  if p_estado <> 'presentada' then return; end if;
  select * into d from public.conta_renta_declaracion where id = e.declaracion_id for update;
  update public.conta_renta_declaracion set estado = 'presentada', resultado_cents = e.resultado_cents, justificante = p_csv, presentada_at = now(), presentada_sin_visto = null where id = d.id;
  select s.id into v_paso from public.conta_crm_registro r join public.conta_crm_paso s on s.embudo_id = r.embudo_id and s.clave = 'presentada' and s.archivado_at is null where r.id = d.crm_registro_id;
  if v_paso is not null then update public.conta_crm_registro set paso_id = v_paso where id = d.crm_registro_id and paso_id is distinct from v_paso; end if;
end $$;

-- El último envío de cada renta de un ejercicio, para la pantalla.
create or replace function public.conta_renta_envios(p_cuenta uuid, p_ejercicio integer)
returns table (id uuid, declaracion_id uuid, estado text, csv text, errores jsonb, ruta_pdf text, enviado_por uuid, enviado_at timestamptz, cerrado_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public._conta_renta_exigir(p_cuenta);
  return query select distinct on (x.declaracion_id) x.id, x.declaracion_id, x.estado, x.csv, x.errores, x.ruta_pdf, x.enviado_por, x.enviado_at, x.cerrado_at
    from public.conta_renta_envio x join public.conta_renta_declaracion d on d.id = x.declaracion_id
   where d.account_id = p_cuenta and d.ejercicio = p_ejercicio order by x.declaracion_id, x.enviado_at desc;
end $$;

revoke all on function public.conta_renta_envio_abrir(uuid, uuid, bigint, text, text), public.conta_renta_envio_cerrar(uuid, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.conta_renta_envio_abrir(uuid, uuid, bigint, text, text), public.conta_renta_envio_cerrar(uuid, text, text, jsonb, text) to service_role;
revoke all on function public.conta_renta_envios(uuid, integer) from public, anon;
grant execute on function public.conta_renta_envios(uuid, integer) to authenticated, service_role;
