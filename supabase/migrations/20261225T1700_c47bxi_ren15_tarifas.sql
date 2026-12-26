-- supabase/migrations/20261225T1700_c47bxi_ren15_tarifas.sql
--
-- REN15 · LAS TARIFAS DE RENTA, QUE SE PUEDEN CAMBIAR (Julio, 25/12: «los precios se han de poder modificar»).
--   1. conta_renta_tarifa: la tabla de precios de un ejercicio. Cada vez que se guarda es una fila nueva: vale la última y queda quién la cambió.
--      Sin ninguna guardada valen las del ejercicio anterior y, si tampoco, las que aprobó Julio el 24 y el 25/12 (_conta_renta_tarifa).
--   2. conta_renta_precio: lo que una persona decide de UNA renta: qué precio le toca, si es la segunda de su familia, o un precio puesto a mano.
--      El puesto a mano no se mueve aunque cambien las tarifas.
--   3. conta_renta_precios: el precio de cada renta y de dónde sale. Con IVA. Si cumple dos casos, el más alto. Si se apuntó algo que Sumied no calcula,
--      no hay precio hasta que lo pone una persona.
-- Solo añade. No cobra ni factura nada, y no escribe en las cuotas: solo mira si el autónomo tiene alguna viva. No cambia ninguna fila.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1700_c47bxi_ren15_tarifas.down.sql

create table if not exists public.conta_renta_tarifa (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  ejercicio integer not null check (ejercicio between 2020 and 2100),
  -- { reserva_hasta, precios: { clase: { reserva, despues } }, conjunta_cents, familia_pct }: lo comprueba conta_renta_tarifa_guardar.
  tarifa jsonb not null check (jsonb_typeof(tarifa) = 'object'),
  guardada_por uuid default auth.uid(),
  guardada_at timestamptz not null default clock_timestamp()
);
comment on table public.conta_renta_tarifa is 'REN15 · Los precios de Renta de un ejercicio, con IVA. Cada cambio es una fila: vale la última.';
create index if not exists conta_renta_tarifa_vale_idx on public.conta_renta_tarifa (account_id, ejercicio, guardada_at desc);

create table if not exists public.conta_renta_precio (
  declaracion_id uuid primary key references public.conta_renta_declaracion(id) on delete cascade,
  account_id uuid not null,
  -- Nula: la que propone Sumied.
  clase text check (clase in ('sencilla', 'inversiones', 'autonomo_cuota', 'autonomo', 'trabajador')),
  familia boolean not null default false,
  -- Con IVA. Puesto, manda sobre la tabla.
  fijo_cents bigint check (fijo_cents between 0 and 1000000),
  motivo text check (length(motivo) <= 300),
  cambiado_por uuid default auth.uid(),
  cambiado_at timestamptz not null default clock_timestamp()
);
comment on table public.conta_renta_precio is 'REN15 · Lo que una persona ha decidido del precio de una renta. Sin fila, el que sale de las tarifas.';
create index if not exists conta_renta_precio_cuenta_idx on public.conta_renta_precio (account_id);

-- Nadie las toca directamente: solo por sus funciones.
alter table public.conta_renta_tarifa enable row level security;
alter table public.conta_renta_precio enable row level security;
revoke all on public.conta_renta_tarifa, public.conta_renta_precio from public, anon, authenticated;
grant all on public.conta_renta_tarifa, public.conta_renta_precio to service_role;

-- La que vale. «de»: guardada (en ese ejercicio), anterior (la del último guardado antes, con su día en el año que toca) o fabrica.
create or replace function public._conta_renta_tarifa(p_cuenta uuid, p_ejercicio integer) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(
    (select t.tarifa || jsonb_build_object('de', case when t.ejercicio = p_ejercicio then 'guardada' else 'anterior' end, 'guardada_at', t.guardada_at, 'guardada_por', t.guardada_por,
              'reserva_hasta', ((t.tarifa ->> 'reserva_hasta')::date + make_interval(years => p_ejercicio - t.ejercicio))::date)
       from public.conta_renta_tarifa t where t.account_id = p_cuenta and t.ejercicio <= p_ejercicio order by t.ejercicio desc, t.guardada_at desc, t.id limit 1),
    jsonb_build_object('de', 'fabrica', 'reserva_hasta', make_date(p_ejercicio + 1, 3, 19), 'conjunta_cents', 3500, 'familia_pct', 20, 'precios', jsonb_build_object(
      'sencilla', jsonb_build_object('reserva', 5500, 'despues', 6500), 'inversiones', jsonb_build_object('reserva', 10500, 'despues', 12000),
      'autonomo_cuota', jsonb_build_object('reserva', 9500, 'despues', 11000), 'autonomo', jsonb_build_object('reserva', 16500, 'despues', 19000),
      'trabajador', jsonb_build_object('reserva', 5000, 'despues', 5000))))
$$;

create or replace function public.conta_renta_tarifa(p_cuenta uuid, p_ejercicio integer) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._conta_renta_exigir(p_cuenta);
  if p_ejercicio is null or p_ejercicio not between 2020 and 2100 then raise exception 'RENTA · ese ejercicio no vale.' using errcode = '22023'; end if;
  return public._conta_renta_tarifa(p_cuenta, p_ejercicio);
end $$;

-- p_antes: el guardada_at de la que se tenía delante (nulo si no había); si otra persona ha guardado después, no se pisa.
create or replace function public.conta_renta_tarifa_guardar(p_cuenta uuid, p_ejercicio integer, p_tarifa jsonb, p_antes timestamptz default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_clase text; v_uno text; v_precios jsonb := '{}'::jsonb; v_dia date; v_limpia jsonb;
begin
  perform public._conta_renta_exigir(p_cuenta);
  if p_ejercicio is null or p_ejercicio not between 2020 and 2100 then raise exception 'RENTA · ese ejercicio no vale.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_renta_tarifa:' || p_cuenta::text, 0));
  if (public._conta_renta_tarifa(p_cuenta, p_ejercicio) ->> 'guardada_at')::timestamptz is distinct from p_antes then
    raise exception 'RENTA · otra persona ha cambiado las tarifas mientras tanto. Vuelve a cargar la página.' using errcode = '40001';
  end if;
  foreach v_clase in array array['sencilla', 'inversiones', 'autonomo_cuota', 'autonomo', 'trabajador'] loop
    foreach v_uno in array array['reserva', 'despues'] loop
      if coalesce(p_tarifa -> 'precios' -> v_clase ->> v_uno, '') !~ '^\d{1,7}$' or (p_tarifa -> 'precios' -> v_clase ->> v_uno)::bigint > 1000000 then
        raise exception 'RENTA · falta un precio, o no vale: entre 0 y 10.000 €.' using errcode = '22023';
      end if;
    end loop;
    v_precios := v_precios || jsonb_build_object(v_clase, jsonb_build_object('reserva', (p_tarifa -> 'precios' -> v_clase ->> 'reserva')::bigint, 'despues', (p_tarifa -> 'precios' -> v_clase ->> 'despues')::bigint));
  end loop;
  if coalesce(p_tarifa ->> 'conjunta_cents', '') !~ '^\d{1,7}$' or (p_tarifa ->> 'conjunta_cents')::bigint > 1000000 then raise exception 'RENTA · el suplemento de la conjunta no vale: entre 0 y 10.000 €.' using errcode = '22023'; end if;
  if coalesce(p_tarifa ->> 'familia_pct', '') !~ '^\d{1,3}$' or (p_tarifa ->> 'familia_pct')::integer > 100 then raise exception 'RENTA · el descuento de familia va de 0 a 100 %%.' using errcode = '22023'; end if;
  begin
    v_dia := (p_tarifa ->> 'reserva_hasta')::date;
  exception when others then v_dia := null; end;
  if v_dia is null or v_dia not between make_date(p_ejercicio, 1, 1) and make_date(p_ejercicio + 2, 12, 31) then raise exception 'RENTA · el último día para reservar no vale para la renta de %.', p_ejercicio using errcode = '22023'; end if;
  v_limpia := jsonb_build_object('reserva_hasta', v_dia, 'precios', v_precios, 'conjunta_cents', (p_tarifa ->> 'conjunta_cents')::bigint, 'familia_pct', (p_tarifa ->> 'familia_pct')::integer);
  insert into public.conta_renta_tarifa (account_id, ejercicio, tarifa) values (p_cuenta, p_ejercicio, v_limpia);
  return public._conta_renta_tarifa(p_cuenta, p_ejercicio);
end $$;

-- El precio de cada renta del ejercicio (o de una sola), con sus partes. total_cents nulo: lo tiene que poner una persona.
create or replace function public.conta_renta_precios(p_cuenta uuid, p_ejercicio integer, p_declaracion uuid default null)
returns table (declaracion_id uuid, clase text, propuesta text, reservada boolean, dia date, base_cents bigint, conjunta_cents bigint, familia boolean, familia_cents bigint,
               fijo_cents bigint, total_cents bigint, a_mano boolean, motivo text, cambiado_at timestamptz, cambiado_por uuid)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare t jsonb; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_mes date := date_trunc('month', now() at time zone 'Europe/Madrid')::date;
begin
  perform public._conta_renta_exigir(p_cuenta);
  t := public._conta_renta_tarifa(p_cuenta, p_ejercicio);
  return query
    with d as (
      select x.id, x.modalidad, x.titular_party_id, k.confirmada_at is not null hecha, coalesce((k.confirmada_at at time zone 'Europe/Madrid')::date, v_hoy) dia,
             z.clase puesta, coalesce(z.familia, false) familia, z.fijo_cents, z.motivo, z.cambiado_at, z.cambiado_por
        from public.conta_renta_declaracion x
        left join public.conta_renta_confirmada k on k.declaracion_id = x.id
        left join public.conta_renta_precio z on z.declaracion_id = x.id
       where x.account_id = p_cuenta and x.ejercicio = p_ejercicio and (p_declaracion is null or x.id = p_declaracion)),
    i as (
      select p.declaracion_id id,
             bool_or(coalesce(btrim(p.datos -> 'ingresos' ->> 'aparte'), '') <> '') aparte,
             bool_or(coalesce(p.datos -> 'ingresos' -> 'listas' -> 'casas', '[]'::jsonb) @> '[{"uso": "alquilada"}]'::jsonb
                     or coalesce(p.datos -> 'ingresos' -> 'listas' -> 'ventas' -> 0, 'null'::jsonb) <> 'null'::jsonb) inversiones,
             bool_or(coalesce(p.datos -> 'ingresos' -> 'sueltos' ->> 'ingresosSinLibros', '0') <> '0') sin_libros
        from public.conta_renta_persona p join d on d.id = p.declaracion_id where p.papel in ('declarante', 'conyuge') group by 1),
    s as (
      select d.*, coalesce(i.aparte, false) aparte, coalesce(i.inversiones, false) inversiones,
             coalesce(i.sin_libros, false) or exists (select 1 from public.conta_despacho_empresa e join public.company_tax_profile f on f.company_id = e.company_id and f.account_id = e.account_id
                                                       where e.account_id = p_cuenta and e.party_id = d.titular_party_id and f.tax_regime in ('directa_normal', 'directa_simplificada', 'objetiva')) autonomo,
             exists (select 1 from public.conta_linea l where l.account_id = p_cuenta and l.party_id = d.titular_party_id and l.tipo = 'cuota' and l.desde <= v_mes
                        and (l.hasta is null or l.hasta >= v_mes) and (l.baja_el is null or l.baja_el >= v_mes)) cuota,
             case when d.dia <= (t ->> 'reserva_hasta')::date then 'reserva' else 'despues' end cuando
        from d left join i on i.id = d.id),
    q as (
      -- Los casos que cumple, y de ellos el más caro.
      select s.*, (select c.clase from (values ('sencilla', true, 1), ('inversiones', s.inversiones, 2), ('autonomo_cuota', s.autonomo and s.cuota, 3), ('autonomo', s.autonomo and not s.cuota, 4)) c(clase, cumple, n)
                    where c.cumple order by (t -> 'precios' -> c.clase ->> s.cuando)::bigint desc, c.n desc limit 1) propuesta
        from s),
    r as (
      select q.*, coalesce(q.puesta, q.propuesta) vale, (t -> 'precios' -> coalesce(q.puesta, q.propuesta) ->> q.cuando)::bigint base, case when q.modalidad = 'conjunta' then (t ->> 'conjunta_cents')::bigint else 0 end conjunta,
             q.aparte and q.puesta is null and q.fijo_cents is null falta
        from q)
    select r.id, r.vale, r.propuesta, r.cuando = 'reserva', r.dia, r.base, r.conjunta, r.familia, case when r.familia then round((r.base + r.conjunta) * (t ->> 'familia_pct')::numeric / 100)::bigint else 0 end,
           r.fijo_cents, case when r.falta then null else coalesce(r.fijo_cents, r.base + r.conjunta - case when r.familia then round((r.base + r.conjunta) * (t ->> 'familia_pct')::numeric / 100)::bigint else 0 end) end,
           r.falta, r.motivo, r.cambiado_at, r.cambiado_por
      from r;
end $$;

-- Lo que una persona decide de una renta. Todo nulo y sin familia: vuelve al que sale de las tarifas.
create or replace function public.conta_renta_precio_poner(p_declaracion uuid, p_clase text, p_familia boolean, p_fijo_cents bigint, p_motivo text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion;
begin
  select * into d from public.conta_renta_declaracion where id = p_declaracion for update;
  if d.id is null or not public.conta_renta_puedo(d.account_id) then raise exception 'RENTA · esta declaración no existe o no es de este despacho.' using errcode = '42501'; end if;
  if p_clase is not null and p_clase not in ('sencilla', 'inversiones', 'autonomo_cuota', 'autonomo', 'trabajador') then raise exception 'RENTA · ese precio no está en las tarifas.' using errcode = '22023'; end if;
  if p_fijo_cents is not null and p_fijo_cents not between 0 and 1000000 then raise exception 'RENTA · el precio va de 0 a 10.000 €.' using errcode = '22023'; end if;
  if length(p_motivo) > 300 then raise exception 'RENTA · el motivo es demasiado largo.' using errcode = '22023'; end if;
  if p_clase is null and p_fijo_cents is null and not coalesce(p_familia, false) then
    delete from public.conta_renta_precio where declaracion_id = d.id;
    return;
  end if;
  insert into public.conta_renta_precio as z (declaracion_id, account_id, clase, familia, fijo_cents, motivo)
  values (d.id, d.account_id, p_clase, coalesce(p_familia, false), p_fijo_cents, case when p_fijo_cents is not null then nullif(btrim(p_motivo), '') end)
  on conflict (declaracion_id) do update set clase = excluded.clase, familia = excluded.familia, fijo_cents = excluded.fijo_cents, motivo = excluded.motivo, cambiado_por = auth.uid(), cambiado_at = clock_timestamp();
end $$;

revoke all on function public._conta_renta_tarifa(uuid, integer) from public, anon, authenticated;
revoke all on function public.conta_renta_tarifa(uuid, integer), public.conta_renta_tarifa_guardar(uuid, integer, jsonb, timestamptz), public.conta_renta_precios(uuid, integer, uuid),
  public.conta_renta_precio_poner(uuid, text, boolean, bigint, text) from public, anon;
grant execute on function public.conta_renta_tarifa(uuid, integer), public.conta_renta_tarifa_guardar(uuid, integer, jsonb, timestamptz), public.conta_renta_precios(uuid, integer, uuid),
  public.conta_renta_precio_poner(uuid, text, boolean, bigint, text) to authenticated, service_role;

-- Los permisos de ERP10: las tablas y las funciones nuevas, clasificadas.
do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso in ('conta_renta_tarifa', 'conta_renta_precio') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
