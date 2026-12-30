-- supabase/migrations/20261230T0932_8ojc8e_qbo_soltar_las_seis.sql
--
-- QBO · LAS OTRAS SEIS FACTURAS PARADAS HACIA ERP10 (30/12), con la 2/51 ya dentro y leída: dos intracomunitarias (2/52 y 2/53), la venta exenta (1/422), la de la inversión
-- del sujeto pasivo corregida en la 0930 (2/26), la del IVA al gasto (2/34) y la venta con suplidos (1/442). Suelta esos seis envíos, y solo esos. No manda nada: lo hace la
-- cola, que antes de escribir mira en ERP10 si la factura ya está. Solo QBO (58e574ec-…). El envío que ya no esté parado se deja como esté.
-- PARA, sin tocar nada, si la 2/51 no está en ERP10 o si una factura no es la medida el 30/12. Se puede pasar dos veces.
--
-- autorizo: 20261230T0932_8ojc8e_qbo_soltar_las_seis.sql (Julio, 30/12 7:57: «que pase a cegid por la api»; 19/12 17:58: los hilos aplican solos).
-- destruye: update en conta_erp10_envio (el estado de esos seis envíos). Nada en el camino del pedido. Nada se envía a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261230T0932_8ojc8e_qbo_soltar_las_seis.down.sql (los que la cola aún no haya cogido, parados).

do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_n int; v_mal text;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO: aquí no está la empresa: nada que hacer.'; return; end if;
  if not exists (select 1 from public.conta_erp10_envio where id = 'ebf4eac2-2a02-466f-a33b-559672fc83c8' and estado = 'en_erp10' and erp10_documento is not null) then
    raise exception 'QBO: la primera (2/51) no está todavía en ERP10. No se suelta ninguna más.' using errcode = 'P0001';
  end if;
  create temp table _seis (envio uuid, serie int, num int, clase text, total numeric) on commit drop;
  insert into _seis values
    ('cc72eead-0d98-469f-91f8-9c6c2ef29b9e', 2, 52, 'recibida', 304.80), ('20dbd1b0-dc7f-4af5-916c-5c19615c52c9', 2, 53, 'recibida', 293.73),
    ('eba437d5-8361-4bed-9edf-27bf981eb70a', 1, 422, 'emitida', 244.38), ('3e314b08-44a3-4310-9895-093860aadcbd', 2, 26, 'recibida', 300.00),
    ('57d5590a-c6da-488e-b0db-d661c219079b', 2, 34, 'recibida', 152.79), ('399b7471-0f87-48d3-a43b-5183f1a8324b', 1, 442, 'emitida', 1401.40);

  -- Cada envío, el de su asiento vivo y por lo que se debe al proveedor o debe el cliente.
  select string_agg(s.serie || '/' || s.num, ', ' order by s.serie, s.num) into v_mal from _seis s
   where not exists (select 1 from public.conta_erp10_envio v
                       join public.journal_entry j on j.id = v.entry_id and j.company_id = v_e and j.status = 'validado' and j.voided_at is null and j.series = s.serie and j.number = s.num
                      where v.id = s.envio and v.company_id = v_e and v.clase = s.clase
                        and s.total = (select sum(abs(l.debit - l.credit)) from public.journal_line l join public.company_account c on c.id = l.company_account_id
                                        where l.entry_id = j.id and (c.code like '40%' or c.code like '41%' or c.code like '43%')));
  if v_mal is not null then raise exception 'QBO: estas no son las medidas el 30/12: %. No se toca nada.', v_mal using errcode = 'P0001'; end if;

  update public.conta_erp10_envio v
     set intentos = 1, como = 'sola', cambiado_en = now() - interval '6 minutes', motivo = 'Ya sale por la conexión (ESP9). Espera su turno.'
    from _seis s
   where v.id = s.envio and v.estado = 'no_pudo' and v.como = 'excel' and v.erp10_documento is null and v.alta_pedida_en is null and v.lote_id is null and v.duda is null;
  get diagnostics v_n = row_count;
  raise notice 'QBO: % envíos sueltos.', v_n;
end $$;
