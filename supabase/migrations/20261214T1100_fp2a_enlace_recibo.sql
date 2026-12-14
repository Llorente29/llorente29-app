-- supabase/migrations/20261214T1100_fp2a_enlace_recibo.sql
--
-- FP2a (14/12) · EL ENLACE DE PAGO DE UN RECIBO IMPAGADO. Hasta hoy el enlace (tarjeta, Bizum, TPV del banco) era solo de
-- una factura de venta (conta_enlace_pago.invoice_id). El recobro reclama RECIBOS (conta_recibo_control, la cuota devuelta
-- de GoCardless más el recargo): aquí el enlace pasa a poder ser de un recibo, con el importe que se le pide.
--
--   1. AÑADE a conta_enlace_pago: recibo_id (el recibo) e importe_cent (lo que se pide pagar); invoice_id deja de ser
--      obligatorio y un CHECK exige UNA de las dos cosas, y un índice, un enlace abierto por recibo.
--   2. AÑADE conta_enlace_pago_recibo(recibo, importe_cent): el enlace abierto del recibo (o uno nuevo; si el importe ha
--      cambiado, el viejo se anula). Lo llamará el aviso (PR 2b) y «Reclamar ahora». Lo puede llamar la gente de la cuenta o
--      el servicio. Null si la empresa no cobra con tarjeta.
--   3. AÑADE _fp2a_enlace_recibo_cobrado: cuando la pasarela confirma el pago de un recibo, el enlace queda «pagado» y el
--      recibo en «dice que ha pagado» (conta_recobro_parada): el calendario de avisos se para y se espera a ver el dinero
--      en el banco, donde K14 lo casa y el recibo pasa a pagado. NO apunta cobro ni asiento aquí: lo haría dos veces.
--   4. CAMBIA conta_enlace_pago_ver, conta_enlace_pago_datos y _s01_enlace_cobrar (la misma firma; para un enlace de factura
--      hacen lo de siempre). Respaldo antes. La página pagar.html y conta-pago los usan; ninguna está en el camino del pedido.
--
-- cambia: public.conta_enlace_pago · prueba: supabase/staging/sql/20261214_fp2a_enlace_recibo_prueba.sql
-- cambia: public.conta_enlace_pago_ver · prueba: supabase/staging/sql/20261214_fp2a_enlace_recibo_prueba.sql
-- cambia: public.conta_enlace_pago_datos · prueba: supabase/staging/sql/20261214_fp2a_enlace_recibo_prueba.sql
-- cambia: public._s01_enlace_cobrar · prueba: supabase/staging/sql/20261214_fp2a_enlace_recibo_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1100_fp2a_enlace_recibo.down.sql

select public._respaldar_funcion('public.conta_enlace_pago_ver(text)', '20261214T1100_fp2a_enlace_recibo');
select public._respaldar_funcion('public.conta_enlace_pago_datos(text)', '20261214T1100_fp2a_enlace_recibo');
select public._respaldar_funcion('public._s01_enlace_cobrar(uuid,numeric,text,text,text,date)', '20261214T1100_fp2a_enlace_recibo');

-- 1 · La tabla -----------------------------------------------------------------------------------------------------------------
alter table public.conta_enlace_pago add column if not exists recibo_id uuid references public.conta_recibo_control(id) on delete cascade;
alter table public.conta_enlace_pago add column if not exists importe_cent integer check (importe_cent is null or importe_cent > 0);
alter table public.conta_enlace_pago alter column invoice_id drop not null;
alter table public.conta_enlace_pago drop constraint if exists conta_enlace_pago_de_que;
alter table public.conta_enlace_pago add constraint conta_enlace_pago_de_que
  check ((invoice_id is null) <> (recibo_id is null) and (recibo_id is null) = (importe_cent is null)) not valid;
alter table public.conta_enlace_pago validate constraint conta_enlace_pago_de_que;
create unique index if not exists conta_enlace_pago_recibo_abierto on public.conta_enlace_pago (recibo_id) where status = 'abierto' and recibo_id is not null;
comment on column public.conta_enlace_pago.recibo_id is 'FP2a · El recibo impagado (conta_recibo_control) que paga este enlace; si lo hay, no hay factura (invoice_id null).';
comment on column public.conta_enlace_pago.importe_cent is 'FP2a · Lo que se pide pagar por el enlace de un recibo, en céntimos (lo devuelto más el recargo). Null en un enlace de factura.';

-- 2 · El enlace de un recibo --------------------------------------------------------------------------------------------------
create or replace function public.conta_enlace_pago_recibo(p_recibo uuid, p_importe_cent integer)
returns text language plpgsql security definer set search_path = public as $$
declare r public.conta_recibo_control; v_tope integer; v_token text; v_viejo public.conta_enlace_pago;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null or not (public.belongs_to_account(r.account_id) or auth.role() = 'service_role') then
    raise exception 'Ese recibo no está.' using errcode = 'P0002';
  end if;
  if r.estado in ('pagado', 'incobrable', 'anulado') then
    raise exception 'Ese recibo ya no se debe (%): no hay enlace que preparar.', r.estado using errcode = '22023';
  end if;
  v_tope := coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0) + coalesce(r.recargo_cent, 0);
  if p_importe_cent is null or p_importe_cent <= 0 or p_importe_cent > v_tope then
    raise exception 'El importe del enlace (%) no cuadra con lo que debe el recibo (hasta %).', p_importe_cent, v_tope using errcode = '22023';
  end if;
  if public._s01_proveedor_enlace(r.company_id) is null then return null; end if;
  select * into v_viejo from public.conta_enlace_pago where recibo_id = p_recibo and status = 'abierto';
  if v_viejo.id is not null then
    if v_viejo.importe_cent = p_importe_cent then return v_viejo.token; end if;
    update public.conta_enlace_pago set status = 'anulado' where id = v_viejo.id;
  end if;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.conta_enlace_pago (account_id, company_id, recibo_id, importe_cent, token) values (r.account_id, r.company_id, r.id, p_importe_cent, v_token);
  return v_token;
end $$;
revoke all on function public.conta_enlace_pago_recibo(uuid, integer) from public, anon;
grant execute on function public.conta_enlace_pago_recibo(uuid, integer) to authenticated, service_role;

-- 3 · El pago de un recibo por el enlace --------------------------------------------------------------------------------------
create or replace function public._fp2a_enlace_recibo_cobrado(p_enlace uuid, p_importe numeric, p_metodo text, p_ref text, p_proveedor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.conta_enlace_pago; r public.conta_recibo_control; v_metodo text;
begin
  select * into e from public.conta_enlace_pago where id = p_enlace for update;
  select * into r from public.conta_recibo_control where id = e.recibo_id for update;
  v_metodo := case when lower(coalesce(p_metodo, '')) = 'bizum' then 'bizum' else 'tarjeta' end;
  update public.conta_enlace_pago set status = 'pagado', pago_ref = p_ref, metodo = v_metodo, importe = p_importe, pagado_at = now(), proveedor = p_proveedor where id = e.id;
  insert into public.conta_recobro_parada (recibo_id, account_id, company_id, parada, por)
  values (r.id, r.account_id, r.company_id, 'dice_que_ha_pagado', 'Enlace de pago')
  on conflict (recibo_id) do update set parada = 'dice_que_ha_pagado', por = 'Enlace de pago', at = now();
  insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
  values (r.account_id, r.company_id, r.id, r.estado, r.estado,
          format('Pago de %s con %s por el enlace de pago (%s). Se espera a verlo en el banco; mientras, no se le reclama.',
                 public.conta_euros_exactos(p_importe), case when v_metodo = 'bizum' then 'Bizum' else 'tarjeta' end,
                 case when p_proveedor = 'redsys' then 'TPV del banco' else 'Stripe' end), 'Sumied');
  return jsonb_build_object('hecho', true, 'recibo', r.id, 'apuntado', p_importe, 'sobra', greatest(coalesce(p_importe, 0) - coalesce(e.importe_cent, 0) / 100.0, 0), 'asiento', null);
end $$;
revoke all on function public._fp2a_enlace_recibo_cobrado(uuid, numeric, text, text, text) from public, anon, authenticated;

-- 4 · Lo que cambia ------------------------------------------------------------------------------------------------------------
create or replace function public.conta_enlace_pago_ver(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.conta_enlace_pago; v public.customer_invoice; c record; co public.company; v_prov text; r public.conta_recibo_control;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into e from public.conta_enlace_pago where token = p_token;
  if e.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into co from public.company where id = e.company_id;
  v_prov := public._s01_proveedor_enlace(e.company_id);
  if e.status = 'abierto' then
    update public.conta_enlace_pago set aperturas = aperturas + 1, abierto_at = now() where id = e.id;
  end if;
  -- FP2a · El enlace de un RECIBO impagado: lo que se paga es el importe del enlace; no hay factura ni fechas.
  if e.recibo_id is not null then
    select * into r from public.conta_recibo_control where id = e.recibo_id;
    return jsonb_build_object(
      'estado', case when e.status = 'pagado' then 'pagado' when e.status = 'anulado' then 'anulado'
                     when r.id is null or r.estado in ('pagado', 'incobrable', 'anulado') then 'cobrada' when v_prov is null then 'sin_cobro' else 'abierto' end,
      'tipo', 'recibo', 'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
      'factura', 'Recibo ' || right(r.mes, 2) || '/' || left(r.mes, 4), 'fecha', null, 'vence', null,
      'total', e.importe_cent / 100.0, 'pendiente', e.importe_cent / 100.0,
      'proveedor', coalesce(e.proveedor, v_prov), 'metodos', public._s01_metodos_enlace(e.company_id),
      'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
  end if;
  select * into v from public.customer_invoice where id = e.invoice_id;
  select * into c from public.conta_factura_cobro where invoice_id = e.invoice_id;
  return jsonb_build_object(
    'estado', case when e.status = 'pagado' then 'pagado' when e.status = 'anulado' then 'anulado'
                   when c.pendiente < 0.005 then 'cobrada' when v_prov is null then 'sin_cobro' else 'abierto' end,
    'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
    'factura', v.number_text, 'fecha', v.issue_date, 'vence', v.due_date, 'total', c.total, 'pendiente', c.pendiente,
    'proveedor', coalesce(e.proveedor, v_prov),
    'metodos', public._s01_metodos_enlace(e.company_id),
    'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
end $$;
revoke all on function public.conta_enlace_pago_ver(text) from public;
grant execute on function public.conta_enlace_pago_ver(text) to anon, authenticated;

create or replace function public.conta_enlace_pago_datos(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('enlace', e.id, 'estado', e.status, 'empresa_id', e.company_id, 'factura_id', e.invoice_id, 'recibo_id', e.recibo_id,
                            'tipo', case when e.recibo_id is not null then 'recibo' else 'factura' end,
                            'factura', case when e.recibo_id is not null then 'Recibo ' || right(rc.mes, 2) || '/' || left(rc.mes, 4) else v.number_text end,
                            'pendiente', case when e.recibo_id is not null then e.importe_cent / 100.0 else c.pendiente end,
                            'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'correo', nullif(lower(trim(v.email_to)), ''),
                            'stripe', s.stripe_account_id, 'modo', s.modo, 'tarjeta', s.tarjeta, 'bizum', s.bizum,
                            'proveedor', public._s01_proveedor_enlace(e.company_id),
                            'redsys', case when r.company_id is not null then jsonb_build_object('comercio', r.comercio, 'terminal', r.terminal, 'bizum', r.bizum,
                                                                                                  'modo', r.modo, 'cobra', r.cobra) end)
    from public.conta_enlace_pago e
    left join public.customer_invoice v on v.id = e.invoice_id
    left join public.conta_factura_cobro c on c.invoice_id = e.invoice_id
    left join public.conta_recibo_control rc on rc.id = e.recibo_id
    join public.company co on co.id = e.company_id
    left join public.conta_cobro_stripe s on s.company_id = e.company_id
    left join public.conta_cobro_redsys r on r.company_id = e.company_id
   where e.token = p_token
$$;
revoke all on function public.conta_enlace_pago_datos(text) from public, anon, authenticated;
grant execute on function public.conta_enlace_pago_datos(text) to service_role;

create or replace function public._s01_enlace_cobrar(p_enlace uuid, p_importe numeric, p_metodo text, p_ref text, p_proveedor text, p_fecha date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e public.conta_enlace_pago; v public.customer_invoice; v_queda numeric; v_apunta numeric; v_pago uuid; v_metodo text;
        v_as jsonb; v_texto_asiento text := '';
begin
  select * into e from public.conta_enlace_pago where id = p_enlace for update;
  if e.id is null then return jsonb_build_object('hecho', false, 'motivo', 'no_existe'); end if;
  if e.status = 'pagado' then return jsonb_build_object('hecho', false, 'motivo', 'ya_cobrado'); end if;
  -- FP2a · El enlace de un recibo impagado no tiene factura: no apunta cobro ni asiento (el dinero se casa en Bancos, K14).
  if e.recibo_id is not null then return public._fp2a_enlace_recibo_cobrado(e.id, p_importe, p_metodo, p_ref, p_proveedor); end if;
  select * into v from public.customer_invoice where id = e.invoice_id for update;
  v_metodo := case when lower(coalesce(p_metodo, '')) = 'bizum' then 'bizum' else 'tarjeta' end;
  v_queda := v.total - coalesce((select sum(amount) from public.customer_invoice_payment where invoice_id = v.id), 0);
  v_apunta := least(coalesce(p_importe, 0), greatest(v_queda, 0));
  if v_apunta > 0 then
    insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by_name)
    values (v.account_id, v.company_id, v.id, coalesce(p_fecha, public.conta_hoy()), v_apunta, v_metodo,
            'Enlace de pago (' || case when v_metodo = 'bizum' then 'Bizum' else 'tarjeta' end || ')', 'Sumied')
    returning id into v_pago;
    -- El asiento del cobro (la pasarela contra la 430). Lo que falle aquí no deshace el cobro: se dice.
    begin
      v_as := public._s01_asiento_cobro(v_pago, p_proveedor);
    exception when others then
      v_as := jsonb_build_object('asiento', null, 'motivo', sqlerrm);
    end;
    v_texto_asiento := case when v_as->>'asiento' is not null
      then format(' Asiento: %s, contra la 430 del cliente.', case p_proveedor when 'redsys' then 'TPV del banco · por abonar' else 'Stripe · por abonar' end)
      else format(' Sin asiento: %s.', v_as->>'motivo') end;
  end if;
  update public.conta_enlace_pago set status = 'pagado', pago_ref = p_ref, metodo = v_metodo, importe = p_importe, pagado_at = now(), payment_id = v_pago,
         proveedor = p_proveedor
   where id = e.id;
  perform public._conta_venta_evento(v.id, 'cobro',
    format('Cobro de %s con %s por el enlace de pago%s', public.conta_euros_exactos(p_importe), case when v_metodo = 'bizum' then 'Bizum' else 'tarjeta' end,
      case when coalesce(p_importe, 0) > v_apunta then format(': se apuntan %s, lo que quedaba; el resto, %s, lo tiene %s y hay que devolverlo.',
                                                       public.conta_euros_exactos(v_apunta), public.conta_euros_exactos(p_importe - v_apunta),
                                                       case when p_proveedor = 'redsys' then 'el banco' else 'Stripe' end)
           when v_queda - v_apunta < 0.005 then ': cobrada entera.' else format('; quedan %s.', public.conta_euros_exactos(v_queda - v_apunta)) end)
      || v_texto_asiento,
    jsonb_build_object('importe', p_importe, 'apuntado', v_apunta, 'metodo', v_metodo, 'enlace', e.id, 'proveedor', p_proveedor, 'asiento', v_as->>'asiento'), 'Sumied');
  return jsonb_build_object('hecho', true, 'factura', v.id, 'apuntado', v_apunta, 'sobra', greatest(coalesce(p_importe, 0) - v_apunta, 0),
                            'asiento', v_as->>'asiento');
end $$;
revoke all on function public._s01_enlace_cobrar(uuid, numeric, text, text, text, date) from public, anon, authenticated;
