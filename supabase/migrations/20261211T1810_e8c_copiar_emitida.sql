-- supabase/migrations/20261211T1810_e8c_copiar_emitida.sql
--
-- E8c · «Copiar» en la ficha de la emitida, como ERP10 (Julio, 11/12): crea una factura NUEVA, en borrador, idéntica a la
-- que se consulta (cliente, tipo de operación, conceptos con sus subcuentas, IVA y retención de cada línea, retención de la
-- factura, suplidos, forma de pago, local, serie y notas), con la fecha de hoy y sin número: el número lo pone su serie al
-- emitirla con conta_venta_emitir, como cualquier otra. Nada se emite solo.
-- El borrador se escribe con conta_venta_guardar (la de siempre, con sus comprobaciones y su permiso); aquí solo se añaden
-- los suplidos (que no los escribe guardar) y el porqué de las líneas sin IVA (verifactu_operacion_poner).
-- Solo AÑADE una función. No cambia nada de lo que existe. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261211T1810_e8c_copiar_emitida.down.sql

create or replace function public.conta_venta_copiar(p_id uuid, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_f public.customer_invoice; v_r jsonb; v_id uuid; v_lineas jsonb; v_op public.verifactu_operacion; v_quien text := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor());
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select * into v_f from public.customer_invoice where id = p_id;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then raise exception 'Esa factura no está.' using errcode = 'P0002'; end if;
  if v_f.doc_type <> 'factura' or v_f.origin = 'cierre_dia' then
    raise exception 'Solo se copia una factura (no una rectificativa ni la resumen de un cierre).' using errcode = '23514';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('concepto', l.concept, 'cantidad', l.quantity, 'precio', l.unit_price, 'descuento', l.discount_pct,
           'tipo_id', l.tax_rate_id, 'cuenta_id', l.revenue_account_id, 'retencion_id', l.withholding_rate_id) order by l.position), '[]')
    into v_lineas from public.customer_invoice_line l where l.invoice_id = p_id;
  if jsonb_array_length(v_lineas) = 0 then raise exception 'La factura no tiene líneas que copiar.' using errcode = '23514'; end if;
  -- El borrador, con la función de siempre (comprueba el permiso, el cliente, los tipos y las cuentas).
  v_r := public.conta_venta_guardar(v_f.company_id, null,
    jsonb_build_object('cliente_id', v_f.party_id, 'fecha', v_hoy, 'serie', v_f.series_code, 'forma_cobro_id', v_f.payment_method_id,
                       'local_id', v_f.location_id, 'notas', v_f.notes, 'correo', v_f.email_to, 'retencion_id', v_f.withholding_rate_id),
    v_lineas, v_quien);
  v_id := (v_r->>'id')::uuid;
  -- Los suplidos, tal cual.
  insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
  select s.account_id, s.company_id, v_id, s.position, s.concept, s.amount, s.company_account_id
    from public.customer_invoice_suplido s where s.invoice_id = p_id;
  -- El porqué de las líneas sin IVA, si lo tiene.
  select * into v_op from public.verifactu_operacion where invoice_id = p_id;
  if v_op.invoice_id is not null and (v_op.calificacion is not null or v_op.exenta is not null) then
    perform public.verifactu_operacion_poner(v_id, v_op.calificacion, v_op.exenta, v_op.clave_regimen, v_quien);
  end if;
  perform public._conta_venta_evento(v_id, 'creada', format('Copiada de la %s: sin número hasta emitirla.', v_f.number_text),
                                     jsonb_build_object('copia_de', p_id), v_quien);
  return jsonb_build_object('id', v_id, 'de', v_f.number_text,
    'texto', format('Copiada de la %s: nueva factura sin emitir, con fecha de hoy. Revísala y emítela; el número lo pone su serie.', v_f.number_text));
end $function$;
revoke all on function public.conta_venta_copiar(uuid, text) from public, anon;
grant execute on function public.conta_venta_copiar(uuid, text) to authenticated;
