-- supabase/migrations/20261225T1400_vq3xsd_banco_varios_asientos.sql
--
-- cambia: public.bank_match · prueba: supabase/staging/sql/20261225_vq3xsd_banco_varios_asientos_prueba.sql
-- cambia: public.bank_casar(uuid,jsonb,text,text,jsonb,text,uuid) · prueba: supabase/staging/sql/20261225_vq3xsd_banco_varios_asientos_prueba.sql
-- cambia: public.bank_deshacer(uuid,text) · prueba: supabase/staging/sql/20261225_vq3xsd_banco_varios_asientos_prueba.sql
-- cambia: public._bank_casado_soltar(uuid,text,text) · prueba: supabase/staging/sql/20261225_vq3xsd_banco_varios_asientos_prueba.sql
-- cambia: public.conta_cierre_bloque_justificantes(uuid,date) · prueba: supabase/staging/sql/20261225_vq3xsd_banco_varios_asientos_prueba.sql
-- cambia: public.bank_historial(uuid,date) · prueba: supabase/staging/sql/20261225_vq3xsd_banco_varios_asientos_prueba.sql
-- autorizo: 20261225T1400_vq3xsd_banco_varios_asientos.sql (encargo de Julio, 25/12: el 4T completo y conciliado).
-- destruye: drop index bank_match_uno_vivo. Lo sustituye bank_match_parte_viva, que se crea antes: «un movimiento, un casado» pasa a «un movimiento, una vez cada parte».
--
-- sin hueco: bank_deshacer lleva dentro el quitar el asiento de un casado, como hasta ahora; esta migración no lo llama ni retira ningún asiento.
--
-- BANCOS · UN MOVIMIENTO ENLAZADO CON VARIOS ASIENTOS YA APUNTADOS.
-- Qué pasaba: un cobro que paga varias cuotas (o la cuota y su recargo) está en el libro en varios asientos, uno por cuota. Bancos solo sabía enlazar un
-- movimiento con UN asiento de su mismo importe, y ese cobro se quedaba sin conciliar aunque estuviera entero en el libro.
--   · AÑADE bank_match.parte (1 en todo lo que hay). Uno enlazado con varios lleva una fila por asiento, 1, 2, 3…, cada una con su importe: así todo lo que
--     pregunta «¿este asiento ya está conciliado?» (corregirlo, borrarlo, enlazarlo otra vez) lo sigue viendo sin cambiar nada.
--   · AÑADE _bank_enlazar_varios (interna): los asientos tienen que existir, estar validados, ser de la empresa, llevar ese banco en su lado, no estar
--     conciliados con otro movimiento y SUMAR JUSTO el importe. No crea, no cambia y no valida ningún asiento.
--   · AÑADE bank_asientos_juntos: los asientos sin conciliar del mismo día, el mismo banco y la misma cuenta y tercero de enfrente, juntos y con su suma. Con ella el
--     motor propone el enlace; lo confirma siempre una persona.
--   · CAMBIA bank_casar (entiende el destino «asientos»), bank_deshacer (deshace todas las partes), _bank_casado_soltar (se niega: se deshace en Bancos) y el
--     bloque de justificantes del cierre y lo aprendido por el motor, bank_historial (cuentan movimientos, no partes).
-- No toca ningún dato. Vuelta atrás: supabase/vuelta-atras/20261225T1400_vq3xsd_banco_varios_asientos.down.sql

-- ── 1 · Respaldo de lo que se cambia en caliente ────────────────────────────
select public._respaldar_funcion('public.bank_casar(uuid,jsonb,text,text,jsonb,text,uuid)', '20261225T1400_vq3xsd_banco_varios_asientos');
select public._respaldar_funcion('public.bank_deshacer(uuid,text)', '20261225T1400_vq3xsd_banco_varios_asientos');
select public._respaldar_funcion('public._bank_casado_soltar(uuid,text,text)', '20261225T1400_vq3xsd_banco_varios_asientos');
select public._respaldar_funcion('public.conta_cierre_bloque_justificantes(uuid,date)', '20261225T1400_vq3xsd_banco_varios_asientos');
select public._respaldar_funcion('public.bank_historial(uuid,date)', '20261225T1400_vq3xsd_banco_varios_asientos');

-- ── 2 · La parte ────────────────────────────────────────────────────────────
alter table public.bank_match add column if not exists parte smallint not null default 1;
comment on column public.bank_match.parte is
  'Un movimiento enlazado con varios asientos que ya estaban en el libro lleva una fila por asiento (1, 2, 3…), cada una con su importe. En todo lo demás, 1.';
alter table public.bank_match drop constraint if exists bank_match_parte_check;
alter table public.bank_match add constraint bank_match_parte_check check (parte = 1 or (parte > 1 and kind = 'asiento'));
create unique index if not exists bank_match_parte_viva on public.bank_match (movement_id, parte) where status = 'vivo';
drop index if exists public.bank_match_uno_vivo;

-- ── 3 · Enlazar con varios ──────────────────────────────────────────────────
create or replace function public._bank_enlazar_varios(p_movement uuid, p_entries uuid[], p_confianza text, p_porque text, p_por text, p_regla uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_m public.bank_movement; v_cuenta uuid; v_572 text; v_n int := coalesce(cardinality(p_entries), 0); v_vivos int; v_suma numeric; v_mal int;
  v_quien text; v_match uuid; v_primero uuid; v_ids uuid[]; r record;
begin
  select * into v_m from public.bank_movement where id = p_movement for update;
  if v_m.id is null then raise exception 'Ese movimiento no existe.' using errcode = 'P0002'; end if;
  -- Sin guarda: la pone quien la llama (bank_casar), como _bank_casar_nucleo.
  select account_id into v_cuenta from public.company where id = v_m.company_id;
  if p_por is null or p_por not in ('folvy', 'persona') then raise exception 'Quién casa: folvy o persona.' using errcode = '23514'; end if;
  if p_confianza is null or p_confianza not in ('seguro', 'probable', 'duda') or coalesce(trim(p_porque), '') = '' then
    raise exception 'Todo casado lleva su confianza y su porqué.' using errcode = '23514';
  end if;
  if v_n < 2 or v_n <> (select count(distinct x) from unnest(p_entries) x) then
    raise exception 'Para enlazar con varios asientos hacen falta dos o más, y ninguno repetido.' using errcode = '23514';
  end if;
  if exists (select 1 from public.bank_match where movement_id = p_movement and status = 'vivo') then
    raise exception 'Este movimiento ya está casado: cada movimiento se casa una sola vez.' using errcode = '23505';
  end if;
  if v_m.status = 'ignorado' then
    raise exception 'Este movimiento está apartado (%). Vuelve a abrirlo para conciliarlo.', coalesce(nullif(trim(v_m.ignored_reason), ''), 'sin motivo') using errcode = '23514';
  end if;
  if v_m.status = 'posible_repetido' then raise exception 'Primero di si es el mismo que el ya traído.' using errcode = '23514'; end if;
  v_572 := public._bank_cuenta_572(v_m.treasury_account_id);
  if v_572 is null then raise exception 'La cuenta del banco no tiene su cuenta contable (572): dila en Cuentas y extractos.' using errcode = '23514'; end if;

  -- Los asientos: bloqueados, para que dos movimientos no se lleven el mismo a la vez.
  perform 1 from public.journal_entry e where e.id = any(p_entries) order by e.id for update;
  select count(*) into v_vivos from public.journal_entry e where e.id = any(p_entries) and e.company_id = v_m.company_id and e.status = 'validado' and e.voided_at is null;
  if v_vivos <> v_n then raise exception 'Alguno de esos asientos no es de la empresa o no está en el diario.' using errcode = '23514'; end if;
  if exists (select 1 from public.bank_match where journal_entry_id = any(p_entries) and status = 'vivo') then
    raise exception 'Alguno de esos asientos ya está casado con otro movimiento.' using errcode = '23505';
  end if;
  select sum(b.importe), count(*) filter (where b.importe = 0 or sign(b.importe) <> sign(v_m.amount)) into v_suma, v_mal
    from (select x, coalesce((select sum(l.debit - l.credit) from public.journal_line l join public.company_account a on a.id = l.company_account_id
                               where l.entry_id = x and a.code = v_572), 0) importe from unnest(p_entries) x) b;
  if v_mal > 0 then raise exception 'Alguno de esos asientos no lleva la % en el lado de este movimiento.', v_572 using errcode = '23514'; end if;
  if v_suma <> v_m.amount then
    raise exception 'Los asientos suman % y el movimiento es de %.', public.conta_euros_exactos(abs(v_suma)), public.conta_euros_exactos(abs(v_m.amount)) using errcode = '23514';
  end if;

  v_quien := case when p_por = 'folvy' then 'Folvy' else public.conta_nombre_actor() end;
  for r in select e.id, row_number() over (order by e.entry_date, e.series, e.number, e.id) n,
                  (select sum(l.debit - l.credit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e.id and a.code = v_572) importe
             from public.journal_entry e where e.id = any(p_entries) order by 2 loop
    insert into public.bank_match (account_id, company_id, movement_id, parte, kind, journal_entry_id, entry_created, amount, confidence, reason, by_who, rule_id, created_by, created_by_name)
    values (v_cuenta, v_m.company_id, v_m.id, r.n, 'asiento', r.id, false, r.importe, p_confianza, p_porque, p_por, p_regla, auth.uid(), v_quien)
    returning id into v_match;
    if r.n = 1 then v_primero := v_match; end if;
    v_ids := v_ids || r.id;
  end loop;

  -- Como en _bank_casar_nucleo: quien casa con otra cosa lo que proponía una regla, la corrige.
  if p_por = 'persona' and nullif(v_m.proposal->>'reglaId', '') is not null and (p_regla is null or p_regla::text <> v_m.proposal->>'reglaId') then
    perform public._bank_regla_corregida((v_m.proposal->>'reglaId')::uuid, v_m.id);
  end if;
  update public.bank_movement set status = 'casado', confidence = p_confianza, reason = p_porque, updated_at = now() where id = v_m.id;
  perform public._bank_log(v_cuenta, v_m.company_id, v_m.id, v_primero, null, 'enlazado', p_por, p_porque,
    jsonb_build_object('tipo', 'asientos', 'asientos', to_jsonb(v_ids), 'creado', false, 'validado', false));
  if p_regla is not null then update public.bank_rule set last_used_at = now() where id = p_regla and company_id = v_m.company_id; end if;
  return jsonb_build_object('match', v_primero, 'asiento', v_ids[1], 'asientos', to_jsonb(v_ids), 'creado', false, 'validado', false, 'aviso', null);
end $function$;
revoke all on function public._bank_enlazar_varios(uuid, uuid[], text, text, text, uuid) from public, anon, authenticated;
comment on function public._bank_enlazar_varios(uuid, uuid[], text, text, text, uuid) is
  'Bancos · enlaza un movimiento con dos o más asientos validados que suman justo su importe. No crea ni cambia ningún asiento. Interna: la llama bank_casar.';

-- ── 4 · Los que van juntos ──────────────────────────────────────────────────
create or replace function public.bank_asientos_juntos(p_company uuid, p_desde date, p_hasta date)
returns table(entry_ids uuid[], treasury_account_id uuid, fecha date, importe numeric, concepto text, cuenta text)
language sql
stable
set search_path to 'public'
as $function$
  -- Los asientos validados y sin conciliar que tocan un banco y UNA sola cuenta más, juntos por día, banco, lado, esa cuenta (la del cliente o el proveedor)
  -- y el tercero: en una cuenta de clientes varios, los de dos personas no van juntos.
  with sueltos as (
    select je.id, t.id banco, je.entry_date, je.number, je.concept,
           sum(jl.debit - jl.credit) filter (where jl.company_account_id = l.company_account_id) importe,
           count(distinct jl.company_account_id) filter (where jl.company_account_id <> l.company_account_id) otras,
           min(ca.code) filter (where jl.company_account_id <> l.company_account_id) cuenta,
           array_agg(distinct jl.party_id) filter (where jl.company_account_id <> l.company_account_id) tercero
      from public.treasury_account t
      join public.company_account_link l on l.entity = 'bank_account' and l.entity_id = t.id::text and l.role = 'principal'
      join public.journal_entry je on je.company_id = t.company_id and je.status = 'validado' and je.voided_at is null and je.series <> 9
                                  and je.source_type not in ('bank', 'opening', 'closing', 'migrated', 'reversal') and je.entry_date between p_desde and p_hasta
      join public.journal_line jl on jl.entry_id = je.id
      join public.company_account ca on ca.id = jl.company_account_id
     where t.company_id = p_company
       and exists (select 1 from public.journal_line b where b.entry_id = je.id and b.company_account_id = l.company_account_id)
       and not exists (select 1 from public.bank_match b where b.journal_entry_id = je.id and b.status = 'vivo')
     group by je.id, t.id)
  select array_agg(s.id order by s.number, s.id), s.banco, s.entry_date, sum(s.importe), min(s.concept), s.cuenta
    from sueltos s where s.importe <> 0 and s.otras = 1
   group by s.banco, s.entry_date, sign(s.importe), s.cuenta, s.tercero having count(*) > 1
$function$;
comment on function public.bank_asientos_juntos(uuid, date, date) is
  'Bancos · los asientos validados y sin conciliar del mismo día, banco, lado y cuenta de enfrente, juntos y con su suma: lo que puede ser UN movimiento del banco.';

-- ── 5 · Lo que cambia ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bank_casar(p_movement uuid, p_destino jsonb, p_confianza text, p_porque text, p_razones jsonb, p_por text, p_regla uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_company uuid;
begin
  -- B01 · La guarda de siempre, y después el núcleo (una sola lógica).
  select company_id into v_company from public.bank_movement where id = p_movement;
  if not found then raise exception 'Ese movimiento no existe.' using errcode = 'P0002'; end if;
  perform public._bank_cuenta_de_empresa(v_company);
  -- Ya está apuntado, pero en varios asientos (un cobro que paga varias cuotas): se enlazan todos, no se crea ninguno.
  if p_destino->>'tipo' = 'asientos' then
    return public._bank_enlazar_varios(p_movement, array(select x::uuid from jsonb_array_elements_text(p_destino->'entry_ids') x), p_confianza, p_porque, p_por, p_regla);
  end if;
  return public._bank_casar_nucleo(p_movement, p_destino, p_confianza, p_porque, p_razones, p_por, p_regla);
end $function$;

CREATE OR REPLACE FUNCTION public.bank_deshacer(p_match uuid, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_b public.bank_match; v_e public.journal_entry; v_que text; v_otros uuid[]; i record; v_porque text; v_quitar boolean := false; v_varios int;
begin
  select * into v_b from public.bank_match where id = p_match for update;
  if v_b.id is null then raise exception 'Ese movimiento ya no está conciliado: vuelve a cargar.' using errcode = 'P0002'; end if;
  perform public._bank_cuenta_de_empresa(v_b.company_id);
  if v_b.status <> 'vivo' then raise exception 'Este movimiento ya está deshecho: vuelve a cargar.' using errcode = '23514'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Para deshacer hay que decir por qué.' using errcode = '23514'; end if;
  -- Un traspaso se deshace por los dos lados.
  select array_agg(id) into v_otros from public.bank_match where status = 'vivo' and kind = 'traspaso' and journal_entry_id = v_b.journal_entry_id and v_b.kind = 'traspaso';
  -- El que está enlazado con varios asientos, entero: todas sus partes.
  v_otros := coalesce(v_otros, array(select id from public.bank_match where status = 'vivo' and movement_id = v_b.movement_id order by parte for update));
  if cardinality(v_otros) > 1 and v_b.kind = 'asiento' then v_varios := cardinality(v_otros); end if;
  select * into v_e from public.journal_entry where id = v_b.journal_entry_id;
  if v_e.id is not null and (v_b.entry_created or v_b.kind = 'traspaso') and exists (select 1 from public.bank_match where id = any(v_otros) and entry_created) then
    if v_e.status in ('propuesto', 'borrador') then
      delete from public.journal_entry where id = v_e.id;  -- una propuesta no deja rastro en el libro; su rastro es este casado deshecho
      v_que := 'su asiento propuesto se quita';
    elsif v_e.status = 'validado' then
      -- R08 (Julio, 19/11): se QUITA del diario si se puede sin hueco ni nada fuera; si no, contraasiento, y se dice por qué.
      v_porque := public._bank_asiento_razon_contra(v_e.id);
      if v_porque is null then
        v_quitar := true;
      else
        -- 0200 (Julio, 08/12): el contraasiento, con la fecha del asiento que anula: el par deja el saldo del banco
        -- como si no hubiera pasado nada, en cualquier fecha. Con el mes cerrado, journal_entry_anular lo lleva al
        -- primer día abierto.
        perform public.journal_entry_anular(v_e.id, 'Deshecho en Bancos: ' || trim(p_motivo), v_e.entry_date, public.conta_nombre_actor());
        v_que := format('su asiento %s/%s se anula con un contraasiento: %s', v_e.series, v_e.number, v_porque);
      end if;
    end if;
  else
    v_que := case when v_varios is null then 'el asiento enlazado se queda como estaba' else format('los %s asientos enlazados se quedan como estaban', v_varios) end;
  end if;
  update public.bank_match set status = 'deshecho', undone_at = now(), undone_by = auth.uid(), undone_by_name = public.conta_nombre_actor(),
         undo_reason = trim(p_motivo) where id = any(v_otros);
  update public.bank_movement set status = 'pendiente', confidence = null, reason = null, proposal = null, updated_at = now()
   where id in (select movement_id from public.bank_match where id = any(v_otros));
  -- Lo que se puso fuera del banco por este casado, se quita.
  for i in select it.* from public.bank_match_item it where it.match_id = any(v_otros) loop
    if i.supplier_invoice_id is not null then
      if i.marked_by_bank and exists (select 1 from public.supplier_invoice where id = i.supplier_invoice_id and status = 'pagada') then
        perform public.unmark_supplier_invoice_paid(i.supplier_invoice_id);
      end if;
      update public.supplier_invoice set payment_entry_id = null where id = i.supplier_invoice_id and payment_entry_id = v_b.journal_entry_id;
    elsif i.channel_settlement_id is not null and i.marked_by_bank then
      perform public.channel_settlement_uncollect(i.channel_settlement_id);
    end if;
  end loop;
  -- R08 · Con el casado ya deshecho y lo de fuera quitado, el asiento validado sale del diario.
  if v_quitar then
    perform public._bank_asiento_quitar(v_e.id, 'Deshecho en Bancos: ' || trim(p_motivo));
    v_que := format('su asiento %s/%s se quita del diario', v_e.series, v_e.number);
  end if;
  perform public._bank_log(v_b.account_id, v_b.company_id, v_b.movement_id, v_b.id, null, 'deshecho', 'persona',
    'Deshecho: ' || trim(p_motivo) || ' (' || v_que || ')', jsonb_build_object('asiento', v_b.journal_entry_id));
  return jsonb_build_object('deshechos', to_jsonb(v_otros), 'asiento', v_que);
end $function$;

CREATE OR REPLACE FUNCTION public._bank_casado_soltar(p_match uuid, p_motivo text, p_quien text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare b public.bank_match; v_pagada text;
begin
  select * into b from public.bank_match where id = p_match for update;
  if b.id is null or b.status <> 'vivo' then raise exception 'No se suelta nada: ese casado no está vivo.' using errcode = '23514'; end if;
  if b.kind = 'traspaso' then raise exception 'No se suelta nada: un traspaso se deshace por los dos lados, en Bancos.' using errcode = '23514'; end if;
  if exists (select 1 from public.bank_match where movement_id = b.movement_id and status = 'vivo' and id <> b.id) then
    raise exception 'No se suelta nada: ese movimiento está enlazado con varios asientos. Deshazlo en Bancos.' using errcode = '23514';
  end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'No se suelta nada: falta el motivo.' using errcode = '22023'; end if;
  select si.invoice_number into v_pagada from public.bank_match_item it join public.supplier_invoice si on si.id = it.supplier_invoice_id
   where it.match_id = b.id and it.marked_by_bank and si.status = 'pagada' limit 1;
  if found then raise exception 'No se suelta nada: la factura % la deja pagada este casado. Deshazlo en Bancos.', coalesce(v_pagada, '') using errcode = '23514'; end if;
  update public.bank_match set status = 'deshecho', undone_at = now(), undone_by = auth.uid(), undone_by_name = coalesce(nullif(trim(p_quien), ''), 'Sumied'),
         undo_reason = trim(p_motivo), journal_entry_id = null
   where id = b.id;
  update public.supplier_invoice set payment_entry_id = null
   where payment_entry_id = b.journal_entry_id and id in (select supplier_invoice_id from public.bank_match_item where match_id = b.id);
  update public.bank_movement set status = 'pendiente', confidence = null, reason = null, proposal = null, updated_at = now() where id = b.movement_id;
  perform public._bank_log(b.account_id, b.company_id, b.movement_id, b.id, null, 'deshecho', 'persona',
    'Deshecho: ' || trim(p_motivo) || ' (su asiento se borra)', jsonb_build_object('asiento', b.journal_entry_id));
  return b.journal_entry_id;
end $function$;

CREATE OR REPLACE FUNCTION public.bank_historial(p_company uuid, p_desde date)
 RETURNS TABLE(concepto text, cuenta text, tercero_id uuid, origen text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  -- Lo casado en Bancos: el concepto del banco y la otra cuenta del asiento.
  select coalesce(nullif(m.clean_concept, ''), m.bank_concept), ca.code, jl.party_id, 'banco'
    from public.bank_match b
    join public.bank_movement m on m.id = b.movement_id
    join public.journal_line jl on jl.entry_id = b.journal_entry_id
    join public.company_account ca on ca.id = jl.company_account_id
   where b.company_id = p_company and b.status = 'vivo' and b.kind <> 'traspaso' and ca.code not like '57%'
     and b.parte = 1  -- enlazado con varios asientos, es UNA vez y no una por asiento
  union all
  -- Lo traído de Diez: el concepto del asiento de banco y su contrapartida.
  select je.concept, jl.external_counterpart, null::uuid, 'diez'
    from public.journal_line jl
    join public.journal_entry je on je.id = jl.entry_id
    join public.company_account ca on ca.id = jl.company_account_id
   where jl.company_id = p_company and ca.code like '572%' and je.source_type = 'migrated' and je.series <> 9
     and je.entry_date >= p_desde and jl.external_counterpart is not null and jl.external_counterpart not like '57%'
$function$;

CREATE OR REPLACE FUNCTION public.conta_cierre_bloque_justificantes(p_company uuid, p_mes date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_acc uuid := public._s01p_cuenta_de(p_company); v_ini date := date_trunc('month', p_mes)::date;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_n int; v_ok int; v_sin int; v_sin_imp numeric; v_ej jsonb; v_pdf int; v_pdf_ej jsonb; v_recarga numeric; v_facturado numeric; v_estado text;
  v_tipos jsonb; v_tipos_txt text;
begin
  with m as (
    select b.id, b.op_date, b.amount, k.kind, k.journal_entry_id
      from public.bank_movement b
      join public.bank_match k on k.movement_id = b.id and k.undone_at is null and k.account_id = v_acc
     where b.company_id = p_company and b.account_id = v_acc and b.status = 'casado' and b.op_date between v_ini and v_fin),
  c as (
    select m.*,
           (m.kind in ('liquidacion', 'factura_recibida', 'traspaso', 'remesa', 'factura_emitida', 'modelo', 'nomina', 'contrato')
            or exists (select 1 from public.journal_entry_document d where d.entry_id = m.journal_entry_id)
            or exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                        where l.entry_id = m.journal_entry_id and a.code !~ '^572' and (a.code ~ '^626' or a.code ~ '^407'))
            -- S01p·6: un cobro de plataforma se justifica solo casado con su liquidación, uno a uno (kind
            -- 'liquidacion', arriba), nunca por importe. Lo de la 520/170, con su contrato (el cuadro es el documento).
            -- El pago de la nómina (465), con la nómina del mes anterior que tenga su PDF (abajo, nomina_pdf).
            or exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                         join public.recurring_contract c on c.company_id = p_company and c.account_id = v_acc and c.is_active
                                                         and a.code in (c.capital_account, c.short_capital_account, c.long_capital_account)
                        where l.entry_id = m.journal_entry_id)
            or (n.id is not null and n.con_pdf)) ok,
           n.id is not null and not n.con_pdf nomina_sin_pdf,
           (select string_agg(distinct left(a.code, 3), '+') from public.journal_line l join public.company_account a on a.id = l.company_account_id
             where l.entry_id = m.journal_entry_id and a.code !~ '^572') contra
      from m
      -- La nómina del mes anterior al pago: el asiento validado con 640 y 465 al haber; con su PDF o sin él.
      left join lateral (
        select e.id, exists (select 1 from public.journal_entry_document d where d.entry_id = e.id) con_pdf
          from public.journal_entry e
         where exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                        where l.entry_id = m.journal_entry_id and a.code ~ '^465')
           and e.company_id = p_company and e.account_id = v_acc and e.status = 'validado'
           and e.entry_date between (date_trunc('month', m.op_date) - interval '1 month')::date and (date_trunc('month', m.op_date) - interval '1 day')::date
           and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e.id and a.code ~ '^640')
           and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e.id and a.code ~ '^465' and l.credit > 0)
         order by exists (select 1 from public.journal_entry_document d where d.entry_id = e.id) desc, e.entry_date desc limit 1) n on true)
  , t as (select c.*, case when c.nomina_sin_pdf then format('falta el PDF de la nómina de %s', to_char(c.op_date - interval '1 month', 'MM/YYYY'))
                           when c.contra ~ '430' then 'cobros de clientes o plataformas sin casar con su liquidación'
                           when c.contra ~ '5201' then 'falta el contrato de la póliza'
                           when c.contra ~ '(520|170|171|521)' then 'falta el contrato del préstamo'
                           when c.contra ~ '(400|410)' then 'pagos a proveedores sin su factura'
                           when c.contra ~ '465' then 'pagos de nómina sin su nómina'
                           when c.contra ~ '(475|476)' then 'pagos a Hacienda o a la Seguridad Social sin su modelo'
                           when c.contra ~ '^6' then 'gastos sin su factura'
                           else 'otros' end tipo from c),
  -- Uno enlazado con varios asientos es UN movimiento: tiene su documento si lo tienen todas sus partes.
  u as (select id, op_date, amount, bool_and(ok) ok, min(contra) filter (where not ok) contra, min(tipo) filter (where not ok) tipo from t group by id, op_date, amount)
  select count(*), count(*) filter (where ok), count(*) filter (where not ok), coalesce(sum(abs(amount)) filter (where not ok), 0),
         (select jsonb_agg(x) from (select jsonb_build_object('dia', c2.op_date, 'importe', c2.amount, 'contra', c2.contra, 'que', c2.tipo) x
                from u c2 where not c2.ok order by abs(c2.amount) desc limit 5) z),
         (select jsonb_object_agg(tipo, n) from (select tipo, count(*) n from u where not ok group by 1) z),
         (select string_agg(format('%s %s', n, tipo), ' · ' order by n desc, tipo) from (select tipo, count(*) n from u where not ok group by 1) z)
    into v_n, v_ok, v_sin, v_sin_imp, v_ej, v_tipos, v_tipos_txt from u;

  -- Catcher: lo recargado (debe de la 407) frente a lo facturado (haber de la 407) en el mes; la diferencia, saldo a favor.
  select coalesce(sum(l.debit), 0), coalesce(sum(l.credit), 0) into v_recarga, v_facturado
    from public.journal_line l join public.journal_entry e on e.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where e.company_id = p_company and e.account_id = v_acc and e.status = 'validado' and e.entry_date between v_ini and v_fin and a.code ~ '^407';

  select count(*), (select jsonb_agg(x) from (select jsonb_build_object('factura', f.code, 'fecha', f.invoice_date, 'total', f.grand_total) x
                     from public.supplier_invoice f join public.journal_entry e on e.id = f.journal_entry_id
                    where f.account_id = v_acc and e.company_id = p_company and e.entry_date between v_ini and v_fin and e.status <> 'anulado'
                      and f.raw_document_url is null and f.no_document_at is null order by f.grand_total desc nulls last limit 5) z)
    into v_pdf, v_pdf_ej from public.supplier_invoice f join public.journal_entry e on e.id = f.journal_entry_id
   where f.account_id = v_acc and e.company_id = p_company and e.entry_date between v_ini and v_fin and e.status <> 'anulado'
     and f.raw_document_url is null and f.no_document_at is null;

  if coalesce(v_n, 0) = 0 and coalesce(v_pdf, 0) = 0 then
    return public._s01p_bloque('justificantes', 'Justificantes', 'no_aplica', 'No hay movimientos del banco casados en el mes.');
  end if;
  v_estado := case when v_sin > 0 or v_pdf > 0 then 'rojo' else 'verde' end;
  return public._s01p_bloque('justificantes', 'Justificantes', v_estado,
    case when v_estado = 'verde' then format('Los %s movimientos casados tienen su justificante.', v_n)
         else concat_ws(' · ',
           case when v_sin > 0 then format('%s movimientos sin su documento (%s): %s', v_sin, public._s01p_euros(v_sin_imp), v_tipos_txt) end,
           case when v_pdf > 0 then format('%s facturas recibidas sin PDF', v_pdf) end) end,
    jsonb_build_object('casados', v_n, 'justificados', v_ok, 'sin_documento', v_sin, 'sin_documento_importe', v_sin_imp, 'sin_documento_por_tipo', coalesce(v_tipos, '{}'::jsonb),
                       'recibidas_sin_pdf', v_pdf, 'catcher_recargado', v_recarga, 'catcher_facturado', v_facturado,
                       'catcher_saldo_a_favor', v_recarga - v_facturado),
    coalesce(v_ej, '[]'::jsonb) || coalesce(v_pdf_ej, '[]'::jsonb), 'bancos');
end $function$;
