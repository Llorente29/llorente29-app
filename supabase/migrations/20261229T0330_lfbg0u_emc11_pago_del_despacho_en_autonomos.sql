-- supabase/migrations/20261229T0330_lfbg0u_emc11_pago_del_despacho_en_autonomos.sql
--
-- EMC11 · La factura del despacho que su cliente autónomo ya ha pagado consta pagada en los libros del cliente: día, medio e importe.
-- Hasta hoy la factura entraba en su libro de gastos y el pago se quedaba solo en los libros del despacho.
--
-- De dónde sale el pago, por este orden: los cobros de la factura (customer_invoice_payment), sus cargos de GoCardless cobrados y, si la factura
-- vino de Cegid, los haberes de la cuenta del cliente que la nombran con su número entero
-- (con el día del recibo de GoCardless, si se sabe cuál es). Solo si suman EXACTAMENTE el total; si no, no se pone.
-- Nunca se pisa lo que ya hay (una persona, el banco del cliente o Cegid), lo que quita una persona no vuelve, y un recibo devuelto quita el pago.
-- Solo desde el 01/10/2026 y con el periodo del pago abierto. No cambia ningún importe, ninguna factura ni nada que se mande al cliente.

create table if not exists public.conta_emitida_a_cliente_pago (
  recibida_id uuid primary key references public.supplier_invoice(id) on delete cascade,
  emitida_id uuid not null references public.customer_invoice(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  -- puesto: consta pagada por este pase; devuelto: se devolvió y se quitó; de_una_persona: alguien lo cambió o lo quitó y ya no se toca.
  estado text not null check (estado in ('puesto', 'devuelto', 'de_una_persona')),
  fecha date not null,
  importe numeric(14,2) not null,
  medio text,
  datos text not null,
  -- cuándo se puso, y si ya se volvió a poner una vez porque desapareció al guardar otra cosa de la ficha
  puesto_en timestamptz not null default now(),
  repuesto boolean not null default false,
  cambiado_en timestamptz not null default now()
);
create index if not exists conta_emitida_a_cliente_pago_emitida on public.conta_emitida_a_cliente_pago (emitida_id);
create index if not exists conta_emitida_a_cliente_pago_cuenta on public.conta_emitida_a_cliente_pago (account_id);
create index if not exists conta_emitida_a_cliente_pago_empresa on public.conta_emitida_a_cliente_pago (company_id);
alter table public.conta_emitida_a_cliente_pago enable row level security;
revoke all on table public.conta_emitida_a_cliente_pago from public, anon, authenticated;
grant select on table public.conta_emitida_a_cliente_pago to service_role;
comment on table public.conta_emitida_a_cliente_pago is
  'EMC11 · El pago de una factura del despacho puesto en los libros de su cliente autónomo. company_id y account_id, los del cliente. La escribe solo conta_del_despacho_pagos_poner.';

-- Cómo se ha cobrado una factura emitida: null si no consta cobrada entera al céntimo.
create or replace function public._conta_emitida_como_se_cobro(p_emitida uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i public.customer_invoice; d record; v_cobros jsonb := '[]'::jsonb; v_quita int; v_recibo date; v_suma numeric; v_fecha date; v_medio text; v_datos text;
begin
  select * into i from public.customer_invoice where id = p_emitida;
  if i.id is null or i.status <> 'emitida' or i.total <= 0 then return null; end if;

  if exists (select 1 from public.customer_invoice_payment p where p.invoice_id = i.id) then
    select coalesce(jsonb_agg(jsonb_build_object('fecha', p.paid_on, 'importe', p.amount, 'ref', nullif(btrim(split_part(coalesce(p.note, ''), ' ·', 1)), ''), 'medio',
             case when lower(p.method) in ('gocardless', 'direct_debit') then 'Domiciliación' when lower(p.method) in ('card') or lower(p.method) like 'tarjeta%' then 'Tarjeta'
                  when lower(p.method) in ('banco', 'transferencia', 'transfer') then 'Transferencia' when lower(p.method) = 'bizum' then 'Bizum' when lower(p.method) in ('efectivo', 'cash') then 'Efectivo' end)
             order by p.paid_on, p.created_at, p.id), '[]'::jsonb) into v_cobros
      from public.customer_invoice_payment p where p.invoice_id = i.id and p.amount > 0;
    -- Una devolución se lleva SU cobro: el de su misma referencia; si no la lleva, el último anterior del mismo importe; si no, el del mismo día.
    for d in select p.paid_on, p.amount, nullif(btrim(split_part(coalesce(p.note, ''), ' ·', 1)), '') as ref from public.customer_invoice_payment p where p.invoice_id = i.id and p.amount < 0 order by p.paid_on, p.created_at, p.id loop
      select (x.n - 1)::int into v_quita from jsonb_array_elements(v_cobros) with ordinality x(c, n)
       where (x.c->>'importe')::numeric = -d.amount and (x.c->>'fecha')::date <= d.paid_on
       order by (x.c->>'ref' is not distinct from d.ref and d.ref is not null) desc, ((x.c->>'fecha')::date < d.paid_on) desc, x.n desc limit 1;
      if not found then return null; end if;
      v_cobros := v_cobros - v_quita;
    end loop;
  elsif exists (select 1 from public.conta_gc_cobro_factura f join public.conta_gc_cobro g on g.company_id = f.company_id and g.gc_id = f.gc_id
                 where f.invoice_id = i.id and f.company_id = i.company_id and g.estado in ('confirmed', 'paid_out') and g.devuelto_el is null) then
    select coalesce(jsonb_agg(jsonb_build_object('fecha', g.fecha, 'importe', g.importe, 'medio', 'Domiciliación')), '[]'::jsonb) into v_cobros
      from public.conta_gc_cobro_factura f join public.conta_gc_cobro g on g.company_id = f.company_id and g.gc_id = f.gc_id
     where f.invoice_id = i.id and f.company_id = i.company_id and g.estado in ('confirmed', 'paid_out') and g.devuelto_el is null and coalesce(g.moneda, 'EUR') = 'EUR';
  elsif i.origin = 'traida' then
    -- Un asiento de banco que baja la cuenta del cliente y nombra la factura con su número entero. Ni los anulados ni sus contraasientos.
    select coalesce(jsonb_agg(jsonb_build_object('fecha', e.entry_date, 'importe', l.credit - l.debit)), '[]'::jsonb) into v_cobros
      from public.journal_line l
      join public.journal_entry e on e.id = l.entry_id and e.company_id = i.company_id and e.status = 'validado' and e.source_type <> 'reversal' and e.id is distinct from i.entry_id
      join public.company_account a on a.id = l.company_account_id and a.code like '43%'
     where l.company_id = i.company_id and l.party_id = i.party_id and split_part(btrim(l.concept), '-', 1) = i.number_text and e.entry_date >= i.issue_date - 60
       and exists (select 1 from public.journal_line b join public.company_account ba on ba.id = b.company_account_id where b.entry_id = e.id and ba.code like '57%');
    if exists (select 1 from jsonb_array_elements(v_cobros) x where (x->>'importe')::numeric <= 0) then return null; end if;
    -- En Cegid el cobro lleva el día en que el equipo lo pasó (hasta dos semanas después). El del cliente es el de su recibo de GoCardless, si se sabe cuál es:
    -- uno solo con ese importe, los de un día que suman la factura o los de un día que suman todas las suyas de esa tanda.
    if (select sum((x->>'importe')::numeric) from jsonb_array_elements(v_cobros) x) = i.total then
      select max((x->>'fecha')::date) into v_fecha from jsonb_array_elements(v_cobros) x;
      with g as (
        select c.fecha, c.importe from public.conta_gc_cliente k
          join public.conta_gc_mandato m on m.company_id = k.company_id and m.gc_cliente_id = k.gc_id
          join public.conta_gc_cobro c on c.company_id = m.company_id and c.mandato_gc_id = m.gc_id
         where k.company_id = i.company_id and k.party_id = i.party_id and c.estado in ('confirmed', 'paid_out') and c.devuelto_el is null and coalesce(c.moneda, 'EUR') = 'EUR'
           and c.fecha between v_fecha - 25 and v_fecha and not exists (select 1 from public.conta_gc_cobro_factura y where y.company_id = c.company_id and y.gc_id = c.gc_id)
      ), dia as (select fecha, sum(importe) s from g group by fecha),
      suyas as (select o.id, o.total from public.customer_invoice o where o.company_id = i.company_id and o.party_id = i.party_id and o.origin = 'traida' and o.status = 'emitida' and o.total > 0 and o.issue_date between i.issue_date - 20 and i.issue_date + 20)
      select case when (select count(*) from g where importe = i.total) = 1 and (select count(*) from suyas where total = i.total) = 1 then (select fecha from g where importe = i.total)
                  when (select count(*) from dia where s = i.total) = 1 and (select count(*) from suyas where total = i.total) = 1 then (select fecha from dia where s = i.total)
                  when (select count(*) from dia where s = (select sum(total) from suyas)) = 1 then (select fecha from dia where s = (select sum(total) from suyas)) end
        into v_recibo;
      if v_recibo is not null then v_cobros := jsonb_build_array(jsonb_build_object('fecha', v_recibo, 'importe', i.total, 'medio', 'Domiciliación')); end if;
    end if;
  end if;

  select sum(q.s), max(q.fecha), (array_agg(q.medio order by q.fecha desc, q.s desc))[1],
         string_agg(format('%s %s %s', coalesce(q.medio, 'cobrada y apuntada el'), to_char(q.fecha, 'DD/MM/YYYY'), public._conta_banco_est_eur(q.s)), ' + ' order by q.fecha, q.medio)
    into v_suma, v_fecha, v_medio, v_datos
    from (select (x->>'fecha')::date as fecha, x->>'medio' as medio, sum((x->>'importe')::numeric) as s from jsonb_array_elements(v_cobros) x group by 1, 2) q;
  if v_suma is null or v_fecha is null or abs(v_suma - i.total) >= 0.005 then return null; end if;
  return jsonb_build_object('fecha', v_fecha, 'importe', i.total, 'medio', v_medio, 'datos', left('Según el despacho: ' || v_datos, 200));
end $$;
revoke all on function public._conta_emitida_como_se_cobro(uuid) from public, anon, authenticated;

-- El día del pago no cae en un periodo presentado ni cerrado de esa empresa.
create or replace function public._conta_del_despacho_pago_abierto(p_company uuid, p_fecha date)
returns boolean language sql stable security definer set search_path = public as $$
  select public._conta_traida_libros_presentado(p_company, p_fecha) is null
     and not exists (select 1 from public.fiscal_period_lock l where l.company_id = p_company and l.month = date_trunc('month', p_fecha)::date and l.reopened_at is null)
$$;
revoke all on function public._conta_del_despacho_pago_abierto(uuid, date) from public, anon, authenticated;

-- La pasada: pone los pagos que faltan, corrige el que ha cambiado de día y quita el que se ha devuelto.
-- Cada empresa se toma antes que sus filas (como al guardar en pantalla), y no espera más de 3 segundos por nadie: lo que no pueda, a la siguiente.
create or replace function public.conta_del_despacho_pagos_poner(p_limite integer default 1000)
returns jsonb language plpgsql security definer set search_path = public set lock_timeout = '3s' as $$
declare r record; g public.conta_estimacion_grupo; c jsonb; v_vacio boolean;
  n_puestos int := 0; n_cambiados int := 0; n_quitados int := 0; n_persona int := 0; n_fallos int := 0; n_cerrados int := 0; v_error text;
begin
  -- 1 · Los puestos: si alguien ha puesto otra cosa, es suyo; si el cobro ha cambiado de día, se corrige; si ya no consta entero, se quita.
  for r in select p.* from public.conta_emitida_a_cliente_pago p where p.estado = 'puesto' order by p.company_id, p.recibida_id loop
    begin
      perform 1 from public.company where id = r.company_id for key share;
      select * into g from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = r.recibida_id for update;
      if g.id is null then
        delete from public.conta_emitida_a_cliente_pago where recibida_id = r.recibida_id;   -- ya no está en sus libros: si vuelve, se mira de nuevo
        continue;
      end if;
      c := public._conta_emitida_como_se_cobro(r.emitida_id);
      v_vacio := g.cobro_fecha is null and g.cobro_medio is null and g.cobro_importe is null and g.cobro_datos is null and g.cobro_vence is null and g.cobro_movimiento_id is null;
      if g.cobro_fecha is distinct from r.fecha or g.cobro_importe is distinct from r.importe or g.cobro_medio is distinct from r.medio or g.cobro_datos is distinct from r.datos
         or g.cobro_vence is not null or g.cobro_movimiento_id is not null then
        -- Vacío sin que nadie haya guardado la ficha (lo vació un «Deshacer» del banco), o al guardarla con la pantalla abierta de antes: se repone. Si no, es de una persona.
        if v_vacio and c is not null and public._conta_del_despacho_pago_abierto(r.company_id, (c->>'fecha')::date)
           and (g.cambiado_en <= r.puesto_en or (not r.repuesto and g.cambiado_en < r.puesto_en + interval '2 hours')) then
          update public.conta_emitida_a_cliente_pago set fecha = (c->>'fecha')::date, importe = (c->>'importe')::numeric, medio = c->>'medio', datos = c->>'datos',
                 repuesto = repuesto or g.cambiado_en > r.puesto_en, puesto_en = clock_timestamp(), cambiado_en = now() where recibida_id = r.recibida_id;
          update public.conta_estimacion_grupo set cobro_fecha = (c->>'fecha')::date, cobro_medio = c->>'medio', cobro_importe = (c->>'importe')::numeric, cobro_datos = c->>'datos' where id = g.id;
          n_puestos := n_puestos + 1;
        else
          update public.conta_emitida_a_cliente_pago set estado = 'de_una_persona', cambiado_en = now() where recibida_id = r.recibida_id;
          n_persona := n_persona + 1;
        end if;
        continue;
      end if;
      if c is not null and (c->>'fecha')::date = r.fecha and (c->>'importe')::numeric = r.importe and c->>'medio' is not distinct from r.medio and c->>'datos' = r.datos then continue; end if;
      if not public._conta_del_despacho_pago_abierto(r.company_id, r.fecha) or (c is not null and not public._conta_del_despacho_pago_abierto(r.company_id, (c->>'fecha')::date)) then
        n_cerrados := n_cerrados + 1;   -- cambió con el periodo ya cerrado: no se toca, y se cuenta
        continue;
      end if;
      update public.conta_emitida_a_cliente_pago set estado = case when c is null then 'devuelto' else 'puesto' end, fecha = coalesce((c->>'fecha')::date, fecha), importe = coalesce((c->>'importe')::numeric, importe),
             medio = case when c is null then medio else c->>'medio' end, datos = coalesce(c->>'datos', datos), cambiado_en = now() where recibida_id = r.recibida_id;
      update public.conta_estimacion_grupo set cobro_fecha = (c->>'fecha')::date, cobro_medio = c->>'medio', cobro_importe = (c->>'importe')::numeric, cobro_datos = c->>'datos' where id = g.id;
      if c is null then n_quitados := n_quitados + 1; else n_cambiados := n_cambiados + 1; end if;
    exception when others then
      n_fallos := n_fallos + 1; v_error := left(sqlerrm, 300);
    end;
  end loop;

  -- 2 · Los que faltan: en sus libros, sin nada puesto en el pago y sin que nadie lo haya quitado.
  for r in select e.emitida_id, e.recibida_id, si.account_id, si.company_id, g0.id as grupo_id
             from public.conta_emitida_a_cliente e
             join public.customer_invoice i on i.id = e.emitida_id
             join public.supplier_invoice si on si.id = e.recibida_id and si.company_id = e.company_id and si.account_id = e.account_id
             join public.conta_estimacion_grupo g0 on g0.documento = 'recibida' and g0.documento_id = si.id and g0.company_id = si.company_id
             left join public.conta_emitida_a_cliente_pago p on p.recibida_id = si.id
            where e.estado in ('nueva', 'pdf_puesto', 'ya_estaba') and i.status = 'emitida' and i.total > 0 and abs(i.total - si.grand_total) < 0.005
              and coalesce(si.doc_kind, '') <> 'credit_note' and si.discarded_at is null and si.status not in ('anulada', 'descartada', 'borrador')
              and si.invoice_date >= date '2026-10-01'
              and g0.cobro_fecha is null and g0.cobro_vence is null and g0.cobro_medio is null and g0.cobro_importe is null and g0.cobro_datos is null and g0.cobro_movimiento_id is null
              and (p.recibida_id is null or p.estado = 'devuelto')
            order by si.company_id, si.invoice_date, si.id loop
    exit when n_puestos >= greatest(coalesce(p_limite, 1000), 0);
    begin
      c := public._conta_emitida_como_se_cobro(r.emitida_id);
      if c is null or (c->>'fecha')::date < date '2026-10-01' or (c->>'fecha')::date > public.conta_hoy() or not public._conta_del_despacho_pago_abierto(r.company_id, (c->>'fecha')::date) then continue; end if;
      perform 1 from public.company where id = r.company_id for key share;
      select * into g from public.conta_estimacion_grupo where id = r.grupo_id for update;
      if g.id is null or g.cobro_fecha is not null or g.cobro_vence is not null or g.cobro_medio is not null or g.cobro_importe is not null or g.cobro_datos is not null or g.cobro_movimiento_id is not null then continue; end if;
      insert into public.conta_emitida_a_cliente_pago (recibida_id, emitida_id, account_id, company_id, estado, fecha, importe, medio, datos, puesto_en)
      values (r.recibida_id, r.emitida_id, r.account_id, r.company_id, 'puesto', (c->>'fecha')::date, (c->>'importe')::numeric, c->>'medio', c->>'datos', clock_timestamp())
      on conflict (recibida_id) do update set emitida_id = excluded.emitida_id, estado = 'puesto', fecha = excluded.fecha, importe = excluded.importe, medio = excluded.medio, datos = excluded.datos,
        puesto_en = excluded.puesto_en, cambiado_en = now();
      update public.conta_estimacion_grupo set cobro_fecha = (c->>'fecha')::date, cobro_medio = c->>'medio', cobro_importe = (c->>'importe')::numeric, cobro_datos = c->>'datos' where id = g.id;
      n_puestos := n_puestos + 1;
    exception when others then
      n_fallos := n_fallos + 1; v_error := left(sqlerrm, 300);
    end;
  end loop;
  return jsonb_build_object('puestos', n_puestos, 'cambiados', n_cambiados, 'quitados', n_quitados, 'de_una_persona', n_persona, 'con_el_periodo_cerrado', n_cerrados, 'fallos', n_fallos, 'ultimo_fallo', v_error);
end $$;
revoke all on function public.conta_del_despacho_pagos_poner(integer) from public, anon, authenticated;

-- A los 24 de cada hora: después de que entren las facturas nuevas.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-del-despacho-pagos') then perform cron.unschedule('conta-del-despacho-pagos'); end if;
    perform cron.schedule('conta-del-despacho-pagos', '24 * * * *', $cron$select public.conta_del_despacho_pagos_poner()$cron$);
  end if;
end $$;
