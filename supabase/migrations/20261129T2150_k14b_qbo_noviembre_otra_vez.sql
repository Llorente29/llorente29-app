-- supabase/migrations/20261129T2150_k14b_qbo_noviembre_otra_vez.sql
--
-- K14b · QBO Integrity · la 1241b: los 4 ingresos de GoCardless de noviembre (05, 06, 09 y 18/11; 19.506,48 €), otra vez
-- casados con su pago de GoCardless, ahora en la subcuenta del banco, la 57200000 (57200000 / 57200002).
--
-- Va DESPUÉS de:
--   1. la 1241a (20261126T1241_k14b_qbo_un_banco, rama conta/k14b-qbo-un-banco): un solo banco, «CaixaBank» con la
--      57200000, sin la 57200004; sus 4 asientos de la 57200004 (3/34 a 3/37) se borraron y sus movimientos quedaron
--      «pendiente»;
--   2. traer de ERP10 lo anterior al 01/11 de 2026 y darlo por bueno (decisión del 29/11: «traer lo anterior», no
--      «empezar a trabajar ya»). Sin eso el ejercicio 2026 no deja validar (_conta_falta_historico_motivo) y
--      conta_abono_gocardless_casar pararía en 23514.
--
-- Cada uno de los 4, por el camino de siempre (conta_abono_gocardless_casar, el de Bancos): su asiento de ingreso,
-- 57200000 / 57200002, validado, que es el que el X33 da por hecho («una liquidación ya casada en Bancos ya tiene su
-- asiento»). Si el agente ya lo ha casado solo con su pago en la 57200000, no se toca (se dice). Si su movimiento
-- está casado con otra cosa, para: hay que mirarlo.
-- Todo o nada. Como un administrador de la cuenta, el primero (como en la 20261124T2311). Nada en el camino del pedido.

do $$
declare
  emp constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  cta constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  banco constant uuid := '0094f430-89a8-45b4-b115-bbae8f4cbda1';
  pagos constant text[] := array['PO01M6NP12C08CMKAB0XKK9YMMJF', 'PO01M6R89GVPEK95R0K71AK85PJ9', 'PO01M6ZZN4Q8QRBP1CKCRV9D3CAV', 'PO01M7Q58G3H283TS3DPG4T42MXP'];
  v_admin uuid; r record; v_vivo record; v_casados int := 0; v_ya int := 0; v_res jsonb; v_frases text := '';
begin
  if not exists (select 1 from public.company where id = emp) then
    raise notice 'K14b · 1241b: esta base no tiene QBO Integrity: no hay nada que casar.';
    return;
  end if;
  -- 0 · La 1241a, aplicada.
  if not exists (select 1 from public.treasury_account t join public.company_account_link l on l.entity = 'bank_account' and l.entity_id = t.id::text and l.role = 'principal'
                   join public.company_account ca on ca.id = l.company_account_id
                  where t.id = banco and t.company_id = emp and t.name = 'CaixaBank' and ca.code = '57200000')
     or (select count(*) from public.treasury_account where company_id = emp and kind = 'bank' and iban like '%7181') <> 1
     or exists (select 1 from public.company_account where company_id = emp and code = '57200004') then
    raise exception 'K14b · 1241b · 0: QBO no tiene un solo «CaixaBank» con la 57200000 y sin la 57200004: falta la 1241a.';
  end if;
  -- 0 · El ejercicio 2026, con lo anterior traído de ERP10.
  if exists (select 1 from public.fiscal_year y where y.company_id = emp and y.starts_on = date '2026-01-01'
              and y.origin in ('mixed', 'migrated') and y.origin_program is not null and y.history_imported_at is null) then
    raise exception 'K14b · 1241b · 0: el ejercicio 2026 de QBO aún no tiene traído lo anterior de ERP10: tráelo y dalo por bueno antes.';
  end if;
  if public._conta_corte(emp) is distinct from date '2026-11-01' then
    raise exception 'K14b · 1241b · 0: el día de inicio de QBO no es el 01/11/2026 (es %).', public._conta_corte(emp);
  end if;

  select up.user_id into v_admin from public.user_profiles up
   where up.account_id = cta and up.active and up.role = 'admin' order by up.created_at limit 1;
  if v_admin is null then raise exception 'K14b · 1241b · 0: la cuenta de QBO no tiene administrador.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', v_admin::text || ':' || cta::text, true);

  for r in select p.gc_id, p.importe, p.llegada, b.movement_id, m.amount, m.op_date, m.treasury_account_id
             from public.conta_gc_payout p
             left join public.bank_match b on b.id = p.match_id
             left join public.bank_movement m on m.id = b.movement_id
            where p.company_id = emp and p.gc_id = any (pagos) order by p.llegada loop
    if r.movement_id is null or r.treasury_account_id is distinct from banco or round(r.amount, 2) <> round(r.importe, 2) or r.op_date < date '2026-11-01' then
      raise exception 'K14b · 1241b: el pago de GoCardless % no apunta a su ingreso de noviembre en el «CaixaBank».', r.gc_id;
    end if;
    select b.id, b.journal_entry_id,
           exists (select 1 from public.conta_gc_payout x where x.match_id = b.id and x.gc_id = r.gc_id) as es_el_suyo,
           exists (select 1 from public.journal_line l join public.company_account ca on ca.id = l.company_account_id
                    where l.entry_id = b.journal_entry_id and ca.code = '57200000') as en_la_572
      into v_vivo from public.bank_match b where b.movement_id = r.movement_id and b.status = 'vivo';
    if v_vivo.id is not null then
      if v_vivo.es_el_suyo and v_vivo.en_la_572 then
        v_ya := v_ya + 1;   -- el agente ya lo casó solo, bien
        continue;
      end if;
      raise exception 'K14b · 1241b: el ingreso del % ya está casado con otra cosa: hay que mirarlo antes.', to_char(r.op_date, 'DD/MM');
    end if;
    v_res := public.conta_abono_gocardless_casar(r.movement_id, r.gc_id, 'seguro',
      'K14b: el ingreso de su pago de GoCardless (el mismo importe y día), en la subcuenta del banco', 'folvy');
    if (select status from public.journal_entry where id = (v_res->>'asiento')::uuid) <> 'validado' then
      raise exception 'K14b · 1241b: el asiento del ingreso del % no ha quedado validado.', to_char(r.op_date, 'DD/MM');
    end if;
    v_frases := v_frases || ' · ' || (v_res->>'frase');
    v_casados := v_casados + 1;
  end loop;
  if v_casados + v_ya <> 4 then raise exception 'K14b · 1241b: se esperaban 4 ingresos y salen %.', v_casados + v_ya; end if;
  raise notice 'K14b · 1241b: % casados ahora, % ya casados por el agente%', v_casados, v_ya, v_frases;
end $$;
