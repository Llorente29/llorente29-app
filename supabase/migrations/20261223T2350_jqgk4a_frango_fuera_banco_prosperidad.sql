-- supabase/migrations/20261223T2350_jqgk4a_frango_fuera_banco_prosperidad.sql
--
-- FRANGO 2026 · BLOQUE 1, SEGUNDO PASO: SACAR EL BANCO DE LA OTRA SOCIEDAD. Solo la empresa bd73d3ae-… (1557 en ERP10). Ni nombres ni NIF aquí (T11).
-- Julio, 23/12 16:22: «lo que afecte a impuesto solo se puede contabilizar con fechas del 4T, lo que no afecte a impuesto si podemos ajustar sus
-- fechas reales». No se borra ni se cambia nada de lo traído: todo son asientos nuevos.
--
-- La 57200003 de Frango es el banco de la 1559: sus 1.633 movimientos del 16/01 al 30/09 (entran 364.177,66, salen 375.128,03) están
-- también en los libros de la 1559, uno a uno, por fecha e importe (1.633 de 1.633). Aquí sobran enteros.
--
-- Qué hace: un asiento por día, 185, en su fecha, que devuelve cada movimiento a su contrapartida. Cada línea dice qué asiento anula. Ninguno lleva IVA.
--   · Los 8.957,73 que estaban en gasto se tocan solo en el 4T: en su día van a la 55500000 y el 01/10/2026 salen del gasto, cuenta a cuenta.
--   · Los tres pagos del 111 que hay entre ellos (1.423,89) llevan su modelo y su trimestre.
-- Salen solos a ERP10 después (la 2340 abrió la salida desde el 01/01/2026).
--
-- PARA, sin tocar nada, si algo no es lo medido el 23/12.
--
-- autorizo: 20261223T2350_jqgk4a_frango_fuera_banco_prosperidad.sql (encargo de Julio, 23/12 16:22: hacer la contabilidad de Frango 2026).
-- destruye: nada. Solo asientos nuevos, con su respaldo (conta_respaldo_jqgk4a_frango: qué asiento anula a cuál). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace con otro asiento.

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e     constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_quien constant text := 'Claude (encargo de Julio, 23/12)';
  v_porque constant text := 'La 57200003 es el banco de otra sociedad (la 1559), que ya tiene estos movimientos en sus libros. Encargo de Julio del 23/12: contabilidad de Frango 2026.';
  v_c public.company; r record; v_n int; v_e1 numeric; v_s1 numeric; v_g numeric; v_entry uuid; v_saldos text; v_dias int;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'Frango · banco: aquí no está la empresa: nada que hacer.'; return; end if;
  if not exists (select 1 from public.conta_respaldo_jqgk4a_frango where paso = 'tarjeta') then raise exception 'Frango · banco: falta la 2340, que va antes.'; end if;
  if exists (select 1 from public.conta_respaldo_jqgk4a_frango where paso in ('banco', 'gasto')) then raise exception 'Frango · banco: ya está sacado. No se toca nada.'; end if;
  if not exists (select 1 from public.conta_erp10_salida_empresa where company_id = v_e and encendida and desde = date '2026-01-01') then
    raise exception 'Frango · banco: la salida a ERP10 no está encendida desde el 01/01/2026.';
  end if;
  -- Los del primer paso, todos dentro de ERP10: si no los hubiera admitido con su fecha, estos tampoco entrarían y quedarían distintos.
  select count(distinct b.entry_id) into v_n from public.conta_respaldo_jqgk4a_frango b
    join public.conta_erp10_salida_partida p on p.entry_id = b.entry_id and p.estado = 'salida' where b.paso in ('tarjeta', 'traspaso', 'ajuste_4_2');
  if v_n <> 64 then raise exception 'Frango · banco: de los 64 asientos del primer paso hay % en ERP10. Se espera a que estén todos.', v_n; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- Cada movimiento: su línea del banco (entra, sale) y su contrapartida.
  create temp table _fr_mov on commit drop as
  select e.id, e.entry_date as fecha, e.series, e.number, b.debit as entra, b.credit as sale, ca.code as cuenta, c.debit as c_debe, c.credit as c_haber, c.concept, c.party_id,
         c.vat_book, c.tax_rate_id, c.withholding_rate_id,
         (select count(*) from public.journal_line x where x.entry_id = e.id) as lineas
    from public.journal_entry e
    join public.journal_line b on b.entry_id = e.id
    join public.company_account ba on ba.id = b.company_account_id and ba.code = '57200003'
    join public.journal_line c on c.entry_id = e.id and c.id <> b.id
    join public.company_account ca on ca.id = c.company_account_id
   where e.company_id = v_e and e.status = 'validado' and e.source_type = 'migrated' and e.entry_date between date '2026-01-01' and date '2026-09-30';

  select count(*), sum(entra), sum(sale), count(distinct fecha), sum(c_debe - c_haber) filter (where cuenta like '6%') into v_n, v_e1, v_s1, v_dias, v_g from _fr_mov;
  if v_n <> 1633 or v_e1 is distinct from 364177.66 or v_s1 is distinct from 375128.03 or v_dias <> 185 or v_g is distinct from 8957.73
     or (select count(distinct id) from _fr_mov) <> 1633 then
    raise exception 'Frango · banco: hay % movimientos en % días, entran %, salen % y en gasto %: no es lo medido.', v_n, v_dias, v_e1, v_s1, v_g;
  end if;
  if exists (select 1 from _fr_mov where lineas <> 2 or entra <> c_haber or sale <> c_debe or entra < 0 or sale < 0
                or vat_book is not null or tax_rate_id is not null or withholding_rate_id is not null
                or cuenta like '472%' or cuenta like '477%' or cuenta like '7%' or cuenta like '57200%') then
    raise exception 'Frango · banco: hay un movimiento con otra forma (más de dos líneas, IVA, ingresos u otro banco).';
  end if;
  if (select string_agg(to_char(fecha, 'DD/MM') || ':' || c_debe, ' ' order by fecha) from _fr_mov where cuenta like '4751%') is distinct from '20/01:373.08 20/04:670.76 20/07:380.05' then
    raise exception 'Frango · banco: los pagos del 111 no son los tres medidos.';
  end if;

  -- 1 · Un asiento por día. ----------------------------------------------------------------------------------------------------
  for r in
    select m.fecha, array_agg(m.id) as origen,
           jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'cuenta', case when m.cuenta like '6%' then '55500000' else m.cuenta end, 'debe', m.c_haber, 'haber', m.c_debe, 'comun', true, 'tercero_id', m.party_id,
             'concepto', left(format('Anula %s/%s · ', m.series, m.number) || case when m.cuenta like '6%' then 'gasto, al 4T · ' else '' end || coalesce(m.concept, ''), 200),
             'retencion', case when m.cuenta like '4751%' then jsonb_build_object('modelo', '111', 'periodo',
                            case extract(month from m.fecha) when 1 then '2025-4T' when 4 then '2026-1T' when 7 then '2026-2T' end) end)) order by m.series, m.number)
           || (case when sum(m.sale) > 0 then jsonb_build_array(jsonb_build_object('cuenta', '57200003', 'debe', sum(m.sale), 'haber', 0, 'comun', true,
                 'concepto', format('Pagos de otra sociedad, fuera (%s)', count(*) filter (where m.sale > 0)))) else '[]'::jsonb end)
           || (case when sum(m.entra) > 0 then jsonb_build_array(jsonb_build_object('cuenta', '57200003', 'debe', 0, 'haber', sum(m.entra), 'comun', true,
                 'concepto', format('Cobros de otra sociedad, fuera (%s)', count(*) filter (where m.entra > 0)))) else '[]'::jsonb end) as lineas
      from _fr_mov m group by m.fecha order by m.fecha
  loop
    v_entry := (public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', r.fecha, 'series', 4, 'concepto', 'Fuera el banco de otra sociedad, ' || to_char(r.fecha, 'DD/MM'), 'source_type', 'manual',
                         'confianza', 'seguro', 'porque', v_porque, 'razones', '[]'::jsonb),
      r.lineas, '{}'::jsonb, v_quien, null) ->> 'id')::uuid;
    perform public._journal_entry_validar(v_entry, v_quien);
    insert into public.conta_respaldo_jqgk4a_frango (paso, origen, entry_id) select 'banco', x, v_entry from unnest(r.origen) x;
  end loop;

  -- 2 · El gasto, en el 4T. ----------------------------------------------------------------------------------------------------
  select (public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', '2026-10-01', 'series', 4, 'concepto', 'Gasto de otra sociedad, enero a septiembre', 'source_type', 'manual',
                         'confianza', 'seguro', 'porque', v_porque || ' Lo que afecta a impuestos, con fecha del 4T.', 'razones', '[]'::jsonb),
      jsonb_build_array(jsonb_build_object('cuenta', '55500000', 'debe', sum(g.importe), 'haber', 0, 'comun', true, 'concepto', 'Gasto de otra sociedad, enero a septiembre'))
        || jsonb_agg(jsonb_build_object('cuenta', g.cuenta, 'debe', greatest(-g.importe, 0), 'haber', greatest(g.importe, 0), 'comun', true,
                                        'concepto', format('No es gasto de aquí (%s mov., ene-sep)', g.n)) order by g.cuenta),
      '{}'::jsonb, v_quien, null) ->> 'id')::uuid into v_entry
    from (select cuenta, sum(c_debe - c_haber) as importe, count(*) as n from _fr_mov where cuenta like '6%' group by cuenta) g;
  perform public._journal_entry_validar(v_entry, v_quien);
  insert into public.conta_respaldo_jqgk4a_frango (paso, origen, entry_id) select 'gasto', id, v_entry from _fr_mov where cuenta like '6%';

  -- Lo que ha salido. ----------------------------------------------------------------------------------------------------------
  select count(distinct b.entry_id) into v_n from public.conta_respaldo_jqgk4a_frango b join public.journal_entry e on e.id = b.entry_id and e.status = 'validado' and e.source_type = 'manual'
   where b.paso in ('banco', 'gasto');
  if v_n <> 186 then raise exception 'Frango · banco: salen % asientos y no 186.', v_n; end if;
  -- La 57200003, a cero cada día; y cada contrapartida que no es gasto, lo contrario de lo que tenía.
  if exists (select 1 from public.journal_line l join public.journal_entry e on e.id = l.entry_id join public.company_account a on a.id = l.company_account_id
              where e.company_id = v_e and e.status = 'validado' and a.code = '57200003' and e.entry_date between date '2026-01-01' and date '2026-10-31'
              group by e.entry_date having sum(l.debit - l.credit) <> 0) then
    raise exception 'Frango · banco: la 57200003 no queda a cero todos los días.';
  end if;
  if exists (select 1 from (select case when m.cuenta like '6%' then '55500000' else m.cuenta end c, sum(m.c_debe - m.c_haber) s from _fr_mov m group by 1) o
              full join (select a.code c, sum(l.debit - l.credit) s from public.journal_line l join public.company_account a on a.id = l.company_account_id
                          where l.entry_id in (select entry_id from public.conta_respaldo_jqgk4a_frango where paso = 'banco') and a.code <> '57200003' group by a.code) n on n.c = o.c
             where coalesce(o.s, 0) + coalesce(n.s, 0) <> 0) then
    raise exception 'Frango · banco: hay una contrapartida que no queda al revés de como estaba.';
  end if;
  select string_agg(x.c || ':' || x.s, ' ' order by x.c) into v_saldos from (
    select a.code c, sum(l.debit - l.credit) s from public.journal_line l join public.journal_entry e on e.id = l.entry_id join public.company_account a on a.id = l.company_account_id
     where e.company_id = v_e and e.status = 'validado' and e.entry_date between date '2026-01-01' and date '2026-09-30'
       and a.code in ('43000000', '46500000', '47600000', '52000000', '55100000', '57200003') group by a.code) x;
  if v_saldos is distinct from '43000000:198728.01 46500000:-4906.10 47600000:-4720.82 52000000:72.25 55100000:31774.66 57200003:0.00' then
    raise exception 'Frango · banco: los saldos no son los esperados: %', v_saldos;
  end if;
  raise notice 'Frango · banco: 1.633 movimientos fuera en 185 días (364.177,66 de cobros y 375.128,03 de pagos) y 8.957,73 de gasto en el 4T.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
