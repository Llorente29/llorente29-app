-- supabase/migrations/20261229T2300_fhf4xd_qbo_noviembre_no_deducibles.sql
--
-- QBO · CERRAR NOVIEMBRE, segunda parte: lo que contesta el equipo de QBO en el Excel del banco de noviembre que pasó Julio el 29/12. Solo la empresa de QBO (58e574ec-…).
-- Ni nombres de personas ni NIF aquí (T11).
--
--   1 · 13/11, 117,96: el proveedor no dio factura con IVA. Sale de anticipos (40700000) a gastos no deducibles por falta de factura (62980001). Sin IVA.
--   2 · 30/11, 243,03: seis compras pequeñas que el equipo marca como «gastos no deducibles» (22,60 + 20,00 + 38,98 + 78,75 + 14,85 + 67,85) pasan de su cuenta de gasto a la
--       62980001, la que QBO usa para los gastos sin factura. El resultado del mes no cambia; el banco y el IVA, tampoco.
--   3 · Dos movimientos dejan de pedir documento: el de 117,96 y el recibo de Intesa del 04/11, que es una inversión mensual y no lleva factura.
--
-- PARA, sin tocar nada, si algo no es lo medido el 29/12.
--
-- autorizo: 20261229T2300_fhf4xd_qbo_noviembre_no_deducibles.sql (el encargo de Julio, 29/12, y el Excel que pasó).
-- destruye: update en conta_justificante_revision (dos filas que puso la 20261229T2230; lo que decían está en ella). No borra nada, no cambia ningún asiento que ya estuviera.
--           Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se anula con su contraasiento.

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Claude (Excel del banco de noviembre, 29/12)';
  v_pen   constant uuid := '05685160-c021-4e77-a498-d331582a900e';
  v_intesa constant uuid := 'e005bc06-302a-4b58-9421-227f0c476393';
  r record; v_n int; v_r jsonb; v_id uuid; v_banco numeric; v_nd numeric;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO · no deducibles: sin la empresa de QBO (staging): no hace nada.'; return; end if;
  if exists (select 1 from public.journal_entry where company_id = v_e and validated_by_name = v_quien) then raise notice 'QBO · no deducibles: ya estaba hecho.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- LA GUARDA: cada movimiento, conciliado con su asiento, y el asiento en la cuenta que se midió.
  select count(*) into v_n from (values
      (v_pen, 117.96, '40700000'), ('22688d94-5e62-424e-85c9-a7b04787d041'::uuid, 22.60, '62900016'), ('85b97233-5f81-4394-9a26-00126917b9a5', 20.00, '62900015'),
      ('a86d25cf-2b55-4a28-81a1-d44fa0cd40a2', 38.98, '62900012'), ('2184a6fd-7013-4cae-9b50-4d4724af11da', 78.75, '62900016'), ('f67d6dd7-e0e5-4612-ac9f-f147caa0cdbd', 14.85, '62900008'),
      ('88836c9b-9712-42a2-a474-9f5f1b85c31d', 67.85, '62900016')) k(mov, importe, cuenta)
    join public.bank_movement b on b.id = k.mov and b.company_id = v_e and b.amount = -k.importe and b.status = 'casado'
    join public.bank_match m on m.movement_id = b.id and m.status = 'vivo' join public.journal_entry j on j.id = m.journal_entry_id and j.status = 'validado'
   where (select string_agg(a.code || ' ' || (l.debit - l.credit), ' · ' order by a.code) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id)
         in (k.cuenta || ' ' || k.importe || ' · 57200000 -' || k.importe, '57200000 -' || k.importe || ' · ' || k.cuenta || ' ' || k.importe);
  if v_n <> 7 then raise exception 'QBO · no deducibles: de los 7 movimientos, % están como se midieron.', v_n using errcode = 'ND001'; end if;
  select count(*) into v_n from public.conta_justificante_revision x where x.movement_id in (v_pen, v_intesa) and x.estado = 'falta';
  if v_n <> 2 then raise exception 'QBO · no deducibles: de los 2 que piden documento, % están como se midieron.', v_n using errcode = 'ND002'; end if;
  if (select count(*) from public.company_account a where a.company_id = v_e and a.code = '62980001' and a.status = 'activa') <> 1 then
    raise exception 'QBO · no deducibles: la 62980001 no está activa.' using errcode = 'ND003'; end if;
  select coalesce(sum(l.debit - l.credit) filter (where a.code = '57200000'), 0), coalesce(sum(l.debit - l.credit) filter (where a.code = '62980001' and j.entry_date >= date '2026-01-01'), 0) into v_banco, v_nd
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and j.entry_date <= date '2026-11-30';

  for r in select * from (values
      (date '2026-11-13', 'National Pen: gasto sin factura, no deducible', 'El proveedor no dio factura con IVA (lo dice el equipo de QBO). Se quita del anticipo y va a gasto no deducible, sin IVA.',
       '[["62980001",117.96,0],["40700000",0,117.96]]'::jsonb),
      (date '2026-11-30', 'Compras pequeñas de noviembre sin factura, no deducibles', 'Seis compras (22,60 + 20,00 + 38,98 + 78,75 + 14,85 + 67,85) que el equipo de QBO marca como gastos no deducibles. No cambia el resultado, el banco ni el IVA.',
       '[["62980001",243.03,0],["62900016",0,169.20],["62900015",0,20.00],["62900012",0,38.98],["62900008",0,14.85]]'::jsonb)
    ) z(fecha, concepto, porque, ls) order by fecha loop
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', r.fecha, 'series', 3, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', r.porque, 'razones', '[]'::jsonb),
      (select jsonb_agg(jsonb_build_object('cuenta', x->>0, 'debe', (x->>1)::numeric, 'haber', (x->>2)::numeric, 'concepto', r.concepto, 'comun', true) order by o) from jsonb_array_elements(r.ls) with ordinality q(x, o)),
      '{}'::jsonb, v_quien, null);
    v_id := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_id, v_quien);
    if not exists (select 1 from public.journal_entry j where j.id = v_id and j.status = 'validado' and j.entry_date = r.fecha) then
      raise exception 'QBO · no deducibles: el del % no queda validado en su fecha.', r.fecha using errcode = 'ND004'; end if;
  end loop;

  update public.conta_justificante_revision set estado = 'no_lleva', quien = v_quien, el = now(),
         documento = case when movement_id = v_pen then 'Ninguno: gasto sin factura, no deducible' else 'Ninguno: es una inversión mensual' end,
         motivo = case when movement_id = v_pen then 'No dieron factura con IVA (equipo de QBO, Excel del banco de noviembre)' else 'Inversión de todos los meses, a la 25000000 (equipo de QBO, Excel del banco de noviembre)' end
   where movement_id in (v_pen, v_intesa);

  -- Lo que ha salido: 360,99 más en la 62980001; el banco, igual.
  select coalesce(sum(l.debit - l.credit) filter (where a.code = '57200000'), 0) - v_banco, coalesce(sum(l.debit - l.credit) filter (where a.code = '62980001' and j.entry_date >= date '2026-01-01'), 0) - v_nd into v_banco, v_nd
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and j.entry_date <= date '2026-11-30';
  if v_banco <> 0 or v_nd <> 360.99 then raise exception 'QBO · no deducibles: el banco cambia % y la 62980001, %.', v_banco, v_nd using errcode = 'ND005'; end if;
  raise notice 'QBO · no deducibles: 2 asientos, 360,99.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
