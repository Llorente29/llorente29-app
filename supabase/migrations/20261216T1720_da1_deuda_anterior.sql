-- supabase/migrations/20261216T1720_da1_deuda_anterior.sql
-- cambia: public.conta_recibos_control_igualar · prueba: supabase/staging/sql/20261216_da1_deuda_anterior_prueba.sql
-- cambia: public.conta_impagados · prueba: supabase/staging/sql/20261216_da1_deuda_anterior_prueba.sql
--
-- DA1 · LA DEUDA ANTERIOR, A MANO Y POR CLIENTE (Julio, 16/12 11:11, en tarjeta). Las cartas de cobro del 16/12 piden lo
-- que se debe de antes de noviembre (meses de julio a octubre, un Impuesto de Sociedades, un IRPF de 2024…) y Sumied solo
-- sabe lo devuelto de GoCardless desde el 01/11/2026 (IMPAGADOS_DESDE): esa deuda no estaba y no había forma de cargarla.
-- Ahora se apunta a mano, cliente a cliente, con su concepto, y se suma al recobro como lo devuelto:
--
--   1. AÑADE la tabla conta_deuda_anterior (empresa, cliente, concepto, día de origen —antes del 01/11/2026—, importe,
--      factura de ERP10 si la tiene y nota; quitar es apuntar quién y por qué, nunca borrar). Se lee con RLS de la cuenta;
--      se escribe solo por sus funciones (admin o encargado con permiso en la empresa, _conta_gestoria_puede).
--   2. AÑADE conta_deuda_anterior_lista, _guardar, _quitar y _cobrada. «Cobrada» es «cobrado por otra vía» con el id
--      «deuda:<id>» (conta_gc_cobro_otra_via, sin cambiarla): el sitio único que dice si algo devuelto está pagado
--      (_conta_cuota_devuelta_pagada) ya la entiende, y su disparador e9f rehace los recibos. Guardar y quitar rehacen los
--      recibos de la empresa desde diciembre en ese momento.
--   3. CAMBIA en caliente, con la misma firma, conta_recibos_control_igualar: desde diciembre, la deuda sin pagar es una
--      línea más del recibo de cada mes (vía «deuda», arrastrada, sin recargo), como lo devuelto de meses anteriores. Así
--      cuenta en lo arrastrado del recibo, en su estado y en el tope del aviso y del enlace (_conta_recobro_tope). Lo
--      demás, byte a byte como estaba (y un recibo con solo deuda anterior, «transferencia» en vez de «GoCardless»).
--   4. CAMBIA en caliente, con la misma firma, conta_impagados: la deuda es una cuota más (estado «deuda_anterior»), en el
--      recibo más antiguo vivo del cliente, con su concepto. El motor (impagados.ts) la cuenta como devuelta sin recargo:
--      entra en «Te deben», en el informe y en los avisos sin que nada más tenga que saberlo.
--
-- No es facturación: cobrar una deuda anterior no hace factura (la de su día está en ERP10; si no la hay, se hace a mano).
-- Respaldo de las dos funciones antes de cambiarlas (_respaldar_funcion); la vuelta atrás las restaura de ahí.
-- No cambia ninguna fila al aplicarse ni manda nada a nadie. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T1720_da1_deuda_anterior.down.sql

-- 1 · La tabla ---------------------------------------------------------------------------------------------------------------
create table if not exists public.conta_deuda_anterior (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  concepto text not null check (length(btrim(concepto)) between 1 and 200),
  -- El día de origen de la deuda: antes del 01/11/2026 (lo de después ya lo sabe Sumied por GoCardless y el banco).
  origen date not null check (origen < date '2026-11-01' and origen >= date '2015-01-01'),
  cent integer not null check (cent > 0 and cent <= 10000000),
  factura text check (factura is null or length(factura) <= 40),
  nota text check (nota is null or length(nota) <= 500),
  creado_por uuid,
  creado_por_nombre text,
  creado_at timestamptz not null default now(),
  quitada_at timestamptz,
  quitada_por_nombre text,
  quitada_motivo text
);
create index if not exists conta_deuda_anterior_empresa on public.conta_deuda_anterior (company_id, party_id) where quitada_at is null;
alter table public.conta_deuda_anterior enable row level security;
drop policy if exists conta_deuda_anterior_leer on public.conta_deuda_anterior;
create policy conta_deuda_anterior_leer on public.conta_deuda_anterior for select using (public.belongs_to_account(account_id));
revoke insert, update, delete on public.conta_deuda_anterior from anon, authenticated;
grant select on public.conta_deuda_anterior to authenticated;
comment on table public.conta_deuda_anterior is 'DA1 (16/12): deuda de antes del 01/11/2026 apuntada a mano por cliente; se suma al recobro como lo devuelto. Pagada = conta_gc_cobro_otra_via con gc_id «deuda:<id>».';

-- 2 · Las funciones de la pantalla -------------------------------------------------------------------------------------------

-- La deuda de una empresa (viva, cobrada y quitada) y sus clientes para elegir.
create or replace function public.conta_deuda_anterior_lista(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) or not public._acc_empresa_ok(p_company) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'deudas', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', d.id, 'party_id', d.party_id, 'cliente', coalesce(nullif(btrim(p.name), ''), 'Cliente sin nombre'), 'nif', p.tax_id,
          'concepto', d.concepto, 'origen', d.origen, 'cent', d.cent, 'factura', d.factura, 'nota', d.nota,
          'creado_at', d.creado_at, 'creado_por', d.creado_por_nombre,
          'quitada_at', d.quitada_at, 'quitada_por', d.quitada_por_nombre, 'quitada_motivo', d.quitada_motivo,
          'cobrada_el', o.fecha, 'cobrada_via', o.via, 'cobrada_por', o.quien_name)
        order by d.quitada_at is not null, o.fecha is not null, p.name, d.origen)
        from public.conta_deuda_anterior d
        join public.party p on p.id = d.party_id
        left join public.conta_gc_cobro_otra_via o on o.company_id = d.company_id and o.gc_id = 'deuda:' || d.id::text
       where d.company_id = p_company), '[]'::jsonb),
    -- Los clientes de la empresa (los mismos que casa K14: CRM, cobros y GoCardless).
    'clientes', coalesce((
      with c as (
        select g.party_id from public.conta_gestoria_cliente g where g.account_id = v_cuenta and g.emisor_segun_crm = p_company
        union select k.party_id from public.conta_cobro_cliente k where k.company_id = p_company
        union select k.party_id from public.conta_gc_cliente k where k.company_id = p_company and k.party_id is not null)
      select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', coalesce(nullif(btrim(p.name), ''), 'Cliente sin nombre'), 'nif', p.tax_id) order by p.name)
        from public.party p join c on c.party_id = p.id where p.account_id = v_cuenta), '[]'::jsonb));
end $$;
revoke all on function public.conta_deuda_anterior_lista(uuid) from public, anon;
grant execute on function public.conta_deuda_anterior_lista(uuid) to authenticated;

-- Apuntar una deuda anterior. Devuelve su id y la frase (regla 8: con contenido).
create or replace function public.conta_deuda_anterior_guardar(p_company uuid, p_party uuid, p_concepto text, p_origen date, p_importe numeric,
                                                               p_factura text default null, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); v_id uuid; v_nombre text; v_cent int;
begin
  select coalesce(nullif(btrim(name), ''), 'Cliente sin nombre') into v_nombre from public.party where id = p_party and account_id = v_cuenta;
  if v_nombre is null then raise exception 'Ese cliente no es de esta cuenta.' using errcode = 'P0002'; end if;
  if nullif(btrim(coalesce(p_concepto, '')), '') is null then raise exception 'Di de qué es la deuda (el concepto).' using errcode = '22023'; end if;
  if p_origen is null then raise exception 'Di de cuándo es la deuda.' using errcode = '22023'; end if;
  if p_origen >= date '2026-11-01' then
    raise exception 'Desde el 01/11/2026 lo devuelto ya lo trae GoCardless y el banco: aquí solo va lo de antes.' using errcode = '22023';
  end if;
  v_cent := round(coalesce(p_importe, 0) * 100);
  if v_cent <= 0 then raise exception 'El importe tiene que ser mayor que cero.' using errcode = '22023'; end if;
  insert into public.conta_deuda_anterior (account_id, company_id, party_id, concepto, origen, cent, factura, nota, creado_por, creado_por_nombre)
  values (v_cuenta, p_company, p_party, btrim(p_concepto), p_origen, v_cent, nullif(btrim(coalesce(p_factura, '')), ''), nullif(btrim(coalesce(p_nota, '')), ''),
          auth.uid(), public.conta_nombre_actor())
  returning id into v_id;
  perform public._conta_recibos_control_rehacer_desde(p_company, date '2026-12-01');
  return jsonb_build_object('id', v_id,
    'frase', format('Apuntado: %s debe %s de «%s» (de %s). Ya cuenta en «Te deben» y en sus avisos.',
      v_nombre, public._conta_gestoria_euros(v_cent / 100.0), btrim(p_concepto), to_char(p_origen, 'MM/YYYY')));
end $$;
revoke all on function public.conta_deuda_anterior_guardar(uuid, uuid, text, date, numeric, text, text) from public, anon;
grant execute on function public.conta_deuda_anterior_guardar(uuid, uuid, text, date, numeric, text, text) to authenticated;

-- Quitarla (apuntada por error): queda escrita, con quién y por qué; deja de contar.
create or replace function public.conta_deuda_anterior_quitar(p_company uuid, p_id uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_d public.conta_deuda_anterior; v_nombre text;
begin
  perform public._conta_gestoria_puede(p_company);
  if nullif(btrim(coalesce(p_motivo, '')), '') is null then raise exception 'Di por qué se quita.' using errcode = '22023'; end if;
  update public.conta_deuda_anterior set quitada_at = now(), quitada_por_nombre = public.conta_nombre_actor(), quitada_motivo = btrim(p_motivo)
   where id = p_id and company_id = p_company and quitada_at is null
  returning * into v_d;
  if v_d.id is null then raise exception 'Esa deuda no está o ya estaba quitada.' using errcode = 'P0002'; end if;
  select coalesce(nullif(btrim(name), ''), 'Cliente sin nombre') into v_nombre from public.party where id = v_d.party_id;
  perform public._conta_recibos_control_rehacer_desde(p_company, date '2026-12-01');
  return jsonb_build_object('frase', format('Quitado: los %s de «%s» de %s ya no cuentan.', public._conta_gestoria_euros(v_d.cent / 100.0), v_d.concepto, v_nombre));
end $$;
revoke all on function public.conta_deuda_anterior_quitar(uuid, uuid, text) from public, anon;
grant execute on function public.conta_deuda_anterior_quitar(uuid, uuid, text) to authenticated;

-- Cobrada por otra vía (transferencia o efectivo, con su día). Deshacer: conta_gc_cobro_otra_via_quitar con «deuda:<id>».
create or replace function public.conta_deuda_anterior_cobrada(p_company uuid, p_id uuid, p_via text, p_fecha date, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); v_d public.conta_deuda_anterior; v_nombre text;
begin
  select * into v_d from public.conta_deuda_anterior where id = p_id and company_id = p_company and quitada_at is null;
  if v_d.id is null then raise exception 'Esa deuda no está (o está quitada).' using errcode = 'P0002'; end if;
  if p_via not in ('transferencia', 'efectivo') then raise exception 'Di si se cobró por transferencia o en efectivo.' using errcode = '22023'; end if;
  if p_fecha is null then raise exception 'Di qué día se cobró.' using errcode = '22023'; end if;
  if p_fecha > public.conta_hoy() then raise exception 'El día del cobro no puede ser de después de hoy.' using errcode = '22023'; end if;
  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota, quien, quien_name)
  values (p_company, 'deuda:' || p_id::text, v_cuenta, p_via, p_fecha, nullif(btrim(coalesce(p_nota, '')), ''), auth.uid(), public.conta_nombre_actor())
  on conflict (company_id, gc_id) do update set via = excluded.via, fecha = excluded.fecha, nota = excluded.nota, quien = excluded.quien,
    quien_name = excluded.quien_name, cuando = now();
  select coalesce(nullif(btrim(name), ''), 'Cliente sin nombre') into v_nombre from public.party where id = v_d.party_id;
  return jsonb_build_object('frase', format('Guardado: %s pagó los %s de «%s» %s el %s. Ya no sale en «Te deben» ni en sus avisos.',
    v_nombre, public._conta_gestoria_euros(v_d.cent / 100.0), v_d.concepto, case p_via when 'transferencia' then 'por transferencia' else 'en efectivo' end,
    to_char(p_fecha, 'DD/MM/YYYY')));
end $$;
revoke all on function public.conta_deuda_anterior_cobrada(uuid, uuid, text, date, text) from public, anon;
grant execute on function public.conta_deuda_anterior_cobrada(uuid, uuid, text, date, text) to authenticated;

-- 3 y 4 · Las dos funciones que cambian, con respaldo --------------------------------------------------------------------------
select public._respaldar_funcion('public.conta_recibos_control_igualar(uuid,text)', '20261216T1720_da1_deuda_anterior');
select public._respaldar_funcion('public.conta_impagados(uuid,date)', '20261216T1720_da1_deuda_anterior');

create or replace function public.conta_recibos_control_igualar(p_company uuid, p_mes text)
returns jsonb language plpgsql security definer set search_path = public as $igualar$
declare
  v_cuenta uuid;
  v_ini date;
  v_fin date;
  -- A19 · La lista empieza en diciembre de 2026; lo devuelto se arrastra desde el 01/11 (el banco de QBO, en Sumied).
  v_lista boolean;
  v_desde_arrastre constant date := date '2026-11-01';
  v_recargo constant int := 200;
  v_nuevos int := 0;
  v_cambiados int := 0;
  v_total int := 0;
  v_anulados int := 0;
  v_vistos uuid[] := '{}';
  r record;
  v_viejo public.conta_recibo_control;
  v_id uuid;
  v_estado text;
  -- A19c · Por qué está anulado un recibo cuyas cuotas del mes están todas anuladas en GoCardless.
  v_motivo_anuladas constant text := 'Sus cuotas de este mes están anuladas en GoCardless (canceladas antes de cobrarse): no es deuda.';
begin
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'No existe la empresa.' using errcode = '22023'; end if;
  v_ini := (p_mes || '-01')::date;
  v_fin := (v_ini + interval '1 month')::date;
  v_lista := p_mes >= '2026-12';

  for r in
    with gc as (
      select coalesce(cc.party_id, en.party_id) party_id, g.gc_id, g.estado, g.importe, g.fecha, g.motivo_es, g.causa, g.suscripcion_gc_id,
        case when v_lista then coalesce(s.nombre, g.descripcion) else s.nombre end concepto,
        case
          when g.estado in ('pending_submission', 'pending_customer_approval') then 'previsto'
          when g.estado = 'submitted' then 'mandado'
          when g.estado in ('confirmed', 'paid_out') then 'cobrado'
          -- A19c · Desde diciembre, «cancelled» (cancelada antes de cobrarse) es ANULADA: la anula la gestoría a
          -- propósito y no es deuda. La línea se queda (se ve como «Anulada»), pero no cuenta en lo devuelto ni en el estado.
          when v_lista and g.estado = 'cancelled' then 'anulada'
          when g.estado in ('cancelled', 'customer_approval_denied') then 'sin_cargo'
          when g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled') then 'devuelto'
          else 'previsto'
        end clase,
        -- E9b · paso 5 · La cuota devuelta (o sin cargo) del mes, pagada después con SU dinero: el banco casado a ella (K14),
        -- «pagado por otra vía» o un cargo nuevo de GoCardless por ella. El único sitio que lo decide es
        -- _conta_cuota_devuelta_pagada (A19b), el mismo de lo arrastrado y de conta_impagados. Noviembre, como estaba.
        pg.el pagado_el, pg.via pagado_via
      from public.conta_gc_cobro g
      left join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
      left join lateral (select x.party_id from public.conta_cobro_cliente x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.party_id is not null limit 1) cc on true
      left join lateral (select x.party_id from public.conta_gc_enlace x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.estado = 'atado' and x.party_id is not null limit 1) en on true
      left join public.conta_gc_suscripcion s on s.company_id = g.company_id and s.gc_id = g.suscripcion_gc_id
      left join lateral (select x.el, x.via from public._conta_cuota_devuelta_pagada(g.company_id, g.gc_id) x
                          where v_lista and g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled', 'customer_approval_denied')) pg on true
      where g.company_id = p_company and g.fecha >= v_ini and g.fecha < v_fin
    ),
    -- A19 · Lo devuelto de meses anteriores y su pago, si lo hay. A19b: solo con el dinero que paga ESA cuota
    -- (_conta_cuota_devuelta_pagada: «pagado por otra vía», el banco casado a ella o un cargo nuevo de GoCardless por
    -- ella). La cuota siguiente de la misma suscripción es la del mes siguiente: ya no cuenta como pago. Lo pagado antes de
    -- empezar el mes no se arrastra. Devuelta es cualquier estado de devolución de GoCardless (también los «settled»).
    devueltas as (
      select coalesce(cc.party_id, en.party_id) party_id, b.gc_id, b.importe, b.fecha, b.motivo_es, b.causa, b.suscripcion_gc_id,
        coalesce(s.nombre, b.descripcion) concepto, pg.el pagado_el, pg.via pagado_via
      from public.conta_gc_cobro b
      left join public.conta_gc_mandato m on m.company_id = b.company_id and m.gc_id = b.mandato_gc_id
      left join lateral (select x.party_id from public.conta_cobro_cliente x where x.company_id = b.company_id and x.gc_cliente_id = m.gc_cliente_id and x.party_id is not null limit 1) cc on true
      left join lateral (select x.party_id from public.conta_gc_enlace x where x.company_id = b.company_id and x.gc_cliente_id = m.gc_cliente_id and x.estado = 'atado' and x.party_id is not null limit 1) en on true
      left join public.conta_gc_suscripcion s on s.company_id = b.company_id and s.gc_id = b.suscripcion_gc_id
      left join lateral (select x.el, x.via from public._conta_cuota_devuelta_pagada(b.company_id, b.gc_id) x) pg on true
      where v_lista and b.company_id = p_company and b.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled')
        and b.fecha >= v_desde_arrastre and b.fecha < v_ini
        and (pg.el is null or pg.el >= v_ini)
    ),
    -- DA1 (16/12) · La DEUDA ANTERIOR a noviembre, apuntada a mano por cliente (conta_deuda_anterior): lo que Sumied no
    -- tiene porque es de antes del 01/11 o de fuera de GoCardless (Julio, 16/12 11:11). Se arrastra a cada recibo desde el
    -- mes en que se apunta hasta que se paga con SU dinero (_conta_cuota_devuelta_pagada con su id «deuda:…»: «cobrado
    -- por otra vía» o el banco casado a ella), como lo devuelto. Sin recargo: si se quiere cobrar, va en su importe.
    deudas as (
      select d.party_id, 'deuda:' || d.id::text id, d.cent, d.origen, d.concepto, pg.el pagado_el, pg.via pagado_via
        from public.conta_deuda_anterior d
        left join lateral (select x.el, x.via from public._conta_cuota_devuelta_pagada(d.company_id, 'deuda:' || d.id::text) x) pg on true
       where v_lista and d.company_id = p_company and d.quitada_at is null
         and (d.creado_at at time zone 'Europe/Madrid')::date < v_fin
         and (pg.el is null or pg.el >= v_ini)
    ),
    lineas as (
      select party_id, 'gocardless' via, gc_id id, clase, round(importe * 100)::int cent, fecha, motivo_es, concepto, estado estado_gc,
          causa, suscripcion_gc_id suscripcion, false arrastrado, null::text origen, 0 recargo, pagado_el, pagado_via
        from gc where party_id is not null
      union all
      select b.party_id, b.via, 'mov:' || b.movement_id::text, 'cobrado', round(b.importe * 100)::int, b.fecha, null, null, null,
          null, null, false, null, 0, null, null
        from public.conta_banco_cobro b
        where b.company_id = p_company and b.mes = v_ini and b.estado = 'casado' and b.party_id is not null and b.via not in ('tarjeta', 'otra')
      union all
      select t.party_id, 'tarjeta', 'tpv:' || to_char(t.pagado_en at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '|' || to_char(t.importe, 'FM999999990.00'), 'cobrado', round(t.importe * 100)::int,
          (t.pagado_en at time zone 'Europe/Madrid')::date, null, null, null, null, null, false, null, 0, null, null
        from public.conta_banco_cobro_tarjeta t
        where t.company_id = p_company and t.estado = 'casado' and t.party_id is not null
          and (t.pagado_en at time zone 'Europe/Madrid')::date >= v_ini and (t.pagado_en at time zone 'Europe/Madrid')::date < v_fin
      union all
      select d.party_id, 'gocardless', d.gc_id, case when d.pagado_el is not null and d.pagado_el < v_fin then 'pagado' else 'devuelto' end,
          round(d.importe * 100)::int, d.fecha, d.motivo_es, d.concepto, null, d.causa, d.suscripcion_gc_id, true, to_char(d.fecha, 'YYYY-MM'), v_recargo,
          case when d.pagado_el < v_fin then d.pagado_el end, case when d.pagado_el < v_fin then d.pagado_via end
        from devueltas d where d.party_id is not null
      union all
      select d.party_id, 'deuda', d.id, case when d.pagado_el is not null and d.pagado_el < v_fin then 'pagado' else 'devuelto' end,
          d.cent, d.origen, null, d.concepto, null, null, null, true, to_char(d.origen, 'YYYY-MM'), 0,
          case when d.pagado_el < v_fin then d.pagado_el end, case when d.pagado_el < v_fin then d.pagado_via end
        from deudas d
    )
    select party_id,
      coalesce(sum(cent) filter (where clase = 'previsto' and not arrastrado), 0)::int previsto_cent,
      coalesce(sum(cent) filter (where clase = 'mandado' and not arrastrado), 0)::int mandado_cent,
      coalesce(sum(cent) filter (where clase = 'cobrado' and not arrastrado), 0)::int cobrado_cent,
      coalesce(sum(cent) filter (where clase in ('devuelto', 'sin_cargo') and not arrastrado), 0)::int devuelto_cent,
      coalesce(sum(cent) filter (where clase = 'devuelto' and arrastrado), 0)::int arrastrado_cent,
      coalesce(sum(recargo) filter (where clase = 'devuelto' and arrastrado), 0)::int recargo_cent,
      coalesce(bool_or(clase = 'sin_cargo' and not arrastrado) and not bool_or(clase = 'devuelto' and not arrastrado), false) sin_cargo,
      min(fecha) filter (where clase in ('devuelto', 'sin_cargo') and not arrastrado) devuelto_el,
      coalesce((array_agg(motivo_es order by fecha) filter (where clase in ('devuelto', 'sin_cargo') and not arrastrado and motivo_es is not null))[1],
        (array_agg(motivo_es order by fecha) filter (where clase = 'devuelto' and arrastrado and motivo_es is not null))[1]) motivo,
      max(fecha) filter (where clase = 'cobrado' and not arrastrado) cobrado_el,
      case
        when bool_or(via = 'gocardless' and not arrastrado and clase <> 'anulada') then 'gocardless'
        when bool_or(via in ('transferencia', 'traspaso', 'cajero') and not arrastrado) then 'transferencia'
        when bool_or(via = 'bizum' and not arrastrado) then 'bizum'
        when bool_or(via = 'tarjeta' and not arrastrado) then 'tarjeta'
        when bool_or(arrastrado and via = 'gocardless') then 'gocardless'
        -- DA1 · Solo deuda anterior: se paga por transferencia (no hay cargo de GoCardless).
        when bool_or(arrastrado) then 'transferencia'
      end forma_pago,
      -- E9b · paso 5 · Devuelto, solo lo que aún se debe: una devuelta del mes sin su pago, o una arrastrada sin pagar. Si
      -- TODAS las devueltas del mes están pagadas con su dinero (y no queda nada previsto ni en curso), el recibo está
      -- PAGADO; con una sola sin pagar (pago parcial), sigue devuelto. Antes de diciembre no hay pagado_el: como estaba.
      case
        when bool_or(clase in ('devuelto', 'sin_cargo') and (arrastrado or pagado_el is null)) then 'devuelto'
        when bool_or(clase = 'previsto' and not arrastrado) then 'previsto'
        when bool_or(clase = 'mandado' and not arrastrado) then 'mandado'
        when bool_or(clase in ('devuelto', 'sin_cargo') and not arrastrado) then 'pagado'
        when bool_or(not arrastrado and clase <> 'anulada') then 'cobrado'
        -- A19c · Lo arrastrado ya pagado con su dinero, y nada más que anuladas: pagado. Solo anuladas: anulado (sin cifras).
        when bool_or(arrastrado) then 'pagado'
        else 'anulado'
      end estado,
      -- E9b · paso 5 · El día y la vía del último pago de lo devuelto del mes (para su historial).
      max(pagado_el) filter (where clase in ('devuelto', 'sin_cargo') and not arrastrado) pagado_el,
      (array_agg(pagado_via order by pagado_el desc) filter (where clase in ('devuelto', 'sin_cargo') and not arrastrado and pagado_via is not null))[1] pagado_via,
    -- A19c · Las anuladas no suman en ninguna cifra (los filtros de arriba solo cogen previsto, mandado, cobrado,
    -- devuelto y sin cargo). Antes de diciembre, las líneas como hasta hoy (noviembre no se toca); desde diciembre, con lo que añade el A19.
      jsonb_agg(case when v_lista then
          jsonb_strip_nulls(jsonb_build_object('causa', causa, 'suscripcion', suscripcion, 'arrastrado', case when arrastrado then true end, 'origen', origen,
            'recargo', case when arrastrado then recargo end, 'pagado_el', pagado_el, 'pagado_via', pagado_via))
          || jsonb_build_object('via', via, 'id', id, 'clase', clase, 'cent', cent, 'fecha', fecha, 'motivo', motivo_es, 'concepto', concepto, 'estado_gc', estado_gc)
        else jsonb_build_object('via', via, 'id', id, 'clase', clase, 'cent', cent, 'fecha', fecha, 'motivo', motivo_es, 'concepto', concepto, 'estado_gc', estado_gc) end
        order by arrastrado, fecha, via, id) lineas
    from lineas group by party_id
  loop
    v_total := v_total + 1;
    v_vistos := v_vistos || r.party_id;
    select * into v_viejo from public.conta_recibo_control where company_id = p_company and party_id = r.party_id and mes = p_mes;
    if not found then
      insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, previsto_cent, mandado_cent, cobrado_cent, devuelto_cent, sin_cargo, devuelto_el, motivo_devuelto, lineas,
          forma_pago, arrastrado_cent, recargo_cent, cobrado_el, anulado_motivo)
        values (v_cuenta, p_company, r.party_id, p_mes, r.estado, r.previsto_cent, r.mandado_cent, r.cobrado_cent, r.devuelto_cent, r.sin_cargo, r.devuelto_el, r.motivo, r.lineas,
          case when v_lista then r.forma_pago end, case when v_lista then r.arrastrado_cent end, case when v_lista then r.recargo_cent end, case when v_lista then r.cobrado_el end,
          case when r.estado = 'anulado' then v_motivo_anuladas end)
        returning id into v_id;
      insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
        values (v_cuenta, p_company, v_id, null, r.estado,
          case when v_lista then 'Recibo de ' || p_mes || ': ' || public.conta_recibo_estado_en_palabras(r.estado) || ', según GoCardless y el banco.'
               else 'Recibo de ' || p_mes || ': ' || r.estado || ', según GoCardless y el banco.' end, 'GoCardless');
      v_nuevos := v_nuevos + 1;
    else
      -- Reclamado e incobrable los pone el recobro o la persona: GoCardless ya no los cambia (sí las cifras).
      -- E9b · paso 5 · Pagado se queda pagado salvo que, desde diciembre, vuelva a deber (el pago que lo pagaba ya no está:
      -- K14 lo descasó o se quitó «pagado por otra vía»): el estado guardado dice siempre lo que hay. Antes de diciembre, como estaba.
      v_estado := case
        when v_viejo.estado in ('reclamado', 'incobrable') then v_viejo.estado
        when v_viejo.estado = 'pagado' and (not v_lista or r.estado <> 'devuelto') then v_viejo.estado
        else r.estado end;
      update public.conta_recibo_control set estado = v_estado, previsto_cent = r.previsto_cent, mandado_cent = r.mandado_cent, cobrado_cent = r.cobrado_cent,
          devuelto_cent = r.devuelto_cent, sin_cargo = r.sin_cargo, devuelto_el = r.devuelto_el, motivo_devuelto = r.motivo, lineas = r.lineas, igualado_at = now(),
          forma_pago = case when v_lista then coalesce(r.forma_pago, v_viejo.forma_pago) else v_viejo.forma_pago end,
          arrastrado_cent = case when v_lista then r.arrastrado_cent else v_viejo.arrastrado_cent end,
          recargo_cent = case when v_lista then r.recargo_cent else v_viejo.recargo_cent end,
          cobrado_el = case when v_lista then r.cobrado_el else v_viejo.cobrado_el end,
          anulado_motivo = case when v_estado = 'anulado' then v_motivo_anuladas end,
          cambiado_at = case when v_estado <> v_viejo.estado then now() else cambiado_at end
        where id = v_viejo.id;
      if v_estado <> v_viejo.estado then
        insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
          values (v_cuenta, p_company, v_viejo.id, v_viejo.estado, v_estado,
            case when v_lista and v_estado = 'pagado' and r.pagado_el is not null
                   then 'Pasa de ' || public.conta_recibo_estado_en_palabras(v_viejo.estado) || ' a Pagado: lo devuelto lo pagó '
                     || public._conta_recibo_via_en_palabras(r.pagado_via) || ' el ' || to_char(r.pagado_el, 'DD/MM/YYYY') || '.'
                 when v_lista then 'Pasa de ' || public.conta_recibo_estado_en_palabras(v_viejo.estado) || ' a ' || public.conta_recibo_estado_en_palabras(v_estado) || ', según GoCardless y el banco.'
                 else 'Pasa de ' || v_viejo.estado || ' a ' || v_estado || ', según GoCardless y el banco.' end, 'GoCardless');
        v_cambiados := v_cambiados + 1;
      end if;
    end if;
  end loop;

  -- A19 · Lo que ya no tiene nada en el mes (la ficha se unió a otra o la cuota se quitó en GoCardless) no se espera: anulado,
  -- con su motivo. Lo que puso el recobro o una persona no se toca.
  -- A19b · ANULADO = CERO: el recibo anulado se queda sin cifras ni líneas, y lo que tenía queda escrito en su historial.
  -- Así ninguna suma ni lista lo cuenta, la filtre o no. Un anulado de antes que aún las tenga, igual (sin contarlo como nuevo).
  if v_lista then
    for v_viejo in
      select * from public.conta_recibo_control x
      where x.company_id = p_company and x.mes = p_mes and not (x.party_id = any (v_vistos))
        and (x.estado not in ('reclamado', 'pagado', 'incobrable', 'anulado')
             or (x.estado = 'anulado' and (x.previsto_cent + x.mandado_cent + x.cobrado_cent + x.devuelto_cent + coalesce(x.arrastrado_cent, 0) + coalesce(x.recargo_cent, 0) > 0
                                           or x.sin_cargo or jsonb_array_length(x.lineas) > 0)))
    loop
      update public.conta_recibo_control set estado = 'anulado', igualado_at = now(),
          cambiado_at = case when v_viejo.estado <> 'anulado' then now() else cambiado_at end,
          previsto_cent = 0, mandado_cent = 0, cobrado_cent = 0, devuelto_cent = 0, arrastrado_cent = 0, recargo_cent = 0, sin_cargo = false,
          devuelto_el = null, motivo_devuelto = null, cobrado_el = null, lineas = '[]'::jsonb,
          anulado_motivo = coalesce(case when v_viejo.estado = 'anulado' then v_viejo.anulado_motivo end,
            'Ya no tiene ninguna cuota este mes en GoCardless ni cobros del banco: la ficha se unió a otra o la cuota se quitó.')
        where id = v_viejo.id;
      insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
        values (v_cuenta, p_company, v_viejo.id, v_viejo.estado, 'anulado',
          case when v_viejo.estado <> 'anulado'
            then 'Pasa de ' || public.conta_recibo_estado_en_palabras(v_viejo.estado) || ' a Anulado: ya no tiene ninguna cuota este mes.'
            else 'Anulado: sus cifras dejan de contar.' end || public._conta_recibo_lo_que_tenia(v_viejo), 'GoCardless');
      if v_viejo.estado <> 'anulado' then v_anulados := v_anulados + 1; end if;
    end loop;
  end if;

  return jsonb_build_object('mes', p_mes, 'recibos', v_total, 'nuevos', v_nuevos, 'cambiados', v_cambiados, 'anulados', v_anulados,
    'frase', case when v_lista
      then format('Recibos de %s: %s (%s nuevos, %s cambian de estado, %s anulados).', p_mes, v_total, v_nuevos, v_cambiados, v_anulados)
      else format('Recibos de %s: %s (%s nuevos, %s cambian de estado).', p_mes, v_total, v_nuevos, v_cambiados) end);
end $igualar$;

create or replace function public.conta_impagados(p_company uuid, p_hoy date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $impagados$
declare
  v_cuenta uuid;
  v_hoy date := coalesce(p_hoy, (now() at time zone 'Europe/Madrid')::date);
  v_desde constant date := date '2026-11-01';
  a public.conta_recobro_ajuste;
  v_iban text;
  v_bancos int;
  v_cuotas jsonb;
  v_vistas text[];
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) or auth.role() = 'service_role') then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  -- La cuenta para la transferencia: la de banco activa de la empresa (la predeterminada si hay varias). Si no hay una
  -- sola clara, ninguna: no se adivina.
  select count(*) into v_bancos from public.treasury_account where company_id = p_company and kind = 'bank' and is_active and iban is not null;
  select iban into v_iban from public.treasury_account where company_id = p_company and kind = 'bank' and is_active and iban is not null
    and (v_bancos = 1 or is_default) order by is_default desc limit 1;

  with lin as (
    -- Las cuotas de GoCardless devueltas de los recibos de noviembre de 2026 hasta el mes de hoy (las del mes y las
    -- arrastradas, y las que una línea da por pagadas): una vez cada una, la del recibo más nuevo. A19c: también las
    -- anuladas («cancelled»), aunque su recibo esté anulado por no tener otra cosa, para que el motor las cuente como
    -- «Anulada», sin deuda, y todo cuadre con GoCardless.
    select distinct on (x->>'id') r.party_id, x->>'id' gc_id
      from public.conta_recibo_control r, jsonb_array_elements(r.lineas) x
     where r.company_id = p_company and r.mes >= to_char(v_desde, 'YYYY-MM') and r.mes <= to_char(v_hoy, 'YYYY-MM') and (r.estado <> 'anulado' or x->>'clase' = 'anulada')
       and x->>'via' = 'gocardless' and x->>'clase' in ('devuelto', 'sin_cargo', 'pagado', 'anulada')
     order by x->>'id', r.mes desc, r.igualado_at desc
  ), c as (
    select l.party_id, g.gc_id, g.estado, g.fecha, g.devuelto_el, round(g.importe * 100)::int cent, g.motivo_es,
           (select r.id from public.conta_recibo_control r where r.company_id = p_company and r.party_id = l.party_id and r.mes = to_char(g.fecha, 'YYYY-MM')) recibo_id,
           pg.el pagado_el, pg.por pagado_por, to_char(g.fecha, 'YYYY-MM') mes, null::text concepto
      from lin l
      join public.conta_gc_cobro g on g.company_id = p_company and g.gc_id = l.gc_id
      -- A19b · El pago atado a ESTA cuota, del único sitio que lo decide (otra vía, banco casado o un cargo nuevo de
      -- GoCardless por ella). La cuota siguiente de la suscripción no la paga.
      left join lateral (select x.el, x.por from public._conta_cuota_devuelta_pagada(p_company, g.gc_id) x) pg on true
    union all
    -- DA1 (16/12) · La deuda anterior a noviembre, apuntada a mano (conta_deuda_anterior), como una cuota más: id «deuda:…»,
    -- estado «deuda_anterior» (el motor la cuenta como devuelta, sin recargo), su día de origen y pagada por lo mismo que una
    -- devuelta (_conta_cuota_devuelta_pagada). Va en el recibo más antiguo que el cliente tenga vivo desde noviembre (donde
    -- vive su recobro; si no hay ninguno vivo, el más antiguo), y cuenta en el mes de ese recibo: así entra en «Te deben»,
    -- en el aviso y en el tope del servidor (lo arrastrado de los recibos siguientes) sin que nada más tenga que saberlo.
    select d.party_id, 'deuda:' || d.id::text, 'deuda_anterior', d.origen, null::date, d.cent, null::text,
           rr.id, pg.el, pg.por, coalesce(rr.mes, to_char(v_hoy, 'YYYY-MM')), d.concepto
      from public.conta_deuda_anterior d
      left join lateral (
        select r.id, r.mes from public.conta_recibo_control r
         where r.company_id = p_company and r.party_id = d.party_id and r.mes >= to_char(v_desde, 'YYYY-MM') and r.mes <= to_char(v_hoy, 'YYYY-MM')
         order by (r.estado in ('pagado', 'incobrable', 'anulado')), r.mes
         limit 1) rr on true
      left join lateral (select x.el, x.por from public._conta_cuota_devuelta_pagada(p_company, 'deuda:' || d.id::text) x) pg on true
     where d.company_id = p_company and d.quitada_at is null and (d.creado_at at time zone 'Europe/Madrid')::date <= v_hoy
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'gc_id', c.gc_id, 'recibo_id', c.recibo_id, 'party_id', c.party_id, 'cliente', coalesce(nullif(btrim(p.name), ''), 'Cliente sin nombre'),
      'codigo', cc.codigo_cliente, 'mes', c.mes, 'estado_gc', c.estado, 'fecha', c.fecha, 'devuelto_el', c.devuelto_el,
      'cent', c.cent, 'motivo', c.motivo_es, 'concepto', c.concepto,
      'pagado_por', c.pagado_por, 'pagado_el', c.pagado_el,
      'correo', public._conta_recobro_correo(f.email)) order by p.name, c.fecha, c.gc_id), '[]'::jsonb),
    coalesce(array_agg(c.gc_id), '{}')
    into v_cuotas, v_vistas
    from c
    left join public.party p on p.id = c.party_id
    left join public.conta_cobro_cliente cc on cc.company_id = p_company and cc.party_id = c.party_id
    left join lateral (select x.email from public.customer_fiscal x where x.party_id = c.party_id and x.account_id = v_cuenta limit 1) f on true;

  return jsonb_build_object(
    'hoy', v_hoy, 'desde', v_desde,
    'empresa', coalesce((select coalesce(nullif(btrim(trade_name), ''), nullif(btrim(legal_name), '')) from public.company where id = p_company), 'la empresa'),
    'cuotas', v_cuotas,
    -- La tarjeta asignada a la ficha y el banco casado a la ficha sin cuota, desde el 01/11: no dicen qué cuota pagan.
    'cobros_sin_cuota', coalesce((
      select jsonb_agg(jsonb_build_object('party_id', s.party_id, 'via', s.via, 'fecha', s.fecha, 'cent', s.cent) order by s.party_id, s.fecha)
      from (
        select b.party_id, b.via, b.fecha, round(b.importe * 100)::int cent
          from public.conta_banco_cobro b
         where b.company_id = p_company and b.estado = 'casado' and b.party_id is not null and b.fecha >= v_desde and b.fecha <= v_hoy
           and b.via in ('transferencia', 'traspaso', 'bizum', 'cajero')
           and not exists (select 1 from public.conta_banco_cobro_recibo x where x.company_id = b.company_id and x.movement_id = b.movement_id)
        union all
        select t.party_id, 'tarjeta', (t.pagado_en at time zone 'Europe/Madrid')::date, round(t.importe * 100)::int
          from public.conta_banco_cobro_tarjeta t
         where t.company_id = p_company and t.estado = 'casado' and t.party_id is not null
           and (t.pagado_en at time zone 'Europe/Madrid')::date >= v_desde and (t.pagado_en at time zone 'Europe/Madrid')::date <= v_hoy
      ) s where s.party_id in (select (x->>'party_id')::uuid from jsonb_array_elements(v_cuotas) x)), '[]'::jsonb),
    -- Las cuotas devueltas de GoCardless desde el 01/11 que no están en ningún recibo (sin ficha: «Pendiente de revisar»).
    -- Con las de arriba y las anuladas de abajo, cuadra con GoCardless al céntimo. A19c: sin las anuladas («cancelled»),
    -- que no son deuda.
    'sin_ficha', (
      select jsonb_build_object('cuotas', count(*), 'cent', coalesce(sum(round(g.importe * 100)), 0)::bigint)
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.fecha >= v_desde and g.fecha <= v_hoy
         and g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled', 'customer_approval_denied')
         and not (g.gc_id = any (v_vistas))),
    -- A19c · Las anuladas en GoCardless («cancelled») desde el 01/11 que no están en ningún recibo (sin ficha): no son
    -- deuda ni «Pendiente de revisar»; solo para que el cuadre con GoCardless se vea entero.
    'anuladas_sin_ficha', (
      select jsonb_build_object('cuotas', count(*), 'cent', coalesce(sum(round(g.importe * 100)), 0)::bigint)
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.fecha >= v_desde and g.fecha <= v_hoy and g.estado = 'cancelled'
         and not (g.gc_id = any (v_vistas))),
    -- Lo cobrado sin asignar a un cliente desde el 01/11 (tarjeta y transferencias, Bizum o cajero sin cliente): se
    -- descuenta de la deuda total y es una tarea aparte («Asignar los cobros a su cliente»).
    'sin_asignar', (
      select jsonb_build_object('cobros', count(*), 'cent', coalesce(sum(s.cent), 0)::bigint)
        from (
          select round(t.importe * 100)::int cent from public.conta_banco_cobro_tarjeta t
           where t.company_id = p_company and t.estado <> 'casado' and (t.pagado_en at time zone 'Europe/Madrid')::date between v_desde and v_hoy
          union all
          select round(b.importe * 100)::int from public.conta_banco_cobro b
           where b.company_id = p_company and b.estado in ('por_confirmar', 'sin_cliente') and b.via in ('transferencia', 'bizum', 'cajero') and b.fecha between v_desde and v_hoy
        ) s),
    'ajustes', jsonb_build_object('cada_dias', coalesce(a.cada_dias, 3), 'avisos', coalesce(a.avisos, 3), 'reclamar_solo', coalesce(a.reclamar_solo, false),
                                  'reclamar_solo_at', a.reclamar_solo_at, 'reclamar_solo_por', a.reclamar_solo_por, 'actualizar_bitrix24', false),
    'tpv', coalesce(public._s01_proveedor_enlace(p_company) = 'redsys', false),
    'iban', v_iban,
    'avisos', coalesce((select jsonb_agg(jsonb_build_object('recibo_id', v.recibo_id, 'n', v.n, 'el', (v.creado_at at time zone 'Europe/Madrid')::date) order by v.recibo_id, v.n)
                          from public.conta_recobro_aviso v where v.company_id = p_company and v.estado = 'enviado'), '[]'::jsonb),
    'paradas', coalesce((select jsonb_agg(jsonb_build_object('recibo_id', x.recibo_id, 'parada', x.parada)) from public.conta_recobro_parada x where x.company_id = p_company), '[]'::jsonb),
    'recibos_cerrados', coalesce((select jsonb_agg(jsonb_build_object('recibo_id', r.id, 'estado', r.estado)) from public.conta_recibo_control r
                                   where r.company_id = p_company and r.estado in ('pagado', 'incobrable') and r.mes >= to_char(v_desde, 'YYYY-MM')), '[]'::jsonb));
end $impagados$;

-- Los permisos por empresa (A): la tabla nueva, como las demás de la gestoría.
do $$
begin
  if to_regprocedure('public._acc_clasificar()') is not null then
    perform public._acc_clasificar();
  end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null
     and exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'conta_deuda_anterior') then
    perform public._acc_politica_poner('conta_deuda_anterior');
  end if;
end $$;
