-- supabase/migrations/20261126T1241_k14b_qbo_un_banco.sql
--
-- K14b · QBO Integrity: un solo banco, «CaixaBank», con la subcuenta 57200000 y sus 847 movimientos (Julio, 26/11 y 29/11).
--
-- Lo que pasó el 26/11: el extracto de DiezBank (sin IBAN) no encontró banco y se dio de alta otro, «57200000», con
-- el IBAN ···7181 del «CaixaBank» del 06/11 (sin movimientos). Los 847 movimientos quedaron en el nuevo, con su
-- subcuenta 57200004. Y como QBO aún no tenía día de inicio, el agente casó y validó 37 ingresos de GoCardless
-- (57200004 / 57200002, 132.876,37 €): 33 de junio a octubre, que son de ERP10, y 4 de noviembre en la subcuenta que no es.
--
-- Decisión (29/11): «No puede haber bancos duplicados. Si no tienen movimiento, elimínalo.» Camino A: la contabilidad
-- buena es la de ERP10 y Sumied tiene que tenerla igual; lo de antes del 01/11 que metió Sumied se borra.
-- Esta es la 1241a: todo lo que se puede hacer sin validar nada. Los 4 de noviembre se vuelven a casar en la 1241b
-- (otro PR, conta/k14b-qbo-noviembre), cuando el ejercicio 2026 tenga traído lo anterior de ERP10: hoy no deja validar
-- (_conta_falta_historico_motivo), y traer el 2026 no se puede mientras estén los 33 de junio a octubre
-- (conta_traer_cargar: «lo traído no se mezcla con lo apuntado aquí»). Hasta entonces, sus 4 movimientos, «pendiente».
--
-- 1 · public._bank_quitar_banco_repetido(queda, se_va, subcuenta, nombre, motivo), nueva. Deja UN banco de dos con el
--     mismo IBAN, todo o nada (no usa las funciones de la 1240: staging no las tiene hasta fusionar el #833):
--     a. Los asientos con apuntes en la subcuenta del banco que queda (la mala) se BORRAN, por el mismo camino que
--        _bank_asiento_quitar (a conta_asiento_borrado, con sus líneas y su casado). Solo asientos de Bancos, casados con
--        un movimiento de uno de los dos bancos, que no han salido a ERP10, Diez ni fuera, sin IVA, documentos, modelos
--        ni anulaciones. Su casado queda deshecho y su movimiento, «pendiente». No se borra ningún movimiento. Sin
--        hueco: después no puede quedar en su serie y ejercicio ningún asiento con número mayor que el menor borrado.
--     b. Junta los dos bancos (lo de _bank_juntar): toda clave ajena a treasury_account que apunta al que se va pasa al
--        que queda (leídas de pg_constraint); sus enlaces al plan se quitan y el banco se borra.
--     c. El que queda se llama «nombre» y su subcuenta es «subcuenta» (que no puede ser de otro banco).
--     d. La subcuenta mala se ELIMINA de company_account. Guarda: 0 filas en TODA tabla con clave ajena a
--        company_account (leídas de pg_constraint en el momento, no una lista escrita).
--     e. before_cutover de los movimientos de la empresa según su día de inicio (lo de _bank_antes_del_inicio_recalcular).
--     f. La cadena de huellas del diario de la empresa, sin hueco: desde 1, cada huella con la anterior (como al
--        validar). Solo cambian chain_seq, prev_hash y hash; para eso se aparta journal_entry_inalterable dentro de la
--        transacción y se vuelve a poner. Al acabar, _conta_cadena_rota tiene que dar 0.
--     Se queda en la base, sin permiso para nadie más que su dueño: la usa su prueba de staging, con un caso igual.
-- 2 · QBO Integrity, solo en producción: las guardas de lo medido el 29/11 (si algo no está así, para y no hace nada)
--     y la función con «CaixaBank» y la 57200000. Sin la guarda del ejercicio 2026: aquí no se valida nada.
--
-- Cobros casados del K14 (conta_banco_cobro): 383, todos del banco que queda; no se tocan.
-- Como un administrador de la cuenta (lo que firma en el registro de Bancos): el primero, como en la 20261124T2311.
-- Destruye y mueve: lleva AUTORIZO. Sin vuelta atrás (lo esperado, en aplicar.txt). Nada en el camino del pedido.
-- Prueba: supabase/staging/sql/20261129_k14b_qbo_un_banco_prueba.sql

create or replace function public._bank_quitar_banco_repetido(p_queda uuid, p_se_va uuid, p_subcuenta text, p_nombre text, p_motivo text)
returns jsonb language plpgsql set search_path = public as $$
declare
  q public.treasury_account; v public.treasury_account; v_buena uuid; v_mala uuid; v_mala_code text; r record; v_n bigint;
  v_borrados int := 0; v_movidos jsonb := '{}'::jsonb; v_dia date; v_antes int := 0; v_despues int := 0;
  v_prev text; v_h text; v_seq bigint := 0; v_rehechas int := 0; v_series jsonb := '[]'::jsonb;
begin
  if coalesce(trim(p_motivo), '') = '' or coalesce(trim(p_nombre), '') = '' then
    raise exception 'Quitar un banco repetido: falta el nombre o el motivo.' using errcode = '22023';
  end if;
  select * into q from public.treasury_account where id = p_queda for update;
  select * into v from public.treasury_account where id = p_se_va for update;
  if q.id is null or v.id is null then raise exception 'Uno de los dos bancos no existe.' using errcode = 'P0002'; end if;
  if q.id = v.id then raise exception 'Es el mismo banco.' using errcode = '22023'; end if;
  if q.company_id <> v.company_id then raise exception 'Los dos bancos no son de la misma empresa.' using errcode = '22023'; end if;
  if q.kind <> 'bank' or v.kind <> 'bank' or q.iban is null or q.iban is distinct from v.iban then
    raise exception 'Solo se juntan dos bancos con el mismo IBAN.' using errcode = '22023';
  end if;
  select id into v_buena from public.company_account where company_id = q.company_id and code = p_subcuenta;
  if v_buena is null or p_subcuenta not like '572%' then
    raise exception 'La subcuenta % no está en el plan de la empresa o no es de bancos (572).', p_subcuenta using errcode = '23514';
  end if;
  if exists (select 1 from public.company_account_link where company_account_id = v_buena and entity = 'bank_account'
              and entity_id not in (p_queda::text, p_se_va::text)) then
    raise exception 'La subcuenta % ya es de otro banco.', p_subcuenta using errcode = '23514';
  end if;
  select company_account_id into v_mala from public.company_account_link
   where entity = 'bank_account' and entity_id = p_queda::text and role = 'principal';
  if v_mala = v_buena then v_mala := null; end if;
  select code into v_mala_code from public.company_account where id = v_mala;

  -- a · Los asientos de la subcuenta mala, borrados (el camino de _bank_asiento_quitar).
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || q.company_id, 0));
  if v_mala is not null then
    for r in select e.id, e.series, e.number, e.status, e.source_type, e.company_id, e.fiscal_year_id,
                    (select b.id from public.bank_match b join public.bank_movement m on m.id = b.movement_id
                      where b.journal_entry_id = e.id and b.status = 'vivo' and m.treasury_account_id in (p_queda, p_se_va) limit 1) as match_id
               from public.journal_entry e
              where exists (select 1 from public.journal_line l where l.entry_id = e.id and l.company_account_id = v_mala)
              order by e.chain_seq nulls last, e.created_at loop
      if r.source_type <> 'bank' or r.company_id <> q.company_id or r.status not in ('validado', 'borrador', 'propuesto') or r.match_id is null
         or exists (select 1 from public.conta_erp10_salida_partida x where x.entry_id = r.id) or exists (select 1 from public.conta_erp10_envio x where x.entry_id = r.id)
         or exists (select 1 from public.conta_erp10_a_mano x where x.entry_id = r.id) or exists (select 1 from public.external_send x where x.entry_id = r.id)
         or exists (select 1 from public.vat_book_entry x where x.entry_id = r.id) or exists (select 1 from public.journal_entry_document x where x.entry_id = r.id)
         or exists (select 1 from public.tax_return_line t join public.journal_line l on l.id = t.journal_line_id where l.entry_id = r.id)
         or exists (select 1 from public.journal_entry o where o.reverses_entry_id = r.id or o.voided_by_entry_id = r.id) then
        raise exception 'El asiento %/% de la % no se puede borrar: no es de un casado de Bancos de este banco, o ha salido, tiene IVA, documentos o anulaciones.',
          r.series, coalesce(r.number::text, 'sin número'), v_mala_code using errcode = '23514';
      end if;
      update public.bank_match set status = 'deshecho', undone_at = now(), undone_by = auth.uid(), undone_by_name = public.conta_nombre_actor(),
             undo_reason = p_motivo where id = r.match_id;
      update public.bank_movement b set status = 'pendiente', confidence = null, reason = null, proposal = null, updated_at = now()
       where b.id = (select movement_id from public.bank_match where id = r.match_id);
      insert into public.conta_asiento_borrado (lote, account_id, company_id, que, entry_id, asiento, lineas, iva, documentos, enlaces, numero_antes, cadena_antes, motivo, quien)
      select gen_random_uuid(), e.account_id, e.company_id, 'asiento', e.id, to_jsonb(e),
             (select coalesce(jsonb_agg(to_jsonb(l) order by l.position), '[]') from public.journal_line l where l.entry_id = e.id),
             '[]'::jsonb, '[]'::jsonb,
             jsonb_build_object('factura_pago', (select coalesce(jsonb_agg(s.id), '[]') from public.supplier_invoice s where s.payment_entry_id = e.id),
                                'actividad', (select coalesce(jsonb_agg(a.id), '[]') from public.document_activity a where a.journal_entry_id = e.id),
                                'casado', r.match_id),
             e.number, jsonb_build_object('chain_seq', e.chain_seq, 'prev_hash', e.prev_hash, 'hash', e.hash),
             p_motivo, public.conta_nombre_actor()
        from public.journal_entry e where e.id = r.id;
      update public.supplier_invoice set payment_entry_id = null, updated_at = now() where payment_entry_id = r.id;
      update public.document_activity set journal_entry_id = null where journal_entry_id = r.id;
      if r.number is not null then
        v_series := v_series || jsonb_build_object('ejercicio', r.fiscal_year_id, 'serie', r.series, 'numero', r.number);
      end if;
      perform set_config('folvy.asiento_quitar', r.id::text, true);
      delete from public.journal_entry where id = r.id;   -- sus líneas, en cascada
      perform set_config('folvy.asiento_quitar', '', true);
      perform public._bank_log(q.account_id, q.company_id, (select movement_id from public.bank_match where id = r.match_id), r.match_id, null, 'deshecho', 'persona',
        format('Deshecho: su asiento %s/%s se borra (%s)', r.series, coalesce(r.number::text, 'sin número'), p_motivo), jsonb_build_object('asiento', r.id));
      v_borrados := v_borrados + 1;
    end loop;
    -- Sin hueco: en cada serie y ejercicio tocados, nada por encima del menor número borrado.
    for r in select (x->>'ejercicio')::uuid as y, (x->>'serie')::smallint as s, min((x->>'numero')::int) as n
               from jsonb_array_elements(v_series) x group by 1, 2 loop
      if exists (select 1 from public.journal_entry e where e.company_id = q.company_id and e.fiscal_year_id = r.y and e.series = r.s and e.number > r.n) then
        raise exception 'Borrar estos asientos dejaría un hueco en la serie %: hay asientos por encima del %.', r.s, r.n using errcode = '23514';
      end if;
    end loop;
  end if;

  -- b · Juntar los dos bancos en el que queda.
  for r in select c.conrelid::regclass as tabla, a.attname as columna
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
            where c.contype = 'f' and c.confrelid = 'public.treasury_account'::regclass and cardinality(c.conkey) = 1
            order by 1, 2 loop
    execute format('update %s set %I = $1 where %I = $2', r.tabla, r.columna, r.columna) using p_queda, p_se_va;
    get diagnostics v_n = row_count;
    if v_n > 0 then v_movidos := v_movidos || jsonb_build_object(r.tabla::text || '.' || r.columna, v_n); end if;
  end loop;
  delete from public.company_account_link where entity = 'bank_account' and entity_id = p_se_va::text;
  delete from public.treasury_account where id = p_se_va;

  -- c · El nombre y la subcuenta del que queda.
  update public.treasury_account set name = trim(p_nombre) where id = p_queda;
  update public.company_account_link set company_account_id = v_buena
   where entity = 'bank_account' and entity_id = p_queda::text and role = 'principal';
  if not found then
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source, created_by)
    values (q.account_id, q.company_id, v_buena, 'bank_account', p_queda::text, 'principal', 'manual', auth.uid());
  end if;

  -- d · La subcuenta mala, eliminada: antes, 0 filas en toda tabla que la puede nombrar.
  if v_mala is not null then
    for r in select c.conrelid::regclass as tabla, a.attname as columna
               from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
              where c.contype = 'f' and c.confrelid = 'public.company_account'::regclass and cardinality(c.conkey) = 1
              order by 1, 2 loop
      execute format('select count(*) from %s where %I = $1', r.tabla, r.columna) using v_mala into v_n;
      if v_n > 0 then
        raise exception 'La subcuenta % no se elimina: la nombran % filas de %.%.', v_mala_code, v_n, r.tabla, r.columna using errcode = '23514';
      end if;
    end loop;
    delete from public.company_account where id = v_mala;
  end if;

  -- e · Lo de antes del día de inicio.
  v_dia := public._conta_corte(q.company_id);
  with c as (
    update public.bank_movement m set before_cutover = (v_dia is not null and m.op_date < v_dia),
           status = case when m.status in ('casado', 'ignorado', 'posible_repetido') then m.status else 'pendiente' end,
           confidence = case when m.status in ('casado', 'ignorado', 'posible_repetido') then m.confidence end,
           reason = case when m.status in ('casado', 'ignorado', 'posible_repetido') then m.reason end,
           proposal = case when m.status in ('casado', 'ignorado', 'posible_repetido') then m.proposal end,
           updated_at = now()
     where m.company_id = q.company_id and m.before_cutover is distinct from (v_dia is not null and m.op_date < v_dia)
     returning m.before_cutover as antes)
  select count(*) filter (where antes), count(*) filter (where not antes) into v_antes, v_despues from c;

  -- f · La cadena de huellas, sin hueco (solo si se ha borrado algo).
  if v_borrados > 0 then
    -- Lo diferido de esta transacción, ya (con algo pendiente en journal_entry, el ALTER no entra).
    set constraints all immediate;
    execute 'alter table public.journal_entry disable trigger trg_journal_entry_inalterable';
    for r in select e.id, e.chain_seq, e.prev_hash, e.hash from public.journal_entry e
              where e.company_id = q.company_id and e.chain_seq is not null order by e.chain_seq loop
      v_seq := v_seq + 1;
      v_h := public.journal_huella(v_prev, public.journal_entry_canonico(r.id));
      if r.chain_seq <> v_seq or r.prev_hash is distinct from v_prev or r.hash is distinct from v_h then
        update public.journal_entry set chain_seq = v_seq, prev_hash = v_prev, hash = v_h where id = r.id;
        v_rehechas := v_rehechas + 1;
      end if;
      v_prev := v_h;
    end loop;
    execute 'alter table public.journal_entry enable trigger trg_journal_entry_inalterable';
    if public._conta_cadena_rota(q.company_id) <> 0 then raise exception 'La cadena del diario no ha quedado entera.'; end if;
  end if;

  return jsonb_build_object('queda', p_queda, 'se_va', p_se_va, 'subcuenta', p_subcuenta, 'subcuenta_eliminada', v_mala_code,
    'asientos_borrados', v_borrados, 'movido', v_movidos, 'dia_de_inicio', v_dia, 'pasan_a_antes', v_antes, 'pasan_a_despues', v_despues,
    'eslabones', v_seq, 'eslabones_rehechos', v_rehechas);
end $$;
comment on function public._bank_quitar_banco_repetido(uuid, uuid, text, text, text) is
  'K14b · Deja un banco de dos con el mismo IBAN: borra los asientos de Bancos de la subcuenta mala (a conta_asiento_borrado), junta los bancos, pone nombre y subcuenta, elimina la subcuenta mala (0 referencias), recalcula lo de antes del inicio y rehace la cadena. Todo o nada.';
revoke all on function public._bank_quitar_banco_repetido(uuid, uuid, text, text, text) from public, anon, authenticated;

-- 2 · QBO Integrity ----------------------------------------------------------------------------------------------------
do $$
declare
  emp constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  cta constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  queda constant uuid := '0094f430-89a8-45b4-b115-bbae8f4cbda1';
  se_va constant uuid := 'ad66f6b8-d878-4e3c-87f8-09d3dcc76d28';
  v_admin uuid; v_572 uuid; v_mala uuid; v_r jsonb;
begin
  -- Solo en producción: en una base sin QBO Integrity (staging, la local) no hay nada que juntar.
  if not exists (select 1 from public.company where id = emp) then
    raise notice 'K14b: esta base no tiene QBO Integrity: no hay nada que juntar.';
    return;
  end if;
  -- 0 · Que todo esté como se midió el 29/11 (si no, para y no hace nada).
  if (select count(*) from public.treasury_account where company_id = emp and kind = 'bank' and iban like '%7181') <> 2
     or not exists (select 1 from public.treasury_account where id = queda and company_id = emp and name = '57200000')
     or not exists (select 1 from public.treasury_account where id = se_va and company_id = emp and name = 'CaixaBank') then
    raise exception 'K14b · 0: los dos bancos de QBO no están como se midieron (ya juntados, o cambiados).';
  end if;
  if exists (select 1 from public.bank_movement where treasury_account_id = se_va) or exists (select 1 from public.bank_statement where treasury_account_id = se_va) then
    raise exception 'K14b · 0: el «CaixaBank» del 06/11 ya tiene movimientos: hay que mirarlo antes de juntar.';
  end if;
  if public._conta_corte(emp) is distinct from date '2026-11-01' then
    raise exception 'K14b · 0: el día de inicio de QBO no es el 01/11/2026 (es %).', public._conta_corte(emp);
  end if;
  select id into v_572 from public.company_account where company_id = emp and code = '57200000';
  if v_572 is null then raise exception 'K14b · 0: QBO no tiene la 57200000.'; end if;
  if exists (select 1 from public.company_account_link where company_account_id = v_572 and entity = 'bank_account') then
    raise exception 'K14b · 0: la 57200000 ya es de un banco.';
  end if;
  select l.company_account_id into v_mala from public.company_account_link l join public.company_account ca on ca.id = l.company_account_id
   where l.entity = 'bank_account' and l.entity_id = queda::text and l.role = 'principal' and ca.code = '57200004';
  if v_mala is null then raise exception 'K14b · 0: el banco de los movimientos ya no tiene la 57200004.'; end if;
  -- Los apuntes de la 57200004: los 37 asientos de banco de los 37 ingresos de GoCardless casados, y nada más.
  if (select count(*) from public.journal_line where company_account_id = v_mala) <> 37
     or (select count(*) from public.bank_match b join public.bank_movement m on m.id = b.movement_id
          where m.treasury_account_id = queda and b.status = 'vivo') <> 37
     or exists (select 1 from public.bank_match b join public.bank_movement m on m.id = b.movement_id
                 where m.treasury_account_id = queda and b.status = 'vivo'
                   and (not b.entry_created or not exists (select 1 from public.conta_gc_payout p where p.match_id = b.id)
                        or not exists (select 1 from public.journal_line l where l.entry_id = b.journal_entry_id and l.company_account_id = v_mala))) then
    raise exception 'K14b · 0: los casados del banco y los apuntes de la 57200004 no son los 37 ingresos de GoCardless que se midieron.';
  end if;
  -- Los 37 son toda la serie 3 de 2026: borrarlos no deja hueco.
  if exists (select 1 from public.journal_entry e where e.company_id = emp and e.series = 3 and e.fiscal_year_id = '0660590d-5b9b-4df6-b248-b70f8655342b'
              and not exists (select 1 from public.journal_line l where l.entry_id = e.id and l.company_account_id = v_mala)) then
    raise exception 'K14b · 0: en la serie 3 de 2026 de QBO hay otros asientos además de los 37.';
  end if;

  select up.user_id into v_admin from public.user_profiles up
   where up.account_id = cta and up.active and up.role = 'admin' order by up.created_at limit 1;
  if v_admin is null then raise exception 'K14b · 0: la cuenta de QBO no tiene administrador.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', v_admin::text || ':' || cta::text, true);

  v_r := public._bank_quitar_banco_repetido(queda, se_va, '57200000', 'CaixaBank',
    'K14b: casado por el agente cuando QBO aún no tenía día de inicio; un solo banco, «CaixaBank» con la 57200000 (decisión del 29/11)');

  -- Después: un solo banco, sin la 57200004, sin asientos de banco y con los 708 de antes del inicio.
  if (select count(*) from public.treasury_account where company_id = emp and kind = 'bank' and iban like '%7181') <> 1
     or exists (select 1 from public.company_account where company_id = emp and code = '57200004')
     or exists (select 1 from public.journal_entry where company_id = emp and source_type = 'bank')
     or (v_r->>'asientos_borrados')::int <> 37
     or (select count(*) from public.bank_movement where treasury_account_id = queda and before_cutover) <> 708 then
    raise exception 'K14b · después: no ha quedado como se esperaba (%).', v_r;
  end if;
  raise notice 'K14b · %', v_r;
end $$;
