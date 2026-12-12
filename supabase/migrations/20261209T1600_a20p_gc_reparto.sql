-- supabase/migrations/20261209T1600_a20p_gc_reparto.sql
--
-- A20p · «Preparar los asientos de GoCardless» de noviembre de QBO (04/12, 07:49): 281 preparados y 1 pendiente, el cobro
-- PM01XYP0ZD2W76R5TQ6BHPJ6YSPW (04/11, 145,20 €, «GESTORIA MENSUAL LELIMAR & STEFANY»): «La factura 2026/1/2905 ya está
-- cobrada entera (0,00 de 72,60 €): este cobro pasa de su total». Ese cobro se repartió al facturar (R23k): paga la 2905
-- (Lelimar, 72,60) y la 2904 (Stefany, 72,60, atada como «<cobro>:reparto»). El asiento no sabía repartir.
--   · _conta_gc_asientos_plan: un cobro con reparto lleva tres líneas: plataforma al debe por todo; al haber, la 430 del
--     otro cliente por el total de su factura y la del cliente del cobro por el resto.
--   · conta_gc_asientos_preparar: el tope de la factura del cobro se mira con su parte, y la factura del reparto queda
--     cobrada con la suya, con el mismo asiento.
-- Medido: es el único cobro de GoCardless con reparto en QBO. Misma firma en las dos. Sus respaldos, antes. No escribe en
-- ninguna fila. Nada en el camino del pedido.
--
-- cambia: public._conta_gc_asientos_plan(uuid,date) · prueba: supabase/staging/sql/20261209_a20p_gc_reparto_prueba.sql
-- cambia: public.conta_gc_asientos_preparar(uuid,date,text) · prueba: supabase/staging/sql/20261209_a20p_gc_reparto_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261209T1600_a20p_gc_reparto.down.sql

select public._respaldar_funcion('public._conta_gc_asientos_plan(uuid,date)', '20261209T1600_a20p_gc_reparto');
select public._respaldar_funcion('public.conta_gc_asientos_preparar(uuid,date,text)', '20261209T1600_a20p_gc_reparto');

create or replace function public._conta_gc_asientos_plan(p_company uuid, p_mes date)
returns table (clase text, gc_id text, fecha date, importe numeric, party_id uuid, nombre text, cuenta text, concepto text,
               lineas jsonb, pendiente text[])
language plpgsql stable security definer set search_path = public as $$
declare
  v_ini date := date_trunc('month', p_mes)::date;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_aj public.conta_gestoria_ajustes;
  v_pre text; v_pla text; v_ban text; v_d int;
  v_x record; v_cta text; v_num text; v_con text; v_pen text[];
  v_r record; v_rcta text; v_parte numeric;
begin
  select * into v_aj from public.conta_gestoria_ajustes a where a.company_id = p_company;
  v_pre := coalesce(nullif(v_aj.prefijo_cliente, ''), '430');
  v_pla := coalesce(nullif(v_aj.cuenta_plataforma, ''), '57200002');
  v_ban := coalesce(nullif(v_aj.cuenta_banco, ''), '57200000');
  select length(a.code) into v_d from public.company_account a where a.company_id = p_company limit 1;
  v_d := coalesce(v_d, 8);

  -- Los cobros del mes (confirmados, liquidados o retrocedidos después): el cobro, y si se retrocedió, su devolución.
  for v_x in
    -- El cliente de un cobro es, primero, el de la factura en que se facturó (conta_gc_cobro_factura); si no la
    -- tiene, el que GoCardless ata a su cliente (conta_gc_cliente). Así el asiento va a la 430 de quien se facturó.
    select c.gc_id, c.estado, c.fecha, c.importe, coalesce(fi.party_id, k.party_id) as party_id, coalesce(p.name, k.nombre) as nombre, cc.codigo_cliente
      from public.conta_gc_cobro c
      left join public.conta_gc_mandato m on m.company_id = c.company_id and m.gc_id = c.mandato_gc_id
      left join public.conta_gc_cliente k on k.company_id = c.company_id and k.gc_id = m.gc_cliente_id
      left join lateral (select ci.party_id from public.conta_gc_cobro_factura cf
                           join public.customer_invoice ci on ci.id = cf.invoice_id and ci.company_id = cf.company_id
                          where cf.company_id = c.company_id and cf.gc_id = c.gc_id and ci.status = 'emitida'
                          order by ci.id limit 1) fi on true
      left join public.party p on p.id = coalesce(fi.party_id, k.party_id)
      left join public.conta_cobro_cliente cc on cc.company_id = c.company_id and cc.party_id = coalesce(fi.party_id, k.party_id)
     where c.company_id = p_company and c.fecha >= v_ini and c.fecha < v_fin
       and c.estado in ('confirmed', 'paid_out', 'charged_back')
     order by c.fecha, c.gc_id
  loop
    v_pen := '{}';
    v_cta := null;
    if v_x.party_id is null then v_pen := v_pen || 'El cobro no está atado a ningún cliente de Sumied'::text;
    elsif v_x.codigo_cliente is null then v_pen := v_pen || 'El cliente no tiene su 430'::text;
    elsif v_x.codigo_cliente <= 0 or length(v_x.codigo_cliente::text) > v_d - length(v_pre) then
      v_pen := v_pen || format('El código de cliente %s no cabe en una subcuenta %s de %s cifras', v_x.codigo_cliente, v_pre, v_d);
    else
      v_cta := v_pre || lpad(v_x.codigo_cliente::text, v_d - length(v_pre), '0');
    end if;
    v_num := case when v_x.party_id is null then null else (select f.numero from public._conta_gc_factura_de_cobro(p_company, v_x.gc_id) f) end;
    -- A20o · Un cobro devuelto por GoCardless no se factura: no le falta factura. Su asiento se anula con su devolución.
    if v_num is null and v_x.estado <> 'charged_back' then v_pen := v_pen || 'Sin factura atada'::text; end if;
    v_con := coalesce(v_num, v_x.gc_id) || '-' || coalesce(v_x.nombre, 'sin nombre');
    if v_x.importe is null or v_x.importe <= 0 then v_pen := v_pen || 'El cobro tiene que ser mayor que cero'::text; end if;
    -- A20p · Un cobro repartido al facturar (R23k: «<cobro>:reparto») paga también la factura de otro cliente: esa parte
    -- (el total de esa factura) va a la 430 de ese cliente; el resto, a la del cliente del cobro.
    select null::uuid as id, null::uuid as party_id, null::numeric as total, null::text as numero, null::int as codigo_cliente,
           null::text as nombre into v_r;
    v_rcta := null; v_parte := 0;
    select ci.id, ci.party_id, ci.total, coalesce(nullif(btrim(ci.number_text), ''), concat_ws('/', ci.series_code, ci.number::text)),
           rc.codigo_cliente, rp.name
      into v_r
      from public.conta_gc_cobro_factura cf
      join public.customer_invoice ci on ci.id = cf.invoice_id and ci.company_id = cf.company_id
      left join public.party rp on rp.id = ci.party_id
      left join public.conta_cobro_cliente rc on rc.company_id = ci.company_id and rc.party_id = ci.party_id
     where cf.company_id = p_company and cf.gc_id = v_x.gc_id || ':reparto' and ci.status = 'emitida'
     order by ci.id limit 1;
    if v_r.id is not null then
      v_parte := v_r.total;
      if v_r.codigo_cliente is null then v_pen := v_pen || format('El cliente de la factura %s (reparto) no tiene su 430', v_r.numero);
      elsif v_r.codigo_cliente <= 0 or length(v_r.codigo_cliente::text) > v_d - length(v_pre) then
        v_pen := v_pen || format('El código de cliente %s no cabe en una subcuenta %s de %s cifras', v_r.codigo_cliente, v_pre, v_d);
      else
        v_rcta := v_pre || lpad(v_r.codigo_cliente::text, v_d - length(v_pre), '0');
      end if;
      if v_parte is null or v_parte <= 0 or v_parte >= v_x.importe then
        v_pen := v_pen || format('El reparto (factura %s, %s €) no cabe en el cobro de %s €', v_r.numero, v_parte, v_x.importe);
      end if;
      v_con := coalesce(v_num, v_x.gc_id) || '+' || v_r.numero || '-' || coalesce(v_x.nombre, 'sin nombre');
    end if;
    clase := 'cobro'; gc_id := v_x.gc_id; fecha := v_x.fecha; importe := v_x.importe; party_id := v_x.party_id; nombre := v_x.nombre;
    cuenta := v_cta; concepto := v_con; pendiente := v_pen;
    lineas := case when cardinality(v_pen) > 0 then null
      when v_r.id is null then jsonb_build_array(
        jsonb_build_object('cuenta', v_pla, 'debe', v_x.importe, 'haber', 0, 'concepto', v_con, 'tercero_id', v_x.party_id),
        jsonb_build_object('cuenta', v_cta, 'debe', 0, 'haber', v_x.importe, 'concepto', v_con, 'tercero_id', v_x.party_id))
      else jsonb_build_array(
        jsonb_build_object('cuenta', v_pla, 'debe', v_x.importe, 'haber', 0, 'concepto', v_con, 'tercero_id', v_x.party_id),
        jsonb_build_object('cuenta', v_cta, 'debe', 0, 'haber', v_x.importe - v_parte, 'concepto', v_con, 'tercero_id', v_x.party_id),
        jsonb_build_object('cuenta', v_rcta, 'debe', 0, 'haber', v_parte, 'concepto', v_con, 'tercero_id', v_r.party_id)) end;
    return next;
    -- A20o · La devolución con su día (conta_gc_devolucion) sale en el mes de ese día, abajo. Sin su día, se dice.
    if v_x.estado = 'charged_back' and not exists (select 1 from public.conta_gc_devolucion d where d.company_id = p_company and d.gc_id = v_x.gc_id) then
      clase := 'devolucion'; concepto := 'Retrocedido ' || v_con; lineas := null;
      pendiente := v_pen || 'Falta el día de la devolución'::text;
      return next;
    end if;
  end loop;

  -- A20o · Las devoluciones del mes, en su día: el dinero vuelve al cliente y GoCardless lo descuenta de una liquidación.
  -- Deshace el cobro: 430 del cliente al debe, plataforma al haber.
  for v_x in
    select c.gc_id, d.fecha, c.importe, coalesce(fi.party_id, k.party_id) as party_id, coalesce(p.name, k.nombre) as nombre, cc.codigo_cliente
      from public.conta_gc_devolucion d
      join public.conta_gc_cobro c on c.company_id = d.company_id and c.gc_id = d.gc_id
      left join public.conta_gc_mandato m on m.company_id = c.company_id and m.gc_id = c.mandato_gc_id
      left join public.conta_gc_cliente k on k.company_id = c.company_id and k.gc_id = m.gc_cliente_id
      left join lateral (select ci.party_id from public.conta_gc_cobro_factura cf
                           join public.customer_invoice ci on ci.id = cf.invoice_id and ci.company_id = cf.company_id
                          where cf.company_id = c.company_id and cf.gc_id = c.gc_id and ci.status = 'emitida'
                          order by ci.id limit 1) fi on true
      left join public.party p on p.id = coalesce(fi.party_id, k.party_id)
      left join public.conta_cobro_cliente cc on cc.company_id = c.company_id and cc.party_id = coalesce(fi.party_id, k.party_id)
     where d.company_id = p_company and d.fecha >= v_ini and d.fecha < v_fin
     order by d.fecha, c.gc_id
  loop
    v_pen := '{}';
    v_cta := null;
    if v_x.party_id is null then v_pen := v_pen || 'El cobro no está atado a ningún cliente de Sumied'::text;
    elsif v_x.codigo_cliente is null then v_pen := v_pen || 'El cliente no tiene su 430'::text;
    elsif v_x.codigo_cliente <= 0 or length(v_x.codigo_cliente::text) > v_d - length(v_pre) then
      v_pen := v_pen || format('El código de cliente %s no cabe en una subcuenta %s de %s cifras', v_x.codigo_cliente, v_pre, v_d);
    else
      v_cta := v_pre || lpad(v_x.codigo_cliente::text, v_d - length(v_pre), '0');
    end if;
    v_num := (select f.numero from public._conta_gc_factura_de_cobro(p_company, v_x.gc_id) f);
    v_con := 'Devuelto ' || coalesce(v_num, v_x.gc_id) || '-' || coalesce(v_x.nombre, 'sin nombre');
    if v_x.importe is null or v_x.importe <= 0 then v_pen := v_pen || 'El cobro tiene que ser mayor que cero'::text; end if;
    clase := 'devolucion'; gc_id := v_x.gc_id; fecha := v_x.fecha; importe := v_x.importe; party_id := v_x.party_id; nombre := v_x.nombre;
    cuenta := v_cta; concepto := v_con; pendiente := v_pen;
    lineas := case when cardinality(v_pen) = 0 then jsonb_build_array(
      jsonb_build_object('cuenta', v_cta, 'debe', v_x.importe, 'haber', 0, 'concepto', v_con, 'tercero_id', v_x.party_id),
      jsonb_build_object('cuenta', v_pla, 'debe', 0, 'haber', v_x.importe, 'concepto', v_con, 'tercero_id', v_x.party_id)) end;
    return next;
  end loop;

  -- Lo que llega al banco: el ingreso de cada liquidación del mes. Una ya casada en Bancos (match_id) ya tiene su
  -- asiento (G05: el ingreso lo casa Bancos): no se prepara otro.
  for v_x in
    select y.gc_id, y.llegada, y.importe, y.referencia
      from public.conta_gc_payout y
     where y.company_id = p_company and y.llegada >= v_ini and y.llegada < v_fin and y.estado = 'paid' and y.match_id is null
     order by y.llegada, y.gc_id
  loop
    clase := 'ingreso'; gc_id := v_x.gc_id; fecha := v_x.llegada; importe := v_x.importe; party_id := null; nombre := null;
    cuenta := v_ban; concepto := 'Ingreso de GoCardless ' || coalesce(v_x.referencia, v_x.gc_id);
    pendiente := case when v_x.importe is null or v_x.importe = 0 then array['La liquidación no trae importe'] else '{}' end;
    lineas := case when cardinality(pendiente) > 0 then null
      when v_x.importe > 0 then jsonb_build_array(
        jsonb_build_object('cuenta', v_ban, 'debe', v_x.importe, 'haber', 0, 'concepto', concepto),
        jsonb_build_object('cuenta', v_pla, 'debe', 0, 'haber', v_x.importe, 'concepto', concepto))
      else jsonb_build_array(
        jsonb_build_object('cuenta', v_pla, 'debe', -v_x.importe, 'haber', 0, 'concepto', concepto),
        jsonb_build_object('cuenta', v_ban, 'debe', 0, 'haber', -v_x.importe, 'concepto', concepto)) end;
    return next;
  end loop;
end $$;

create or replace function public.conta_gc_asientos_preparar(p_company uuid, p_mes date, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company;
  v_quien text;
  v_x record;
  v_f record;
  v_rf record;
  v_parte numeric;
  v_l jsonb;
  v_ya public.conta_gc_asiento;
  v_r jsonb;
  v_entry uuid;
  v_nota text;
  v_pend text[];
  v_ya_pago uuid;
  v_ya_hay boolean;
  v_aj public.conta_gestoria_ajustes;
  v_pla text;
  v_preparados int := 0; v_seguian int := 0; v_pendientes int := 0;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if not public.current_user_is_admin_of(v_c.account_id) then
    raise exception 'Solo un administrador de la cuenta prepara los asientos de GoCardless.' using errcode = '42501';
  end if;
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  v_quien := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  select * into v_aj from public.conta_gestoria_ajustes a where a.company_id = v_c.id;
  v_pla := coalesce(nullif(v_aj.cuenta_plataforma, ''), '57200002');
  perform pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:' || v_c.id::text || ':' || to_char(p_mes, 'YYYY-MM'), 0));

  for v_x in select * from public._conta_gc_asientos_plan(v_c.id, p_mes) loop
    select * into v_ya from public.conta_gc_asiento a where a.company_id = v_c.id and a.clase = v_x.clase and a.gc_id = v_x.gc_id for update;
    -- Ya tiene un asiento vivo: no se escribe otro (nada dos veces).
    if v_ya.entry_id is not null and exists (select 1 from public.journal_entry e where e.id = v_ya.entry_id and e.status in ('propuesto', 'borrador', 'validado')) then
      v_seguian := v_seguian + 1; continue;
    end if;
    v_entry := null; v_nota := null;
    -- A20l · Sin factura (un ingreso en el banco, o un cobro sin cliente) v_f queda con sus campos a nulo, no «sin asignar».
    select null::uuid as id, null::text as numero, null::numeric as cobrado, null::numeric as total into v_f;
    if v_x.clase = 'cobro' and v_x.party_id is not null then
      select * into v_f from public._conta_gc_factura_de_cobro(v_c.id, v_x.gc_id);
    end if;
    -- A20p · La factura de otro cliente que este cobro paga también (reparto), y su parte: su total.
    select null::uuid as id, null::text as numero, null::numeric as cobrado, null::numeric as total into v_rf;
    if v_x.clase = 'cobro' then
      select * into v_rf from public._conta_gc_factura_de_cobro(v_c.id, v_x.gc_id || ':reparto');
    end if;
    v_parte := case when v_rf.id is null then 0 else v_rf.total end;
    v_pend := v_x.pendiente; v_ya_hay := false; v_ya_pago := null;
    -- A20o · Un cobro devuelto que no se facturó, y su devolución: se apuntan (el dinero entró y salió de GoCardless),
    -- pero no son cobros de ninguna factura, y no cuentan en el cuadre con lo facturado.
    if v_x.clase in ('cobro', 'devolucion') and v_f.id is null
       and exists (select 1 from public.conta_gc_cobro c where c.company_id = v_c.id and c.gc_id = v_x.gc_id and c.estado = 'charged_back')
       and not exists (select 1 from public.conta_gc_cobro_factura cf where cf.company_id = v_c.id and cf.gc_id = v_x.gc_id) then
      v_nota := 'Cobro devuelto por GoCardless, sin factura: se anula con su devolución y no cuenta en el cuadre con lo facturado.';
    end if;
    if cardinality(v_pend) = 0 and v_f.id is not null then
      -- Este cobro, ¿ya está apuntado en su factura? (por «Preparar», o por el G05: «Domiciliación SEPA <cobro>»)
      select p.entry_id, true into v_ya_pago, v_ya_hay from public.customer_invoice_payment p
       where p.invoice_id = v_f.id and p.note in ('GoCardless ' || v_x.gc_id, 'Domiciliación SEPA ' || v_x.gc_id)
       order by p.created_at limit 1;
      v_ya_hay := coalesce(v_ya_hay, false);
      if not v_ya_hay and v_f.cobrado + (v_x.importe - v_parte) > v_f.total then
        -- Una factura queda cobrada cuando la suma de sus cobros llega a su total: este no cabe. No se adivina: se dice.
        v_pend := v_pend || format('La factura %s ya está cobrada entera (%s de %s €): este cobro pasa de su total',
          v_f.numero, translate(to_char(v_f.cobrado, 'FM999G999G990D00'), ',.', '.,'), translate(to_char(v_f.total, 'FM999G999G990D00'), ',.', '.,'));
      end if;
    end if;
    if v_ya_hay then
      -- Un cobro, un asiento: la fila señala el que ya tiene.
      v_entry := v_ya_pago;
      v_nota := format('El cobro ya está apuntado en la factura %s: %s y no se escribe otro.', v_f.numero,
        case when v_entry is null then 'no lleva asiento aquí' else 'tiene su asiento' end);
      v_seguian := v_seguian + 1;
    elsif cardinality(v_pend) = 0 then
      perform public._conta_cobro_cuenta(v_c.id, v_pla, 'Plataforma GoCardless', v_quien);
      if v_x.clase in ('cobro', 'devolucion') then perform public._conta_cobro_cuenta(v_c.id, v_x.cuenta, coalesce(v_x.nombre, 'Cliente'), v_quien); end if;
      -- A20p · La 430 del otro cliente del reparto, si aún no está.
      for v_l in select l from jsonb_array_elements(v_x.lineas) l where l->>'cuenta' not in (v_pla, coalesce(v_x.cuenta, '')) loop
        perform public._conta_cobro_cuenta(v_c.id, v_l->>'cuenta',
          coalesce((select p.name from public.party p where p.id = (v_l->>'tercero_id')::uuid), 'Cliente'), v_quien);
      end loop;
      if v_x.clase = 'ingreso' then perform public._conta_cobro_cuenta(v_c.id, v_x.cuenta, 'Banco', v_quien); end if;
      v_r := public._journal_entry_proponer(v_c.id,
        jsonb_build_object('series', 4, 'fecha', v_x.fecha, 'source_type', 'customer_payment',
          'source_id', md5(v_c.id::text || ':' || v_x.clase || ':' || v_x.gc_id)::uuid, 'concepto', v_x.concepto,
          'party_id', v_x.party_id, 'confianza', 'seguro',
          'porque', case v_x.clase when 'cobro' then 'Cobro de GoCardless (X33).' when 'devolucion' then 'Devolución de GoCardless (A20o).' else 'Ingreso de GoCardless en el banco (X33).' end),
        v_x.lineas, null, v_quien, auth.uid());
      v_entry := (v_r->>'id')::uuid;
      -- El cobro, apuntado en su factura con este asiento: ningún otro camino la vuelve a cobrar.
      if v_f.id is not null then
        perform public.conta_venta_cobrar(v_f.id, v_x.fecha, v_x.importe - v_parte, 'GoCardless', 'GoCardless ' || v_x.gc_id, v_quien);
        update public.customer_invoice_payment p set entry_id = v_entry
         where p.invoice_id = v_f.id and p.note = 'GoCardless ' || v_x.gc_id and p.entry_id is null;
      end if;
      -- A20p · Y la factura del reparto, cobrada con su parte, con el mismo asiento.
      if v_rf.id is not null and not exists (select 1 from public.customer_invoice_payment p
                                              where p.invoice_id = v_rf.id and p.note = 'GoCardless ' || v_x.gc_id || ':reparto') then
        perform public.conta_venta_cobrar(v_rf.id, v_x.fecha, v_parte, 'GoCardless', 'GoCardless ' || v_x.gc_id || ':reparto', v_quien);
        update public.customer_invoice_payment p set entry_id = v_entry
         where p.invoice_id = v_rf.id and p.note = 'GoCardless ' || v_x.gc_id || ':reparto' and p.entry_id is null;
      end if;
      v_preparados := v_preparados + 1;
    else
      v_pendientes := v_pendientes + 1;
    end if;
    insert into public.conta_gc_asiento (company_id, account_id, clase, gc_id, fecha, importe, nombre, cuenta, concepto, entry_id, pendiente,
                                         preparado_en, preparado_por_nombre, factura_id, nota)
    values (v_c.id, v_c.account_id, v_x.clase, v_x.gc_id, v_x.fecha, v_x.importe, v_x.nombre, v_x.cuenta, v_x.concepto, v_entry, v_pend,
            now(), v_quien, v_f.id, v_nota)
    on conflict (company_id, clase, gc_id) do update set fecha = excluded.fecha, importe = excluded.importe, nombre = excluded.nombre,
      cuenta = excluded.cuenta, concepto = excluded.concepto, entry_id = excluded.entry_id, pendiente = excluded.pendiente,
      preparado_en = excluded.preparado_en, preparado_por_nombre = excluded.preparado_por_nombre,
      factura_id = excluded.factura_id, nota = excluded.nota;
  end loop;

  return jsonb_build_object('preparados', v_preparados, 'ya_estaban', v_seguian, 'pendientes', v_pendientes,
    'texto', format('%s preparados · %s ya estaban · %s en «Pendiente de revisar».', v_preparados, v_seguian, v_pendientes));
end $$;

