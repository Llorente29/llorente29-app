-- supabase/migrations/20261214T0800_age1_soltar_casados_autonoma.sql
--
-- AGE1 (14/12) · Los 5 casados que el agente de conciliación del plan general hizo en la empresa de la autónoma
-- (dc43e21d-…, cuenta f4e8032d-…) el 01/12, antes de que pasara a «Directa simplificada» (AUT1, 13/12). Decisión de Julio
-- (13/12, 14:17): el agente, apagado en estimación (va en el código del mismo PR); esta tanda suelta lo que ya hizo.
--
-- Los 5, medidos el 14/12 SOLO LEYENDO (todos «seguro», por «folvy», kind «asiento», entry_created, sin reglas, sin
-- líneas de factura ni cobros enlazados, sin declaración): cinco ingresos de GoCardless en la CaixaBank, cada uno casado
-- con el asiento que creó conta_abono_gocardless_casar (572 00001 al debe contra 572 00002 «Plataforma GoCardless»), serie
-- 3, números 1 a 5, validados, y su payout (conta_gc_payout.match_id) apuntando al casado:
--     06/11      40,38 €  casado abcfbedc…  asiento 6380bb92… (3/1)  payout PO01M6R89XRWDNRQJ73785MJPKES
--     17/11  4.645,96 €  casado b7a5b79f…  asiento 72288f0d… (3/2)  payout PO01M7MKFYQZ1TYDTRV2AZ5T16C7
--     18/11    166,88 €  casado f961b15a…  asiento 41151352… (3/3)  payout PO01M7Q5FN6JXVD68ERGCGV72458
--     19/11    157,89 €  casado e3b417f5…  asiento 30908613… (3/4)  payout PO01M7SR9MFTHMEAE8QPBQQN2XZ7
--     20/11    355,91 €  casado c53b6104…  asiento 20e28206… (3/5)  payout PO01M7WAGQEJZKW6M9PGA5XPYX6B
-- Los 5 asientos SON de la contabilidad oculta del plan general: 5 de los 64 que el AUT1 dejó guardados y sin verse (los
-- otros 59 son de las facturas emitidas de noviembre).
--
-- Lo que hace: SUELTA los 5 casados (_bank_casado_soltar, la de la 1310: el casado queda «deshecho» con su motivo y quién,
-- el movimiento vuelve a «pendiente» sin propuesta, y queda en «Lo que ha hecho Folvy»), y quita el casado del payout
-- (conta_gc_payout.match_id a nulo). NO toca los 5 asientos: se quedan como los otros 59, guardados y sin verse, y lo que
-- se haga con los 64 lo decide Julio (AUT1). Por qué no se borran ni se anulan:
--   · borrarlos (_conta_asientos_borrar) no se puede: renumera y vuelve a encadenar lo de detrás, y los 59 de detrás están
--     en el borrador del 303 del 4T; la función para sin tocar nada;
--   · deshacerlos en Bancos (bank_deshacer) los ANULARÍA con 5 contraasientos nuevos dentro de la contabilidad oculta, y una
--     anulación no tiene vuelta atrás exacta.
--   Si la empresa vuelve a plan general, el agente encontrará esos asientos libres (bank_asientos_sin_movimiento) y volverá
--   a casar cada ingreso con el suyo, sin crear otro.
--
-- Lo que hay que saber de «Revisar el banco»: BAN1 no mira el estado del movimiento (solo «posible_repetido»): no cambia
-- nada. BAN2 (#1165, sin fusionar) lee conta_gc_payout.match_id SOLO para saber qué movimiento es qué remesa cuando el
-- agente ya la casó; sin él, la casa con su propio criterio (el mismo de Bancos: neto exacto, ± 4 días, el banco nombra a
-- GoCardless y no hay otra igual). Medido el 14/12: los 5 cumplen ese criterio uno a uno (mismo importe exacto que su
-- payout, la llegada el mismo día, «GOCARDLESS» en el concepto, y ni otro payout ni otro movimiento del mismo importe en
-- ± 4 días), así que BAN2 los empareja igual.
--
-- ES «DESTRUIR O MOVER» (update sobre filas que existen): pide «autorizo» con el nombre entero de este fichero.
-- Va DESPUÉS del código del PR (que apaga el agente en estimación): si no, la pasada de la noche los volvería a casar.
-- Cada cosa se ancla y se comprueba antes de tocarla: si algo no está como se midió, PARA sin tocar nada. Si ya está hecho,
-- no hace nada. Si la empresa ya no está en estimación, no hace nada (con plan general los casados son buenos). Sin la
-- empresa (staging, la base local), no hace nada. Nada en el camino del pedido.
-- Respaldo: public.conta_age1_antes (los 5 casados, sus movimientos y sus payouts tal como estaban), que se queda hasta que
-- Julio confirme; después se quita en otra tanda.
-- Vuelta atrás: supabase/vuelta-atras/20261214T0800_age1_soltar_casados_autonoma.down.sql

do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_emp constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_casados constant uuid[] := array['abcfbedc-ae80-467b-b945-b1e60fc8eeba', 'b7a5b79f-d38c-4c4b-a238-957172cf964d', 'f961b15a-c7f2-49c8-a1ac-fc4df76dd5d6',
                                      'e3b417f5-365a-4286-b3e2-73d0f934124b', 'c53b6104-e6e9-4966-9859-6b2a15e02a88']::uuid[];
  v_asientos constant uuid[] := array['6380bb92-55a6-446d-9d4d-d6af208c1329', '72288f0d-632f-493f-90d6-3202e96096c2', '41151352-c6fd-4683-a9b7-1b63dfa5c9cd',
                                       '30908613-cd0a-4330-9cd7-963dba0efa89', '20e28206-b33d-4352-9d7a-b25a5cd80c61']::uuid[];
  v_importes constant numeric[] := array[40.38, 4645.96, 166.88, 157.89, 355.91];
  v_payouts constant text[] := array['PO01M6R89XRWDNRQJ73785MJPKES', 'PO01M7MKFYQZ1TYDTRV2AZ5T16C7', 'PO01M7Q5FN6JXVD68ERGCGV72458',
                                     'PO01M7SR9MFTHMEAE8QPBQQN2XZ7', 'PO01M7WAGQEJZKW6M9PGA5XPYX6B'];
  v_motivo constant text := 'AGE1 · La empresa lleva estimación directa: el agente de conciliación del plan general no debía casar (Julio, 13/12). El asiento se queda guardado, sin verse, con los otros de antes del régimen.';
  v_quien constant text := 'Sumied · AGE1, con el visto bueno de Julio';
  b public.bank_match; m public.bank_movement; e public.journal_entry; p public.conta_gc_payout; i int; v_n int; v_soltado uuid;
begin
  if not exists (select 1 from public.company where id = v_emp and account_id = v_acc) then
    raise notice 'AGE1 · 0800: esta base no tiene la empresa de la autónoma: no hay nada que soltar.';
    return;
  end if;
  if (select to_jsonb(t) ->> 'tax_regime' from public.company_tax_profile t where t.company_id = v_emp and t.account_id = v_acc)
     is distinct from 'directa_simplificada' then
    raise notice 'AGE1 · 0800: la empresa ya no lleva directa simplificada: con plan general los casados son buenos y no se tocan.';
    return;
  end if;
  -- Ya hecho: los 5 deshechos con este motivo.
  if (select count(*) from public.bank_match where id = any(v_casados) and account_id = v_acc and status = 'deshecho' and undo_reason = v_motivo) = 5 then
    raise notice 'AGE1 · 0800: ya estaba hecho: no se toca nada.';
    return;
  end if;
  if to_regclass('public.conta_age1_antes') is not null then
    raise exception 'AGE1 · 0800: ya existe public.conta_age1_antes (de una pasada anterior): no se suelta nada encima de un respaldo.';
  end if;

  -- ── Las anclas (como se midieron el 14/12) ──────────────────────────────────────────────────────────────────────────
  for i in 1 .. 5 loop
    select * into b from public.bank_match where id = v_casados[i];
    if b.id is null or b.account_id <> v_acc or b.company_id <> v_emp or b.status <> 'vivo' or b.kind <> 'asiento' or b.by_who <> 'folvy'
       or b.journal_entry_id is distinct from v_asientos[i] or not b.entry_created or b.rule_id is not null or b.amount <> v_importes[i] then
      raise exception 'AGE1 · 0800: el casado % no es el medido (vivo, «asiento» de Folvy, con su asiento y % €).', v_casados[i], v_importes[i];
    end if;
    if exists (select 1 from public.bank_match_item where match_id = b.id)
       or exists (select 1 from public.customer_invoice_payment where bank_match_id = b.id)
       or exists (select 1 from public.supplier_invoice_payment where bank_match_id = b.id)
       or exists (select 1 from public.tax_return where bank_match_id = b.id) then
      raise exception 'AGE1 · 0800: el casado % ya tiene algo enlazado (factura, cobro, pago o declaración): no era así al medir.', b.id;
    end if;
    select * into m from public.bank_movement where id = b.movement_id;
    if m.account_id <> v_acc or m.company_id <> v_emp or m.status <> 'casado' or m.amount <> v_importes[i] then
      raise exception 'AGE1 · 0800: el movimiento del casado % no es el medido (casado, % €).', b.id, v_importes[i];
    end if;
    select * into e from public.journal_entry where id = v_asientos[i];
    if e.id is null or e.account_id <> v_acc or e.company_id <> v_emp or e.source_type <> 'bank' or e.status <> 'validado' then
      raise exception 'AGE1 · 0800: el asiento % no es el medido (de Bancos, validado).', v_asientos[i];
    end if;
    select * into p from public.conta_gc_payout where company_id = v_emp and gc_id = v_payouts[i];
    if p.gc_id is null or p.match_id is distinct from b.id or round(p.importe, 2) <> v_importes[i] then
      raise exception 'AGE1 · 0800: el payout % no es el medido (apuntando al casado %, % €).', v_payouts[i], b.id, v_importes[i];
    end if;
  end loop;
  -- Ningún otro casado vivo en la empresa: los 5 son todos.
  select count(*) into v_n from public.bank_match where company_id = v_emp and account_id = v_acc and status = 'vivo' and not (id = any(v_casados));
  if v_n <> 0 then raise exception 'AGE1 · 0800: la empresa tiene % casados vivos más de los 5 medidos: no se toca nada.', v_n; end if;

  -- ── El respaldo, para la vuelta atrás exacta ────────────────────────────────────────────────────────────────────────
  create table public.conta_age1_antes as
    select bm.id match_id, to_jsonb(bm) casado, mv.id movement_id, mv.status mov_status, mv.confidence mov_confidence, mv.reason mov_reason,
           mv.proposal mov_proposal, gp.gc_id payout_gc_id
      from public.bank_match bm
      join public.bank_movement mv on mv.id = bm.movement_id
      join public.conta_gc_payout gp on gp.company_id = bm.company_id and gp.match_id = bm.id
     where bm.id = any(v_casados);
  alter table public.conta_age1_antes enable row level security;
  revoke all on table public.conta_age1_antes from public, anon, authenticated;
  comment on table public.conta_age1_antes is
    'AGE1 (14/12) · Respaldo de los 5 casados soltados en la empresa de la autónoma (20261214T0800): casado, movimiento y payout como estaban. Se quita cuando Julio lo confirme.';
  if (select count(*) from public.conta_age1_antes) <> 5 then raise exception 'AGE1 · 0800: el respaldo no tiene los 5 casados.'; end if;

  -- ── Soltar los 5 y quitar el casado de su payout ────────────────────────────────────────────────────────────────────
  for i in 1 .. 5 loop
    v_soltado := public._bank_casado_soltar(v_casados[i], v_motivo, v_quien);
    if v_soltado is distinct from v_asientos[i] then raise exception 'AGE1 · 0800: el casado % no llevaba el asiento medido.', v_casados[i]; end if;
    update public.conta_gc_payout set match_id = null where company_id = v_emp and gc_id = v_payouts[i] and match_id = v_casados[i];
  end loop;

  -- ── Cómo queda ──────────────────────────────────────────────────────────────────────────────────────────────────────
  select count(*) into v_n from public.bank_match where id = any(v_casados) and status = 'deshecho';
  if v_n <> 5 then raise exception 'AGE1 · 0800: quedan % de 5 casados deshechos.', v_n; end if;
  select count(*) into v_n from public.bank_movement where id in (select movement_id from public.conta_age1_antes) and status = 'pendiente';
  if v_n <> 5 then raise exception 'AGE1 · 0800: quedan % de 5 movimientos en «pendiente».', v_n; end if;
  select count(*) into v_n from public.conta_gc_payout where company_id = v_emp and gc_id = any(v_payouts) and match_id is null;
  if v_n <> 5 then raise exception 'AGE1 · 0800: quedan % de 5 payouts sin casado.', v_n; end if;
  select count(*) into v_n from public.journal_entry where id = any(v_asientos) and status = 'validado';
  if v_n <> 5 then raise exception 'AGE1 · 0800: los 5 asientos tenían que quedarse como estaban (validados): hay %.', v_n; end if;
  select count(*) into v_n from public.journal_entry where company_id = v_emp and account_id = v_acc;
  if v_n <> 64 then raise exception 'AGE1 · 0800: la empresa tenía 64 asientos y tiene %: no se toca ninguno.', v_n; end if;
  raise notice 'AGE1 · 0800: soltados los 5 casados de la autónoma (5 movimientos a «pendiente», 5 payouts sin casado); sus 5 asientos, guardados como estaban.';
end $$;
