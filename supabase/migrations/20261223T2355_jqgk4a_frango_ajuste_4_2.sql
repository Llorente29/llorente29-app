-- supabase/migrations/20261223T2355_jqgk4a_frango_ajuste_4_2.sql
--
-- FRANGO 2026 · BLOQUE 1 · EL AJUSTE 4/2 DEL 31/03, SIN DOCUMENTO. Solo la empresa bd73d3ae-… (1557 en ERP10).
-- CON EL SÍ DE JULIO, 23/12 17:06: «Sí, anularlo», a su tarjeta «¿Anulo en Frango el ajuste de la otra gestoría del 31/03?».
--
-- Se anula, en su fecha, lo que no es IVA. Parecía un arreglo global de los traspasos del primer trimestre: con ellos corregidos uno a uno (2340), quedarían
-- arreglados dos veces. Su parte de IVA (3.744,88 entre la 472 y la 477) no se toca aquí: queda en la 55500000 y se resuelve con el IVA del 4T.
--
-- autorizo: 20261223T2355_jqgk4a_frango_ajuste_4_2.sql (Julio, 23/12 17:06, «Sí, anularlo»).
-- destruye: nada. Un asiento nuevo. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10.

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e     constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_quien constant text := 'Claude (encargo de Julio, 23/12)';
  r record; v_n int; v_suma numeric; v_entry uuid; v_ajuste text;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'Frango · 4/2: aquí no está la empresa: nada que hacer.'; return; end if;
  if not exists (select 1 from public.conta_respaldo_jqgk4a_frango where paso = 'traspaso') then raise exception 'Frango · 4/2: falta la 2340, que va antes.'; end if;
  if exists (select 1 from public.conta_respaldo_jqgk4a_frango where paso = 'ajuste_4_2') then raise exception 'Frango · 4/2: ya está anulado. No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  create temp table _fr4_origen on commit drop as
  select e.id, e.entry_date as fecha, e.series, e.number, e.source_type, a.code as cuenta, l.debit, l.credit
    from public.journal_entry e join public.journal_line l on l.entry_id = e.id join public.company_account a on a.id = l.company_account_id
   where e.company_id = v_e and e.status = 'validado' and e.entry_date = date '2026-03-31';
  create temp table _fr4_nuevo (paso text, origen uuid[], fecha date, concepto text, porque text, lineas jsonb) on commit drop;

  select string_agg(o.cuenta || ':' || (o.debit - o.credit), ' ' order by o.cuenta, o.debit - o.credit) into v_ajuste from _fr4_origen o
   where o.source_type = 'migrated' and o.series = 4 and o.number = 2 and o.fecha = date '2026-03-31';
  if v_ajuste is distinct from '43000000:60000.00 46500000:-340.77 47200000:-4730.03 47600000:-4000.00 47700000:8474.91 52000000:-5978.20 55100000:-59421.61 55100000:5995.70' then
    raise exception 'Frango · 4/2: el ajuste 4/2 no es el medido: %', v_ajuste;
  end if;
  insert into _fr4_nuevo (paso, origen, fecha, concepto, porque, lineas)
  select 'ajuste_4_2', array[o.id], o.fecha, 'Anula el ajuste 4/2, sin documento', 'El 4/2 arreglaba en bloque los traspasos del primer trimestre, sin documento. Su IVA se resuelve en el 4T.',
         jsonb_agg(jsonb_build_object('cuenta', o.cuenta, 'debe', o.credit, 'haber', o.debit, 'concepto', 'Anula el ajuste 4/2, sin documento', 'comun', true) order by o.cuenta, o.debit)
         || jsonb_build_array(jsonb_build_object('cuenta', '55500000', 'debe', 0, 'haber', sum(o.credit - o.debit), 'concepto', 'IVA del ajuste 4/2, se resuelve en el 4T', 'comun', true))
    from _fr4_origen o where o.source_type = 'migrated' and o.series = 4 and o.number = 2 and o.fecha = date '2026-03-31' and o.cuenta not in ('47200000', '47700000') group by o.id, o.fecha;
  select count(*), max((x ->> 'haber')::numeric) into v_n, v_suma from _fr4_nuevo n, jsonb_array_elements(n.lineas) x where n.paso = 'ajuste_4_2' and x ->> 'cuenta' = '55500000';
  if v_n <> 1 or v_suma is distinct from 3744.88 then raise exception 'Frango · 4/2: el IVA del ajuste 4/2 es % y no 3.744,88.', v_suma; end if;

  select * into r from _fr4_nuevo;
  v_entry := (public._journal_entry_proponer(v_e,
    jsonb_build_object('fecha', r.fecha, 'series', 4, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', r.porque, 'razones', '[]'::jsonb),
    r.lineas, '{}'::jsonb, v_quien, null) ->> 'id')::uuid;
  perform public._journal_entry_validar(v_entry, v_quien);
  insert into public.conta_respaldo_jqgk4a_frango (paso, origen, entry_id) values ('ajuste_4_2', r.origen[1], v_entry);
  raise notice 'Frango · 4/2: anulado, menos su IVA (3.744,88).';
end $$;

set constraints all immediate;
