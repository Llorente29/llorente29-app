-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261216_foodint_contraasientos_misma_fecha_prueba.sql
-- (journal_entry: solo se apaga y se enciende su candado de «inalterable» durante esta transacción, como
-- conta_asiento_modificar y la A13. Hasta el final de la transacción, las demás cuentas leen pero esperan para escribir
-- asientos: es corta.)
--
-- supabase/migrations/20261216T0300_foodint_contraasientos_misma_fecha.sql
--
-- DATOS de Foodint (Julio, 08/12 11:40: «sí, cambia las fechas»). Los DOS contraasientos que «Deshacer» de Bancos hizo
-- antes de la 0200 (bank_deshacer con la fecha del asiento que anula), con la fecha de hoy, pasan a la fecha del asiento
-- del banco que anulan. Solo la empresa 658728c0-… (Foodint); nada más de la cuenta se toca.
--
--   anulado (serie 4)          contraasiento (serie 4)         la fecha del contraasiento
--   nº 3381 del 05/11/2026     nº 3459 (6af96b04-…)            13/11 → 05/11   (572 al debe 21,16; 628 al haber)
--   nº 3704 del 16/11/2026     nº 3706 (c8b7e68e-…)            19/11 → 16/11   (572 al debe 31,50; 410 al haber)
--
-- Por qué: lo anulado sigue en el libro (journal_ledger: validado|anulado). Entre la fecha del anulado y la del
-- contraasiento, la 57200001 contaba el movimiento dos veces (en el libro y otra vez sin casar en Bancos): del 05/11 al
-- 12/11 le faltaban 21,16 y del 16/11 al 18/11, 31,50. Con la misma fecha, cada par suma cero en cualquier día. A 30/11
-- (y desde el 19/11) el saldo no cambia: se comprueba aquí y lo cuenta foodint-contraasientos-misma-fecha.sql.
--
-- Lo que depende de la fecha, medido en producción el 08/12 (solo lectura):
--   · la NUMERACIÓN no: el número es el siguiente de su serie en el ejercicio (_journal_entry_validar: max + 1, sin mirar
--     la fecha). 3459 y 3706 se quedan; en la serie 4 ya hay 182 números por encima del 3459 con fecha anterior al 05/11
--     (Bancos numera al conciliar, no por fecha), así que un número mayor con fecha anterior ya es lo normal en la serie;
--   · la CADENA DE HUELLAS sí: journal_entry_canonico lleva entry_date. Se rehace desde el primero de los dos
--     (chain_seq 15661) hasta el último de la empresa con journal_huella, como conta_asiento_modificar y la A13: los
--     eslabones y su orden no cambian, solo la huella. 540 asientos hoy. Lo enviado a Diez no guarda esta huella
--     (external_send.payload_hash es otra cosa);
--   · IVA, vencimientos y envíos no: los dos no llevan IVA (ni libro ni apunte con tipo), ni pago, ni factura, ni envío a
--     Diez o ERP10: lo único que los nombra es el voided_by_entry_id de su anulado y sus 4 apuntes (se comprueba con
--     todas las claves ajenas a journal_entry);
--   · el MES: noviembre está abierto (solo octubre cerrado a mano), sin IVA presentado; los dos se mueven dentro de
--     noviembre, así que «Cambios en meses cerrados» (conta_mes_cambio) no apunta nada.
--
-- PARA, sin tocar nada, si: no son exactamente esos dos (los únicos contraasientos de un asiento del banco de la empresa
-- con otra fecha que su anulado), con esos números, fechas, cuentas e importes; algo más los nombra; noviembre está cerrado
-- o con el IVA presentado; la cadena ya estaba rota; o, al final, algo no es lo esperado (fechas, números, cadena, lo demás
-- de la cuenta, o los saldos de cada cuenta de la empresa del 01/11 al 31/12 distintos de lo esperado). Si ya están
-- corregidos, no hace nada (se puede volver a pasar).
--
-- destruye: update sobre journal_entry (la fecha de 2 asientos y la huella de los de detrás en la cadena). Por eso pide
-- autorizo. Con su respaldo (conta_respaldo_contraasientos_fecha) para la vuelta atrás. Nada en el camino del pedido.
-- Prueba: supabase/staging/sql/20261216_foodint_contraasientos_misma_fecha_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261216T0300_foodint_contraasientos_misma_fecha.down.sql

set local lock_timeout = '5s';

create table if not exists public.conta_respaldo_contraasientos_fecha (
  entry_id    uuid primary key,
  antes       jsonb not null,
  de_la_tanda boolean not null,
  lote        uuid not null,
  at          timestamptz not null default now()
);
comment on table public.conta_respaldo_contraasientos_fecha is
  'Foodint · Cómo estaban, antes de la 0300 (20261216), los dos contraasientos del banco con la fecha de hoy y los asientos de detrás en la cadena (fecha y huellas): para la vuelta atrás.';
alter table public.conta_respaldo_contraasientos_fecha enable row level security;
revoke all on public.conta_respaldo_contraasientos_fecha from public, anon, authenticated;

alter table public.journal_entry disable trigger trg_journal_entry_inalterable;

do $$
declare
  v_e     constant uuid := '658728c0-fcd7-46ef-a860-d4e5e6eb21d9';
  -- contraasiento, su anulado, fecha de hoy del contraasiento, fecha del anulado, número, cuenta de enfrente, importe
  v_c1 constant uuid := '6af96b04-9bb5-4f95-921c-c13634e04e8a';  v_a1 constant uuid := 'cc17247c-0512-4e62-8a24-53e70ab1dcaf';
  v_c2 constant uuid := 'c8b7e68e-a7ca-4656-83df-56e456bbf5e5';  v_a2 constant uuid := 'd0aa768e-e975-4332-afb3-6017cf37862c';
  v_lote constant uuid := gen_random_uuid();
  v_cuenta uuid; v_seq bigint; v_prev text; v_n int; v_hechos int; v_otras text; v_mal text; r record;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'Foodint · 0300: la empresa no está en esta base (staging): no hace nada.'; return;
  end if;
  select account_id into v_cuenta from public.company where id = v_e;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));

  -- Ya corregidos: no hace nada. Uno sí y otro no: para.
  select count(*) into v_n from public.journal_entry c join public.journal_entry a on a.id = c.reverses_entry_id
   where c.id in (v_c1, v_c2) and c.entry_date = a.entry_date;
  if v_n = 2 then
    raise notice 'Foodint · 0300: los dos contraasientos ya llevan la fecha del asiento que anulan: no hace nada.'; return;
  elsif v_n = 1 then
    raise exception 'Foodint · 0300: uno de los dos contraasientos ya lleva la fecha de su anulado y el otro no: no es lo medido. No se toca nada.';
  end if;
  if exists (select 1 from public.conta_respaldo_contraasientos_fecha) then
    raise exception 'Foodint · 0300: el respaldo ya tiene filas y los contraasientos no están corregidos. No se toca nada.';
  end if;

  -- Exactamente esos dos: los únicos contraasientos de un asiento del banco de la empresa con otra fecha que su anulado.
  create temp table _cf (c uuid primary key, a uuid not null, de date not null, a_fecha date not null, numero int not null, num_a int not null,
                         seq bigint not null, enfrente text not null, importe numeric not null) on commit drop;
  insert into _cf values
    (v_c1, v_a1, '2026-11-13', '2026-11-05', 3459, 3381, 15661, '62800000', 21.16),
    (v_c2, v_a2, '2026-11-19', '2026-11-16', 3706, 3704, 16187, '41000026', 31.50);
  select string_agg(c.id::text, ', ' order by c.id) into v_mal
    from public.journal_entry c join public.journal_entry a on a.id = c.reverses_entry_id
   where c.company_id = v_e and a.source_type = 'bank' and c.entry_date <> a.entry_date and c.id not in (v_c1, v_c2);
  if v_mal is not null then
    raise exception 'Foodint · 0300: hay otros contraasientos del banco con otra fecha que su anulado (%): no es lo medido. No se toca nada.', v_mal;
  end if;
  select count(*) into v_n
    from _cf x join public.journal_entry c on c.id = x.c join public.journal_entry a on a.id = x.a
   where c.company_id = v_e and a.company_id = v_e and c.account_id = v_cuenta
     and c.status = 'validado' and c.source_type = 'reversal' and c.reverses_entry_id = a.id and c.source_id = a.id
     and c.entry_date = x.de and c.series = 4 and c.number = x.numero and c.chain_seq = x.seq and c.fiscal_year_id = a.fiscal_year_id
     and a.status = 'anulado' and a.source_type = 'bank' and a.voided_by_entry_id = c.id and a.entry_date = x.a_fecha
     and a.series = 4 and a.number = x.num_a
     -- dos apuntes: la 57200001 al debe y la de enfrente al haber, por el importe; sin IVA
     and (select count(*) from public.journal_line l where l.entry_id = c.id) = 2
     and exists (select 1 from public.journal_line l join public.company_account k on k.id = l.company_account_id
                  where l.entry_id = c.id and k.code = '57200001' and l.debit = x.importe and l.credit = 0)
     and exists (select 1 from public.journal_line l join public.company_account k on k.id = l.company_account_id
                  where l.entry_id = c.id and k.code = x.enfrente and l.credit = x.importe and l.debit = 0)
     and not exists (select 1 from public.journal_line l where l.entry_id = c.id and (l.tax_rate_id is not null or l.vat_book is not null or l.withholding_rate_id is not null));
  if v_n <> 2 then
    raise exception 'Foodint · 0300: % de 2 contraasientos son los medidos (número, fecha, anulado, cadena, cuentas e importes). No se toca nada.', v_n;
  end if;

  -- Nada más los nombra: de todas las claves ajenas a journal_entry, solo sus apuntes y el voided_by_entry_id de su anulado.
  for r in select k.conrelid::regclass t, att.attname col
             from pg_constraint k join pg_attribute att on att.attrelid = k.conrelid and att.attnum = k.conkey[1]
            where k.confrelid = 'public.journal_entry'::regclass and k.contype = 'f' loop
    execute format('select count(*) from %s where %I = any ($1)', r.t, r.col) into v_n using array[v_c1, v_c2];
    if v_n > 0 and not ((r.t::text = 'journal_line' and r.col = 'entry_id' and v_n = 4)
                        or (r.t::text = 'journal_entry' and r.col = 'voided_by_entry_id' and v_n = 2)) then
      raise exception 'Foodint · 0300: %.% nombra % vez/veces a los contraasientos: algo depende de ellos. No se toca nada.', r.t, r.col, v_n;
    end if;
  end loop;

  -- El mes: abierto, sin IVA presentado, después del corte.
  if public.conta_mes_cerrado(v_e, '2026-11-05') or public.conta_mes_cerrado(v_e, '2026-11-16')
     or public.conta_mes_cerrado(v_e, '2026-11-13') or public.conta_mes_cerrado(v_e, '2026-11-19')
     or exists (select 1 from public.fiscal_period_lock where company_id = v_e and month = '2026-11-01' and reopened_at is null)
     or public.conta_iva_presentado(v_e, '2026-11-05') is not null or public.conta_iva_presentado(v_e, '2026-11-16') is not null then
    raise exception 'Foodint · 0300: noviembre está cerrado o con el IVA presentado. No se toca nada.';
  end if;
  if public._conta_corte(v_e) > date '2026-11-05' then
    raise exception 'Foodint · 0300: el corte de la empresa es posterior al 05/11. No se toca nada.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'Foodint · 0300: la cadena de huellas de los asientos de la empresa ya estaba rota. No se toca nada.';
  end if;

  -- Lo de antes: lo demás de la cuenta y los saldos de cada cuenta de la empresa, día a día del 01/11 al 31/12.
  v_seq := 15661;
  select md5(coalesce(string_agg(e.id || '|' || e.entry_date || '|' || coalesce(e.hash, '') || '|' || coalesce(e.prev_hash, '') || '|' || e.status
                                 || '|' || coalesce(e.number::text, ''), ';' order by e.id), ''))
    into v_otras from public.journal_entry e where e.account_id = v_cuenta and not (e.company_id = v_e and e.chain_seq >= v_seq);
  create temp table _cf_saldo on commit drop as
  select k.code, d::date dia,
         coalesce(sum(l.debit - l.credit) filter (where e.entry_date <= d::date), 0) antes,
         coalesce(sum(case when e.id = v_c1 or e.id = v_c2 then 0 else l.debit - l.credit end)
                    filter (where e.entry_date <= d::date), 0)
         + coalesce((select sum(l2.debit - l2.credit) from public.journal_line l2 join _cf x on x.c = l2.entry_id
                      where l2.company_account_id = k.id and x.a_fecha <= d::date), 0) esperado
    from public.company_account k
    cross join generate_series(date '2026-11-01', date '2026-12-31', interval '1 day') d
    left join public.journal_line l on l.company_account_id = k.id
    left join public.journal_entry e on e.id = l.entry_id and e.status in ('validado', 'anulado') and e.source_type <> 'closing'
   where k.company_id = v_e
     and exists (select 1 from public.journal_line l3 join _cf x on x.c = l3.entry_id where l3.company_account_id = k.id)
   group by k.id, k.code, d;
  -- Solo cambian los días del anulado hasta la víspera del contraasiento; a 30/11, nada.
  if exists (select 1 from _cf_saldo where antes <> esperado and not (dia between date '2026-11-05' and date '2026-11-12' or dia between date '2026-11-16' and date '2026-11-18'))
     or exists (select 1 from _cf_saldo where dia = date '2026-11-30' and antes <> esperado)
     or (select count(*) from _cf_saldo where code = '57200001' and dia between date '2026-11-05' and date '2026-11-12' and esperado - antes = 21.16) <> 8
     or (select count(*) from _cf_saldo where code = '57200001' and dia between date '2026-11-16' and date '2026-11-18' and esperado - antes = 31.50) <> 3 then
    raise exception 'Foodint · 0300: los saldos esperados no son los medidos (solo del 05/11 al 12/11 y del 16/11 al 18/11). No se toca nada.';
  end if;

  -- El respaldo: los dos y todos los de detrás en la cadena (fecha y huellas).
  insert into public.conta_respaldo_contraasientos_fecha (entry_id, antes, de_la_tanda, lote)
  select e.id, jsonb_build_object('entry_date', e.entry_date, 'prev_hash', e.prev_hash, 'hash', e.hash, 'chain_seq', e.chain_seq, 'updated_at', e.updated_at),
         e.id in (v_c1, v_c2), v_lote
    from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq;

  -- 1 · Los dos, con la fecha del asiento que anulan.
  update public.journal_entry c set entry_date = x.a_fecha, updated_at = now() from _cf x where c.id = x.c and c.entry_date = x.de;
  get diagnostics v_hechos = row_count;
  if v_hechos <> 2 then raise exception 'Foodint · 0300: cambiados % de 2. No se cambia nada.', v_hechos; end if;

  -- 2 · La cadena, desde el primero de los dos, con la función de siempre (los eslabones y su orden no cambian).
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev where id = r.id;
    update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;

  -- 3 · La comprobación.
  select count(*) into v_n from _cf x join public.journal_entry c on c.id = x.c join public.journal_entry a on a.id = x.a
   where c.entry_date = a.entry_date and c.entry_date = x.a_fecha and c.status = 'validado' and c.number = x.numero and c.series = 4
     and c.chain_seq = x.seq and a.status = 'anulado' and a.entry_date = x.a_fecha and a.voided_by_entry_id = c.id;
  if v_n <> 2 then raise exception 'Foodint · 0300 · comprobación: % de 2 contraasientos con la fecha de su anulado y su número. No se cambia nada.', v_n; end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'Foodint · 0300 · comprobación: después de cambiarlo, la cadena de huellas no cuadra. No se cambia nada.';
  end if;
  if exists (select 1 from public.journal_entry e join public.conta_respaldo_contraasientos_fecha x on x.entry_id = e.id
              where not x.de_la_tanda and (e.entry_date is distinct from (x.antes->>'entry_date')::date or e.chain_seq is distinct from (x.antes->>'chain_seq')::bigint)) then
    raise exception 'Foodint · 0300 · comprobación: un asiento de detrás en la cadena ha cambiado de fecha o de eslabón. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(e.id || '|' || e.entry_date || '|' || coalesce(e.hash, '') || '|' || coalesce(e.prev_hash, '') || '|' || e.status
                                     || '|' || coalesce(e.number::text, ''), ';' order by e.id), ''))
        from public.journal_entry e where e.account_id = v_cuenta and not (e.company_id = v_e and e.chain_seq >= v_seq)) <> v_otras then
    raise exception 'Foodint · 0300 · comprobación: se ha movido otro asiento de la cuenta. No se cambia nada.';
  end if;
  if exists (select 1 from _cf_saldo s join public.company_account k on k.company_id = v_e and k.code = s.code
              where s.esperado <> (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry e on e.id = l.entry_id
                                    where l.company_account_id = k.id and e.status in ('validado', 'anulado') and e.source_type <> 'closing' and e.entry_date <= s.dia)) then
    raise exception 'Foodint · 0300 · comprobación: el saldo de alguna cuenta, algún día del 01/11 al 31/12, no es el esperado. No se cambia nada.';
  end if;

  raise notice 'Foodint · 0300: 2 contraasientos con la fecha de su anulado (nº 3459 al 05/11, nº 3706 al 16/11); % asientos con la huella rehecha; la 57200001 a 30/11, %.',
    (select count(*) from public.conta_respaldo_contraasientos_fecha),
    (select esperado from _cf_saldo where code = '57200001' and dia = date '2026-11-30');
end $$;

alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
