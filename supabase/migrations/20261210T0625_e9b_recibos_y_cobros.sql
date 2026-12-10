-- supabase/migrations/20261210T0625_e9b_recibos_y_cobros.sql
--
-- E9b · paso 1 (10/12) · LO QUE LEE LA PANTALLA «RECIBOS Y COBROS» (Facturación, maqueta E9 aprobada por Julio el 10/12).
-- Lo que se controla es el RECIBO (lo que cada cliente tiene que pagar en el mes), no la factura: la factura se emite cuando
-- entra el cobro. El motor ya está en producción (conta_recibo_control de la A19/A19b, conta_impagados del R24r); aquí solo
-- se lee, en UNA llamada (regla de Julio: toda pantalla abre en menos de 1 s con los datos reales):
--
--   1. AÑADE conta_recibos_cobros(empresa, mes) (SOLO LEE):
--        · los recibos del mes (todos, también los anulados: la pantalla no esconde filas, regla 7), con su número, su
--          cliente (nombre, NIF, correo y móvil de su ficha), el pagador de GoCardless, sus cifras, sus líneas, sus facturas
--          (las de sus cobros de GoCardless: conta_gc_cobro_factura) y su historial;
--        · las cuotas del mes de los pagadores de GoCardless que aún no están atados a una ficha («Sin ficha · atar a su
--          cliente»): no hacen recibo en el motor, pero son de este mes y la lista no las esconde;
--        · la última lectura de GoCardless que acabó bien y hasta qué día llega el banco de la empresa.
--      El número del recibo (AAAA-MM/nnnn) se da por orden de llegada: el día en que nació el recibo (su primer apunte en el
--      historial) y, entre los que nacieron juntos, el nombre del cliente. Los «sin ficha» van detrás. No se guarda: lo que
--      ya tiene número no lo pierde porque llegue uno nuevo, que va al final.
--
-- Solo añade: no cambia ni rellena nada de lo que existe. No toca GoCardless, el banco, Bitrix24, Cegid ni las facturas.
-- Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261210T0625_e9b_recibos_y_cobros.down.sql

create or replace function public.conta_recibos_cobros(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $recibos$
declare
  v_cuenta uuid;
  v_ini date;
  v_fin date;
  v_recibos jsonb;
  v_n int;
begin
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) or auth.role() = 'service_role') then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  v_ini := (p_mes || '-01')::date;
  v_fin := (v_ini + interval '1 month')::date;

  -- 1 · Los recibos del mes, numerados por orden de llegada.
  with r as (
    select x.*, (select min(e.cuando) from public.conta_recibo_control_evento e where e.recibo_id = x.id) nacio
      from public.conta_recibo_control x
     where x.company_id = p_company and x.mes = p_mes
  ), rn as (
    select r.*, p.name nombre, p.tax_id nif,
           row_number() over (order by r.nacio nulls last, lower(coalesce(p.name, '')), r.id) numero
      from r left join public.party p on p.id = r.party_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', rn.id, 'numero', rn.numero, 'party_id', rn.party_id, 'nombre', coalesce(nullif(btrim(rn.nombre), ''), 'Cliente sin nombre'),
      'nif', nullif(btrim(rn.nif), ''),
      'codigo', (select cc.codigo_cliente from public.conta_cobro_cliente cc where cc.company_id = p_company and cc.party_id = rn.party_id),
      'correo', public._conta_recobro_correo(f.email), 'movil', nullif(btrim(f.phone), ''),
      'pagador', gcli.nombre, 'estado', rn.estado, 'forma_pago', rn.forma_pago,
      'previsto_cent', rn.previsto_cent, 'mandado_cent', rn.mandado_cent, 'cobrado_cent', rn.cobrado_cent, 'devuelto_cent', rn.devuelto_cent,
      'arrastrado_cent', coalesce(rn.arrastrado_cent, 0), 'recargo_cent', coalesce(rn.recargo_cent, 0), 'sin_cargo', rn.sin_cargo,
      'devuelto_el', rn.devuelto_el, 'cobrado_el', rn.cobrado_el, 'motivo', rn.motivo_devuelto, 'anulado_motivo', rn.anulado_motivo,
      'lineas', rn.lineas,
      'facturas', coalesce((
        select jsonb_agg(distinct jsonb_build_object('id', ci.id, 'numero', coalesce(ci.number_text, ci.number::text), 'fecha', ci.issue_date, 'estado', ci.status))
          from jsonb_array_elements(rn.lineas) l
          join public.conta_gc_cobro_factura cf on cf.company_id = p_company and cf.gc_id = l->>'id'
          join public.customer_invoice ci on ci.id = cf.invoice_id
         where l->>'via' = 'gocardless'), '[]'::jsonb),
      'historial', coalesce((
        select jsonb_agg(jsonb_build_object('de', e.de, 'a', e.a, 'texto', e.texto, 'quien', e.quien, 'cuando', e.cuando) order by e.cuando, e.id)
          from public.conta_recibo_control_evento e where e.recibo_id = rn.id), '[]'::jsonb)
    ) order by rn.numero), '[]'::jsonb), count(*)
    into v_recibos, v_n
    from rn
    left join lateral (select x.email, x.phone from public.customer_fiscal x where x.party_id = rn.party_id and x.account_id = v_cuenta limit 1) f on true
    -- El pagador de GoCardless: el de la primera cuota de GoCardless del recibo.
    left join lateral (
      select c.nombre from jsonb_array_elements(rn.lineas) l
        join public.conta_gc_cobro g on g.company_id = p_company and g.gc_id = l->>'id'
        join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
        join public.conta_gc_cliente c on c.company_id = m.company_id and c.gc_id = m.gc_cliente_id
       where l->>'via' = 'gocardless' limit 1) gcli on true;

  return jsonb_build_object(
    'mes', p_mes,
    'recibos', v_recibos,
    -- 2 · Las cuotas del mes de pagadores de GoCardless sin ficha atada, por pagador, numeradas detrás de los recibos.
    'sin_ficha', coalesce((
      with g as (
        select g.gc_id, g.estado, g.fecha, g.importe, g.motivo_es, g.causa, g.devuelto_el, coalesce(s.nombre, g.descripcion) concepto, m.gc_cliente_id
          from public.conta_gc_cobro g
          left join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
          left join public.conta_gc_suscripcion s on s.company_id = g.company_id and s.gc_id = g.suscripcion_gc_id
         where g.company_id = p_company and g.fecha >= v_ini and g.fecha < v_fin
           and not exists (select 1 from public.conta_cobro_cliente x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.party_id is not null)
           and not exists (select 1 from public.conta_gc_enlace x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.estado = 'atado' and x.party_id is not null)
      ), p as (
        select g.gc_cliente_id, c.nombre, c.nif,
               jsonb_agg(jsonb_build_object('id', g.gc_id, 'estado_gc', g.estado, 'fecha', g.fecha, 'cent', round(g.importe * 100)::int,
                 'motivo', g.motivo_es, 'causa', g.causa, 'devuelto_el', g.devuelto_el, 'concepto', g.concepto) order by g.fecha, g.gc_id) cuotas
          from g left join public.conta_gc_cliente c on c.company_id = p_company and c.gc_id = g.gc_cliente_id
         group by g.gc_cliente_id, c.nombre, c.nif
      )
      select jsonb_agg(jsonb_build_object('gc_cliente_id', p.gc_cliente_id, 'nombre', coalesce(nullif(btrim(p.nombre), ''), 'Pagador sin nombre'),
               'nif', nullif(btrim(p.nif), ''), 'cuotas', p.cuotas, 'numero', v_n + p.n) order by p.n)
        from (select p.*, row_number() over (order by lower(coalesce(p.nombre, '')), p.gc_cliente_id) n from p) p), '[]'::jsonb),
    -- 3 · Lo leído: la última lectura de GoCardless que acabó bien y hasta qué día llega cada banco de la empresa.
    'gocardless_leido_at', (select max(l.acabada_at) from public.conta_gestoria_lectura l
                             where l.company_id = p_company and l.estado = 'bien' and l.acabada_at is not null),
    'bancos', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', coalesce(nullif(btrim(t.short_name), ''), t.name), 'hasta',
               (select max(m.op_date) from public.bank_movement m where m.company_id = p_company and m.treasury_account_id = t.id)) order by t.is_default desc, t.name)
        from public.treasury_account t where t.company_id = p_company and t.kind = 'bank' and t.is_active), '[]'::jsonb)
  );
end $recibos$;
comment on function public.conta_recibos_cobros(uuid, text) is
  'E9b · Lo que lee la pantalla «Recibos y cobros» (Facturación): los recibos del mes (también los anulados) con su número por orden de llegada, su cliente y su ficha, el pagador de GoCardless, sus cifras, líneas, facturas e historial; las cuotas del mes de pagadores sin ficha; la última lectura buena de GoCardless y hasta dónde llega cada banco. Solo lee; cualquiera de la cuenta, o el servicio.';
revoke all on function public.conta_recibos_cobros(uuid, text) from public, anon;
grant execute on function public.conta_recibos_cobros(uuid, text) to authenticated, service_role;
