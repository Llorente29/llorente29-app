-- supabase/migrations/20261223T2340_jqgk4a_frango_tarjeta_traspasos_ajuste.sql
--
-- FRANGO 2026 · BLOQUE 1, PRIMER PASO. Solo la empresa bd73d3ae-… (1557 en ERP10). Ni nombres ni NIF aquí (T11).
-- Julio, 23/12 16:22: «lo que afecte a impuesto solo se puede contabilizar con fechas del 4T, lo que no afecte a impuesto si podemos ajustar sus
-- fechas reales». No se borra ni se cambia nada de lo traído: todo son asientos nuevos.
--
-- Qué hace:
--   1 · LA VÍA A ERP10. Lo anterior al 01/10 no salía. La salida pasa de «desde el 01/10/2026» a «desde el 01/01/2026», y el ejercicio 2026 queda con
--       su histórico traído (lo está desde el 23/12: 6.222 asientos), que es lo que deja validar antes del corte. Nada más sale por eso: hasta el
--       30/09 todo es traído de ERP10, y se comprueba. Lo que lleva IVA sigue sin poder entrar antes del 01/10 (_conta_periodo_admite).
--   2 · LA TARJETA DE OCTUBRE (21.612,19). Los 31 cobros del TPV están en la 57200003, que es el banco de otra sociedad. Pasan, cada día en su día, a
--       una cuenta puente nueva, 43000098 «TPV · Tarjeta, pendiente de abono», que salda el banco cuando abone. Y el TPV apunta ahí desde ahora.
--   3 · LOS TRASPASOS ENTRE CUENTAS PROPIAS (116.136,00), en su fecha: 30 puestos como cobros de clientes (90.566,00), uno en suplidos (5.570,00) y el
--       del 08/09, cruzado con un préstamo a la otra sociedad (2 × 10.000,00).
--   4 · EL AJUSTE 4/2 DEL 31/03, SIN DOCUMENTO: se anula en su fecha lo que no es IVA. Era un arreglo global de los traspasos del primer trimestre;
--       con el paso 3 quedarían arreglados dos veces. Su parte de IVA (3.744,88 entre la 472 y la 477) no se toca aquí: queda en la 55500000 y se
--       resuelve con el IVA del 4T.
--
-- PARA, sin tocar nada, si algo no es lo medido el 23/12.
--
-- autorizo: 20261223T2340_jqgk4a_frango_tarjeta_traspasos_ajuste.sql (encargo de Julio, 23/12 16:22: hacer la contabilidad de Frango 2026).
-- destruye: update en conta_erp10_salida_empresa («desde»), fiscal_year (history_imported_at) y conta_tpv_forma_cuenta («Tarjeta»), una fila cada uno, de
--   Frango. Con su respaldo (conta_respaldo_jqgk4a_frango). Nada en el camino del pedido.
-- La salida se queda abierta desde el 01/01/2026 para los bloques que faltan de Frango; el del cierre (el 8) la devuelve al 01/10.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace con otro asiento.

create table if not exists public.conta_respaldo_jqgk4a_frango (
  id       bigint generated always as identity primary key,
  paso     text not null check (paso in ('ajustes', 'tarjeta', 'traspaso', 'ajuste_4_2', 'banco', 'gasto')),
  origen   uuid,
  antes    jsonb,
  entry_id uuid,
  at       timestamptz not null default now(),
  unique (paso, origen)
);
comment on table public.conta_respaldo_jqgk4a_frango is
  'Frango 2026 · bloque 1 (23/12): qué asiento corrige a cuál y cómo estaban los ajustes antes. Se puede borrar cuando las cuentas de 2026 estén depositadas.';
alter table public.conta_respaldo_jqgk4a_frango enable row level security;
revoke all on public.conta_respaldo_jqgk4a_frango from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e     constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_quien constant text := 'Claude (encargo de Julio, 23/12)';
  v_porque_f constant text := 'Encargo de Julio del 23/12: contabilidad de Frango 2026, lo que no afecta a impuestos va en su fecha real.';
  v_c public.company; r record; v_n int; v_suma numeric; v_entry uuid; v_run timestamptz; v_ajuste text; v_antes int; v_saldos text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'Frango · bloque 1: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_jqgk4a_frango) then raise exception 'Frango · bloque 1: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- 0 · Está como se midió. ---------------------------------------------------------------------------------------------------
  if not exists (select 1 from public.conta_erp10_salida_empresa where company_id = v_e and encendida and codigo_erp10 = '1557' and desde = date '2026-10-01') then
    raise exception 'Frango · bloque 1: la salida a ERP10 no está como se midió (encendida, 1557, desde el 01/10/2026).';
  end if;
  select string_agg(format('%s %s %s', x.n, x.source_type, x.status), ', ') into v_ajuste
    from (select count(*) n, source_type, status from public.journal_entry
           where company_id = v_e and entry_date between date '2026-01-01' and date '2026-09-30' and source_type <> 'migrated' group by 2, 3) x;
  if v_ajuste is not null then raise exception 'Frango · bloque 1: hay asientos anteriores al 01/10/2026 que no son traídos y saldrían a ERP10 sin haberlos mirado: %.', v_ajuste; end if;
  if exists (select 1 from public.journal_line l join public.journal_entry e on e.id = l.entry_id join public.company_account a on a.id = l.company_account_id
              where e.company_id = v_e and a.code = '57200003' and (e.entry_date > date '2026-10-31' or e.status in ('propuesto', 'borrador')))
     or exists (select 1 from public.company_account_link k join public.company_account a on a.id = k.company_account_id where a.company_id = v_e and a.code = '57200003') then
    raise exception 'Frango · bloque 1: la 57200003 tiene algo más que lo medido (asientos desde noviembre, sin validar, o un banco enlazado).';
  end if;
  if exists (select 1 from public.company_account where company_id = v_e and code = '43000098') then raise exception 'Frango · bloque 1: la 43000098 ya existe.'; end if;
  select max(finished_at) into v_run from public.import_run where company_id = v_e and kind = 'historico' and status = 'hecho';
  if v_run is null then raise exception 'Frango · bloque 1: no está la carga del histórico de ERP10.'; end if;

  create temp table _fr_origen on commit drop as
  select e.id, e.entry_date as fecha, e.series, e.number, e.source_type, a.code as cuenta, l.debit, l.credit, l.concept, count(*) over (partition by e.id) as lineas
    from public.journal_entry e
    join public.journal_line l on l.entry_id = e.id
    join public.company_account a on a.id = l.company_account_id
   where e.company_id = v_e and e.status = 'validado' and e.entry_date between date '2026-01-01' and date '2026-10-31';

  -- Los asientos nuevos, antes de escribirlos: uno por corrección, en su fecha.
  create temp table _fr_nuevo (orden int generated always as identity, paso text, origen uuid[], fecha date, concepto text, porque text, lineas jsonb) on commit drop;

  -- 2 · La tarjeta de octubre. -------------------------------------------------------------------------------------------------
  insert into _fr_nuevo (paso, origen, fecha, concepto, porque, lineas)
  select 'tarjeta', array[o.id], o.fecha, 'Tarjeta del TPV del ' || to_char(o.fecha, 'DD/MM'),
         format('El cobro con tarjeta del %s/%s estaba en la 57200003, el banco de otra sociedad.', o.series, o.number),
         jsonb_build_array(jsonb_build_object('cuenta', '43000098', 'debe', o.debit, 'haber', 0, 'concepto', 'Tarjeta del TPV del ' || to_char(o.fecha, 'DD/MM'), 'comun', true),
                           jsonb_build_object('cuenta', '57200003', 'debe', 0, 'haber', o.debit, 'concepto', format('No es de este banco (%s/%s)', o.series, o.number), 'comun', true))
    from _fr_origen o where o.source_type = 'sales_day_payment' and o.cuenta = '57200003' and o.debit > 0 and o.fecha >= date '2026-10-01' order by o.fecha, o.number;
  select count(*), sum((lineas -> 0 ->> 'debe')::numeric) into v_n, v_suma from _fr_nuevo where paso = 'tarjeta';
  if v_n <> 31 or v_suma is distinct from 21612.19 then raise exception 'Frango · bloque 1: la tarjeta de octubre son % cobros y %, no 31 y 21.612,19.', v_n, v_suma; end if;

  -- 3 · Los traspasos: a la 55100000, donde está su otra mitad. ----------------------------------------------------------------
  insert into _fr_nuevo (paso, origen, fecha, concepto, porque, lineas)
  select 'traspaso', array[o.id], o.fecha, format('Traspaso entre cuentas propias (%s/%s)', o.series, o.number),
         format('El %s/%s apuntó en la %s un traspaso entre cuentas de la propia empresa.', o.series, o.number, o.cuenta),
         jsonb_build_array(jsonb_build_object('cuenta', o.cuenta, 'debe', o.credit, 'haber', 0, 'concepto', format('Traspaso propio, no va aquí (%s/%s)', o.series, o.number), 'comun', true),
                           jsonb_build_object('cuenta', '55100000', 'debe', 0, 'haber', o.credit, 'concepto', format('Traspaso entre cuentas propias (%s/%s)', o.series, o.number), 'comun', true))
    from _fr_origen o
    join _fr_origen b on b.id = o.id and b.debit = o.credit and b.cuenta = '57200002'
   where o.source_type = 'migrated' and o.series = 3 and o.lineas = 2 and o.credit > 0
     and o.cuenta in ('43000000', '55500001') and o.concept ilike 'Abono transferencia de frango takeaway%'
   order by o.fecha, o.number;
  -- El 08/09 van cruzados: el traspaso (3/2836) está en la cuenta con la otra sociedad y el préstamo a ella (3/2837), en la de traspasos. En un solo
  -- asiento: por separado llevarían la misma línea, y ERP10 los tomaría por repetidos si un envío se cortara.
  insert into _fr_nuevo (paso, origen, fecha, concepto, porque, lineas)
  select 'traspaso', array_agg(o.id order by o.number), o.fecha, 'Traspaso y préstamo del 08/09, cruzados (3/2836 y 3/2837)',
         'El 3/2836 es un traspaso propio y el 3/2837, un préstamo a la otra sociedad: cada uno estaba en la cuenta del otro.',
         jsonb_agg(jsonb_build_object('cuenta', '55200001', 'debe', o.debit + o.credit, 'haber', 0, 'concepto',
                                      format(case o.number when 2836 then 'Era un traspaso propio (%s/%s)' else 'Préstamo a la otra sociedad (%s/%s)' end, o.series, o.number), 'comun', true) order by o.number)
         || jsonb_agg(jsonb_build_object('cuenta', '55100000', 'debe', 0, 'haber', o.debit + o.credit, 'concepto',
                                      format(case o.number when 2836 then 'Traspaso entre cuentas propias (%s/%s)' else 'Es préstamo, no traspaso (%s/%s)' end, o.series, o.number), 'comun', true) order by o.number)
    from _fr_origen o
   where o.source_type = 'migrated' and o.series = 3 and o.fecha = date '2026-09-08' and o.lineas = 2
     and ((o.number = 2836 and o.cuenta = '55200001' and o.credit = 10000) or (o.number = 2837 and o.cuenta = '55100000' and o.debit = 10000))
   group by o.fecha;
  select sum(cardinality(n.origen)), sum((select sum((x ->> 'debe')::numeric) from jsonb_array_elements(n.lineas) x)) into v_n, v_suma from _fr_nuevo n where n.paso = 'traspaso';
  if v_n is distinct from 33 or v_suma is distinct from 116136.00 then raise exception 'Frango · bloque 1: los traspasos son % y %, no 33 y 116.136,00.', v_n, v_suma; end if;
  select sum((lineas -> 0 ->> 'debe')::numeric) into v_suma from _fr_nuevo where paso = 'traspaso' and lineas -> 0 ->> 'cuenta' = '43000000';
  if v_suma is distinct from 90566.00 then raise exception 'Frango · bloque 1: los traspasos en clientes suman % y no 90.566,00.', v_suma; end if;

  -- 4 · El ajuste 4/2, menos su IVA. -------------------------------------------------------------------------------------------
  select string_agg(o.cuenta || ':' || (o.debit - o.credit), ' ' order by o.cuenta, o.debit - o.credit) into v_ajuste from _fr_origen o
   where o.source_type = 'migrated' and o.series = 4 and o.number = 2 and o.fecha = date '2026-03-31';
  if v_ajuste is distinct from '43000000:60000.00 46500000:-340.77 47200000:-4730.03 47600000:-4000.00 47700000:8474.91 52000000:-5978.20 55100000:-59421.61 55100000:5995.70' then
    raise exception 'Frango · bloque 1: el ajuste 4/2 no es el medido: %', v_ajuste;
  end if;
  insert into _fr_nuevo (paso, origen, fecha, concepto, porque, lineas)
  select 'ajuste_4_2', array[o.id], o.fecha, 'Anula el ajuste 4/2, sin documento', 'El 4/2 arreglaba en bloque los traspasos del primer trimestre, sin documento. Su IVA se resuelve en el 4T.',
         jsonb_agg(jsonb_build_object('cuenta', o.cuenta, 'debe', o.credit, 'haber', o.debit, 'concepto', 'Anula el ajuste 4/2, sin documento', 'comun', true) order by o.cuenta, o.debit)
         || jsonb_build_array(jsonb_build_object('cuenta', '55500000', 'debe', 0, 'haber', sum(o.credit - o.debit), 'concepto', 'IVA del ajuste 4/2, se resuelve en el 4T', 'comun', true))
    from _fr_origen o where o.source_type = 'migrated' and o.series = 4 and o.number = 2 and o.fecha = date '2026-03-31' and o.cuenta not in ('47200000', '47700000') group by o.id, o.fecha;
  select count(*), max((x ->> 'haber')::numeric) into v_n, v_suma from _fr_nuevo n, jsonb_array_elements(n.lineas) x where n.paso = 'ajuste_4_2' and x ->> 'cuenta' = '55500000';
  if v_n <> 1 or v_suma is distinct from 3744.88 then raise exception 'Frango · bloque 1: el IVA del ajuste 4/2 es % y no 3.744,88.', v_suma; end if;

  -- 1 · La vía a ERP10 y los ajustes. ------------------------------------------------------------------------------------------
  insert into public.conta_respaldo_jqgk4a_frango (paso, origen, antes)
  select 'ajustes', s.company_id, jsonb_build_object('desde', s.desde) from public.conta_erp10_salida_empresa s where s.company_id = v_e
  union all select 'ajustes', y.id, jsonb_build_object('history_imported_at', y.history_imported_at) from public.fiscal_year y where y.company_id = v_e and y.code = '2026'
  union all select 'ajustes', f.id, to_jsonb(f) from public.conta_tpv_forma_cuenta f where f.company_id = v_e and f.forma = 'Tarjeta';

  insert into public.company_account (account_id, company_id, plan, code, template_code, name, plain_name, kind, source, created_by_name)
  select v_c.account_id, v_e, a.plan, '43000098', '4300', 'TPV · Tarjeta, pendiente de abono', null, 'own', 'manual', v_quien
    from public.company_account a where a.company_id = v_e and a.code = '43000001';
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'Frango · bloque 1: no se ha podido abrir la 43000098.'; end if;
  insert into public.company_account_log (account_id, company_id, que, code, detalle, despues, source, done_by_name)
  values (v_c.account_id, v_e, 'subcuenta_creada', '43000098', 'Subcuenta 43000098 · TPV · Tarjeta, pendiente de abono, bajo la 4300.',
          jsonb_build_object('code', '43000098', 'name', 'TPV · Tarjeta, pendiente de abono'), 'manual', v_quien);

  update public.conta_tpv_forma_cuenta f set company_account_id = n.id
    from public.company_account n, public.company_account v
   where f.company_id = v_e and f.forma = 'Tarjeta' and v.id = f.company_account_id and v.code = '57200003' and n.company_id = v_e and n.code = '43000098';
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'Frango · bloque 1: la forma «Tarjeta» del TPV no está en la 57200003 (% filas).', v_n; end if;
  if exists (select 1 from public.conta_tpv_forma_cuenta f join public.company_account a on a.id = f.company_account_id where f.company_id = v_e and a.code = '57200003') then
    raise exception 'Frango · bloque 1: otra forma de pago del TPV sigue en la 57200003.';
  end if;

  update public.fiscal_year set history_imported_at = v_run where company_id = v_e and code = '2026' and history_imported_at is null and origin = 'mixed' and imported_until = date '2026-09-30';
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'Frango · bloque 1: el ejercicio 2026 no está como se midió.'; end if;

  -- Los asientos, por fecha. ---------------------------------------------------------------------------------------------------
  for r in select * from _fr_nuevo order by fecha, orden loop
    v_entry := (public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', r.fecha, 'series', 4, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', r.porque || ' ' || v_porque_f, 'razones', '[]'::jsonb),
      r.lineas, '{}'::jsonb, v_quien, null) ->> 'id')::uuid;
    perform public._journal_entry_validar(v_entry, v_quien);
    insert into public.conta_respaldo_jqgk4a_frango (paso, origen, entry_id) select r.paso, x, v_entry from unnest(r.origen) x;
  end loop;

  update public.conta_erp10_salida_empresa set desde = date '2026-01-01', cambiado_en = now(), cambiado_por_nombre = v_quien where company_id = v_e;

  -- Lo que ha salido. ----------------------------------------------------------------------------------------------------------
  select count(*), count(*) filter (where e.entry_date < date '2026-10-01') into v_n, v_antes from public.journal_entry e
   where e.company_id = v_e and e.status = 'validado' and e.source_type = 'manual' and e.id in (select entry_id from public.conta_respaldo_jqgk4a_frango);
  if v_n <> 64 or v_antes <> 33 then raise exception 'Frango · bloque 1: salen % asientos (% antes de octubre) y no 64 y 33.', v_n, v_antes; end if;
  if exists (select 1 from public.journal_entry e where e.company_id = v_e and e.entry_date < date '2026-10-01' and e.source_type <> 'migrated'
                and e.id not in (select entry_id from public.conta_respaldo_jqgk4a_frango where entry_id is not null)) then
    raise exception 'Frango · bloque 1: hay otro asiento anterior al 01/10/2026 que no es de aquí.';
  end if;
  -- Los saldos hasta el 30/09, y la 57200003 hasta el 31/10: solo queda el banco de la otra sociedad.
  select string_agg(x.c || ':' || x.s, ' ' order by x.c) into v_saldos from (
    select a.code c, sum(l.debit - l.credit) s from public.journal_line l join public.journal_entry e on e.id = l.entry_id join public.company_account a on a.id = l.company_account_id
     where e.company_id = v_e and e.status = 'validado' and e.entry_date between date '2026-01-01' and case when a.code = '57200003' then date '2026-10-31' else date '2026-09-30' end
       and a.code in ('43000000', '55100000', '55500001', '57200003') group by a.code) x;
  if v_saldos is distinct from '43000000:-133519.08 55100000:38935.80 55500001:0.00 57200003:-10950.37' then
    raise exception 'Frango · bloque 1: los saldos no son los esperados: %', v_saldos;
  end if;
  raise notice 'Frango · bloque 1, primer paso: 31 días de tarjeta (21.612,19), 33 traspasos (116.136,00) y el ajuste 4/2 anulado menos su IVA.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
