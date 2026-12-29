-- supabase/migrations/20261229T1520_lfbg0u_el_ingreso_facturado_sigue_pagando.sql
--
-- UN INGRESO QUE YA SE HA FACTURADO SIGUE PAGANDO SUS CUOTAS DEVUELTAS. La 20261229T1300 (#1951) emitió las facturas de lo cobrado sin factura y apuntó en cada ingreso
-- «paga la factura tal, que ya existe». Esa factura NACIÓ de ese ingreso, y conta_banco_cobros_datos no da al motor las que nacieron de un cobro. Con la orden de pagarla y sin
-- encontrarla, el motor soltaba las cuotas devueltas que ese ingreso ya pagaba: un cliente de Anny volvió a salir debiendo 382,80 € que pagó el 18/12. En QBO pasaría en su pasada
-- siguiente (5 ingresos, 7 cuotas).
--   1. conta_banco_cobros_datos: un ingreso que «paga» una factura nacida de él NO va en «pagan». Se reparte como siempre (lo que ya paga, se queda) y sigue sin volver a facturarse
--      (conta_gc_cobro_factura). Las demás decisiones «paga una factura que ya existe», como estaban.
--   2. Las cuotas que pagan 7 ingresos, apuntadas otra vez o por primera vez, cada una con el cliente de la factura que se hizo con ese ingreso:
--      · el de Anny (3 cuotas, 376,80 €) y tres de QBO con cuotas de noviembre y diciembre (5), por si su pasada ya los hubiera soltado. Otros dos de QBO (cuotas de marzo y septiembre, que no cuentan
--        como deuda) se quedan como estén: su factura no es de esas cuotas;
--      · tres de QBO que nunca se casaron, porque el banco no dice quién paga. Son justo lo que se les reclamó: 713,90 € (6 cuotas), 60,50 € (1) y 264,10 € (3 cuotas de 84,70 € y
--        10,00 € de recargos: el saldo entero que se le reclamó el 12/12).
-- Ningún importe, cuota ni factura cambia. No crea cargos ni pausas y no toca nada de GoCardless. Nada se envía a ningún cliente. Nada en el camino del pedido.
--
-- cambia: conta_banco_cobros_datos y filas de conta_banco_cobro · prueba: supabase/staging/sql/20261229_lfbg0u_el_ingreso_facturado_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261229T1520_lfbg0u_el_ingreso_facturado_sigue_pagando.down.sql

select public._respaldar_funcion('public.conta_banco_cobros_datos(uuid)', '20261229T1520_lfbg0u_el_ingreso_facturado_sigue_pagando');

create table if not exists public.conta_respaldo_lfbg0u_ingresos (
  movement_id uuid primary key,
  antes jsonb not null,
  recibos text[] not null
);
comment on table public.conta_respaldo_lfbg0u_ingresos is
  'Los ingresos del banco que la 20261229T1520 volvió a casar con sus cuotas devueltas: cómo estaban (antes) y las cuotas que añadió. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_lfbg0u_ingresos enable row level security;
revoke all on public.conta_respaldo_lfbg0u_ingresos from public, anon, authenticated;

do $$
declare
  c_viejo constant text := 'where d.company_id = v_c.id and d.decision = ''paga_factura'' and d.clave like ''mov:%''';
  d text; n text; r record; v_party uuid; v_b public.conta_banco_cobro; v_cent int; v_nuevos text[]; v_rec int;
begin
  -- 1 · La función.
  d := pg_get_functiondef('public.conta_banco_cobros_datos(uuid)'::regprocedure);
  if length(d) - length(replace(d, c_viejo, '')) <> length(c_viejo) then raise exception 'conta_banco_cobros_datos no es la que se midió.' using errcode = 'P0001'; end if;
  n := replace(d, c_viejo, c_viejo || '
         -- Si una de las facturas que se dijo NACIÓ de este ingreso (entero o en partes), no es una que ya existía: el ingreso se reparte como siempre y sigue pagando sus cuotas devueltas.
         and not exists (select 1 from public.conta_gc_cobro_factura cf join public.customer_invoice ci on ci.id = cf.invoice_id
                          where cf.company_id = d.company_id and (cf.gc_id = d.clave or cf.gc_id like d.clave || '':%'')
                            and (ci.series_code || ''/'' || ci.number = d.factura
                                 or exists (select 1 from public.conta_banco_decision_parte p where p.company_id = d.company_id and p.clave = d.clave and p.cent > 0 and p.factura = ci.series_code || ''/'' || ci.number)))');
  execute n;

  -- 2 · Las cuotas de cada ingreso.
  for r in
    select * from (values
      ('6c07f440-6147-4b6d-8049-83e0d9a1b950'::uuid, 38280, array['PM01Y138ZAQZTQEDC2JZQKMWQKVB', 'PM01Y138XKYFWY0SP9AEDFDBCGCE', 'PM01Y138CXW6A2Y0VEVF4E29NR17']),
      ('3b51f7f7-5b43-4d7a-b2b6-e26cb1a15d92'::uuid, 8870, array['PM01Y1397SPPQ8D8TVDXJYDN61TB', 'PM01Y139CM556G4HYHM65TF2SH4V']),
      ('9239742e-3dd6-4280-bdcc-68a97c3642ae'::uuid, 24600, array['PM01XYP0CCJG42MXPE3J594V4NFZ', 'PM01Y138PXPMGCDXGKXCJZ2XRN3B']),
      ('a4c28334-0d50-4ae4-99c5-3d5e42ddc6a3'::uuid, 6250, array['PM01XYP0TAJ4V3ST0RR08RF95DCP']),
      ('78f0223e-dc07-4e4f-a81f-96efd16440ad'::uuid, 71390, array['PM01XW3MAG1ZC0TPZG0EZBVSR8B4', 'PM01XW3MAGF3WRX3NV94AHJTC9GT', 'PM01XYP0JMGXCDFY351SWB2MRNG2',
         'PM01XYP0TXNPVE97HHBRGZVCZH1N', 'PM01XYP0TXT07GCRKGT1Z8P88CQV', 'PM01XYP0ZS327WZWVHVS5FEKWTD1']),
      ('b6d4bd3b-f722-4e42-9162-1d4f4f15e398'::uuid, 6050, array['PM01Y138XCQCV15JV122FKCAKNW6']),
      ('adaab203-0c81-492c-aae4-bbcc54fad86a'::uuid, 26410, array['PM01XW3KSW0C4H2C7CBTVFY9P27H', 'PM01XYP0DAE89DVS2GCMY92CJFNT', 'PM01Y138R34K8FRT2D935AKJMY9K'])
    ) t(mov, cent, gcs)
  loop
    select * into v_b from public.conta_banco_cobro b where b.movement_id = r.mov;
    continue when v_b.movement_id is null;  -- En staging no están. En producción lo exige el final.
    if round(v_b.importe * 100)::int <> r.cent then raise exception 'El ingreso % no es de %.', r.mov, r.cent using errcode = 'P0001'; end if;
    if v_b.estado not in ('casado', 'por_confirmar', 'sin_cliente') then raise exception 'El ingreso % está %.', r.mov, v_b.estado using errcode = 'P0001'; end if;
    if v_b.decidido_en is not null then raise exception 'El ingreso % ya lo ha decidido una persona.', r.mov using errcode = 'P0001'; end if;

    -- De quién son las cuotas: todas devueltas, del mismo cliente, y que quepan en el ingreso.
    select case when count(*) = cardinality(r.gcs) and count(distinct k.party_id) = 1 then (array_agg(k.party_id))[1] end, sum(round(g.importe * 100))::int into v_party, v_cent
      from public.conta_gc_cobro g join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
      join public.conta_gc_cliente k on k.company_id = g.company_id and k.gc_id = m.gc_cliente_id and k.party_id is not null
     where g.company_id = v_b.company_id and g.gc_id = any (r.gcs) and g.fecha <= v_b.fecha and g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled');
    if v_party is null or v_cent > r.cent then raise exception 'Las cuotas del ingreso % no son las que se miraron.', r.mov using errcode = 'P0001'; end if;
    if v_b.party_id is not null and v_b.party_id <> v_party then raise exception 'El ingreso % está puesto a otro cliente.', r.mov using errcode = 'P0001'; end if;
    -- Lo que ya las paga, si es otra cosa, se respeta: se para.
    if exists (select 1 from public.conta_banco_cobro_recibo x where x.company_id = v_b.company_id and x.gc_id = any (r.gcs) and x.movement_id <> r.mov)
       or exists (select 1 from public.conta_gc_cobro_otra_via o where o.company_id = v_b.company_id and o.gc_id = any (r.gcs))
       or exists (select 1 from public.conta_gc_cobro_no_debido o where o.company_id = v_b.company_id and o.gc_id = any (r.gcs)) then
      raise exception 'Alguna cuota del ingreso % ya está pagada de otra forma.', r.mov using errcode = 'P0001';
    end if;

    -- Las que faltan.
    select array_agg(g) into v_nuevos from unnest(r.gcs) g where not exists (select 1 from public.conta_banco_cobro_recibo x where x.company_id = v_b.company_id and x.gc_id = g);
    continue when v_nuevos is null;
    -- Ese ingreso se facturó a ese cliente, o (dos fichas de una misma persona) ya pagaba esas cuotas.
    if v_b.party_id is null and not exists (select 1 from public.conta_gc_cobro_factura cf join public.customer_invoice i on i.id = cf.invoice_id
         where cf.company_id = v_b.company_id and (cf.gc_id = 'mov:' || r.mov or cf.gc_id like 'mov:' || r.mov || ':%') and i.party_id = v_party) then
      raise exception 'El ingreso % no se facturó a ese cliente.', r.mov using errcode = 'P0001';
    end if;
    insert into public.conta_respaldo_lfbg0u_ingresos (movement_id, antes, recibos) values (r.mov, to_jsonb(v_b), v_nuevos);
    insert into public.conta_banco_cobro_recibo (company_id, gc_id, account_id, movement_id, importe)
      select g.company_id, g.gc_id, v_b.account_id, r.mov, g.importe from public.conta_gc_cobro g where g.company_id = v_b.company_id and g.gc_id = any (v_nuevos);
    -- Las mismas cifras que da el motor en su pasada siguiente: hasta 2,00 € de recargo por cuota, y el resto, cobro del mes (ya facturado).
    v_rec := least(r.cent - v_cent, 200 * cardinality(r.gcs));
    update public.conta_banco_cobro b set estado = 'casado', party_id = v_party, recargo = v_rec / 100.0, cobro = (r.cent - v_cent - v_rec) / 100.0, paga_facturas = null,
           porque = 'Paga estas cuotas devueltas (se miró al facturarlo, 29/12)', calculado_en = now()
     where b.movement_id = r.mov;
  end loop;

  -- Los otros dos de Anny que ya pasaron por el motor con la orden equivocada: sin cuotas devueltas, son cobro del mes, como estaban.
  insert into public.conta_respaldo_lfbg0u_ingresos (movement_id, antes, recibos)
    select b.movement_id, to_jsonb(b), '{}' from public.conta_banco_cobro b
     where b.movement_id in ('2985972f-75cf-4d1f-b2ea-22d27d9b6336', '7005b980-ddd0-4342-955d-2c5375cde708') and b.estado = 'casado' and b.cobro = 0 and b.paga_facturas is not null;
  update public.conta_banco_cobro b set cobro = b.importe, recargo = 0, paga_facturas = null, porque = 'Cobro del mes (se miró al facturarlo, 29/12)', calculado_en = now()
   where b.movement_id in ('2985972f-75cf-4d1f-b2ea-22d27d9b6336', '7005b980-ddd0-4342-955d-2c5375cde708') and b.estado = 'casado' and b.cobro = 0 and b.paga_facturas is not null;

  -- En producción, las 18 cuotas pagadas; si no, nada.
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
     and exists (select 1 from public.conta_gc_cobro_factura where gc_id = 'mov:78f0223e-dc07-4e4f-a81f-96efd16440ad') then
    select count(*) into v_cent from public.conta_banco_cobro_recibo x where x.movement_id in ('6c07f440-6147-4b6d-8049-83e0d9a1b950', '3b51f7f7-5b43-4d7a-b2b6-e26cb1a15d92',
      '9239742e-3dd6-4280-bdcc-68a97c3642ae', 'a4c28334-0d50-4ae4-99c5-3d5e42ddc6a3',
      '78f0223e-dc07-4e4f-a81f-96efd16440ad', 'b6d4bd3b-f722-4e42-9162-1d4f4f15e398', 'adaab203-0c81-492c-aae4-bbcc54fad86a');
    if v_cent <> 18 then raise exception 'Tenían que quedar pagadas 18 cuotas y son %.', v_cent using errcode = 'P0001'; end if;
  end if;
end $$;
