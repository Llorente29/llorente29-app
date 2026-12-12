-- supabase/migrations/20261210T0533_a19b_cuota_devuelta.sql
--
-- A19b (10/12) · LA LISTA DEL MES: UNA CUOTA DEVUELTA NO SE PAGA CON EL COBRO DEL MES SIGUIENTE. Lo encontró el R24r (#1087)
-- midiendo en producción: la A19 (20261203T0500) daba por pagada una cuota devuelta en cuanto GoCardless cobraba la cuota
-- siguiente de la misma suscripción («un cobro posterior de la misma cuota»). Esa cuota es la del mes siguiente, no la
-- deuda: medido el 10/12, 19 cuotas de QBO (2.069,10 €) y 11 de la segunda empresa (747,90 €) salían «pagadas» en
-- diciembre sin estarlo y desaparecían desde enero. Y los recibos que pasaban a «anulado» conservaban sus cifras.
--
--   1. AÑADE _conta_cuota_devuelta_pagada(empresa, cuota): EL ÚNICO SITIO donde se decide si una cuota devuelta de
--      GoCardless está pagada, y cuándo y cómo. Solo con dinero que la paga a ella:
--        · «pagado por otra vía», apuntado a mano (conta_gc_cobro_otra_via);
--        · un cobro del banco casado a ella (K14, conta_banco_cobro_recibo);
--        · un cargo NUEVO de GoCardless por ella: suelto (sin suscripción), del mismo mandato, posterior, cobrado, por el
--          mismo importe y con el mismo concepto. Si ese cargo encaja con más de una devuelta, hay duda: no paga ninguna.
--      El reintento de GoCardless es la MISMA cuota (mismo id): si se cobra, deja de estar devuelta y no llega aquí.
--      El cobro normal del mes siguiente es de ese mes: no cuenta. Si hay duda, la cuota sigue debiéndose.
--   2. AÑADE _conta_recibo_lo_que_tenia(recibo): las cifras de un recibo, en palabras, para su historial al anularlo.
--   3. CAMBIA conta_recibos_control_igualar(empresa, mes), con la misma firma y su respaldo:
--        · lo arrastrado de meses anteriores se paga solo con _conta_cuota_devuelta_pagada (ya no con la cuota siguiente);
--        · devuelta es cualquier estado de devolución de GoCardless (failed, charged_back y sus «settled»), como en el mes;
--        · ANULADO = CERO: el recibo que pasa a anulado se queda sin cifras ni líneas (lo que tenía, escrito en su
--          historial), y un anulado de antes que aún las tenga, igual. Se elige ponerlas a cero, no filtrar en cada
--          lectura: así ninguna suma ni lista lo cuenta, la escriba quien la escriba.
--      md5 de pg_get_functiondef en producción el 10/12: f8e8e1da56164cd293b9c0af7615c1a0 (la de la 20261203T0500).
--   4. CAMBIA conta_impagados(empresa, hoy), con la misma firma y su respaldo: el pago atado a cada cuota sale de la misma
--      _conta_cuota_devuelta_pagada (antes: otra vía y banco, a mano). Lo demás, igual. Con los datos del 10/12 da lo
--      mismo al céntimo (no hay ningún cargo nuevo por una devuelta).
--      md5 en producción el 10/12: 8c02971104d467b0c13e25d71d6ab574 (la de la 20261210T0010).
--   5. DATOS · Rehace los recibos de diciembre de 2026 en adelante de todas las empresas con la función nueva, con su
--      RESPALDO antes (conta_recibo_control_a19b_respaldo y conta_recibo_control_evento_a19b_respaldo): las cuotas dadas
--      por pagadas sin estarlo vuelven a deberse, en su mes y con su recargo, y los anulados se quedan sin cifras. PARA si
--      después queda un anulado con cifras o una arrastrada «pagada por GoCardless» sin un cargo suyo. Noviembre no se toca.
--
-- cambia: public.conta_recibo_control · prueba: supabase/staging/sql/20261210_a19b_cuota_devuelta_prueba.sql
-- cambia: public.conta_recibo_control_evento · prueba: supabase/staging/sql/20261210_a19b_cuota_devuelta_prueba.sql
-- cambia: public.conta_recibos_control_igualar(uuid,text) · prueba: supabase/staging/sql/20261210_a19b_cuota_devuelta_prueba.sql
-- cambia: public.conta_impagados(uuid,date) · prueba: supabase/staging/sql/20261210_a19b_cuota_devuelta_prueba.sql
--
-- No toca GoCardless, el banco, Bitrix24, Cegid, las facturas ni noviembre. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261210T0533_a19b_cuota_devuelta.down.sql

-- 1 · Cuándo está pagada una cuota devuelta ---------------------------------------------------------------------------------
create or replace function public._conta_cuota_devuelta_pagada(p_company uuid, p_gc_id text)
returns table (el date, por text, via text)
language sql stable set search_path = public as $pagada$
  with b as (
    select g.company_id, g.gc_id, g.mandato_gc_id, g.fecha, round(g.importe * 100)::int cent,
           lower(btrim(coalesce(s.nombre, g.descripcion))) concepto
      from public.conta_gc_cobro g
      left join public.conta_gc_suscripcion s on s.company_id = g.company_id and s.gc_id = g.suscripcion_gc_id
     where g.company_id = p_company and g.gc_id = p_gc_id
  )
  select p.el, p.por, p.via from (
    -- «Pagado por otra vía», apuntado a mano
    select o.fecha el, 'otra_via'::text por,
           case o.via when 'efectivo' then 'efectivo' when 'portal_tarjeta' then 'tarjeta' else 'transferencia' end via, 1 orden
      from public.conta_gc_cobro_otra_via o where o.company_id = p_company and o.gc_id = p_gc_id
    union all
    -- Un cobro del banco casado a ESTA cuota (K14)
    select bc.fecha, 'banco', case when bc.via in ('tarjeta', 'bizum') then bc.via else 'transferencia' end, 2
      from public.conta_banco_cobro_recibo br
      join public.conta_banco_cobro bc on bc.company_id = br.company_id and bc.movement_id = br.movement_id
     where br.company_id = p_company and br.gc_id = p_gc_id
    union all
    -- Un cargo NUEVO de GoCardless por ella: suelto, del mismo mandato, posterior, cobrado, mismo importe y concepto, y que
    -- no encaje con ninguna otra devuelta (si encaja con dos, hay duda y no paga ninguna).
    select n.fecha, 'gocardless', 'gocardless', 3
      from b
      join public.conta_gc_cobro n on n.company_id = b.company_id and n.mandato_gc_id = b.mandato_gc_id and n.suscripcion_gc_id is null
       and n.gc_id <> b.gc_id and n.fecha > b.fecha and n.estado in ('confirmed', 'paid_out')
       and round(n.importe * 100)::int = b.cent and b.concepto is not null and b.concepto <> '' and lower(btrim(n.descripcion)) = b.concepto
     where (select count(*) from public.conta_gc_cobro d
              left join public.conta_gc_suscripcion ds on ds.company_id = d.company_id and ds.gc_id = d.suscripcion_gc_id
             where d.company_id = n.company_id and d.mandato_gc_id = n.mandato_gc_id and d.gc_id <> n.gc_id and d.fecha < n.fecha
               and d.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled')
               and round(d.importe * 100)::int = round(n.importe * 100)::int
               and lower(btrim(coalesce(ds.nombre, d.descripcion))) = lower(btrim(n.descripcion))) = 1
  ) p
  order by p.el, p.orden
  limit 1
$pagada$;
comment on function public._conta_cuota_devuelta_pagada(uuid, text) is
  'A19b · El único sitio donde se decide si una cuota devuelta de GoCardless está pagada: «pagado por otra vía», el banco casado a ella o un cargo nuevo de GoCardless por ella (suelto, mismo mandato, importe y concepto, posterior y cobrado, sin otra devuelta que encaje). La cuota siguiente de la suscripción no la paga. Devuelve el primer pago (día, por qué vía) o nada. Lo usan conta_recibos_control_igualar y conta_impagados.';
revoke all on function public._conta_cuota_devuelta_pagada(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cuota_devuelta_pagada(uuid, text) to service_role;

-- 2 · Lo que tenía un recibo, en palabras (para su historial al anularlo) -----------------------------------------------------
create or replace function public._conta_recibo_lo_que_tenia(r public.conta_recibo_control)
returns text language sql immutable set search_path = public as $tenia$
  select case when x.partes = '' then '' else ' Tenía ' || x.partes || '.' end
  from (select concat_ws(', ',
      case when r.previsto_cent + r.mandado_cent + r.cobrado_cent + r.devuelto_cent > 0
           then replace(to_char((r.previsto_cent + r.mandado_cent + r.cobrado_cent + r.devuelto_cent) / 100.0, 'FM999999990.00'), '.', ',') || ' € del mes' end,
      case when coalesce(r.arrastrado_cent, 0) > 0 then replace(to_char(r.arrastrado_cent / 100.0, 'FM999999990.00'), '.', ',') || ' € arrastrados' end,
      case when coalesce(r.recargo_cent, 0) > 0 then replace(to_char(r.recargo_cent / 100.0, 'FM999999990.00'), '.', ',') || ' € de recargo' end,
      case when jsonb_array_length(r.lineas) > 0 then jsonb_array_length(r.lineas) || case when jsonb_array_length(r.lineas) = 1 then ' línea' else ' líneas' end end) partes) x
$tenia$;
comment on function public._conta_recibo_lo_que_tenia(public.conta_recibo_control) is 'A19b · Las cifras de un recibo en palabras («Tenía 60,50 € del mes, 121,00 € arrastrados…»), para su historial al anularlo.';
revoke all on function public._conta_recibo_lo_que_tenia(public.conta_recibo_control) from public, anon, authenticated;
grant execute on function public._conta_recibo_lo_que_tenia(public.conta_recibo_control) to service_role;

-- 3 · Igualar: lo arrastrado se paga solo con su dinero; anulado = cero ----------------------------------------------------------
select public._respaldar_funcion('public.conta_recibos_control_igualar(uuid,text)', '20261210T0533_a19b_cuota_devuelta');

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
          causa, suscripcion_gc_id suscripcion, false arrastrado, null::text origen, 0 recargo, null::date pagado_el, null::text pagado_via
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
        when bool_or(via = 'gocardless' and not arrastrado) then 'gocardless'
        when bool_or(via in ('transferencia', 'traspaso', 'cajero') and not arrastrado) then 'transferencia'
        when bool_or(via = 'bizum' and not arrastrado) then 'bizum'
        when bool_or(via = 'tarjeta' and not arrastrado) then 'tarjeta'
        when bool_or(arrastrado) then 'gocardless'
      end forma_pago,
      case
        when bool_or(clase in ('devuelto', 'sin_cargo')) then 'devuelto'
        when bool_or(clase = 'previsto' and not arrastrado) then 'previsto'
        when bool_or(clase = 'mandado' and not arrastrado) then 'mandado'
        when bool_or(not arrastrado) then 'cobrado'
        else 'pagado'
      end estado,
      -- Antes de diciembre, las líneas como hasta hoy (noviembre no se toca); desde diciembre, con lo que añade el A19.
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
          forma_pago, arrastrado_cent, recargo_cent, cobrado_el)
        values (v_cuenta, p_company, r.party_id, p_mes, r.estado, r.previsto_cent, r.mandado_cent, r.cobrado_cent, r.devuelto_cent, r.sin_cargo, r.devuelto_el, r.motivo, r.lineas,
          case when v_lista then r.forma_pago end, case when v_lista then r.arrastrado_cent end, case when v_lista then r.recargo_cent end, case when v_lista then r.cobrado_el end)
        returning id into v_id;
      insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
        values (v_cuenta, p_company, v_id, null, r.estado,
          case when v_lista then 'Recibo de ' || p_mes || ': ' || public.conta_recibo_estado_en_palabras(r.estado) || ', según GoCardless y el banco.'
               else 'Recibo de ' || p_mes || ': ' || r.estado || ', según GoCardless y el banco.' end, 'GoCardless');
      v_nuevos := v_nuevos + 1;
    else
      -- Reclamado, pagado e incobrable los pone el recobro o la persona: GoCardless ya no los cambia (sí las cifras).
      v_estado := case when v_viejo.estado in ('reclamado', 'pagado', 'incobrable') then v_viejo.estado else r.estado end;
      update public.conta_recibo_control set estado = v_estado, previsto_cent = r.previsto_cent, mandado_cent = r.mandado_cent, cobrado_cent = r.cobrado_cent,
          devuelto_cent = r.devuelto_cent, sin_cargo = r.sin_cargo, devuelto_el = r.devuelto_el, motivo_devuelto = r.motivo, lineas = r.lineas, igualado_at = now(),
          forma_pago = case when v_lista then coalesce(r.forma_pago, v_viejo.forma_pago) else v_viejo.forma_pago end,
          arrastrado_cent = case when v_lista then r.arrastrado_cent else v_viejo.arrastrado_cent end,
          recargo_cent = case when v_lista then r.recargo_cent else v_viejo.recargo_cent end,
          cobrado_el = case when v_lista then r.cobrado_el else v_viejo.cobrado_el end,
          anulado_motivo = case when v_estado = 'anulado' then v_viejo.anulado_motivo end,
          cambiado_at = case when v_estado <> v_viejo.estado then now() else cambiado_at end
        where id = v_viejo.id;
      if v_estado <> v_viejo.estado then
        insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
          values (v_cuenta, p_company, v_viejo.id, v_viejo.estado, v_estado,
            case when v_lista then 'Pasa de ' || public.conta_recibo_estado_en_palabras(v_viejo.estado) || ' a ' || public.conta_recibo_estado_en_palabras(v_estado) || ', según GoCardless y el banco.'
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
  'R24 · A19 · A19b · Rehace los recibos de un mes (AAAA-MM) de una empresa desde GoCardless (con la ficha de Clientes y cuotas o el enlace atado) y lo cobrado por el banco y con tarjeta casado a su ficha. Desde 2026-12: lo devuelto y sin pagar de meses anteriores (desde el 01/11) entra como devuelto con su mes y su recargo, y solo se da por pagado con el dinero que paga esa cuota (_conta_cuota_devuelta_pagada; la cuota siguiente de la suscripción no la paga); la forma de pago esperada, el día del cobro y los recibos que ya no tienen nada, anulados y sin cifras ni líneas (lo que tenían, en su historial). No cambia reclamado, pagado ni incobrable. Apunta cada cambio de estado. Solo el servicio (la lectura de GoCardless).';

-- 4 · Impagados: el pago de cada cuota, del mismo sitio -------------------------------------------------------------------------
select public._respaldar_funcion('public.conta_impagados(uuid,date)', '20261210T0533_a19b_cuota_devuelta');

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
    -- arrastradas, y las que una línea da por pagadas): una vez cada una, la del recibo más nuevo.
    select distinct on (x->>'id') r.party_id, x->>'id' gc_id
      from public.conta_recibo_control r, jsonb_array_elements(r.lineas) x
     where r.company_id = p_company and r.mes >= to_char(v_desde, 'YYYY-MM') and r.mes <= to_char(v_hoy, 'YYYY-MM') and r.estado <> 'anulado'
       and x->>'via' = 'gocardless' and x->>'clase' in ('devuelto', 'sin_cargo', 'pagado')
     order by x->>'id', r.mes desc, r.igualado_at desc
  ), c as (
    select l.party_id, g.gc_id, g.estado, g.fecha, g.devuelto_el, round(g.importe * 100)::int cent, g.motivo_es,
           (select r.id from public.conta_recibo_control r where r.company_id = p_company and r.party_id = l.party_id and r.mes = to_char(g.fecha, 'YYYY-MM')) recibo_id,
           pg.el pagado_el, pg.por pagado_por
      from lin l
      join public.conta_gc_cobro g on g.company_id = p_company and g.gc_id = l.gc_id
      -- A19b · El pago atado a ESTA cuota, del único sitio que lo decide (otra vía, banco casado o un cargo nuevo de
      -- GoCardless por ella). La cuota siguiente de la suscripción no la paga.
      left join lateral (select x.el, x.por from public._conta_cuota_devuelta_pagada(p_company, g.gc_id) x) pg on true
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'gc_id', c.gc_id, 'recibo_id', c.recibo_id, 'party_id', c.party_id, 'cliente', coalesce(nullif(btrim(p.name), ''), 'Cliente sin nombre'),
      'codigo', cc.codigo_cliente, 'mes', to_char(c.fecha, 'YYYY-MM'), 'estado_gc', c.estado, 'fecha', c.fecha, 'devuelto_el', c.devuelto_el,
      'cent', c.cent, 'motivo', c.motivo_es,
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
    -- Con las de arriba, cuadra con GoCardless al céntimo.
    'sin_ficha', (
      select jsonb_build_object('cuotas', count(*), 'cent', coalesce(sum(round(g.importe * 100)), 0)::bigint)
        from public.conta_gc_cobro g
       where g.company_id = p_company and g.fecha >= v_desde and g.fecha <= v_hoy
         and g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled', 'cancelled', 'customer_approval_denied')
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
comment on function public.conta_impagados(uuid, date) is
  'R24r · A19b · Lo que necesita el motor de impagados (_shared/cobros/impagados.ts): las cuotas devueltas de los recibos del mes desde noviembre de 2026, con su estado de hoy en GoCardless y su pago atado (de _conta_cuota_devuelta_pagada: otra vía, banco o un cargo nuevo de GoCardless por ella); los cobros del cliente sin cuota; lo devuelto sin ficha y lo cobrado sin asignar; los ajustes, el TPV, la cuenta para transferencia, los avisos enviados y las paradas. Solo lee; cualquiera de la cuenta, o el servicio.';
revoke all on function public.conta_impagados(uuid, date) from public, anon;
grant execute on function public.conta_impagados(uuid, date) to authenticated, service_role;

-- 5 · Diciembre de 2026 en adelante, rehecho con su respaldo -------------------------------------------------------------------
create table if not exists public.conta_recibo_control_a19b_respaldo as
  select r.* from public.conta_recibo_control r where r.mes >= '2026-12';
create table if not exists public.conta_recibo_control_evento_a19b_respaldo as
  select e.id from public.conta_recibo_control_evento e
  where e.recibo_id in (select id from public.conta_recibo_control where mes >= '2026-12');
comment on table public.conta_recibo_control_a19b_respaldo is 'A19b · Respaldo de los recibos de diciembre de 2026 en adelante antes de rehacerlos (20261210T0533). Lo usa la vuelta atrás.';
comment on table public.conta_recibo_control_evento_a19b_respaldo is 'A19b · Los ids del historial de esos recibos antes de rehacerlos (20261210T0533). Lo usa la vuelta atrás.';
alter table public.conta_recibo_control_a19b_respaldo enable row level security;
alter table public.conta_recibo_control_evento_a19b_respaldo enable row level security;
revoke all on public.conta_recibo_control_a19b_respaldo from public, anon, authenticated;
revoke all on public.conta_recibo_control_evento_a19b_respaldo from public, anon, authenticated;
grant all on public.conta_recibo_control_a19b_respaldo to service_role;
grant all on public.conta_recibo_control_evento_a19b_respaldo to service_role;

do $datos$
declare x record; v_mal int;
begin
  for x in select distinct company_id, mes from public.conta_recibo_control where mes >= '2026-12' order by company_id, mes loop
    perform public.conta_recibos_control_igualar(x.company_id, x.mes);
  end loop;
  -- Anulado = cero, en todos los meses.
  select count(*) into v_mal from public.conta_recibo_control
   where estado = 'anulado' and (previsto_cent + mandado_cent + cobrado_cent + devuelto_cent + coalesce(arrastrado_cent, 0) + coalesce(recargo_cent, 0) > 0
                                 or sin_cargo or jsonb_array_length(lineas) > 0);
  if v_mal > 0 then raise exception 'A19b · quedan % recibos anulados con cifras o líneas.', v_mal; end if;
  -- Ninguna arrastrada «pagada por GoCardless» sin un cargo suyo.
  select count(*) into v_mal from public.conta_recibo_control r, jsonb_array_elements(r.lineas) l
   where r.mes >= '2026-12' and coalesce((l->>'arrastrado')::boolean, false) and l->>'clase' = 'pagado'
     and not exists (select 1 from public._conta_cuota_devuelta_pagada(r.company_id, l->>'id') p where p.el = (l->>'pagado_el')::date);
  if v_mal > 0 then raise exception 'A19b · quedan % cuotas arrastradas dadas por pagadas sin el dinero que las paga.', v_mal; end if;
end $datos$;
