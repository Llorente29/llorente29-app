-- supabase/migrations/20261225T1720_sbek8j_traspasos_cuenta_corriente.sql
--
-- LOS DOS TRASPASOS DEL 05/11/2026 de la sociedad a la autónoma: el lado de la sociedad (58e574ec-…). El otro lado, en la 1710. Sin nombres ni importes (T11).
-- Julio, 25/12: a la cuenta corriente con ella, la 55100001, igual que el del 05/11/2025 («ok igual»). Un asiento por movimiento, con su fecha, por el mismo camino
-- que Bancos (_bank_casar_nucleo), y salen solos a ERP10 como los demás.
--
-- PARA, sin tocar nada, si alguno ya está conciliado o si en la 55100001 ya hay un apunte suyo desde el 26/10 (la regla de oro: nada repetido).
-- autorizo: 20261225T1720_sbek8j_traspasos_cuenta_corriente.sql (Julio, 25/12). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1720_sbek8j_traspasos_cuenta_corriente.down.sql

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_movs constant uuid[] := array['29a62d92-0e46-49f2-b323-fc41f9ecb444', '74b631d1-d588-4383-8dcb-789ebcd3ac71']::uuid[];
  v_porque constant text := 'Decidido por Julio el 25/12: a la 55100001, como el del 05/11/2025.';
  m public.bank_movement; v_r jsonb; v_asientos uuid[] := '{}'; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'Traspasos 05/11: aquí no está esa empresa: nada que hacer.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || v_e::text, 0));
  perform 1 from public.bank_movement where id = any(v_movs) for update;
  select count(*) into v_n from public.bank_movement b where b.id = any(v_movs) and b.company_id = v_e and b.op_date = date '2026-11-05' and b.amount < 0 and b.status = 'por_aclarar'
     and not exists (select 1 from public.bank_match x where x.movement_id = b.id and x.status = 'vivo');
  if v_n <> 2 then raise exception 'Traspasos 05/11: hay % sin conciliar, no 2. No se toca nada.', v_n; end if;
  if exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
              where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and j.entry_date >= date '2026-10-26' and a.code = '55100001'
                and l.debit in (select -amount from public.bank_movement where id = any(v_movs) union all select -sum(amount) from public.bank_movement where id = any(v_movs))) then
    raise exception 'Traspasos 05/11: puede que ya estén apuntados en la 55100001. No se toca nada.';
  end if;

  for m in select * from public.bank_movement where id = any(v_movs) order by amount loop
    v_r := public._bank_casar_nucleo(m.id, jsonb_build_object('tipo', 'cuenta', 'concepto', 'Traspaso a la autónoma, cuenta corriente',
             'lineas', jsonb_build_array(jsonb_build_object('cuenta', '55100001', 'importe', -m.amount))), 'seguro', v_porque, '[]'::jsonb, 'folvy', null);
    v_asientos := v_asientos || (v_r ->> 'asiento')::uuid;
    insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, motivo, asiento, quien, el)
    values (m.id, m.account_id, v_e, 'no_lleva', 'Extracto del banco', 'Es dinero de la cuenta corriente con la autónoma: basta el extracto', (v_r ->> 'asiento')::uuid, 'Claude (decidido por Julio, 25/12)', now());
  end loop;

  select count(distinct j.id) into v_n from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
   where j.id = any(v_asientos) and j.status = 'validado' and a.code = '55100001' and l.debit > 0;
  if v_n <> 2 then raise exception 'Traspasos 05/11: hay % asientos validados, no 2.', v_n; end if;
  select count(*) into v_n from jsonb_array_elements(public.conta_erp10_por_salir(v_e, date '2026-11-01') -> 'partidas') p
   where (p ->> 'entry_id')::uuid = any(v_asientos) and (p ->> 'sale')::boolean and p ->> 'clase' = 'asiento';
  if v_n <> 2 then raise exception 'Traspasos 05/11: a ERP10 saldrían % y no 2.', v_n; end if;
  raise notice 'Traspasos 05/11: los 2, apuntados y conciliados.';
end $$;
set constraints all immediate;
