-- supabase/migrations/20261209T1800_a20r_gc_reparto_nombres.sql
--
-- A20r · «Salida a ERP10» de noviembre de QBO (04/12, 08:07): «No se han podido leer los asientos de GoCardless:
-- conta_gc_asientos_del_mes: record "v_r" has no field "numero"». La A20p (1600) busca la factura del reparto con una
-- consulta sin alias: cuando la encuentra (el cobro de Lelimar y Stefany), v_r toma la forma de la consulta y no tiene
-- «numero» ni «nombre». Esta tanda: la misma consulta con sus alias. Nada más cambia.
-- Y la tabla conta_gc_devolucion «si no está» (en producción está, de la A20o; en staging la quitó la vuelta atrás de la
-- prueba de la A20o): sin ella el plan no se puede leer.
-- Misma firma. Su respaldo, antes. No escribe en ninguna fila. Nada en el camino del pedido.
--
-- cambia: public._conta_gc_asientos_plan(uuid,date) · prueba: supabase/staging/sql/20261209_a20r_gc_reparto_nombres_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261209T1800_a20r_gc_reparto_nombres.down.sql

create table if not exists public.conta_gc_devolucion (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  gc_id text not null,
  fecha date not null,
  payout_gc_id text,
  origen text not null,
  creado_en timestamptz not null default now(),
  primary key (company_id, gc_id)
);
alter table public.conta_gc_devolucion enable row level security;
drop policy if exists conta_gc_devolucion_leer on public.conta_gc_devolucion;
create policy conta_gc_devolucion_leer on public.conta_gc_devolucion
  for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_gc_devolucion from anon;
grant select on public.conta_gc_devolucion to authenticated;
grant all on public.conta_gc_devolucion to service_role;

select public._respaldar_funcion('public._conta_gc_asientos_plan(uuid,date)', '20261209T1800_a20r_gc_reparto_nombres');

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
    -- A20r · Con sus nombres: una fila encontrada da a v_r la forma de la consulta, y sin alias no hay «numero» ni «nombre».
    select ci.id as id, ci.party_id as party_id, ci.total as total,
           coalesce(nullif(btrim(ci.number_text), ''), concat_ws('/', ci.series_code, ci.number::text)) as numero,
           rc.codigo_cliente as codigo_cliente, rp.name as nombre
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

