-- supabase/migrations/20261229T2000_d5szpu_alt11_iva_varias_cuentas.sql
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261229_d5szpu_alt11_iva_varias_cuentas_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261229_d5szpu_alt11_iva_varias_cuentas_prueba.sql
-- (Las dos: solo se apaga y se enciende su candado de «inalterable» en esta transacción, como la 20261226T1310.)
--
-- ALT11 · LAS FACTURAS CON CADA TIPO DE I.V.A. EN SU CUENTA QUE EL ALTA DE SOCIEDADES DEJÓ FUERA DEL LIBRO. El programa se arregló en el PR 1934.
--   En ERP10 hay facturas con dos o tres cuotas, cada una en su cuenta (47200021, 47200010, 47700004…). El alta las metía con su asiento y su factura, pero sus
--   apuntes de I.V.A. sin tipo, y no iban al libro: ni el 303 ni el 390 las contaban. Aquí, en las sociedades ya dentro y desde la fecha de abajo:
--   1 · Cada apunte 472 o 477 lleva su tipo, su base y su libro. En las compras, los de su factura (supplier_invoice_tax); en las ventas, los que ERP10 da por tipo,
--       apuntados por el cuadre (conta_erp10_cuadre_diferencia, detalle o valor_erp10). Solo si casan todos, uno a uno y al céntimo.
--   2 · Su línea del libro la hace la función de siempre.
--   3 · La cadena de huellas, vuelta a encadenar desde el primer asiento que cambia de cada sociedad. Antes tiene que cuadrar entera, y después también.
--   4 · Las compras cuyo asiento lleva la retención (4751) y su factura no. Con el importe solo no se sabe de qué es (alquiler y capital son los dos del 19 %): se pone
--       únicamente el alquiler, y si la sociedad tiene otro igual (misma cuenta 4751, base y retención) en la 621 y el total ya la descuenta. Las demás se quedan como están y se dicen.
--   Una compra con un tipo que Sumied no tiene (el 5 %) se queda como está, y se dice.
-- Ni un asiento, ni una fecha, ni un importe, ni el saldo de una cuenta cambia: se comprueba al final. PARA, sin tocar nada, si queda alguna del I.V.A. que no case.
-- Fuera de producción (sin sociedades dadas de alta) no hace nada. Se puede pasar dos veces. Ni nombres ni N.I.F. aquí (T11).
--
-- autorizo: 20261229T2000_d5szpu_alt11_iva_varias_cuentas.sql (Julio, 24/12 0:30: «ok a lo de sociedades, adelante on ello»; 19/12 17:58: los hilos aplican solos;
-- 29/12 8:04, a hacerlo también en 2025: «si hay que corregirlo, la norma es igual sumied a cegid»). Ningún periodo presentado en Sumied: los candados no miran los asientos traídos, así que se comprueba aquí y para.
-- destruye: update en journal_line (tipo, base y libro; la retención), en supplier_invoice (la retención que ya está en su asiento) y en journal_entry (solo la huella), con su respaldo (conta_respaldo_d5szpu_iva_cuentas). Las líneas del
-- libro se añaden; las que ya tenga una de esas facturas se rehacen iguales. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261229T2000_d5szpu_alt11_iva_varias_cuentas.down.sql

create table if not exists public.conta_respaldo_d5szpu_iva_cuentas (
  tabla text not null, fila uuid not null, antes jsonb, at timestamptz not null default now(), primary key (tabla, fila));
comment on table public.conta_respaldo_d5szpu_iva_cuentas is
  'ALT11 · Las facturas con cada tipo de I.V.A. en su cuenta: qué apuntes estaban sin tipo, las huellas de antes y las líneas del libro añadidas por la 20261229T2000. Solo para su vuelta atrás.';
alter table public.conta_respaldo_d5szpu_iva_cuentas enable row level security;
revoke all on public.conta_respaldo_d5szpu_iva_cuentas from public, anon, authenticated;

set local lock_timeout = '20s';
set local statement_timeout = '800s';   -- son unos 174.000 asientos a encadenar: con los 2 minutos de siempre se corta (57014 en el ensayo del 31/12)
set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_desde constant date := date '2025-01-01';
  v_n integer; v_mal text; v_antes text; v_despues text; v_prev text; v_ids uuid[]; v_prevs text[]; v_hashes text[]; r record; e record;
begin
  drop table if exists pg_temp._a11, pg_temp._t11, pg_temp._l11, pg_temp._w11, pg_temp._c11;
  -- Los asientos traídos con dos o más cuotas del mismo libro y ninguna línea en él, con su factura.
  create temp table _a11 on commit drop as
  select s.codigo, j.company_id c, j.id asiento, j.chain_seq, x.libro, x.n
    from public.conta_alta_sociedad s
    join public.journal_entry j on j.company_id = s.company_id and j.source_type = 'migrated' and j.status = 'validado' and j.reverses_entry_id is null and j.entry_date >= v_desde
    join lateral (select case when a.code like '472%' then 'received' else 'issued' end libro, count(*) n, count(l.vat_book) hay
                    from public.journal_line l join public.company_account a on a.id = l.company_account_id
                   where l.entry_id = j.id and a.code ~ '^47[27]' and (l.debit <> 0 or l.credit <> 0) group by 1) x on x.n > 1 and x.hay = 0
   where s.estado = 'dentro'
     and case when x.libro = 'received' then exists (select 1 from public.supplier_invoice i where i.journal_entry_id = j.id and i.company_id = j.company_id and i.discarded_at is null)
              else exists (select 1 from public.customer_invoice i where i.entry_id = j.id and i.company_id = j.company_id) end;
  -- Una compra con un tipo que Sumied no tiene (el 5 % de 2024, tecleado en 2025) se queda como está, y se dice: ni se inventa el tipo ni se lleva al libro a medias.
  with q as (delete from _a11 d where d.libro = 'received' and exists (
      select 1 from public.supplier_invoice i join public.supplier_invoice_tax t on t.supplier_invoice_id = i.id and t.vat_amount <> 0
       where i.journal_entry_id = d.asiento and i.company_id = d.c and i.discarded_at is null
         and not exists (select 1 from public.tax_rate z where z.is_system and z.treatment = 'taxed' and z.tax_system = 'iva' and z.territory = 'peninsula_baleares' and z.rate = t.vat_pct)) returning d.codigo)
  select string_agg(codigo, ', ' order by codigo) into v_mal from q;
  if v_mal is not null then raise notice 'ALT11: compras con un tipo de I.V.A. que Sumied no tiene, que se quedan fuera del libro: %.', v_mal; end if;
  -- Las compras con la retención en su asiento y sin ella en la factura: solo si la que llevan las demás de esa misma cuenta da ese importe con la base de la factura.
  create temp table _w11 on commit drop as
  select s.codigo, j.company_id c, j.id asiento, j.chain_seq, l.id linea, i.id factura, i.tax_base_total::numeric(14,2) base, l.credit - l.debit importe, w.id tipo_id, w.filed_in modelo
    from public.conta_alta_sociedad s
    join public.journal_entry j on j.company_id = s.company_id and j.source_type = 'migrated' and j.status = 'validado' and j.reverses_entry_id is null and j.entry_date >= v_desde
    join public.supplier_invoice i on i.journal_entry_id = j.id and i.company_id = j.company_id and i.discarded_at is null and i.status not in ('anulada', 'descartada')
     and i.withholding_rate_id is null and i.withholding_amount is null and i.withholding_base is null
    join public.journal_line l on l.entry_id = j.id and l.withholding_rate_id is null and l.withholding_base is null and l.withholding_model is null and l.withholding_period is null and l.credit > l.debit
    join public.company_account a on a.id = l.company_account_id and a.code like '4751%'
    join lateral (select distinct w.id, w.filed_in from public.journal_line x join public.withholding_rate w on w.id = x.withholding_rate_id and w.code = 'alquiler'
                   where x.company_account_id = l.company_account_id and x.withholding_base = i.tax_base_total and x.credit - x.debit = l.credit - l.debit
                     and exists (select 1 from public.journal_line z join public.company_account y on y.id = z.company_account_id where z.entry_id = x.entry_id and y.code like '621%')) w on true
   where s.estado = 'dentro' and round(i.grand_total, 2) = round(i.tax_base_total + i.tax_total + coalesce(i.surcharge_total, 0) - (l.credit - l.debit), 2)
     and (select count(*) from public.journal_line x join public.company_account y on y.id = x.company_account_id where x.entry_id = j.id and y.code like '4751%') = 1
     and (select count(*) from public.supplier_invoice x where x.journal_entry_id = j.id) = 1
     and not exists (select 1 from public.journal_line x join public.company_account y on y.id = x.company_account_id where x.entry_id = j.id and y.code like '66%');   -- unos intereses no son un alquiler
  if (select count(*) <> count(distinct factura) from _w11) then raise exception 'ALT11: una compra casa con dos retenciones.'; end if;
  select string_agg(codigo || ': ' || n, ', ' order by codigo) into v_mal from (
    select s.codigo, count(distinct i.id) n from public.conta_alta_sociedad s
      join public.journal_entry j on j.company_id = s.company_id and j.source_type = 'migrated' and j.status = 'validado' and j.reverses_entry_id is null and j.entry_date >= v_desde
      join public.supplier_invoice i on i.journal_entry_id = j.id and i.company_id = j.company_id and i.discarded_at is null and i.withholding_rate_id is null
      join public.journal_line l on l.entry_id = j.id and l.withholding_rate_id is null and l.credit <> l.debit join public.company_account a on a.id = l.company_account_id and a.code like '4751%'
     where s.estado = 'dentro' and not exists (select 1 from _w11 w where w.factura = i.id) group by 1) q;
  if v_mal is not null then raise notice 'ALT11: compras con la 4751 en su asiento que se quedan sin retención en la factura, por no saber de qué es: %.', v_mal; end if;
  analyze _a11; analyze _w11;
  create temp table _c11 on commit drop as select c, codigo, min(chain_seq) s, count(*) = count(chain_seq) en_cadena from (select c, codigo, chain_seq from _a11 union all select c, codigo, chain_seq from _w11) x group by 1, 2;
  if not exists (select 1 from _c11) then raise notice 'ALT11: no hay ninguna factura así. No se hace nada.'; return; end if;
  if exists (select 1 from public.conta_respaldo_d5szpu_iva_cuentas) then raise exception 'ALT11: ya se aplicó y hay facturas nuevas. Con dos pasadas no se podría volver atrás: hace falta otra migración.'; end if;
  -- Lo presentado no se toca. Los candados del libro y de las retenciones dejan pasar los asientos traídos.
  select string_agg(distinct codigo, ', ') into v_mal from (
    select d.codigo from _a11 d join public.journal_entry j on j.id = d.asiento where public.conta_iva_presentado(d.c, j.entry_date) is not null
    union all select d.codigo from _w11 d join public.journal_entry j on j.id = d.asiento where public._conta_retenciones_presentado(d.c, j.entry_date) is not null) q;
  if v_mal is not null then raise exception 'ALT11: hay facturas de un periodo ya presentado en Sumied, en %. No se toca nada.', v_mal; end if;
  -- Con 472 y 477 a la vez puede ser una autoliquidada: no es de estas.
  select string_agg(distinct codigo, ', ') into v_mal from _a11 d where exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
    where l.entry_id = d.asiento and (l.debit <> 0 or l.credit <> 0) and a.code like case when d.libro = 'received' then '477%' else '472%' end);
  if v_mal is not null then raise exception 'ALT11: hay facturas con I.V.A. soportado y repercutido a la vez, en %.', v_mal; end if;

  -- Los tramos con cuota de cada factura: tipo, base y cuota, con su signo.
  create temp table _t11 on commit drop as
  select d.asiento, t.vat_pct::numeric tipo, t.base::numeric base, t.vat_amount::numeric cuota
    from _a11 d join public.supplier_invoice i on i.journal_entry_id = d.asiento and i.company_id = d.c and i.discarded_at is null
    join public.supplier_invoice_tax t on t.supplier_invoice_id = i.id and t.vat_amount <> 0
   where d.libro = 'received'
  union all
  select d.asiento, m[2]::numeric, replace(m[1], ',', '.')::numeric, replace(m[3], ',', '.')::numeric
    from _a11 d join public.journal_entry j on j.id = d.asiento
    join lateral (select q.detalle from public.conta_erp10_cuadre_diferencia q
                   where q.company_id = d.c and q.libro = 'emitida' and q.campo = 'sin_libro' and q.resuelta_en is null and q.ejercicio = extract(year from j.entry_date)
                     and q.numero::text = j.external_number and q.detalle like 'En ERP10: %€ al %'
                     and (select count(*) from public.conta_erp10_cuadre_diferencia o where o.company_id = d.c and o.libro = 'emitida' and o.campo = 'sin_libro' and o.resuelta_en is null
                            and o.ejercicio = q.ejercicio and o.numero = q.numero) = 1) q on true
    cross join lateral regexp_matches(q.detalle, '(-?\d+,\d\d) € al (\d+(?:\.\d+)?) % \((-?\d+,\d\d) €\)', 'g') m
   where d.libro = 'issued' and replace(m[3], ',', '.')::numeric <> 0
  union all
  -- La venta que el cuadre sí empareja con el libro (ya tiene alguna línea en él, sin cuotas): ERP10 la da sumada por tipo. Si un tipo va en varios apuntes, su base se
  -- reparte según la cuota de cada uno y lo que sobra del redondeo va al mayor. El tipo del apunte es el de su cuenta; si sus cuotas no suman la de ERP10, no hay tramo y para.
  select x.asiento, x.tipo, x.b + case when x.k = 1 then x.base - sum(x.b) over (partition by x.asiento, x.tipo) else 0 end, x.cuota
    from (select y.*, round(y.base * y.cuota / y.total, 2) b
            from (select d.asiento, z.tipo, z.base, z.total, l.credit - l.debit cuota, sum(l.credit - l.debit) over (partition by d.asiento, z.tipo) suma,
                         row_number() over (partition by d.asiento, z.tipo order by abs(l.credit - l.debit) desc, l.position) k
                    from _a11 d join public.journal_entry j on j.id = d.asiento
                    join lateral (select max(q.valor_erp10) dice from public.conta_erp10_cuadre_diferencia q
                                   where q.company_id = d.c and q.libro = 'emitida' and q.campo in ('distinta', 'sin_libro') and q.resuelta_en is null
                                     and q.ejercicio = extract(year from j.entry_date) and q.numero::text = j.external_number
                                  having count(*) = 1 and min(q.campo) = 'distinta') q on true
                    cross join lateral (select m[1]::numeric tipo, replace(m[2], ',', '.')::numeric base, replace(m[3], ',', '.')::numeric total
                                          from regexp_matches(q.dice, 'base al (\d+(?:\.\d+)?) %: (-?\d+,\d\d) € · IVA al \1 %: (-?\d+,\d\d) €', 'g') m) z
                    left join (public.journal_line l join public.company_account a on a.id = l.company_account_id and a.code ~ '^477.*(04|10|21)$')
                      on l.entry_id = d.asiento and l.debit <> l.credit and right(a.code, 2)::numeric = z.tipo
                   where d.libro = 'issued' and z.total <> 0) y
           where y.suma = y.total or y.suma is null) x;   -- un tipo de ERP10 sin apunte en el asiento queda como tramo de más, y para

  analyze _c11; analyze _t11;
  -- Cada apunte con su tramo: la misma cuota, uno a uno. El tipo, el vigente o el que lo fue (el 2 y el 7,5 % de 2024, en facturas llegadas en enero de 2025).
  -- Dos cuotas iguales de tipos distintos, por cómo acaba la cuenta (…04, …10, …21); si no lo dice, para.
  create temp table _l11 on commit drop as
  with ap as (
    select d.codigo, d.c, d.asiento, d.libro, d.n, l.id linea, right(a.code, 2) acaba, case when d.libro = 'received' then l.debit - l.credit else l.credit - l.debit end cuota,
           case when l.debit + l.credit < 0 then -1 else 1 end lado, row_number() over (partition by d.asiento, l.debit - l.credit order by case when right(a.code, 2) in ('04', '10', '21') then right(a.code, 2)::integer end nulls last, l.position) k
      from _a11 d join public.journal_line l on l.entry_id = d.asiento join public.company_account a on a.id = l.company_account_id
     where (l.debit <> 0 or l.credit <> 0) and a.code like case when d.libro = 'received' then '472%' else '477%' end
  ), tr as (
    select t.*, row_number() over (partition by asiento, cuota order by tipo, base) k, count(*) over (partition by asiento) n,
           min(tipo) over (partition by asiento, cuota) = max(tipo) over (partition by asiento, cuota) claro from _t11 t
  )
  select ap.*, tr.tipo, tr.base, tr.n tramos, tr.claro, (select z.id from public.tax_rate z where z.is_system and z.treatment = 'taxed' and z.tax_system = 'iva' and z.territory = 'peninsula_baleares' and z.rate = tr.tipo
           order by z.valid_to desc nulls first limit 1) tipo_id
    from ap left join tr on tr.asiento = ap.asiento and tr.cuota = ap.cuota and tr.k = ap.k;
  analyze _l11;
  select string_agg(codigo || ': ' || n, ', ' order by codigo) into v_mal from (
    select codigo, count(distinct asiento) n from _l11 where tipo_id is null or tramos <> n or (not claro and acaba not in ('21', '10', '04')) or (acaba in ('21', '10', '04') and acaba::integer <> tipo) group by 1) q;
  if v_mal is not null then raise exception 'ALT11: hay facturas que no casan con sus tramos (%). No se toca nada.', v_mal; end if;
  if exists (select 1 from _c11 where not en_cadena) or exists (select 1 from (select c from _c11 offset 0) x where public._conta_cadena_rota(x.c) <> 0) then raise exception 'ALT11: una cadena de huellas no cuadra antes de empezar.'; end if;

  select md5(string_agg(concat_ws('|', x.company_id, x.company_account_id, x.d), ',' order by x.company_id, x.company_account_id)) into v_antes
    from (select l.company_id, l.company_account_id, sum(l.debit) || ':' || sum(l.credit) || ':' || count(*) d from public.journal_line l where l.company_id in (select c from _c11) group by 1, 2) x;

  insert into public.conta_respaldo_d5szpu_iva_cuentas (tabla, fila) select 'journal_line', linea from _l11;
  insert into public.conta_respaldo_d5szpu_iva_cuentas (tabla, fila, antes)
  select 'journal_entry', j.id, jsonb_build_object('prev_hash', j.prev_hash, 'hash', j.hash)
    from public.journal_entry j join _c11 x on x.c = j.company_id and j.chain_seq >= x.s
  on conflict do nothing;

  update public.journal_line l set tax_rate_id = z.tipo_id, tax_base = z.lado * abs(z.base), vat_book = z.libro, vat_deductible = case when z.libro = 'received' then 'yes' end
    from _l11 z where l.id = z.linea;
  -- Una venta con su parte sin I.V.A. ya en el libro: esa línea se quita y la vuelve a hacer la función con las demás (la función no toca un asiento que ya tiene alguna).
  insert into public.conta_respaldo_d5szpu_iva_cuentas (tabla, fila, antes) select 'quitado:vat_book_entry', v.id, to_jsonb(v) from public.vat_book_entry v where v.entry_id in (select asiento from _a11);
  delete from public.vat_book_entry v where v.entry_id in (select asiento from _a11);
  for r in select distinct asiento from _a11 loop perform public.conta_vat_book_desde_asiento(r.asiento); end loop;
  select string_agg(distinct d.codigo, ', ') into v_mal from _a11 d join public.vat_book_entry v on v.entry_id = d.asiento
   where public.conta_iva_presentado(d.c, public._conta_iva_dia_del_libro(v.book, v.deduction_year, v.deduction_period, v.received_date, v.issue_date, v.operation_date)) is not null;
  if v_mal is not null then raise exception 'ALT11: hay facturas que irían al libro de un periodo ya presentado en Sumied, en %. No se toca nada.', v_mal; end if;
  insert into public.conta_respaldo_d5szpu_iva_cuentas (tabla, fila) select 'añadido:vat_book_entry', v.id from public.vat_book_entry v join _a11 d on d.asiento = v.entry_id;

  insert into public.conta_respaldo_d5szpu_iva_cuentas (tabla, fila, antes)
  select t.tabla, t.fila, jsonb_build_object('tipo', w.tipo_id, 'base', w.base, 'importe', w.importe, 'modelo', w.modelo)   -- lo puesto: antes no había nada
    from _w11 w cross join lateral (values ('retencion:journal_line', w.linea), ('retencion:supplier_invoice', w.factura)) t(tabla, fila);
  update public.journal_line l set withholding_rate_id = w.tipo_id, withholding_base = w.base, withholding_model = w.modelo from _w11 w where l.id = w.linea;
  update public.supplier_invoice i set withholding_rate_id = w.tipo_id, withholding_amount = w.importe, withholding_base = w.base from _w11 w where i.id = w.factura;

  -- La cadena de cada sociedad, desde el primero que cambia hasta el último.
  for e in select c, codigo, s from _c11 loop
    select hash into v_prev from public.journal_entry where company_id = e.c and chain_seq < e.s order by chain_seq desc limit 1;
    v_ids := '{}'; v_prevs := '{}'; v_hashes := '{}';
    for r in select id, public.journal_entry_canonico(id) canonico from public.journal_entry where company_id = e.c and chain_seq >= e.s order by chain_seq loop
      v_ids := array_append(v_ids, r.id); v_prevs := array_append(v_prevs, v_prev); v_prev := public.journal_huella(v_prev, r.canonico); v_hashes := array_append(v_hashes, v_prev);
    end loop;
    update public.journal_entry j set prev_hash = h.p, hash = h.h from unnest(v_ids, v_prevs, v_hashes) h(id, p, h) where j.id = h.id;
    if public._conta_cadena_rota(e.c) <> 0 then raise exception 'ALT11: la cadena de la % no cuadra después.', e.codigo; end if;
  end loop;

  -- La comprobación: ningún saldo cambia, y en el libro hay una línea por apunte, con su cuota y su base.
  select md5(string_agg(concat_ws('|', x.company_id, x.company_account_id, x.d), ',' order by x.company_id, x.company_account_id)) into v_despues
    from (select l.company_id, l.company_account_id, sum(l.debit) || ':' || sum(l.credit) || ':' || count(*) d from public.journal_line l where l.company_id in (select c from _c11) group by 1, 2) x;
  if v_despues is distinct from v_antes then raise exception 'ALT11: ha cambiado el saldo de alguna cuenta.'; end if;
  select count(*) into v_n from _l11 z left join public.vat_book_entry v on v.line_id = z.linea and v.book = z.libro and v.tax_amount = z.cuota and v.tax_base = z.base and v.tax_rate = z.tipo and v.voided_at is null where v.id is null;
  if v_n <> 0 or (select count(*) from public.vat_book_entry v join _a11 d on d.asiento = v.entry_id)
      <> (select count(*) from _l11) + (select count(*) from public.conta_respaldo_d5szpu_iva_cuentas b join _a11 d on d.asiento = (b.antes->>'entry_id')::uuid where b.tabla = 'quitado:vat_book_entry')
     or exists (select 1 from public.conta_respaldo_d5szpu_iva_cuentas b left join public.vat_book_entry v on v.line_id = (b.antes->>'line_id')::uuid
                 where b.tabla = 'quitado:vat_book_entry' and (to_jsonb(v) - 'id' - 'created_at' - 'updated_at') is distinct from (b.antes - 'id' - 'created_at' - 'updated_at')) then raise exception 'ALT11: el libro no ha quedado como las facturas (% apuntes).', v_n; end if;
  for r in select libro, count(distinct asiento) n, count(distinct c) soc, sum(base) base, sum(cuota) cuota from _l11 group by 1 order by 1 loop
    raise notice 'ALT11: % facturas (%) de % sociedades, al libro: % € de base y % € de cuota. Ningún saldo cambia y las cadenas cuadran.', r.n, r.libro, r.soc, r.base, r.cuota;
  end loop;
  -- Lo que ERP10 da sin cuota (0 %, exento) en una de estas y no está en el libro: se dice, no se inventa.
  select string_agg(codigo || ': ' || n, ', ' order by codigo) into v_mal from (
    select d.codigo, count(distinct d.asiento) n from _a11 d join public.journal_entry j on j.id = d.asiento
     where not exists (select 1 from public.vat_book_entry v where v.entry_id = d.asiento and v.book = d.libro and v.tax_amount = 0 and v.voided_at is null)
       and (exists (select 1 from public.supplier_invoice i join public.supplier_invoice_tax t on t.supplier_invoice_id = i.id
                     where d.libro = 'received' and i.journal_entry_id = d.asiento and i.company_id = d.c and i.discarded_at is null and t.vat_amount = 0 and t.base <> 0)
         or exists (select 1 from public.conta_erp10_cuadre_diferencia q where d.libro = 'issued' and q.company_id = d.c and q.libro = 'emitida' and q.campo in ('sin_libro', 'distinta') and q.resuelta_en is null
                     and q.ejercicio = extract(year from j.entry_date) and q.numero::text = j.external_number
                     and (q.detalle ~ '\(-?0,00 €\)' or q.valor_erp10 ~ 'IVA al \d+(\.\d+)? %: -?0,00 €'))) group by 1) q;
  if v_mal is not null then raise notice 'ALT11: facturas con una parte sin cuota en ERP10 que no está en el libro: %.', v_mal; end if;
  select count(*) || ' facturas, ' || coalesce(sum(importe), 0) || ' €' into v_mal from _w11;
  raise notice 'ALT11: retención puesta en su factura: %.', v_mal;
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
