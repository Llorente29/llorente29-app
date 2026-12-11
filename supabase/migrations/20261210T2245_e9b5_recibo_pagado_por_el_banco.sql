-- supabase/migrations/20261210T2245_e9b5_recibo_pagado_por_el_banco.sql
--
-- E9b · paso 5 · remate 3 (10/12). El estado GUARDADO de un recibo devuelto y pagado después se quedaba en «devuelto»:
-- conta_recibos_control_igualar solo miraba si la cuota del mes estaba devuelta en GoCardless, no si alguien la había
-- pagado después con su dinero (lo dejó escrito el #1095). La pantalla lo enseñaba «Pagado» porque ya no debe, pero el
-- dato guardado decía otra cosa, y lo leen el calendario de avisos (_shared/cobros/impagados.ts: pagado no se reclama) y
-- cualquier lista que filtre por estado.
--
--   1. AÑADE _conta_recibo_via_en_palabras(via): la vía de un pago como la lee una persona («por transferencia», «con un
--      cargo nuevo de GoCardless»…), para el historial.
--   2. CAMBIA conta_recibos_control_igualar(empresa, mes), con la misma firma y su respaldo. Desde diciembre de 2026:
--        · cada cuota devuelta (o sin cargo) del mes lleva su pago, si lo hay, de _conta_cuota_devuelta_pagada (A19b, el
--          único sitio que lo decide: el banco casado a ESA cuota por K14, «pagado por otra vía» o un cargo nuevo de
--          GoCardless por ella): pagado_el y pagado_via en su línea. La línea sigue siendo «devuelto» (la pantalla y el
--          motor de impagados la leen así y la dan por pagada con conta_impagados): no cambia ninguna cifra;
--        · si TODAS las devueltas del mes están pagadas (y no queda nada previsto ni en curso ni arrastrado sin pagar), el
--          recibo pasa a PAGADO, y su historial dice el día y la vía («Pasa de Devuelto a Pagado: lo devuelto lo pagó por
--          transferencia el 09/12/2026.»). Con una sola sin pagar (pago parcial), sigue devuelto;
--        · un recibo «pagado» que vuelve a deber (K14 descasó la entrada, se quitó «pagado por otra vía») vuelve a devuelto:
--          el estado guardado dice siempre lo que hay. Reclamado e incobrable, como estaban.
--      Noviembre, como estaba (sin pagado_el en sus líneas y con pagado fijo). md5 en producción el 10/12 a las 22:40:
--      cuerpo 17e6cb79523520461d7c296b7263c8eb (el de la 20261210T0624), pg_get_functiondef b005dd0f61410aa09dd3701b44b3ab89.
--
-- Es la función de la LECTURA DE LA NOCHE (conta-gocardless-leer la llama cada noche para el mes de hoy y el siguiente) y
-- de «Guardar» en «Cobrado por otra vía» (conta_recibos_control_rehacer, la 1700, la llama tal cual). No cambia su firma
-- ni lo que devuelve. Nada en el camino del pedido.
-- No rehace datos: lo hará la lectura de la noche. Medido en producción el 10/12 (solo SELECT): 0 recibos de QBO y de la
-- segunda empresa (diciembre y enero) devueltos con todas sus devueltas del mes pagadas; 0 «pagado». Al aplicarla no
-- cambia ningún recibo.
--
-- cambia: public.conta_recibos_control_igualar(uuid,text) · prueba: supabase/staging/sql/20261210_e9b5_recibo_pagado_por_el_banco_prueba.sql
--
-- El real lo lanza Julio. Vuelta atrás: supabase/vuelta-atras/20261210T2245_e9b5_recibo_pagado_por_el_banco.down.sql

-- 1 · La vía de un pago, en palabras ----------------------------------------------------------------------------------------------
create or replace function public._conta_recibo_via_en_palabras(p_via text)
returns text language sql immutable set search_path = public as $via$
  select case p_via
    when 'transferencia' then 'por transferencia' when 'bizum' then 'por Bizum' when 'tarjeta' then 'con tarjeta'
    when 'efectivo' then 'en efectivo' when 'gocardless' then 'con un cargo nuevo de GoCardless'
    else 'por ' || coalesce(nullif(btrim(p_via), ''), 'otra vía') end
$via$;
comment on function public._conta_recibo_via_en_palabras(text) is 'E9b · paso 5 · La vía de un pago de lo devuelto como la lee una persona («por transferencia»), para el historial del recibo.';
revoke all on function public._conta_recibo_via_en_palabras(text) from public, anon, authenticated;
grant execute on function public._conta_recibo_via_en_palabras(text) to service_role;

-- 2 · Igualar: lo devuelto del mes y pagado con su dinero, PAGADO ----------------------------------------------------------------
select public._respaldar_funcion('public.conta_recibos_control_igualar(uuid,text)', '20261210T2245_e9b5_recibo_pagado_por_el_banco');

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
        when bool_or(arrastrado) then 'gocardless'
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
revoke all on function public.conta_recibos_control_igualar(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_recibos_control_igualar(uuid, text) to service_role;
comment on function public.conta_recibos_control_igualar(uuid, text) is
  'R24 · A19 · A19b · A19c · E9b5 · Rehace los recibos de un mes (AAAA-MM) de una empresa desde GoCardless (con la ficha de Clientes y cuotas o el enlace atado) y lo cobrado por el banco y con tarjeta casado a su ficha. Desde 2026-12: lo devuelto y sin pagar de meses anteriores (desde el 01/11) entra como devuelto con su mes y su recargo, y solo se da por pagado con el dinero que paga esa cuota (_conta_cuota_devuelta_pagada; la cuota siguiente de la suscripción no la paga); la forma de pago esperada, el día del cobro y los recibos que ya no tienen nada, anulados y sin cifras ni líneas (lo que tenían, en su historial). A19c: desde 2026-12, la cuota «cancelled» de GoCardless (anulada antes de cobrarse) va como línea «anulada»: no cuenta en lo devuelto ni hace el recibo devuelto; con solo anuladas, el recibo está anulado. E9b5: desde 2026-12, un recibo cuyas devueltas del mes están todas pagadas con su dinero (_conta_cuota_devuelta_pagada: banco casado a ella, otra vía o un cargo nuevo) queda PAGADO, con el día y la vía en la línea y en su historial; con una sin pagar, sigue devuelto; y un pagado que vuelve a deber vuelve a devuelto. No cambia reclamado ni incobrable. Apunta cada cambio de estado. Solo el servicio (la lectura de GoCardless).';
