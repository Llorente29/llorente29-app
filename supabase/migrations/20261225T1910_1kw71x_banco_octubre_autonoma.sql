-- supabase/migrations/20261225T1910_1kw71x_banco_octubre_autonoma.sql
--
-- EL BANCO DE LA AUTÓNOMA, octubre de 2026. Solo una empresa (dc43e21d-…). Sin nombres, importes ni conceptos aquí (T11). Encargo de Julio, 25/12: el 4T
-- completo, conciliado y preparado para el cierre. Va detrás de la 1900, que admite las emitidas que vinieron de Cegid.
--
-- Los movimientos entraron el 25/12 por la conexión del banco. Conciliar es decir a qué factura del libro responde cada uno. NO entra ningún gasto ni ingreso
-- nuevo en los libros, no cambia ninguna factura y nada sale a clientes.
--   1 · CASA 3 cobros con su factura expedida, y 1 pago con su factura recibida.
--   2 · CASA 1 pago con su factura recibida, que en el libro va por la parte deducible: por eso no suma lo que salió del banco.
--   3 · CASA las 6 remesas de GoCardless con las facturas de sus cobros (repasado cliente a cliente) y pone sus comisiones en la factura mensual de GoCardless.
--       Los cobros de octubre no se pueden atar uno a uno (conta_gc_cobro_factura solo admite las emitidas en Sumied): las parejas van aquí.
--   4 · APARTA 5 que no son ni gasto ni ingreso: dos pagos de su sociedad, ya contabilizados allí; un impuesto; y uno de un cliente, que entra y sale el mismo día.
--
-- PARA, sin tocar nada, si algo no es lo medido el 25/12, o si al acabar cambia el número de apuntes de los libros.
--
-- autorizo: 20261225T1910_1kw71x_banco_octubre_autonoma.sql (encargo de Julio, 25/12).
-- Vuelta atrás: supabase/vuelta-atras/20261225T1910_1kw71x_banco_octubre_autonoma.down.sql, con conta_respaldo_1kw71x_banco.

create table if not exists public.conta_respaldo_1kw71x_banco (
  movement_id uuid primary key,
  paso        text not null check (paso in ('casar', 'remesa', 'apartar')),
  pago        jsonb,
  at          timestamptz not null default now()
);
comment on table public.conta_respaldo_1kw71x_banco is
  'Banco de la autónoma, octubre de 2026 (25/12): los movimientos que revisó la 20261225T1910, que antes no tenían revisión, y cómo estaba el pago de sus facturas recibidas. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_1kw71x_banco enable row level security;
revoke all on public.conta_respaldo_1kw71x_banco from public, anon, authenticated;

do $$
declare
  v_e     constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_quien constant text := 'Claude (encargo de Julio, 25/12)';
  v_ini   constant date := date '2026-10-01';
  v_fin   constant date := date '2026-10-31';
  -- Cobro → su factura expedida.
  v_cobros constant jsonb := '[["dd70ec3d-e5a2-4306-abe8-01f2ee442cae", "8f6b056e-d53a-4042-b896-0d6a069d4b31"],
                               ["ebea1496-b765-4c80-919d-7dd042097db2", "d9c1fe9b-5317-4097-9785-19d983550ba9"],
                               ["12c6db37-a035-4c57-a7e8-ce5294228b32", "fc4c14f7-bb87-4317-bb9a-3d71f9ae51ea"]]';
  v_pago      constant uuid := 'd4906c2f-2fa0-4cac-b697-728ee60a01dd';
  v_pago_fra  constant uuid := 'db9e207c-defd-4e30-b7be-5aa909a4a5a7';
  v_parte     constant uuid := '54ae4539-1882-41c7-a267-2cef3547bb57';
  v_parte_fra constant uuid := '35225b8c-06ea-4bf0-ae14-97613482b166';
  -- Remesa → sus facturas. La grande va por descarte: todas las de octubre menos las que se cobraron enteras por otro lado y las dos que no han pasado por el banco.
  v_remesas constant jsonb := '{"ffb0d760-c50b-426b-adeb-3c42d2a093dc": ["53f57f1c-6487-42ee-a9d6-5601c7cd494e", "b332c911-57a2-41e7-80a0-fca47c6316d2"],
                                "282ef51a-b768-4ea6-bfd7-3470e1dc533e": ["48db5bbd-1541-41c2-ad57-533ad6e3d32a", "9185953b-7cc9-422c-b815-6d3378d4aeb7"],
                                "386a2c8c-a36d-4875-ad09-a2e53d85ac88": ["cdfd4037-b1a4-4af2-9a26-9ff723ba3571", "42ec49be-0a14-439d-a59a-d94306507ab3"],
                                "3c74e26d-8538-4445-89a6-53505653018c": ["53f57f1c-6487-42ee-a9d6-5601c7cd494e"],
                                "741daf19-8489-432f-bc60-098f147ca997": ["9e9d2b51-62f0-4915-ae28-f0cfc63fcab8"]}';
  v_grande constant uuid := 'c899192d-166b-4e43-a323-f8d4803fcf93';
  v_menos  constant uuid[] := array['75a385ec-eed5-43bb-abcb-66bdcd6db706', '54d40ac4-4ffe-4855-b13f-143044214224', '8f6b056e-d53a-4042-b896-0d6a069d4b31', 'd9c1fe9b-5317-4097-9785-19d983550ba9',
                                    'fc4c14f7-bb87-4317-bb9a-3d71f9ae51ea', 'b332c911-57a2-41e7-80a0-fca47c6316d2', '42ec49be-0a14-439d-a59a-d94306507ab3', '9e9d2b51-62f0-4915-ae28-f0cfc63fcab8']::uuid[];
  -- Los cobros de la grande que no tienen factura (en espera, Julio).
  v_sin_factura constant text[] := array['PM01XW3KQMNXEQJW5BXE3FTCX7K6', 'PM01XW3P87NFX3XCV9YP4AKM27T5', 'PM01XW3KZ7F278XC84HY976KM4X3', 'PM01XW3KVDKQ1BK6DX6WYKGKKPBE', 'PM01XW3N273ZXVHM5N04QEZX55Z3'];
  v_sociedad constant uuid[] := array['55e128a0-4726-4e1a-852a-5cebc539bb28', 'eb2a7486-6753-449f-9a0e-e68b07b2319a']::uuid[];
  v_impuesto constant uuid := 'c3e17e39-4783-4191-992e-3e0079fb21d0';
  v_entra    constant uuid := 'd43c8017-3e0f-4220-8a02-63c92c7ceed1';
  v_sale     constant uuid := 'c7417739-7243-4a44-8df6-5fa9036f63b6';
  v_a uuid; v_todos uuid[]; v_rem uuid[]; v_ids uuid[]; v_libro text; v_libro2 text; v_n int; v_cob int; v_sin int; v_t1 numeric; v_t2 numeric; x record; v_dia text; v_puesto boolean;
begin
  select account_id into v_a from public.company where id = v_e;
  if v_a is null then raise notice 'Banco octubre 25/12: aquí no está esa empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_1kw71x_banco) then raise exception 'Banco octubre 25/12: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('sumied.alta_bloque_empresa', v_e::text, true);  -- el pase del servidor para las funciones del libro, solo en esta transacción
  v_rem := array(select k::uuid from jsonb_object_keys(v_remesas) k) || v_grande;
  v_todos := v_rem || v_sociedad || array[v_pago, v_parte, v_impuesto, v_entra, v_sale] || array(select (c ->> 0)::uuid from jsonb_array_elements(v_cobros) c);

  -- Lo medido el 25/12.
  perform 1 from public.bank_movement where id = any(v_todos) for update;
  select count(*) into v_n from public.bank_movement where id = any(v_todos) and company_id = v_e and op_date between v_ini and v_fin and status <> 'posible_repetido';
  if v_n <> 16 then raise exception 'Banco octubre 25/12: de los 16 movimientos hay %. No se toca nada.', v_n; end if;
  if exists (select 1 from public.conta_banco_revision where movement_id = any(v_todos)) then raise exception 'Banco octubre 25/12: alguno ya está revisado. No se toca nada.'; end if;
  if (select sum(amount) from public.bank_movement where id in (v_entra, v_sale)) <> 0 or (select count(distinct op_date) from public.bank_movement where id in (v_entra, v_sale)) <> 1 then
    raise exception 'Banco octubre 25/12: lo que entra y lo que sale no son iguales el mismo día. No se toca nada.';
  end if;
  -- El pago por la parte deducible: la recibida está en el libro sin pagar, es del día antes y vale menos de lo que salió.
  if not exists (select 1 from public.supplier_invoice s join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = s.id and g.cobro_fecha is null
                   join public.bank_movement b on b.id = v_parte where s.id = v_parte_fra and s.company_id = v_e and s.discarded_at is null and s.invoice_date = b.op_date - 1 and s.grand_total < -b.amount) then
    raise exception 'Banco octubre 25/12: la recibida que va por su parte deducible no está como se midió. No se toca nada.';
  end if;
  if (select count(*) from public.conta_estimacion_emitida where company_id = v_e and fecha between v_ini and v_fin) <> 59 then raise exception 'Banco octubre 25/12: las expedidas de octubre no son 59. No se toca nada.'; end if;
  select array_agg(id order by numero) into v_ids from public.conta_estimacion_emitida where company_id = v_e and fecha between v_ini and v_fin and id <> all(v_menos);

  -- Ninguna de sus facturas está ya casada con otro movimiento.
  if exists (select 1 from public.conta_banco_revision v where v.company_id = v_e and v.estado in ('casado', 'aprobado')
               and v.documento_ids && (v_ids || v_menos || array[v_pago_fra, v_parte_fra] || array(select e::uuid from jsonb_each(v_remesas) r, jsonb_array_elements_text(r.value) e))) then
    raise exception 'Banco octubre 25/12: alguna de esas facturas ya está casada con otro movimiento. No se toca nada.';
  end if;

  v_libro := (select count(*) || '·' || coalesce(sum(numero), 0) from public.conta_estimacion_grupo where company_id = v_e) || '|' || (select count(*) from public.conta_otro_movimiento where company_id = v_e)
    || '|' || (select count(*) || '·' || coalesce(sum(total), 0) from public.conta_estimacion_emitida where company_id = v_e)
    || '|' || (select count(*) || '·' || coalesce(sum(total), 0) from public.customer_invoice where company_id = v_e);

  insert into public.conta_respaldo_1kw71x_banco (movement_id, paso, pago)
  select m, case when m = any(v_rem) then 'remesa' when m = any(v_sociedad || array[v_impuesto, v_entra, v_sale]) then 'apartar' else 'casar' end,
         (select to_jsonb(g) from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = case m when v_pago then v_pago_fra when v_parte then v_parte_fra end)
    from unnest(v_todos) m;

  -- 1 y 4 · Por el mismo camino que la pantalla.
  perform public.conta_banco_est_procesar(v_e,
    (select jsonb_agg(jsonb_build_object('movimiento', c ->> 0, 'accion', 'buscar', 'documento', 'emitida', 'facturas', jsonb_build_array(c ->> 1))) from jsonb_array_elements(v_cobros) c)
    || jsonb_build_array(
      jsonb_build_object('movimiento', v_pago, 'accion', 'buscar', 'documento', 'recibida', 'facturas', jsonb_build_array(v_pago_fra)),
      jsonb_build_object('movimiento', v_sociedad[1], 'accion', 'no_ingreso'),
      jsonb_build_object('movimiento', v_sociedad[2], 'accion', 'no_ingreso'),
      jsonb_build_object('movimiento', v_impuesto, 'accion', 'no_gasto'),
      jsonb_build_object('movimiento', v_entra, 'accion', 'no_ingreso'),
      jsonb_build_object('movimiento', v_sale, 'accion', 'no_gasto')), null, v_quien);
  update public.conta_banco_revision set porque = 'Pago de su sociedad, que ya lo tiene contabilizado. No es una venta de su actividad: no va al libro.' where movement_id = any(v_sociedad);
  update public.conta_banco_revision set porque = 'Pago del IVA del trimestre anterior. No es un gasto: no va al libro.' where movement_id = v_impuesto;
  update public.conta_banco_revision set porque = 'Dinero de un cliente para pagar un impuesto suyo: entra y sale el mismo día. No es suyo: no va al libro.' where movement_id in (v_entra, v_sale);

  -- 2 · El pago de la factura que va al libro por su parte deducible.
  update public.conta_estimacion_grupo g set cobro_fecha = b.op_date, cobro_medio = 'Cargo en cuenta', cobro_importe = s.grand_total,
         cobro_datos = left(public._conta_banco_est_cuenta(b.treasury_account_id) || ' · ' || b.bank_concept, 200)
    from public.bank_movement b, public.supplier_invoice s
   where b.id = v_parte and s.id = v_parte_fra and g.documento = 'recibida' and g.documento_id = v_parte_fra and g.cobro_fecha is null;
  v_puesto := found;
  insert into public.conta_banco_revision (movement_id, account_id, company_id, estado, salida, fuente, documento, documento_ids, cobro_puesto, porque, quien_nombre)
  values (v_parte, v_a, v_e, 'casado', 'factura', 'persona', 'recibida', array[v_parte_fra], v_puesto,
    'Pago de esa factura, que en el libro va solo por su parte deducible: por eso el banco pagó más. No se crea otro gasto.', v_quien);

  -- 3 · Las seis remesas, como las casa Sumied (conta_banco_est_remesas_casar), con sus facturas puestas a mano.
  for x in select b.id, b.op_date, b.amount, p.gc_id, p.llegada, p.importe, p.comision,
                  case when b.id = v_grande then v_ids else array(select e::uuid from jsonb_array_elements_text(v_remesas -> b.id::text) e) end ids
             from public.bank_movement b
             join public.conta_gc_payout p on p.company_id = v_e and p.estado = 'paid' and p.moneda = 'EUR' and round(p.importe, 2) = b.amount and abs(p.llegada - b.op_date) <= 4
            where b.id = any(v_rem) order by b.op_date loop
    select count(*), count(*) filter (where gc_id = any(v_sin_factura)) into v_cob, v_sin from public.conta_gc_cobro where company_id = v_e and payout_gc_id = x.gc_id;
    v_dia := to_char(x.llegada, 'DD/MM');
    insert into public.conta_banco_revision (movement_id, account_id, company_id, estado, salida, fuente, documento, documento_ids, gc_payout_id, porque, quien_nombre)
    values (x.id, v_a, v_e, 'casado', 'factura', 'sumied', 'emitida', x.ids, x.gc_id,
      format('Remesa de GoCardless del %s · %s %s de facturas que ya están en el libro', v_dia, v_cob - v_sin, case when v_cob - v_sin = 1 then 'cobro' else 'cobros' end)
        || case when v_sin > 0 then format(', y %s sin factura todavía (en espera)', v_sin) else '' end, v_quien);
    insert into public.conta_banco_comision (account_id, company_id, movement_id, gc_payout_id, fecha, importe, grupo, concepto, porque)
    values (v_a, v_e, x.id, x.gc_id, x.llegada, x.comision, '21', 'Comisión GoCardless · remesa ' || v_dia,
      format('GoCardless se quedó %s de la remesa del %s (abonó %s). Comisión del cobro: gasto financiero, grupo 21. No entra en el libro hasta que alguien la apruebe.',
        public._conta_banco_est_eur(x.comision), v_dia, public._conta_banco_est_eur(x.importe)));
  end loop;
  perform public.conta_banco_est_comisiones_factura(v_e, v_ini, v_fin);

  -- Cómo queda.
  select count(*), count(distinct gc_payout_id) into v_n, v_cob from public.conta_banco_revision where movement_id = any(v_todos) and estado = 'casado' and company_id = v_e;
  if v_n <> 11 or v_cob <> 6 then raise exception 'Banco octubre 25/12: de los 11 que se casan quedan %, con % remesas.', v_n, v_cob; end if;
  if (select count(*) from public.conta_banco_comision where company_id = v_e and fecha between v_ini and v_fin and estado = 'en_factura') <> 6 then
    raise exception 'Banco octubre 25/12: las 6 comisiones no quedan en la factura de GoCardless.';
  end if;
  -- Las facturas de todas las remesas suman sus cobros, menos los que no tienen factura.
  select sum(total) into v_t1 from public.conta_estimacion_emitida
   where company_id = v_e and id in (select unnest(documento_ids) from public.conta_banco_revision where movement_id = any(v_rem));
  select sum(c.importe) into v_t2 from public.conta_gc_cobro c join public.conta_banco_revision v on v.gc_payout_id = c.payout_gc_id and v.movement_id = any(v_rem)
   where c.company_id = v_e and c.gc_id <> all(v_sin_factura);
  if v_t1 is distinct from v_t2 then raise exception 'Banco octubre 25/12: las facturas de las remesas y sus cobros no suman lo mismo.'; end if;
  v_libro2 := (select count(*) || '·' || coalesce(sum(numero), 0) from public.conta_estimacion_grupo where company_id = v_e) || '|' || (select count(*) from public.conta_otro_movimiento where company_id = v_e)
    || '|' || (select count(*) || '·' || coalesce(sum(total), 0) from public.conta_estimacion_emitida where company_id = v_e)
    || '|' || (select count(*) || '·' || coalesce(sum(total), 0) from public.customer_invoice where company_id = v_e);
  if v_libro2 is distinct from v_libro then raise exception 'Banco octubre 25/12: los libros han cambiado (% → %).', v_libro, v_libro2; end if;
  perform set_config('sumied.alta_bloque_empresa', '', true);
  raise notice 'Banco octubre 25/12: 11 casados y 5 apartados. Los libros, igual.';
end $$;
