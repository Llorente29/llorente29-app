-- supabase/migrations/20261129T0733_r24_recibo_mes.sql
--
-- R24 · paso 1 · El recibo del mes, con un solo estado (Julio, 29/11). Un recibo por cliente (su ficha), emisor (la
-- empresa: QBO Integrity o Anny Zerpa) y mes, que es una lista de control para el seguimiento desde Sumied y Bitrix24:
-- lo previsto, lo cobrado y lo devuelto de ese cliente en ese mes, con su vía. No es un documento para el cliente.
--
-- En noviembre y diciembre el dato bueno es el de GoCardless: el recibo sale de conta_gc_cobro (cada cobro de cada
-- suscripción de ese cliente en el mes: una por servicio y, en laboral, una por trabajador; por eso hay más cobros que
-- clientes), y suma lo cobrado por el banco (conta_banco_cobro, casado a su ficha) y con tarjeta
-- (conta_banco_cobro_tarjeta, casado a su ficha), con su vía. Un cobro de GoCardless de un cliente sin ficha no se
-- adivina: no hace recibo (la lectura de GoCardless ya lo lleva a «Pendiente de revisar», gocardless_sin_ficha).
--
-- No es conta_recibo: ése es el del G05 (el cargo que manda Sumied a GoCardless, con su clave y su portal), y el mandar
-- desde Sumied (Q09) no se toca aquí.
--
--   1 · conta_recibo_control (AÑADE): el recibo, con un solo estado
--         previsto → mandado → cobrado | devuelto → reclamado → pagado | incobrable.
--       Los cuatro primeros los pone GoCardless (y el banco); reclamado, pagado e incobrable, el recobro (pasos 2 y 3
--       del R24) y la persona, y GoCardless ya no los cambia. Lo que no se cargó (cancelado o rechazado por el
--       cliente) cuenta como devuelto con «sin cargo»: el recobro empieza igual por él.
--   2 · conta_recibo_control_evento (AÑADE): cada cambio de estado, con de dónde a dónde, en palabras, quién y cuándo.
--   3 · conta_recibos_control_igualar(empresa, mes) (AÑADE): rehace los recibos de un mes desde GoCardless y el banco. Lo
--       llama la lectura de GoCardless (conta-gocardless-leer) al acabar, para el mes de hoy y el siguiente. Solo el
--       servicio.
--   4 · Rellena noviembre y diciembre de las empresas con cobros de GoCardless (solo escribe en la tabla nueva).
--
-- Solo añade. No toca conta_recibo, el cobro, GoCardless, el banco ni las facturas. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261129T0733_r24_recibo_mes.down.sql

-- 1 · El recibo del mes
create table if not exists public.conta_recibo_control (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  company_id       uuid not null references public.company(id) on delete cascade,
  party_id         uuid not null,
  mes              text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  estado           text not null check (estado in ('previsto', 'mandado', 'cobrado', 'devuelto', 'reclamado', 'pagado', 'incobrable')),
  previsto_cent    integer not null default 0 check (previsto_cent >= 0),
  mandado_cent     integer not null default 0 check (mandado_cent >= 0),
  cobrado_cent     integer not null default 0 check (cobrado_cent >= 0),
  devuelto_cent    integer not null default 0 check (devuelto_cent >= 0),
  sin_cargo        boolean not null default false,
  devuelto_el      date,
  motivo_devuelto  text,
  lineas           jsonb not null default '[]'::jsonb check (jsonb_typeof(lineas) = 'array'),
  igualado_at      timestamptz not null default now(),
  cambiado_at      timestamptz not null default now(),
  unique (company_id, party_id, mes)
);
create index if not exists conta_recibo_control_empresa on public.conta_recibo_control (company_id, mes, estado);
comment on table public.conta_recibo_control is
  'R24 · El recibo del mes de un cliente con su emisor: lista de control de lo previsto, cobrado y devuelto (GoCardless, banco y tarjeta), con un solo estado: previsto → mandado → cobrado | devuelto → reclamado → pagado | incobrable. Lo rehace conta_recibos_control_igualar; reclamado, pagado e incobrable no los cambia GoCardless. No es conta_recibo (el del G05).';
alter table public.conta_recibo_control enable row level security;
drop policy if exists conta_recibo_control_leer on public.conta_recibo_control;
create policy conta_recibo_control_leer on public.conta_recibo_control for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recibo_control from anon;
grant select on public.conta_recibo_control to authenticated;
grant all on public.conta_recibo_control to service_role;

-- 2 · Lo que le pasa a cada recibo
create table if not exists public.conta_recibo_control_evento (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.accounts(id) on delete cascade,
  company_id  uuid not null references public.company(id) on delete cascade,
  recibo_id   uuid not null references public.conta_recibo_control(id) on delete cascade,
  de          text check (de is null or de in ('previsto', 'mandado', 'cobrado', 'devuelto', 'reclamado', 'pagado', 'incobrable')),
  a           text not null check (a in ('previsto', 'mandado', 'cobrado', 'devuelto', 'reclamado', 'pagado', 'incobrable')),
  texto       text not null check (length(trim(texto)) > 0),
  quien       text,
  cuando      timestamptz not null default now()
);
create index if not exists conta_recibo_control_evento_recibo on public.conta_recibo_control_evento (recibo_id, cuando);
comment on table public.conta_recibo_control_evento is 'R24 · Cada cambio de estado de un recibo del mes, en palabras: de dónde a dónde, quién (o «GoCardless») y cuándo.';
alter table public.conta_recibo_control_evento enable row level security;
drop policy if exists conta_recibo_control_evento_leer on public.conta_recibo_control_evento;
create policy conta_recibo_control_evento_leer on public.conta_recibo_control_evento for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recibo_control_evento from anon;
grant select on public.conta_recibo_control_evento to authenticated;
grant all on public.conta_recibo_control_evento to service_role;

-- 3 · Rehacer los recibos de un mes desde GoCardless y el banco
create or replace function public.conta_recibos_control_igualar(p_company uuid, p_mes text)
returns jsonb language plpgsql security definer set search_path = public as $igualar$
declare
  v_cuenta uuid;
  v_ini date;
  v_fin date;
  v_nuevos int := 0;
  v_cambiados int := 0;
  v_total int := 0;
  r record;
  v_viejo public.conta_recibo_control;
  v_id uuid;
  v_estado text;
begin
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'No existe la empresa.' using errcode = '22023'; end if;
  v_ini := (p_mes || '-01')::date;
  v_fin := (v_ini + interval '1 month')::date;

  for r in
    with gc as (
      select coalesce(cc.party_id, en.party_id) party_id, g.gc_id, g.estado, g.importe, g.fecha, g.motivo_es, s.nombre concepto,
        case
          when g.estado in ('pending_submission', 'pending_customer_approval') then 'previsto'
          when g.estado = 'submitted' then 'mandado'
          when g.estado in ('confirmed', 'paid_out') then 'cobrado'
          when g.estado in ('cancelled', 'customer_approval_denied') then 'sin_cargo'
          when g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled') then 'devuelto'
          else 'previsto'
        end clase
      from public.conta_gc_cobro g
      left join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
      left join lateral (select x.party_id from public.conta_cobro_cliente x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.party_id is not null limit 1) cc on true
      left join lateral (select x.party_id from public.conta_gc_enlace x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.estado = 'atado' and x.party_id is not null limit 1) en on true
      left join public.conta_gc_suscripcion s on s.company_id = g.company_id and s.gc_id = g.suscripcion_gc_id
      where g.company_id = p_company and g.fecha >= v_ini and g.fecha < v_fin
    ),
    lineas as (
      select party_id, 'gocardless' via, gc_id id, clase, round(importe * 100)::int cent, fecha, motivo_es, concepto, estado estado_gc from gc where party_id is not null
      union all
      select b.party_id, b.via, 'mov:' || b.movement_id::text, 'cobrado', round(b.importe * 100)::int, b.fecha, null, null, null
        from public.conta_banco_cobro b
        where b.company_id = p_company and b.mes = v_ini and b.estado = 'casado' and b.party_id is not null and b.via not in ('tarjeta', 'otra')
      union all
      select t.party_id, 'tarjeta', 'tpv:' || to_char(t.pagado_en at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '|' || to_char(t.importe, 'FM999999990.00'), 'cobrado', round(t.importe * 100)::int,
          (t.pagado_en at time zone 'Europe/Madrid')::date, null, null, null
        from public.conta_banco_cobro_tarjeta t
        where t.company_id = p_company and t.estado = 'casado' and t.party_id is not null
          and (t.pagado_en at time zone 'Europe/Madrid')::date >= v_ini and (t.pagado_en at time zone 'Europe/Madrid')::date < v_fin
    )
    select party_id,
      coalesce(sum(cent) filter (where clase = 'previsto'), 0)::int previsto_cent,
      coalesce(sum(cent) filter (where clase = 'mandado'), 0)::int mandado_cent,
      coalesce(sum(cent) filter (where clase = 'cobrado'), 0)::int cobrado_cent,
      coalesce(sum(cent) filter (where clase in ('devuelto', 'sin_cargo')), 0)::int devuelto_cent,
      (bool_or(clase = 'sin_cargo') and not bool_or(clase = 'devuelto')) sin_cargo,
      min(fecha) filter (where clase in ('devuelto', 'sin_cargo')) devuelto_el,
      (array_agg(motivo_es order by fecha) filter (where clase in ('devuelto', 'sin_cargo') and motivo_es is not null))[1] motivo,
      case
        when bool_or(clase in ('devuelto', 'sin_cargo')) then 'devuelto'
        when bool_or(clase = 'previsto') then 'previsto'
        when bool_or(clase = 'mandado') then 'mandado'
        else 'cobrado'
      end estado,
      jsonb_agg(jsonb_build_object('via', via, 'id', id, 'clase', clase, 'cent', cent, 'fecha', fecha, 'motivo', motivo_es, 'concepto', concepto, 'estado_gc', estado_gc)
        order by fecha, via, id) lineas
    from lineas group by party_id
  loop
    v_total := v_total + 1;
    select * into v_viejo from public.conta_recibo_control where company_id = p_company and party_id = r.party_id and mes = p_mes;
    if not found then
      insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, previsto_cent, mandado_cent, cobrado_cent, devuelto_cent, sin_cargo, devuelto_el, motivo_devuelto, lineas)
        values (v_cuenta, p_company, r.party_id, p_mes, r.estado, r.previsto_cent, r.mandado_cent, r.cobrado_cent, r.devuelto_cent, r.sin_cargo, r.devuelto_el, r.motivo, r.lineas)
        returning id into v_id;
      insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
        values (v_cuenta, p_company, v_id, null, r.estado, 'Recibo de ' || p_mes || ': ' || r.estado || ', según GoCardless y el banco.', 'GoCardless');
      v_nuevos := v_nuevos + 1;
    else
      -- Reclamado, pagado e incobrable los pone el recobro o la persona: GoCardless ya no los cambia (sí las cifras).
      v_estado := case when v_viejo.estado in ('reclamado', 'pagado', 'incobrable') then v_viejo.estado else r.estado end;
      update public.conta_recibo_control set estado = v_estado, previsto_cent = r.previsto_cent, mandado_cent = r.mandado_cent, cobrado_cent = r.cobrado_cent,
          devuelto_cent = r.devuelto_cent, sin_cargo = r.sin_cargo, devuelto_el = r.devuelto_el, motivo_devuelto = r.motivo, lineas = r.lineas, igualado_at = now(),
          cambiado_at = case when v_estado <> v_viejo.estado then now() else cambiado_at end
        where id = v_viejo.id;
      if v_estado <> v_viejo.estado then
        insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
          values (v_cuenta, p_company, v_viejo.id, v_viejo.estado, v_estado, 'Pasa de ' || v_viejo.estado || ' a ' || v_estado || ', según GoCardless y el banco.', 'GoCardless');
        v_cambiados := v_cambiados + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('mes', p_mes, 'recibos', v_total, 'nuevos', v_nuevos, 'cambiados', v_cambiados,
    'frase', format('Recibos de %s: %s (%s nuevos, %s cambian de estado).', p_mes, v_total, v_nuevos, v_cambiados));
end $igualar$;
revoke all on function public.conta_recibos_control_igualar(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_recibos_control_igualar(uuid, text) to service_role;
comment on function public.conta_recibos_control_igualar(uuid, text) is
  'R24 · Rehace los recibos de un mes (AAAA-MM) de una empresa desde GoCardless (conta_gc_cobro, con la ficha de Clientes y cuotas o el enlace atado) y lo cobrado por el banco y con tarjeta casado a su ficha. No cambia reclamado, pagado ni incobrable. Apunta cada cambio de estado. Solo el servicio (la lectura de GoCardless).';

-- 4 · Noviembre y diciembre, ya rellenos (solo escribe en la tabla nueva).
do $rellenar$ declare v_c uuid; begin
  for v_c in select distinct g.company_id from public.conta_gc_cobro g where g.fecha >= date '2026-11-01' and g.fecha < date '2027-01-01' loop
    perform public.conta_recibos_control_igualar(v_c, '2026-11');
    perform public.conta_recibos_control_igualar(v_c, '2026-12');
  end loop;
end $rellenar$;
