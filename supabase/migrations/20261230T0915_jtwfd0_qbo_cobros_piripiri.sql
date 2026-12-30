-- supabase/migrations/20261230T0915_jtwfd0_qbo_cobros_piripiri.sql
--
-- QBO · DICIEMBRE: 21 cobros de GoCardless (1.221,10) que pagan las facturas 2026/1/3138, 3139, 3140 y 2988 y no estaban apuntados. Solo la empresa de QBO (58e574ec-…).
-- Se aplica solo con el sí de Julio. Ni nombres de personas ni NIF aquí (T11).
--
-- Por qué se quedaron fuera de los cobros al día:
--   · 20 (1.136,40) son de tres sociedades cuyas facturas se hicieron después de cobrar y nadie las unió a su cobro. Además, esas tres facturas se apuntaron el 21/12 en 43000050, 43000055 y
--     43000061, el primer número libre, que en Cegid es de otros tres clientes; el de su ficha es 1275, 1278 y 1277.
--   · 1 (84,70) es de un cliente cuya ficha no tiene su número, el 477 (su cuenta, la 43000477, sí existe).
-- Qué hace:
--   1 · Un asiento por sociedad, el 21/12, lleva lo que debe de la cuenta equivocada a la suya (43001275, 43001278 y 43001277), y sus próximas facturas irán a la suya. Las facturas no cambian.
--   2 · La ficha del cuarto cliente, con su número, el 477.
--   3 · Une los 20 cobros a sus facturas.
--   4 · Apunta los 21 con el mismo código que los cobros al día (_conta_gc_asiento_soltar): asiento, cobro en su factura y listo para ERP10. Las cuatro facturas quedan cobradas.
-- La plataforma (57200002) a 31/12 pasa de -1.063,18 a 157,92.
--
-- PARA, sin tocar nada, si un cobro, una factura o una cuenta no es lo medido el 30/12.
--
-- autorizo: 20261230T0915_jtwfd0_qbo_cobros_piripiri.sql (se aplica solo con el sí de Julio, 30/12).
-- destruye: update en company_account_link (tres filas: la cuenta de cliente de las tres sociedades) y en conta_gc_asiento (21 filas sin asiento), con su respaldo (conta_respaldo_jtwfd0_piri).
--           No borra nada, no cambia ningún asiento que ya estuviera, no emite ni cambia ninguna factura y no cobra nada a nadie. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se anula con su contraasiento.

create table if not exists public.conta_respaldo_jtwfd0_piri (
  que      text not null,
  clave    text not null,
  antes    jsonb not null,
  at       timestamptz not null default now(),
  primary key (que, clave)
);
comment on table public.conta_respaldo_jtwfd0_piri is
  'QBO · 21 cobros de GoCardless de diciembre (30/12): cómo estaban tres cuentas de cliente y 21 filas de conta_gc_asiento antes de la 20261230T0915. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_jtwfd0_piri enable row level security;
revoke all on public.conta_respaldo_jtwfd0_piri from public, anon, authenticated;

do $$
declare
  v_e       constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien   constant text := 'Claude (encargo de Julio, 30/12)';
  v_candida constant text := 'PM01Y139MVHSSN05DBFWK6B3JGPV';
  v_c public.company; v_por uuid; r record; v_n int; v_r jsonb; v_id uuid; v_saldo numeric; v_mal text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · 21 cobros: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  -- El mismo candado que los cobros al día: no corren a la vez.
  perform pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:' || v_e::text || ':2026-12', 0));
  if exists (select 1 from public.conta_respaldo_jtwfd0_piri) then raise exception 'QBO · 21 cobros: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.' using errcode = 'QP001'; end if;

  create temp table _qp_cli (factura text primary key, tercero uuid not null unique, mala text, buena text not null, total numeric not null, codigo int not null, cobros int not null) on commit drop;
  insert into _qp_cli values
    ('2026/1/3138', '07cc7a86-a84e-4f7e-b7fc-144388ee3bda', '43000050', '43001275', 403.00, 1275, 8),
    ('2026/1/3139', '9b4521be-0bfa-4145-8d45-0b6d9310aac2', '43000055', '43001278', 427.20, 1278, 8),
    ('2026/1/3140', '4ed0dea6-46bc-44f7-b0cc-a9bc384b8b9e', '43000061', '43001277', 306.20, 1277, 4),
    ('2026/1/2988', '1967faec-dfcc-4bbe-b82e-d4941ed2cb02', null, '43000477', 84.70, 477, 1);
  -- Los cobros: los de las tres sociedades del 01 al 04/12, por la cuenta de su ficha, y el del cuarto cliente.
  create temp table _qp on commit drop as
    select a.gc_id, a.importe, a.fecha, coalesce(k.factura, '2026/1/2988') as factura from public.conta_gc_asiento a left join _qp_cli k on k.buena = a.cuenta and k.mala is not null
     where a.company_id = v_e and a.clase = 'cobro' and a.fecha between date '2026-12-01' and date '2026-12-04' and a.entry_id is null and (k.factura is not null or a.gc_id = v_candida);

  -- LA GUARDA: lo medido el 30/12. --------------------------------------------------------------------------------------------
  perform 1 from public.conta_gc_asiento a where a.company_id = v_e and a.clase = 'cobro' and a.gc_id in (select gc_id from _qp) order by a.gc_id for update;
  select count(*) into v_n from _qp_cli k
    join public.customer_invoice ci on ci.company_id = v_e and ci.number_text = k.factura and ci.party_id = k.tercero and ci.status = 'emitida' and ci.total = k.total
   where not exists (select 1 from public.customer_invoice_payment p where p.invoice_id = ci.id) and public._conta_factura_su_430(ci.id) = coalesce(k.mala, k.buena)
     and (select count(*) from _qp q where q.factura = k.factura) = k.cobros and (select sum(q.importe) from _qp q where q.factura = k.factura) = k.total;
  if v_n <> 4 then raise exception 'QBO · 21 cobros: de las 4 facturas, % están como se midieron y casan con sus cobros.', v_n using errcode = 'QP002'; end if;
  select count(*) into v_n from _qp q join public.conta_gc_cobro c on c.company_id = v_e and c.gc_id = q.gc_id and c.estado = 'paid_out' and c.devuelto_el is null and c.importe = q.importe
   where not exists (select 1 from public.journal_entry j where j.company_id = v_e and j.source_id = md5(v_e::text || ':cobro:' || q.gc_id)::uuid)
     and (q.gc_id = v_candida or not exists (select 1 from public.conta_gc_cobro_factura f where f.company_id = v_e and f.gc_id in (q.gc_id, q.gc_id || ':reparto')));
  if v_n <> 21 then raise exception 'QBO · 21 cobros: de los 21, % están cobrados y sin apuntar.', v_n using errcode = 'QP003'; end if;
  select count(*) into v_n from _qp_cli k left join public.conta_cobro_cliente c on c.company_id = v_e and c.party_id = k.tercero
   where (k.mala is not null and c.codigo_cliente = k.codigo) or (k.mala is null and c.party_id is null and not exists (select 1 from public.conta_cobro_cliente o where o.company_id = v_e and o.codigo_cliente = k.codigo));
  if v_n <> 4 then raise exception 'QBO · 21 cobros: el número de cliente de alguna ficha no es el que se midió.' using errcode = 'QP004'; end if;
  -- Las tres cuentas equivocadas solo tienen su factura; las tres buenas, nada.
  select string_agg(a.code, ', ') into v_mal from _qp_cli k join public.company_account a on a.company_id = v_e and a.code in (k.mala, k.buena) where k.mala is not null
    and (select count(*) from public.journal_line l where l.company_account_id = a.id) <> case when a.code = k.mala then 1 else 0 end;
  if v_mal is not null then raise exception 'QBO · 21 cobros: en % hay apuntes que no se midieron.', v_mal using errcode = 'QP005'; end if;
  select z.cobros_al_dia_por into v_por from public.conta_erp10_salida_empresa z where z.company_id = v_e and z.cobros_al_dia;
  if v_por is null then raise exception 'QBO · 21 cobros: los cobros al día no están encendidos.' using errcode = 'QP006'; end if;

  insert into public.conta_respaldo_jtwfd0_piri (que, clave, antes) select 'conta_gc_asiento', a.gc_id, to_jsonb(a) from public.conta_gc_asiento a where a.company_id = v_e and a.clase = 'cobro' and a.gc_id in (select gc_id from _qp);
  insert into public.conta_respaldo_jtwfd0_piri (que, clave, antes) select 'company_account_link', l.id::text, to_jsonb(l) from public.company_account_link l
     where l.company_id = v_e and l.entity = 'customer' and l.role = 'principal' and l.entity_id in (select tercero::text from _qp_cli where mala is not null);

  -- 1 · LAS TRES SOCIEDADES, A SU CUENTA ----------------------------------------------------------------------------------------
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  for r in select k.*, p.name as nombre from _qp_cli k join public.party p on p.id = k.tercero where k.mala is not null order by k.factura loop
    v_id := public._conta_cobro_cuenta(v_e, r.buena, r.nombre, v_quien);
    update public.company_account_link l set company_account_id = v_id
     where l.company_id = v_e and l.entity = 'customer' and l.role = 'principal' and l.entity_id = r.tercero::text
       and l.company_account_id = (select a.id from public.company_account a where a.company_id = v_e and a.code = r.mala);
    if not found then raise exception 'QBO · 21 cobros: la cuenta de cliente de la % no es la que se midió.', r.factura using errcode = 'QP007'; end if;
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', date '2026-12-21', 'series', 3, 'concepto', 'Factura ' || r.factura || ': de la ' || r.mala || ' a la ' || r.buena, 'source_type', 'manual', 'confianza', 'seguro',
        'porque', 'La factura se apuntó en un número de cuenta que en Cegid es de otro cliente. Se lleva a la cuenta de su cliente. La factura no cambia.', 'razones', '[]'::jsonb),
      jsonb_build_array(jsonb_build_object('cuenta', r.buena, 'debe', r.total, 'haber', 0, 'concepto', 'Factura ' || r.factura || ', a su cuenta', 'comun', true, 'tercero_id', r.tercero),
                        jsonb_build_object('cuenta', r.mala, 'debe', 0, 'haber', r.total, 'concepto', 'Factura ' || r.factura || ', a su cuenta', 'comun', true, 'tercero_id', r.tercero)),
      '{}'::jsonb, v_quien, null);
    v_id := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_id, v_quien);
    if not exists (select 1 from public.journal_entry j where j.id = v_id and j.status = 'validado' and j.entry_date = date '2026-12-21') then
      raise exception 'QBO · 21 cobros: el traspaso de la % no queda validado en su fecha.', r.factura using errcode = 'QP008'; end if;
  end loop;

  -- 2 · EL NÚMERO DEL CUARTO CLIENTE --------------------------------------------------------------------------------------------
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, updated_by_name) select v_e, k.tercero, v_c.account_id, k.codigo, v_quien from _qp_cli k where k.mala is null;

  -- 3 · CADA COBRO, CON SU FACTURA ----------------------------------------------------------------------------------------------
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
  select v_e, v_c.account_id, q.gc_id, ci.id from _qp q join public.customer_invoice ci on ci.company_id = v_e and ci.number_text = q.factura where q.gc_id <> v_candida;

  -- 4 · LOS 21 COBROS, como los hace la pasada de cada hora y en nombre de quien la encendió ------------------------------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_por, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', v_por::text || ':' || v_c.account_id::text, true);
  v_n := 0;
  for r in select to_jsonb(x) as x, x.gc_id, x.cuenta, k.buena, x.lineas from public._conta_gc_asientos_plan(v_e, date '2026-12-01') x join _qp q on q.gc_id = x.gc_id join _qp_cli k on k.factura = q.factura
            where x.clase = 'cobro' order by x.fecha, x.gc_id loop
    if r.cuenta is distinct from r.buena or jsonb_typeof(r.lineas) is distinct from 'array' then raise exception 'QBO · 21 cobros: uno iría a la % y no a la %.', r.cuenta, r.buena using errcode = 'QP009'; end if;
    perform public._conta_gc_asiento_soltar(v_e, r.x, v_quien);
    v_n := v_n + 1;
  end loop;
  if v_n <> 21 then raise exception 'QBO · 21 cobros: el plan del mes trae %.', v_n using errcode = 'QP010'; end if;

  -- Lo que ha salido. ----------------------------------------------------------------------------------------------------------
  select count(*) into v_n from _qp_cli k join public.customer_invoice ci on ci.company_id = v_e and ci.number_text = k.factura
   where (select sum(p.amount) from public.customer_invoice_payment p where p.invoice_id = ci.id) = ci.total
     and (select count(*) from public.customer_invoice_payment p join public.journal_entry j on j.id = p.entry_id and j.status = 'validado' where p.invoice_id = ci.id) = k.cobros;
  if v_n <> 4 then raise exception 'QBO · 21 cobros: quedan cobradas % facturas de 4.', v_n using errcode = 'QP011'; end if;
  select string_agg(q.code || ' ' || q.s, ' · ' order by q.code) into v_mal from (
    select a.code, sum(l.debit - l.credit) s from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status in ('validado', 'anulado') join public.company_account a on a.id = l.company_account_id
     where j.company_id = v_e and a.code in (select mala from _qp_cli where mala is not null union select buena from _qp_cli where mala is not null) group by a.code) q where q.s <> 0;
  if v_mal is not null then raise exception 'QBO · 21 cobros: las cuentas de las tres sociedades tenían que quedar a cero: %.', v_mal using errcode = 'QP012'; end if;
  if exists (select 1 from public._conta_cobros_que_esperan(v_e, date '2026-12-01') w where w.clave in (select 'cobro:' || gc_id from _qp)) then
    raise exception 'QBO · 21 cobros: alguno sigue saliendo como pendiente.' using errcode = 'QP013'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_saldo from public.journal_line l join public.company_account a on a.id = l.company_account_id and a.code = '57200002'
   where l.entry_id in (select a2.entry_id from public.conta_gc_asiento a2 where a2.company_id = v_e and a2.clase = 'cobro' and a2.gc_id in (select gc_id from _qp));
  if v_saldo <> 1221.10 then raise exception 'QBO · 21 cobros: a la plataforma van % y tenían que ser 1.221,10.', v_saldo using errcode = 'QP014'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('folvy.cuenta_activa', '', true);
  raise notice 'QBO · 21 cobros apuntados, 1.221,10. Las cuatro facturas, cobradas.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
