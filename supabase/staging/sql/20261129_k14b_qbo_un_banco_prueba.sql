-- supabase/staging/sql/20261129_k14b_qbo_un_banco_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261126T1241_k14b_qbo_un_banco (la 1241a): public._bank_quitar_banco_repetido con un caso
-- igual al de QBO Integrity. Todo en una transacción con ROLLBACK: staging no cambia.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su administrador. Todo inventado (T11): un IBAN
-- del banco 9999 y las subcuentas 57200096 a 57200099, que no usa nadie.
--   0. El caso, como QBO el 26/11: dos bancos con el mismo IBAN. El de los movimientos (5: tres de antes del 01/11 y dos
--      de después), con su subcuenta «mala» (57200097); el otro, sin movimientos, con la de la tarjeta (57200098). La
--      buena (57200096) sin banco. Sin día de inicio, Bancos casa 4 ingresos (dos de antes y dos de después), con su
--      asiento de banco validado (mala / 57200099); después se valida otro asiento (buena / 57200099), que va detrás en
--      la cadena. Y entonces el ejercicio 2026 pasa a «mixto» de ERP10, traído hasta el 31/10: día de inicio, el 01/11.
--   1. Las guardas, sin cambiar nada: con otra fila que nombra la subcuenta mala, no se elimina (lo dice con la tabla);
--      con un asiento a mano en la mala, no se borra.
--   2. La función: un banco, «CaixaBank (prueba K14b)», con la buena; el repetido y su enlace, fuera (la subcuenta de la
--      tarjeta se queda); la mala, eliminada; los 4 asientos borrados (en conta_asiento_borrado, con su casado), sus
--      casados deshechos y sus movimientos «pendiente»; los 5 movimientos siguen; 3 «de antes del inicio»; la cadena
--      entera desde 1 y el otro asiento con su número; los saldos: la buena como antes, la 57200099 sin los 4.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA K14b QBO: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._bank_quitar_banco_repetido(uuid,uuid,text,text,text)') is null then
    raise exception 'PRUEBA K14b QBO · 0: falta la 1241 delante.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _k14q (k text primary key, v text) on commit drop;
grant all on _k14q to authenticated;
create function pg_temp.p(k text) returns text language sql as $$ select v from _k14q where _k14q.k = $1 $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

-- 0 · El caso -----------------------------------------------------------------------------------------------------------
do $$
declare
  emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; cta constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
  v_iban constant text := 'ES0099990000000000000096';
  v_q uuid; v_v uuid; v_buena uuid; v_mala uuid; v_tarj uuid; v_gc uuid;
begin
  -- Sin día de inicio, como QBO cuando casó el agente.
  update public.bank_settings set cutover_date = null where company_id = emp;
  update public.fiscal_year set origin = 'folvy', origin_program = null, imported_until = null where company_id = emp;
  if public._conta_corte(emp) is not null then raise exception 'PRUEBA K14b QBO · 0: la empresa sigue con día de inicio'; end if;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values
    (cta, emp, 'pymes', '57200096', '572', 'Bancos · prueba K14b (la buena)', 'own', 'manual'),
    (cta, emp, 'pymes', '57200097', '572', 'Bancos · prueba K14b (la repetida)', 'own', 'manual'),
    (cta, emp, 'pymes', '57200098', '572', 'Tarjeta · prueba K14b', 'own', 'manual'),
    (cta, emp, 'pymes', '57200099', '572', 'Plataforma · prueba K14b', 'own', 'manual');
  select id into v_buena from public.company_account where company_id = emp and code = '57200096';
  select id into v_mala from public.company_account where company_id = emp and code = '57200097';
  select id into v_tarj from public.company_account where company_id = emp and code = '57200098';
  select id into v_gc from public.company_account where company_id = emp and code = '57200099';
  insert into public.treasury_account (account_id, company_id, kind, name, iban, pgc_hint, is_default, is_active)
  values (cta, emp, 'bank', 'Banco K14b (el bueno)', v_iban, '572', false, true) returning id into v_v;
  insert into public.treasury_account (account_id, company_id, kind, name, iban, pgc_hint, is_default, is_active)
  values (cta, emp, 'bank', '57200097', v_iban, '572', false, true) returning id into v_q;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values
    (cta, emp, v_mala, 'bank_account', v_q::text, 'principal', 'manual'),
    (cta, emp, v_tarj, 'bank_account', v_v::text, 'principal', 'manual');
  insert into _k14q values ('q', v_q), ('v', v_v), ('buena', v_buena), ('mala', v_mala), ('tarj', v_tarj), ('gc', v_gc);
end $$;

set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.bank_importar(pg_temp.p('q')::uuid, 'fichero', 'csv:diezbank', 'k14b-qbo.xlsx', repeat('e', 64), date '2026-09-15', date '2026-11-18',
         null, null, 'Prueba K14b QBO', null,
         (select jsonb_agg(jsonb_build_object('fecha', f, 'importe', i, 'concepto_banco', c, 'concepto_limpio', c, 'huella', 'k14bq-' || h, 'huella_suave', 'k14bqs-' || h) order by h)
            from (values ('1', '2026-09-15', 100.00, 'PRUEBA K14b QBO UNO'), ('2', '2026-10-20', 200.00, 'PRUEBA K14b QBO DOS'),
                         ('3', '2026-10-25', -50.00, 'PRUEBA K14b QBO TRES'), ('4', '2026-11-05', 300.00, 'PRUEBA K14b QBO CUATRO'),
                         ('5', '2026-11-18', 400.00, 'PRUEBA K14b QBO CINCO')) t(h, f, i, c)));
  if (r->>'nuevos')::int <> 5 then raise exception 'PRUEBA K14b QBO · 0: el extracto (%)', r; end if;
end $$;
reset role;

-- Bancos casa los 4 ingresos con su asiento (el camino de conta_abono_gocardless_casar), sin día de inicio.
do $$
declare
  emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; mv record; v_res jsonb; v_e uuid; v_otro uuid; v_fy uuid;
begin
  for mv in select id, op_date, amount from public.bank_movement where treasury_account_id = pg_temp.p('q')::uuid and amount > 0 order by op_date loop
    v_res := public._journal_entry_proponer(emp,
      jsonb_build_object('fecha', mv.op_date, 'series', 3, 'concepto', 'Ingreso de prueba K14b', 'source_type', 'bank', 'source_id', mv.id,
                         'confianza', 'seguro', 'porque', 'Prueba K14b', 'razones', '[]'::jsonb, 'party_id', null, 'documento', null),
      jsonb_build_array(jsonb_build_object('cuenta', '57200097', 'debe', mv.amount, 'haber', 0, 'concepto', 'Prueba K14b', 'local_id', null, 'comun', true),
                        jsonb_build_object('cuenta', '57200099', 'debe', 0, 'haber', mv.amount, 'concepto', 'Prueba K14b', 'local_id', null, 'comun', true)),
      '{}'::jsonb, 'Folvy', auth.uid());
    v_e := (v_res->>'id')::uuid;
    perform public.bank_casar(mv.id, jsonb_build_object('tipo', 'asiento', 'entry_id', v_e, 'concepto', 'Ingreso de prueba K14b'), 'seguro', 'Prueba K14b', '[]'::jsonb, 'folvy', null);
    if (select status from public.journal_entry where id = v_e) <> 'validado' then perform public._journal_entry_validar(v_e, 'Prueba K14b'); end if;
    update public.bank_match set entry_created = true where movement_id = mv.id and status = 'vivo';
  end loop;
  -- Otro asiento, validado después: va detrás en la cadena.
  select id into v_fy from public.fiscal_year where company_id = emp and starts_on = date '2026-01-01';
  v_res := public._journal_entry_proponer(emp,
    jsonb_build_object('fecha', date '2026-11-20', 'series', 1, 'concepto', 'Otro asiento de prueba K14b', 'source_type', 'manual', 'source_id', null,
                       'confianza', 'seguro', 'porque', 'Prueba K14b', 'razones', '[]'::jsonb, 'party_id', null, 'documento', null),
    jsonb_build_array(jsonb_build_object('cuenta', '57200096', 'debe', 75, 'haber', 0, 'concepto', 'Prueba K14b', 'local_id', null, 'comun', true),
                      jsonb_build_object('cuenta', '57200099', 'debe', 0, 'haber', 75, 'concepto', 'Prueba K14b', 'local_id', null, 'comun', true)),
    '{}'::jsonb, 'Prueba K14b', auth.uid());
  v_otro := (v_res->>'id')::uuid;
  if (select status from public.journal_entry where id = v_otro) <> 'validado' then perform public._journal_entry_validar(v_otro, 'Prueba K14b'); end if;
  insert into _k14q values ('otro', v_otro),
    ('otro_numero', (select series || '/' || number from public.journal_entry where id = v_otro)),
    ('otro_seq', (select chain_seq from public.journal_entry where id = v_otro)),
    ('eslabones', (select count(*) from public.journal_entry where company_id = emp and chain_seq is not null)),
    ('asientos', (select string_agg(e.id::text, ',') from public.bank_match b join public.journal_entry e on e.id = b.journal_entry_id
                   join public.bank_movement m on m.id = b.movement_id where m.treasury_account_id = pg_temp.p('q')::uuid and b.status = 'vivo')),
    ('saldo_buena', (select coalesce(sum(coalesce(debit, 0) - coalesce(credit, 0)), 0) from public.journal_line where company_account_id = pg_temp.p('buena')::uuid)),
    ('saldo_gc', (select coalesce(sum(coalesce(debit, 0) - coalesce(credit, 0)), 0) from public.journal_line where company_account_id = pg_temp.p('gc')::uuid));
  -- Y entonces, el día de inicio: el ejercicio 2026, «mixto» de ERP10 traído hasta el 31/10 (como QBO).
  update public.fiscal_year set origin = 'mixed', origin_program = 'ERP10', imported_until = date '2026-10-31' where id = v_fy;
  if public._conta_corte(emp) is distinct from date '2026-11-01' then raise exception 'PRUEBA K14b QBO · 0: el día de inicio no es el 01/11 (%)', public._conta_corte(emp); end if;
  if (select count(*) from public.bank_match b join public.bank_movement m on m.id = b.movement_id
       where m.treasury_account_id = pg_temp.p('q')::uuid and b.status = 'vivo' and b.journal_entry_id is not null) <> 4
     or (select count(*) from public.journal_entry e where e.id::text = any (string_to_array(pg_temp.p('asientos'), ',')) and e.status = 'validado') <> 4
     or (select count(*) from public.journal_line where company_account_id = pg_temp.p('mala')::uuid) <> 4
     or public._conta_cadena_rota(emp) <> 0
     or exists (select 1 from public.bank_movement where treasury_account_id = pg_temp.p('q')::uuid and before_cutover) then
    raise exception 'PRUEBA K14b QBO · 0: el caso no ha quedado como el de QBO';
  end if;
  raise notice 'PRUEBA K14b QBO · 0: dos bancos con el mismo IBAN; 5 movimientos; 4 casados con su asiento validado (2 antes y 2 después del 01/11); el otro asiento, %, eslabón % de %; día de inicio, el 01/11.',
    pg_temp.p('otro_numero'), pg_temp.p('otro_seq'), pg_temp.p('eslabones');
end $$;

-- 1 · Las guardas, sin cambiar nada --------------------------------------------------------------------------------------
do $$
declare ok boolean := false;
begin
  begin
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', pg_temp.p('mala')::uuid, 'expense_category', gen_random_uuid()::text, 'principal', 'manual');
    perform public._bank_quitar_banco_repetido(pg_temp.p('q')::uuid, pg_temp.p('v')::uuid, '57200096', 'CaixaBank (prueba K14b)', 'Prueba K14b');
  exception when check_violation then
    ok := sqlerrm = 'La subcuenta 57200097 no se elimina: la nombran 1 filas de company_account_link.company_account_id.';
    if not ok then raise notice 'PRUEBA K14b QBO · 1: dice «%»', sqlerrm; end if;
  end;
  if not ok then raise exception 'PRUEBA K14b QBO · 1: con otra fila que la nombra, la subcuenta se elimina igual'; end if;
  ok := false;
  begin
    insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status)
    values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3',
            (select id from public.fiscal_year where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and starts_on = date '2026-01-01'),
            1, date '2026-11-21', 'A mano, prueba K14b', 'manual', 'borrador');
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
    select 'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', e.id, 1, pg_temp.p('mala')::uuid, 1, 0
      from public.journal_entry e where e.concept = 'A mano, prueba K14b';
    perform public._bank_quitar_banco_repetido(pg_temp.p('q')::uuid, pg_temp.p('v')::uuid, '57200096', 'CaixaBank (prueba K14b)', 'Prueba K14b');
  exception when check_violation then
    ok := sqlerrm like 'El asiento 1/sin número de la 57200097 no se puede borrar:%';
    if not ok then raise notice 'PRUEBA K14b QBO · 1: dice «%»', sqlerrm; end if;
  end;
  if not ok then raise exception 'PRUEBA K14b QBO · 1: un asiento a mano en la subcuenta del banco se borra igual'; end if;
  if (select count(*) from public.treasury_account where id in (pg_temp.p('q')::uuid, pg_temp.p('v')::uuid)) <> 2
     or (select count(*) from public.journal_line where company_account_id = pg_temp.p('mala')::uuid) <> 4 then
    raise exception 'PRUEBA K14b QBO · 1: una guarda ha dejado algo cambiado';
  end if;
  raise notice 'PRUEBA K14b QBO · 1: con otra fila que nombra la 57200097, no se elimina (lo dice con la tabla); con un asiento a mano en ella, no se borra; nada cambia.';
end $$;

-- 2 · La función -----------------------------------------------------------------------------------------------------------
do $$
declare
  emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_r jsonb; v_seq bigint;
begin
  v_r := public._bank_quitar_banco_repetido(pg_temp.p('q')::uuid, pg_temp.p('v')::uuid, '57200096', 'CaixaBank (prueba K14b)', 'Prueba K14b: un solo banco');
  -- Un banco, con la buena; el repetido y su enlace, fuera; la tarjeta se queda; la mala, eliminada.
  if exists (select 1 from public.treasury_account where id = pg_temp.p('v')::uuid)
     or not exists (select 1 from public.treasury_account where id = pg_temp.p('q')::uuid and name = 'CaixaBank (prueba K14b)')
     or (select count(*) from public.treasury_account where company_id = emp and iban = 'ES0099990000000000000096') <> 1
     or not exists (select 1 from public.company_account_link where entity = 'bank_account' and entity_id = pg_temp.p('q') and role = 'principal'
                     and company_account_id = pg_temp.p('buena')::uuid)
     or exists (select 1 from public.company_account_link where entity = 'bank_account' and entity_id = pg_temp.p('v'))
     or not exists (select 1 from public.company_account where id = pg_temp.p('tarj')::uuid)
     or exists (select 1 from public.company_account where id = pg_temp.p('mala')::uuid) then
    raise exception 'PRUEBA K14b QBO · 2: los bancos o las subcuentas no han quedado bien (%)', v_r;
  end if;
  -- Los 4 asientos borrados, a conta_asiento_borrado con su casado; los casados deshechos; los movimientos, pendientes.
  if exists (select 1 from public.journal_entry where id::text = any (string_to_array(pg_temp.p('asientos'), ',')))
     or (select count(*) from public.conta_asiento_borrado where entry_id::text = any (string_to_array(pg_temp.p('asientos'), ','))
           and enlaces ? 'casado' and jsonb_array_length(lineas) = 2) <> 4
     or exists (select 1 from public.bank_match b join public.bank_movement m on m.id = b.movement_id where m.treasury_account_id = pg_temp.p('q')::uuid and b.status = 'vivo')
     or (select count(*) from public.bank_match b join public.bank_movement m on m.id = b.movement_id where m.treasury_account_id = pg_temp.p('q')::uuid and b.status = 'deshecho') <> 4
     or exists (select 1 from public.bank_movement where treasury_account_id = pg_temp.p('q')::uuid and status <> 'pendiente')
     or (v_r->>'asientos_borrados')::int <> 4 then
    raise exception 'PRUEBA K14b QBO · 2: los asientos o los casados no han quedado bien (%)', v_r;
  end if;
  -- Los 5 movimientos siguen; 3 de antes del inicio.
  if (select count(*) from public.bank_movement where treasury_account_id = pg_temp.p('q')::uuid) <> 5
     or (select count(*) from public.bank_movement where treasury_account_id = pg_temp.p('q')::uuid and before_cutover) <> 3
     or exists (select 1 from public.bank_movement where treasury_account_id = pg_temp.p('q')::uuid and before_cutover <> (op_date < date '2026-11-01')) then
    raise exception 'PRUEBA K14b QBO · 2: los movimientos no han quedado bien (%)', v_r;
  end if;
  -- La cadena, entera desde 1; el otro asiento, con su número y 4 eslabones antes.
  select chain_seq into v_seq from public.journal_entry where id = pg_temp.p('otro')::uuid;
  if public._conta_cadena_rota(emp) <> 0
     or (select count(*) from public.journal_entry where company_id = emp and chain_seq is not null) <> pg_temp.p('eslabones')::int - 4
     or (select max(chain_seq) from public.journal_entry where company_id = emp) <> pg_temp.p('eslabones')::int - 4
     or v_seq <> pg_temp.p('otro_seq')::bigint - 4
     or (select series || '/' || number from public.journal_entry where id = pg_temp.p('otro')::uuid and status = 'validado') <> pg_temp.p('otro_numero') then
    raise exception 'PRUEBA K14b QBO · 2: la cadena no ha quedado entera (%)', v_r;
  end if;
  -- Los saldos: la buena como antes; la 57200099, sin los 4 (1.000,00 menos al haber).
  if (select coalesce(sum(coalesce(debit, 0) - coalesce(credit, 0)), 0) from public.journal_line where company_account_id = pg_temp.p('buena')::uuid) <> pg_temp.p('saldo_buena')::numeric
     or (select coalesce(sum(coalesce(debit, 0) - coalesce(credit, 0)), 0) from public.journal_line where company_account_id = pg_temp.p('gc')::uuid) <> pg_temp.p('saldo_gc')::numeric + 1000 then
    raise exception 'PRUEBA K14b QBO · 2: los saldos no han quedado bien (%)', v_r;
  end if;
  raise notice 'PRUEBA K14b QBO · 2: un banco, «CaixaBank (prueba K14b)», con la 57200096; la 57200097, eliminada; 4 asientos borrados con su copia; 5 movimientos, 3 de antes del inicio; la cadena entera (el otro, %, eslabón % → %). %',
    pg_temp.p('otro_numero'), pg_temp.p('otro_seq'), v_seq, v_r;
end $$;

rollback;
