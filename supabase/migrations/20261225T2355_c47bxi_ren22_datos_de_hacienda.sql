-- supabase/migrations/20261225T2355_c47bxi_ren22_datos_de_hacienda.sql
--
-- REN22 · LOS DATOS FISCALES DE HACIENDA, EN CADA RENTA (Julio, 25/12: «Lo que planteas tiene demasiadas intervenciones manuales»).
--   1. conta_renta_fiscal: lo último que ha dicho Hacienda de cada declarante, o por qué no lo ha dado (domicilio sin confirmar, sin permiso…).
--   2. conta_renta_fiscal_pedir: de quién se piden, con el NIF de su ficha. La llama conta-renta-hacienda con la sesión de la persona.
--   3. conta_renta_fiscal_guardar y conta_renta_fiscales: guardarlo y leerlo.
-- Solo añade. No cambia ninguna fila, no llama a Hacienda y no manda nada a nadie. Ni claves ni certificados.
-- Vuelta atrás: supabase/vuelta-atras/20261225T2355_c47bxi_ren22_datos_de_hacienda.down.sql

create table if not exists public.conta_renta_fiscal (
  persona_id uuid primary key references public.conta_renta_persona(id) on delete cascade,
  account_id uuid not null,
  declaracion_id uuid not null references public.conta_renta_declaracion(id) on delete cascade,
  -- Lo último que sí dio Hacienda, y cuándo: un fallo de después no lo borra.
  datos jsonb check (datos is null or (jsonb_typeof(datos) = 'object' and pg_column_size(datos) < 1000000)),
  datos_at timestamptz,
  -- El último intento: sin motivo, salió bien.
  motivo text check (motivo in ('domicilio', 'sin_permiso', 'no_identificado', 'no_disponible')),
  mensaje text check (length(mensaje) between 1 and 300),
  pedido_at timestamptz not null default now(),
  pedido_por uuid default auth.uid(),
  check ((datos is null) = (datos_at is null)),
  check (datos is not null or motivo is not null)
);
create index if not exists conta_renta_fiscal_declaracion_idx on public.conta_renta_fiscal (declaracion_id);
comment on table public.conta_renta_fiscal is 'REN22 · Los datos fiscales que Hacienda da de cada declarante de una renta, o por qué no los da.';
alter table public.conta_renta_fiscal enable row level security;
revoke all on public.conta_renta_fiscal from public, anon, authenticated;
grant all on public.conta_renta_fiscal to service_role;

create or replace function public.conta_renta_fiscal_pedir(p_declaracion uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d public.conta_renta_declaracion;
begin
  d := public._conta_renta_suya(p_declaracion);
  if d.estado in ('presentada', 'rectificada') then raise exception 'RENTA · ya está presentada: no hay nada que traer.' using errcode = '22023'; end if;
  -- Del cónyuge, solo si es cliente: su NIF sale de su ficha.
  return jsonb_build_object('cuenta', d.account_id, 'ejercicio', d.ejercicio, 'personas', coalesce((
    select jsonb_agg(jsonb_build_object('id', q.id, 'papel', q.papel, 'nif', case when x.nif ~ '^[A-Z0-9]{9}$' then x.nif end) order by q.orden)
      from public.conta_renta_persona q
      left join public.party p on p.id = coalesce(q.party_id, case when q.papel = 'declarante' then d.titular_party_id end) and p.account_id = d.account_id
      cross join lateral (select regexp_replace(regexp_replace(upper(coalesce(p.tax_id, '')), '[^A-Z0-9]', '', 'g'), '^ES([A-Z0-9]{9})$', '\1') as nif) x
     where q.declaracion_id = d.id and (q.papel = 'declarante' or (q.papel = 'conyuge' and p.id is not null))), '[]'::jsonb));
end $$;

create or replace function public.conta_renta_fiscal_guardar(p_declaracion uuid, p_persona uuid, p_datos jsonb, p_motivo text default null, p_mensaje text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion;
begin
  d := public._conta_renta_suya(p_declaracion);
  if d.estado in ('presentada', 'rectificada') then raise exception 'RENTA · ya está presentada: no se cambia.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_renta_persona q where q.id = p_persona and q.declaracion_id = d.id and q.papel in ('declarante', 'conyuge')) then
    raise exception 'RENTA · esa persona no declara en esta renta.' using errcode = '22023';
  end if;
  if (p_datos is null) = (p_motivo is null) then raise exception 'RENTA · o los datos de Hacienda, o por qué no los da.' using errcode = '22023'; end if;
  insert into public.conta_renta_fiscal as f (persona_id, account_id, declaracion_id, datos, datos_at, motivo, mensaje)
  values (p_persona, d.account_id, d.id, p_datos, case when p_datos is not null then now() end, p_motivo, case when p_motivo is not null then left(nullif(btrim(p_mensaje), ''), 300) end)
  on conflict (persona_id) do update set datos = coalesce(excluded.datos, f.datos), datos_at = coalesce(excluded.datos_at, f.datos_at), motivo = excluded.motivo, mensaje = excluded.mensaje,
    pedido_at = now(), pedido_por = auth.uid();
end $$;

-- Las de un ejercicio, sin los datos; con p_declaracion, solo esa y con ellos.
create or replace function public.conta_renta_fiscales(p_cuenta uuid, p_ejercicio integer, p_declaracion uuid default null)
returns table (declaracion_id uuid, persona_id uuid, papel text, datos jsonb, datos_at timestamptz, motivo text, mensaje text, pedido_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._conta_renta_exigir(p_cuenta);
  return query select f.declaracion_id, f.persona_id, q.papel, case when p_declaracion is not null then f.datos end, f.datos_at, f.motivo, f.mensaje, f.pedido_at
    from public.conta_renta_fiscal f join public.conta_renta_declaracion d on d.id = f.declaracion_id join public.conta_renta_persona q on q.id = f.persona_id
   where d.account_id = p_cuenta and d.ejercicio = p_ejercicio and (p_declaracion is null or d.id = p_declaracion);
end $$;

revoke all on function public.conta_renta_fiscal_pedir(uuid), public.conta_renta_fiscal_guardar(uuid, uuid, jsonb, text, text), public.conta_renta_fiscales(uuid, integer, uuid) from public, anon;
grant execute on function public.conta_renta_fiscal_pedir(uuid), public.conta_renta_fiscal_guardar(uuid, uuid, jsonb, text, text), public.conta_renta_fiscales(uuid, integer, uuid) to authenticated, service_role;
