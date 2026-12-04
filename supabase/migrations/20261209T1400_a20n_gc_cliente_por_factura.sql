-- supabase/migrations/20261209T1400_a20n_gc_cliente_por_factura.sql
--
-- A20n · «Preparar los asientos de GoCardless» de noviembre de QBO (04/12, 07:21): 231 preparados y 51 en «Pendiente de
-- revisar». Medido (solo lectura): 43 son cobros que SÍ están facturados (cada uno con su factura en conta_gc_cobro_factura)
-- pero salen «El cobro no está atado a ningún cliente de Sumied» / «Sin factura atada» / «El cliente no tiene su 430»,
-- porque _conta_gc_asientos_plan busca el cliente solo por la ficha atada al cliente de GoCardless (conta_gc_cliente.party_id),
-- vacía en esos clientes (en QBO el cliente de GoCardless se ata en conta_cobro_cliente, y hay 56 clientes de GoCardless con
-- más de una ficha). Esta tanda: el cliente de un cobro es, primero, el de la factura en que se facturó; si no tiene factura,
-- el de antes. Con eso los 43 se preparan contra la 430 de quien se facturó. Quedan pendientes, como deben, los 4 cobros
-- devueltos sin factura (411,40 €) y sus 4 devoluciones.
-- Sobre la función de producción (la de la X33b: la factura de cada cobro por conta_gc_cobro_factura, «Sin factura atada»):
-- solo cambia de dónde sale el cliente. Misma firma. Su respaldo, antes. No escribe en ninguna fila. Nada en el camino del pedido.
--
-- cambia: public._conta_gc_asientos_plan(uuid,date) · prueba: supabase/staging/sql/20261209_a20n_gc_cliente_por_factura_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261209T1400_a20n_gc_cliente_por_factura.down.sql

select public._respaldar_funcion('public._conta_gc_asientos_plan(uuid,date)', '20261209T1400_a20n_gc_cliente_por_factura');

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
begin
  select * into v_aj from public.conta_gestoria_ajustes a where a.company_id = p_company;
  v_pre := coalesce(nullif(v_aj.prefijo_cliente, ''), '430');
  v_pla := coalesce(nullif(v_aj.cuenta_plataforma, ''), '57200002');
  v_ban := coalesce(nullif(v_aj.cuenta_banco, ''), '57200000');
  select length(a.code) into v_d from public.company_account a where a.company_id = p_company limit 1;
  v_d := coalesce(v_d, 8);

  -- Los cobros del mes (confirmados, liquidados o retrocedidos después): el cobro, y si se retrocedió, su devolución.
  for v_x in
    -- A20n · El cliente de un cobro es, primero, el de la factura en que se facturó (conta_gc_cobro_factura); si no la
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
    if v_num is null then v_pen := v_pen || 'Sin factura atada'::text; end if;
    v_con := coalesce(v_num, '—') || '-' || coalesce(v_x.nombre, 'sin nombre');
    if v_x.importe is null or v_x.importe <= 0 then v_pen := v_pen || 'El cobro tiene que ser mayor que cero'::text; end if;
    clase := 'cobro'; gc_id := v_x.gc_id; fecha := v_x.fecha; importe := v_x.importe; party_id := v_x.party_id; nombre := v_x.nombre;
    cuenta := v_cta; concepto := v_con; pendiente := v_pen;
    lineas := case when cardinality(v_pen) = 0 then jsonb_build_array(
      jsonb_build_object('cuenta', v_pla, 'debe', v_x.importe, 'haber', 0, 'concepto', v_con, 'tercero_id', v_x.party_id),
      jsonb_build_object('cuenta', v_cta, 'debe', 0, 'haber', v_x.importe, 'concepto', v_con, 'tercero_id', v_x.party_id)) end;
    return next;
    if v_x.estado = 'charged_back' then
      clase := 'devolucion'; concepto := 'Retrocedido ' || v_con; lineas := null;
      pendiente := v_pen || 'Falta el día de la devolución'::text;
      return next;
    end if;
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
