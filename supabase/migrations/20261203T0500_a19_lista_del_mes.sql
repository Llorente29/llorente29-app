-- supabase/migrations/20261203T0500_a19_lista_del_mes.sql
--
-- A19 (03/12) · LA LISTA DEL MES: QUÉ SE COBRA A CADA CLIENTE, CÓMO Y SI HA PAGADO. Primero está la lista de lo que hay que
-- cobrar y cada cobro se casa con su fila. Se construye sobre el recibo del mes del R24 (conta_recibo_control, un recibo
-- por empresa, cliente y mes, que ya rellena sola la lectura de GoCardless): no se hace una tabla nueva al lado. La lista
-- empieza en DICIEMBRE de 2026: noviembre no se toca.
--
--   1. AÑADE en conta_recibo_control cinco columnas que admiten nulos:
--        · forma_pago: la forma de pago esperada (gocardless, transferencia, tarjeta o bizum);
--        · arrastrado_cent y recargo_cent: lo devuelto y sin pagar de meses anteriores que el cliente aún debe, y su
--          recargo (2,00 € por cuota devuelta: 1,65 € más IVA, concepto 0018 de Cegid);
--        · cobrado_el: el día del último cobro del mes (para «Cobrado 04/12»);
--        · anulado_motivo: por qué un recibo ya no se espera, en palabras.
--   2. CAMBIA el CHECK del estado (de la tabla y de su historial): SOLO AMPLÍA, con «anulado». Lo de antes sigue valiendo.
--      previsto → mandado (en curso) → cobrado | devuelto → reclamado → pagado | incobrable | anulado.
--   3. AÑADE conta_recibo_estado_en_palabras(estado): el estado como lo lee una persona (lo usa el historial).
--   4. CAMBIA conta_recibos_control_igualar(empresa, mes), con la misma firma y su respaldo (_respaldar_funcion). Desde
--      diciembre de 2026, además de lo de siempre:
--        · las cuotas de GoCardless devueltas de meses anteriores (desde el 01/11, cuando el banco de QBO entra en
--          Sumied) que no se han pagado por otra vía, ni por el banco, ni en un cobro posterior de la misma cuota, entran
--          en el recibo del mes como DEVUELTO, con su mes de origen y su recargo. No se vuelven a prever como cobro nuevo:
--          no suman a lo que «se tenía que cobrar» del mes. Si se pagan dentro del mes, la línea pasa a «pagado» con su
--          día y su vía;
--        · la forma de pago esperada sale de cómo se cobra (GoCardless si tiene una cuota allí; si no, la del banco);
--        · un recibo que ya no tiene nada (la ficha se unió a otra o la cuota se quitó en GoCardless) pasa a «anulado» con
--          su motivo, en vez de quedarse con las cifras de antes;
--        · cada línea lleva además la causa de la devolución, la cuota de GoCardless a la que pertenece y su texto (de ahí
--          salen en pantalla el concepto de Cegid y el trabajador, con la tabla aprobada de _shared/cegidMandar.ts).
--      Lo de antes de diciembre (noviembre) se iguala exactamente como hasta hoy. Lo sigue llamando la lectura de
--      GoCardless (conta-gocardless-leer) al acabar: el estado se actualiza solo con lo de GoCardless, sin tocarlo.
--      md5 de pg_get_functiondef en producción el 03/12, la de la 20261129T0733.
--   5. AÑADE conta_lista_del_mes(empresa, mes): lo que lee la pantalla «El mes» (solo lee): los recibos del mes con el
--      nombre de la ficha y su código de Cegid; los clientes activos en Bitrix24 de esa empresa sin ninguna cuota este mes
--      («sin cargo este mes», sin importe: no hay una referencia fiable) y las cuotas de GoCardless sin cliente (ya están
--      en «Pendiente de revisar» como gocardless_sin_ficha: aquí solo se cuentan).
--   6. DATOS · Rehace la lista de diciembre de QBO Integrity con la función nueva, con su RESPALDO antes
--      (conta_recibo_control_a19_respaldo y conta_recibo_control_evento_a19_respaldo): la vuelta atrás deja cada recibo y
--      su historial como estaban, fila a fila. Solo escribe en conta_recibo_control y su historial.
--
-- cambia: public.conta_recibo_control · prueba: supabase/staging/sql/20261203_a19_lista_del_mes_prueba.sql
-- cambia: public.conta_recibo_control_evento · prueba: supabase/staging/sql/20261203_a19_lista_del_mes_prueba.sql
-- cambia: public.conta_recibos_control_igualar(uuid,text) · prueba: supabase/staging/sql/20261203_a19_lista_del_mes_prueba.sql
--
-- No toca GoCardless, el banco, las facturas, Cegid ni noviembre. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261203T0500_a19_lista_del_mes.down.sql

-- 1 · Las columnas ------------------------------------------------------------------------------------------------------------
alter table public.conta_recibo_control
  add column if not exists forma_pago text
    constraint conta_recibo_control_forma_pago_ck check (forma_pago is null or forma_pago in ('gocardless', 'transferencia', 'tarjeta', 'bizum')),
  add column if not exists arrastrado_cent integer
    constraint conta_recibo_control_arrastrado_ck check (arrastrado_cent is null or arrastrado_cent >= 0),
  add column if not exists recargo_cent integer
    constraint conta_recibo_control_recargo_ck check (recargo_cent is null or recargo_cent >= 0),
  add column if not exists cobrado_el date,
  add column if not exists anulado_motivo text;
comment on column public.conta_recibo_control.forma_pago is 'A19 · La forma de pago esperada: gocardless, transferencia, tarjeta o bizum. Null: aún no se sabe.';
comment on column public.conta_recibo_control.arrastrado_cent is 'A19 · Lo devuelto y sin pagar de meses anteriores (desde el 01/11/2026) que este cliente aún debe al empezar el mes, en céntimos. No suma a lo que se tenía que cobrar del mes.';
comment on column public.conta_recibo_control.recargo_cent is 'A19 · El recargo de lo arrastrado: 2,00 € por cuota devuelta (1,65 € más IVA, concepto 0018), en céntimos.';
comment on column public.conta_recibo_control.cobrado_el is 'A19 · El día del último cobro del mes (GoCardless, banco o tarjeta).';
comment on column public.conta_recibo_control.anulado_motivo is 'A19 · Por qué el recibo ya no se espera (estado anulado), en palabras.';

-- 2 · «Anulado», un estado más (el CHECK solo amplía) ---------------------------------------------------------------------------
alter table public.conta_recibo_control drop constraint if exists conta_recibo_control_estado_check;
alter table public.conta_recibo_control add constraint conta_recibo_control_estado_check
  check (estado in ('previsto', 'mandado', 'cobrado', 'devuelto', 'reclamado', 'pagado', 'incobrable', 'anulado'));
alter table public.conta_recibo_control_evento drop constraint if exists conta_recibo_control_evento_a_check;
alter table public.conta_recibo_control_evento add constraint conta_recibo_control_evento_a_check
  check (a in ('previsto', 'mandado', 'cobrado', 'devuelto', 'reclamado', 'pagado', 'incobrable', 'anulado'));
alter table public.conta_recibo_control_evento drop constraint if exists conta_recibo_control_evento_de_check;
alter table public.conta_recibo_control_evento add constraint conta_recibo_control_evento_de_check
  check (de is null or de in ('previsto', 'mandado', 'cobrado', 'devuelto', 'reclamado', 'pagado', 'incobrable', 'anulado'));

-- 3 · El estado en palabras ---------------------------------------------------------------------------------------------------
create or replace function public.conta_recibo_estado_en_palabras(p_estado text)
returns text language sql immutable set search_path = public as $$
  select case p_estado
    when 'previsto' then 'Previsto' when 'mandado' then 'En curso' when 'cobrado' then 'Cobrado' when 'devuelto' then 'Devuelto'
    when 'reclamado' then 'Reclamado' when 'pagado' then 'Pagado' when 'incobrable' then 'Incobrable' when 'anulado' then 'Anulado'
    else coalesce(p_estado, '—') end
$$;
comment on function public.conta_recibo_estado_en_palabras(text) is 'A19 · El estado de un recibo del mes como lo lee una persona («mandado» es «En curso»).';
revoke all on function public.conta_recibo_estado_en_palabras(text) from public, anon;
grant execute on function public.conta_recibo_estado_en_palabras(text) to authenticated, service_role;

-- 4 · Igualar, con lo arrastrado, la forma de pago y los anulados -----------------------------------------------------------------
select public._respaldar_funcion('public.conta_recibos_control_igualar(uuid,text)', '20261203T0500_a19_lista_del_mes');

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
    -- A19 · Lo devuelto de meses anteriores y su pago, si lo hay: por otra vía (apuntado a mano), por el banco (casado a la
    -- cuota) o en un cobro posterior de la misma cuota de GoCardless. Lo pagado antes de empezar el mes no se arrastra.
    devueltas as (
      select coalesce(cc.party_id, en.party_id) party_id, b.gc_id, b.importe, b.fecha, b.motivo_es, b.causa, b.suscripcion_gc_id,
        coalesce(s.nombre, b.descripcion) concepto, pg.el pagado_el, pg.via pagado_via
      from public.conta_gc_cobro b
      left join public.conta_gc_mandato m on m.company_id = b.company_id and m.gc_id = b.mandato_gc_id
      left join lateral (select x.party_id from public.conta_cobro_cliente x where x.company_id = b.company_id and x.gc_cliente_id = m.gc_cliente_id and x.party_id is not null limit 1) cc on true
      left join lateral (select x.party_id from public.conta_gc_enlace x where x.company_id = b.company_id and x.gc_cliente_id = m.gc_cliente_id and x.estado = 'atado' and x.party_id is not null limit 1) en on true
      left join public.conta_gc_suscripcion s on s.company_id = b.company_id and s.gc_id = b.suscripcion_gc_id
      left join lateral (
        select p.el, p.via from (
          select o.fecha el, case o.via when 'efectivo' then 'efectivo' when 'portal_tarjeta' then 'tarjeta' else 'transferencia' end via
            from public.conta_gc_cobro_otra_via o where o.company_id = b.company_id and o.gc_id = b.gc_id
          union all
          select bc.fecha, case when bc.via in ('tarjeta', 'bizum') then bc.via else 'transferencia' end
            from public.conta_banco_cobro_recibo br join public.conta_banco_cobro bc on bc.movement_id = br.movement_id and bc.company_id = br.company_id
            where br.company_id = b.company_id and br.gc_id = b.gc_id
          union all
          select p2.fecha, 'gocardless'
            from public.conta_gc_cobro p2
            where p2.company_id = b.company_id and b.suscripcion_gc_id is not null and p2.suscripcion_gc_id = b.suscripcion_gc_id
              and p2.fecha > b.fecha and p2.estado in ('confirmed', 'paid_out')
        ) p order by p.el limit 1
      ) pg on true
      where v_lista and b.company_id = p_company and b.estado in ('failed', 'charged_back')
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
  if v_lista then
    for v_viejo in
      select * from public.conta_recibo_control
      where company_id = p_company and mes = p_mes and estado not in ('reclamado', 'pagado', 'incobrable', 'anulado') and not (party_id = any (v_vistos))
    loop
      update public.conta_recibo_control set estado = 'anulado', igualado_at = now(), cambiado_at = now(),
          anulado_motivo = 'Ya no tiene ninguna cuota este mes en GoCardless ni cobros del banco: la ficha se unió a otra o la cuota se quitó.'
        where id = v_viejo.id;
      insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
        values (v_cuenta, p_company, v_viejo.id, v_viejo.estado, 'anulado',
          'Pasa de ' || public.conta_recibo_estado_en_palabras(v_viejo.estado) || ' a Anulado: ya no tiene ninguna cuota este mes.', 'GoCardless');
      v_anulados := v_anulados + 1;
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
  'R24 · A19 · Rehace los recibos de un mes (AAAA-MM) de una empresa desde GoCardless (con la ficha de Clientes y cuotas o el enlace atado) y lo cobrado por el banco y con tarjeta casado a su ficha. Desde 2026-12: lo devuelto y sin pagar de meses anteriores (desde el 01/11) entra como devuelto con su mes y su recargo, la forma de pago esperada, el día del cobro y los recibos que ya no tienen nada, anulados. No cambia reclamado, pagado ni incobrable. Apunta cada cambio de estado. Solo el servicio (la lectura de GoCardless).';

-- 5 · Lo que lee la pantalla «El mes» ------------------------------------------------------------------------------------------
create or replace function public.conta_lista_del_mes(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $lista$
declare v_cuenta uuid; v_ini date; v_fin date;
begin
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  v_ini := (p_mes || '-01')::date;
  v_fin := (v_ini + interval '1 month')::date;
  return jsonb_build_object(
    'mes', p_mes,
    'igualado_at', (select max(r.igualado_at) from public.conta_recibo_control r where r.company_id = p_company and r.mes = p_mes),
    'recibos', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'party_id', r.party_id, 'nombre', p.name, 'codigo', cc.codigo_cliente, 'estado', r.estado,
          'forma_pago', r.forma_pago, 'previsto_cent', r.previsto_cent, 'mandado_cent', r.mandado_cent, 'cobrado_cent', r.cobrado_cent,
          'devuelto_cent', r.devuelto_cent, 'arrastrado_cent', coalesce(r.arrastrado_cent, 0), 'recargo_cent', coalesce(r.recargo_cent, 0),
          'sin_cargo', r.sin_cargo, 'devuelto_el', r.devuelto_el, 'cobrado_el', r.cobrado_el, 'motivo', r.motivo_devuelto,
          'anulado_motivo', r.anulado_motivo, 'cambiado_at', r.cambiado_at, 'lineas', r.lineas) order by p.name nulls last, r.party_id)
      from public.conta_recibo_control r
      left join public.party p on p.id = r.party_id
      left join public.conta_cobro_cliente cc on cc.company_id = r.company_id and cc.party_id = r.party_id
      where r.company_id = p_company and r.mes = p_mes), '[]'::jsonb),
    -- Activos en Bitrix24 con esta empresa y sin ninguna cuota este mes: la cuota de Bitrix24 solo orienta, no hay importe.
    'sin_cargo', coalesce((
      select jsonb_agg(jsonb_build_object('party_id', g.party_id, 'nombre', p.name, 'codigo', cc.codigo_cliente, 'situacion', g.situacion,
          'en_gocardless', exists (select 1 from public.conta_gc_suscripcion s where s.company_id = p_company and s.gc_cliente_id = cc.gc_cliente_id and s.estado = 'active'))
          order by p.name nulls last, g.party_id)
      from public.conta_gestoria_cliente g
      join public.party p on p.id = g.party_id
      left join public.conta_cobro_cliente cc on cc.company_id = p_company and cc.party_id = g.party_id
      where g.account_id = v_cuenta and coalesce(g.emisor_segun_crm, g.emisor_segun_bitrix) = p_company and g.situacion in ('activo', 'moroso')
        and not exists (select 1 from public.conta_recibo_control r where r.company_id = p_company and r.mes = p_mes and r.party_id = g.party_id and r.estado <> 'anulado')), '[]'::jsonb),
    -- Cuotas de GoCardless del mes sin cliente: ya están en «Pendiente de revisar» (gocardless_sin_ficha). Aquí solo se cuentan.
    'sin_ficha', (
      select jsonb_build_object('cuotas', count(*), 'cent', coalesce(sum(round(g.importe * 100)), 0)::bigint)
      from public.conta_gc_cobro g
      left join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
      where g.company_id = p_company and g.fecha >= v_ini and g.fecha < v_fin
        and not exists (select 1 from public.conta_cobro_cliente x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.party_id is not null)
        and not exists (select 1 from public.conta_gc_enlace x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.estado = 'atado' and x.party_id is not null))
  );
end $lista$;
comment on function public.conta_lista_del_mes(uuid, text) is
  'A19 · Lo que lee la pantalla «El mes»: los recibos del mes (con el nombre de la ficha y su código de Cegid), los activos en Bitrix24 sin ninguna cuota este mes y las cuotas de GoCardless sin cliente. Solo lee; cualquiera de la cuenta.';
revoke all on function public.conta_lista_del_mes(uuid, text) from public, anon;
grant execute on function public.conta_lista_del_mes(uuid, text) to authenticated, service_role;

-- 6 · Diciembre de QBO Integrity, rehecho con su respaldo -------------------------------------------------------------------------
create table if not exists public.conta_recibo_control_a19_respaldo as
  select r.* from public.conta_recibo_control r where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = '2026-12';
create table if not exists public.conta_recibo_control_evento_a19_respaldo as
  select e.id from public.conta_recibo_control_evento e
  where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.recibo_id in (select id from public.conta_recibo_control where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = '2026-12');
comment on table public.conta_recibo_control_a19_respaldo is 'A19 · Respaldo de los recibos de diciembre de 2026 de QBO Integrity antes de rehacerlos (20261203T0500). Lo usa la vuelta atrás.';
comment on table public.conta_recibo_control_evento_a19_respaldo is 'A19 · Los ids del historial de esos recibos antes de rehacerlos (20261203T0500). Lo usa la vuelta atrás.';
alter table public.conta_recibo_control_a19_respaldo enable row level security;
alter table public.conta_recibo_control_evento_a19_respaldo enable row level security;
revoke all on public.conta_recibo_control_a19_respaldo from public, anon, authenticated;
revoke all on public.conta_recibo_control_evento_a19_respaldo from public, anon, authenticated;
grant all on public.conta_recibo_control_a19_respaldo to service_role;
grant all on public.conta_recibo_control_evento_a19_respaldo to service_role;

do $diciembre$ begin
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then
    perform public.conta_recibos_control_igualar('58e574ec-012a-4483-9f5b-3501cc023ba4', '2026-12');
  end if;
end $diciembre$;
