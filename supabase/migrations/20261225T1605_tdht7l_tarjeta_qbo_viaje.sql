-- supabase/migrations/20261225T1605_tdht7l_tarjeta_qbo_viaje.sql
--
-- QBO · EL CARGO DE VIAJES DE LA TARJETA, 450,00 del 11/11/2026: uno de los dos que la 20261225T1500 dejó «por aclarar». Solo la empresa de QBO (58e574ec-…).
-- Julio, 25/12 («ok igual»): como el de 180,00 del 05/10, gasto de QBO con su factura de proveedor.
--
-- Qué hace: apunta el PAGO, 40000335 (la agencia) contra 57200001 (la tarjeta), con el movimiento conciliado, y deja dicho que falta su factura.
-- EL GASTO (62800005) NO se apunta aquí: lo pone la factura cuando llegue, como en el de 180,00. Apuntarlo ahora lo repetiría al entrar la factura.
-- Hasta entonces la 40000335 queda con 450,00 a su favor.
--
-- PARA, sin tocar nada, si el movimiento ya no está por aclarar; si la agencia no está a 0 o tiene algo de 450,00 desde el 01/10 (la regla de oro,
-- Julio 22/12); o si no cuadra con el extracto.
--
-- autorizo: 20261225T1605_tdht7l_tarjeta_qbo_viaje.sql (Julio, 25/12).
-- destruye: update en conta_respaldo_tdht7l_tarjeta (el asiento de su fila) y en conta_justificante_revision (qué papel falta). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace en Bancos.

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Claude (Julio, 25/12)';
  v_porque constant text := 'Viaje de QBO, a la cuenta de la agencia, como el del 05/10 (Julio, 25/12). Falta su factura.';
  v_concepto text := 'Tarjeta: viaje, falta la factura (cargo del 11/11)';
  v_mov uuid; v_entry uuid; v_agencia uuid; v_n int; v_suma numeric; v_r jsonb;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO · viaje 25/12: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- LA GUARDA ------------------------------------------------------------------------------------------------------------
  select b.id into v_mov from public.conta_respaldo_tdht7l_tarjeta x join public.bank_movement b on b.id = x.movement_id
   where x.n = 11 and x.entry_id is null and b.company_id = v_e and b.amount = -450.00 and b.op_date = date '2026-11-11' and b.status = 'por_aclarar'
     and not exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo')
   for update of b;
  if v_mov is null then raise exception 'QBO · viaje 25/12: el movimiento no está por aclarar, como se dejó (¿ya aplicada?).'; end if;
  select coalesce(sum(l.debit - l.credit), 0), count(*) filter (where j.entry_date >= date '2026-10-01' and 450.00 in (l.debit, l.credit)) into v_suma, v_n
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and a.code = '40000335';
  if v_n <> 0 or v_suma <> 0 then raise exception 'QBO · viaje 25/12: la agencia tiene % apuntes de 450,00 y un saldo de %: puede que ya esté apuntado.', v_n, v_suma; end if;
  -- La ficha de la agencia: la del proveedor de su factura del 05/10.
  select pr.party_id into v_agencia from public.supplier_invoice f join public.party_role pr on pr.role = 'supplier' and pr.account_id = f.account_id and pr.supplier_id = f.supplier_id
   where f.id = 'a14a628e-07e7-4130-9ecc-e4a648720ae9' and f.company_id = v_e and f.grand_total = 180 limit 1;
  if v_agencia is null then raise exception 'QBO · viaje 25/12: falta la ficha de la agencia.'; end if;

  -- EL PAGO --------------------------------------------------------------------------------------------------------------
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('fecha', date '2026-11-11', 'series', 3, 'concepto', v_concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', v_porque, 'razones', '[]'::jsonb, 'party_id', v_agencia),
    jsonb_build_array(jsonb_build_object('cuenta', '57200001', 'debe', 0, 'haber', 450.00, 'concepto', v_concepto, 'comun', true),
                      jsonb_build_object('cuenta', '40000335', 'debe', 450.00, 'haber', 0, 'concepto', v_concepto, 'comun', true, 'tercero_id', v_agencia)),
    '{}'::jsonb, v_quien, null);
  v_entry := (v_r ->> 'id')::uuid;
  perform public._journal_entry_validar(v_entry, v_quien);
  perform public._bank_casar_nucleo(v_mov, jsonb_build_object('tipo', 'asiento', 'entry_id', v_entry), 'seguro', v_porque, '[]'::jsonb, 'folvy', null);
  update public.conta_respaldo_tdht7l_tarjeta set entry_id = v_entry where movement_id = v_mov;
  update public.conta_justificante_revision set estado = 'falta', documento = 'Falta la factura de la agencia, por pedir', asiento = v_entry, quien = v_quien, el = now() where movement_id = v_mov;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'QBO · viaje 25/12: no está la revisión de su documento.'; end if;

  -- Lo que ha salido. ----------------------------------------------------------------------------------------------------
  if not exists (select 1 from public.bank_movement b join public.bank_match m on m.movement_id = b.id and m.status = 'vivo' and m.journal_entry_id = v_entry
                   join public.journal_entry j on j.id = v_entry and j.status = 'validado' where b.id = v_mov and b.status = 'casado') then
    raise exception 'QBO · viaje 25/12: no ha quedado conciliado.';
  end if;
  -- La tarjeta: lo aplazado según el banco (1.256,83) menos el efectivo que sigue por aclarar (50,00).
  select sum(l.debit - l.credit) into v_suma from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and a.code = '57200001';
  if v_suma <> -1256.83 + 50.00 then raise exception 'QBO · viaje 25/12: la 57200001 se queda en % y no en −1.206,83.', v_suma; end if;
  if not exists (select 1 from jsonb_array_elements(public.conta_erp10_por_salir(v_e, date '2026-12-01') -> 'partidas') p
                  where (p ->> 'entry_id')::uuid = v_entry and (p ->> 'sale')::boolean and p ->> 'clase' = 'asiento') then
    raise exception 'QBO · viaje 25/12: el asiento no saldría a ERP10.';
  end if;
  raise notice 'QBO · viaje 25/12: 450,00 apuntados y conciliados; la tarjeta queda en −1.206,83.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
