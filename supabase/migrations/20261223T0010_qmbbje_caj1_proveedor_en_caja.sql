-- supabase/migrations/20261223T0010_qmbbje_caj1_proveedor_en_caja.sql
-- cambia: public.conta_estimacion_traer_erp10 · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public.conta_impuesto_303_calcular · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public.conta_impuesto_303_desde_libro · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public._conta_303_libro_por_casilla · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public._conta_390_lineas · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public.conta_impuesto_390_casillas · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public.tax_return_check · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
--
-- CAJ1 · LAS FACTURAS DE UN PROVEEDOR ACOGIDO AL CRITERIO DE CAJA, EN EL 303 Y EL 390 DE UN AUTÓNOMO EN ESTIMACIÓN. Medido en ERP10 el
-- 22/12 (sonda caj1): de 364 autónomos leídos por el semáforo, ninguno está acogido (0 emitidas con CriterioCaja); tres reciben facturas
-- de un proveedor acogido (la marca CriterioCaja de la recibida): 9 y 1 de 2025 y 5 de 2026, todas sin fecha de pago. Hasta hoy Sumied
-- no leía la marca y las deducía por la fecha de la factura. El régimen propio del autónomo (el que cobra y declara al cobrar) no se
-- construye: sigue parado en el 303 («La empresa está en el criterio de caja»), porque no lo usa nadie.
-- La ley (arts. 163 terdecies a sexiesdecies de la Ley 37/1992 e instrucciones del 303 y del 390), para quien recibe esas facturas:
--   · su I.V.A. se deduce al PAGARLAS y, si no se pagan, el 31 de diciembre del año siguiente al de la operación;
--   · en el 303 del periodo de la factura, su base y su cuota van a la [74] y la [75] (informativas); en el 390, a la [656] y la [657];
--   · no alcanza a las intracomunitarias ni a la inversión del sujeto pasivo.
-- Un pago a medias no deduce hasta que se completa (la ley deja deducir la parte pagada: se deduce después, nunca de más).
--
-- LO PRESENTADO NO SE MUEVE, factura a factura (_conta_303_caja_docs): lo que un 303 presentado dedujo de ella por su fecha, así se queda;
-- lo que ya dedujo al pagarse no se deduce otra vez aunque cambie su fecha de pago; y lo que no llevó pasa al primer 303 abierto. Cada
-- 303 guarda en «Lo comprobado» las que deduce («deducidas») y las que esperan («pendientes»). 2025, igual que hasta hoy; y de enero a septiembre de 2026,
-- sin un 303 presentado en Sumied que diga otra cosa, se dan por deducidas por su fecha (su plazo ya pasó).
--
-- AÑADE: la columna conta_estimacion_erp10_tipo.criterio_caja (la marca de ERP10; falso) y las funciones
-- _conta_303_presentado_en, _conta_303_caja_docs, _conta_303_caja_apuntes y conta_impuesto_303_caja.
-- CAMBIA en caliente, misma firma (regla 2), por sustitución de texto medido en producción el 22/12 (cada trozo, las veces dichas; si
-- no, para) y con respaldo: las siete funciones de arriba; y la lista de claves de tax_return_check (una más: «cash_basis_supplier»).
-- El apunte de la recibida sigue en su fecha, con su base y su cuota y 0 deducible: el 347, el 349 y las reglas de modelos no cambian.
-- Ninguna fila cambia: la marca nace en falso y se rellena con «Traer de ERP10». Nada en el camino del pedido.
-- Va encima de PRO1 (1900): para deshacer PRO1, antes esta.
-- Se puede pasar dos veces (if not exists; las funciones con la marca «CAJ1» no se tocan).
-- Vuelta atrás: supabase/vuelta-atras/20261223T0010_qmbbje_caj1_proveedor_en_caja.down.sql

-- 1 · El dato ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_estimacion_erp10_tipo add column if not exists criterio_caja boolean not null default false;
comment on column public.conta_estimacion_erp10_tipo.criterio_caja is
  'CAJ1 · La marca CriterioCaja de ERP10 en la recibida: su proveedor está en el criterio de caja y su I.V.A. se deduce al pagarla.';

-- 2 · Las funciones nuevas ────────────────────────────────────────────────────────────────────────────────────────────────────
-- El 303 presentado que cubre un día (con la cadencia que tuviera), y si lo presentado es lo que calculó Sumied (guarda sus líneas) o es de
-- fuera: sin calcular aquí, con las casillas de su justificante, o sin la [74] cuando el borrador de Sumied llevaba facturas en caja.
create or replace function public._conta_303_presentado_en(p_company uuid, p_dia date, out ret uuid, out desde date, out hasta date, out de_sumied boolean)
language sql stable security definer set search_path = public as $$
  select t.id, f.desde, f.hasta,
         exists (select 1 from public.tax_return_check k where k.tax_return_id = t.id and k.check_key = 'book_vs_303')
         and not exists (select 1 from public.tax_return_box b where b.tax_return_id = t.id and b.origin = 'justificante' and b.box in ('27', '28', '29', '45', '46', '71'))
         and (exists (select 1 from public.tax_return_box b where b.tax_return_id = t.id and b.box = '74' and coalesce(b.value, 0) <> 0)
              or not exists (select 1 from public.tax_return_line l where l.tax_return_id = t.id and l.vat_book_entry_id is null and l.frozen ->> 'deducida_porque' = 'criterio_caja'))
    from public.tax_return t cross join lateral public.conta_impuesto_periodo_fechas(t.fiscal_year, t.period) f
   where t.company_id = p_company and t.form_code = '303' and t.fiscal_year = extract(year from p_dia)::int and t.sequence = 1
     and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded') and p_dia between f.desde and f.hasta
   order by t.period limit 1
$$;
revoke all on function public._conta_303_presentado_en(uuid, date) from public, anon, authenticated;
grant execute on function public._conta_303_presentado_en(uuid, date) to service_role;

-- Las recibidas que van en criterio de caja, una a una: sus claves de ERP10, su día, lo que llevan y el día en que se deducen. Aquí, y
-- solo aquí, se decide:
--   · la que un 303 presentado ya dedujo al pagarse (su lista «deducidas»), en caja y en ese 303, cambie lo que cambie su pago o su marca;
--   · si el 303 de su periodo está presentado y lo calculó Sumied, manda lo que llevó de ella: deducida por su fecha, así se queda; en caja,
--     sigue en caja aunque en ERP10 le quiten la marca;
--   · si no estaba en él (llegó tarde), manda el siguiente 303 presentado de ese año, que la regularizó: por su fecha, así se queda; en
--     caja (su lista «pendientes»), sigue en caja. Si ninguno la vio, no se ha deducido: por la marca;
--   · si su periodo se presentó fuera, en caja solo si llevó la [74];
--   · si no consta presentado, por la marca; las de antes del 01/10/2026, no: su plazo pasó y, sin constancia, se dan por deducidas por fecha.
-- Se deduce el día del pago completo o el 31/12 del año siguiente; y si ese periodo ya está presentado y no la llevó, en el primero
-- abierto. Una factura descartada y traída otra vez es la misma (N.I.F., número y fecha): lo que se dedujo de ella, deducido está.
create or replace function public._conta_303_caja_docs(p_company uuid)
returns table (doc uuid, claves text[], dia date, base numeric, cuota numeric, inversion boolean, cobro date, pagada date, deduce date)
language plpgsql stable security definer set search_path = public as $$
declare s record; t record; n record; u record; v_ids uuid[]; v_llega timestamptz; v_porque text; v_hay boolean; v_si boolean;
begin
  if not exists (select 1 from public.conta_estimacion_erp10_tipo k where k.company_id = p_company and k.criterio_caja)
     and not exists (select 1 from public.tax_return_check k where k.company_id = p_company and k.check_key = 'cash_basis_supplier') then return; end if;
  if not public._conta_303_estimacion(p_company) then return; end if;
  for s in
    with c as (
      select x.documento_id as id from public.conta_estimacion_erp10_tipo k
        join public.conta_estimacion_erp10 x on x.company_id = k.company_id and x.ejercicio = k.ejercicio and x.actividad = k.actividad and x.numero = k.numero
       where k.company_id = p_company and k.criterio_caja and x.tipo = 'recibida'
      union
      select l.supplier_invoice_id from public.tax_return_check k join public.tax_return_line l on l.tax_return_id = k.tax_return_id
       where k.company_id = p_company and k.check_key = 'cash_basis_supplier' and l.vat_book_entry_id is null and l.frozen ->> 'deducida_porque' = 'criterio_caja'
      union
      select z.id::uuid from public.tax_return_check k
        cross join lateral jsonb_array_elements_text(coalesce(k.detail -> 'deducidas', '[]') || coalesce(k.detail -> 'pendientes', '[]')) z(id)
       where k.company_id = p_company and k.check_key = 'cash_basis_supplier'
    )
    select si.id, si.issuer_tax_id as nif, si.invoice_number as numero, si.created_at, si.invoice_date as dia, si.tax_total as cuota, coalesce(si.grand_total, 0) as total, m.claves, coalesce(m.marcada, false) as marcada,
           -- la base, como en los apuntes del 303: un tramo exento de una factura con I.V.A. no cuenta (ALT8c)
           case when exists (select 1 from public.supplier_invoice_tax z where z.supplier_invoice_id = si.id and z.account_id = si.account_id
                                and coalesce(z.vat_pct, 0) = 0 and coalesce(z.vat_amount, 0) = 0 and coalesce(z.surcharge_amount, 0) = 0 and z.base <> 0)
                then coalesce((select sum(z.base) from public.supplier_invoice_tax z where z.supplier_invoice_id = si.id and z.account_id = si.account_id
                                and not (coalesce(z.vat_pct, 0) = 0 and coalesce(z.vat_amount, 0) = 0 and coalesce(z.surcharge_amount, 0) = 0)), 0)
                else coalesce(si.tax_base_total, 0) end as base,
           exists (select 1 from public.conta_estimacion_bien bi where bi.account_id = si.account_id and bi.company_id = si.company_id
                      and bi.factura_compra = si.invoice_number and bi.fecha_compra = si.invoice_date) as inversion,
           g.cobro_fecha, g.cobro_importe
      from c join public.supplier_invoice si on si.id = c.id and si.company_id = p_company
      join public.conta_estimacion_grupo g on g.account_id = si.account_id and g.company_id = si.company_id and g.documento = 'recibida' and g.documento_id = si.id
      -- su marca, la de su primer número del último año, como el TipoFactura en los apuntes; y todas sus claves de ERP10
      cross join lateral (select array_agg(x.ejercicio || '/' || x.actividad || '/' || x.numero) as claves,
                                 (array_agg(k.criterio_caja order by x.ejercicio desc, x.numero) filter (where k.numero is not null))[1] as marcada,
                                 (array_agg(k.recargo_eq order by x.ejercicio desc, x.numero) filter (where k.numero is not null))[1] as recargo_eq,
                                 (array_agg(k.tipo_factura order by x.ejercicio desc, x.numero) filter (where k.numero is not null))[1] as tipo
                            from public.conta_estimacion_erp10 x
                            left join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio and k.actividad = x.actividad and k.numero = x.numero
                           where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = 'recibida' and x.documento_id = si.id) m
     where si.invoice_date >= '2026-01-01' and si.discarded_at is null and si.status not in ('anulada', 'descartada')
       -- El régimen no alcanza a la autoliquidada; un abono, la de recargo y la que no va al 303, como siempre.
       and si.tax_total > 0 and si.doc_kind is distinct from 'credit_note' and coalesce(si.surcharge_total, 0) = 0 and not coalesce(m.recargo_eq, false)
       and not coalesce(si.exclude_from_vat_return, false) and not coalesce(si.deduction_rectification, false)
       and coalesce(m.tipo, -1) not in (3, 5, 7)
       and (coalesce(m.tipo, -1) = 1 or abs(coalesce(si.grand_total, 0) - (coalesce(si.tax_base_total, 0) - coalesce(si.withholding_amount, 0))) >= 0.02)
       and not exists (select 1 from public.vat_book_entry v where v.account_id = si.account_id and v.source_type = 'supplier_invoice' and v.source_id = si.id and v.voided_at is null)
  loop
    -- Ella y, si se descartó y se volvió a traer, las de antes.
    select array_agg(o.id) || s.id, least(min(o.created_at), s.created_at) into v_ids, v_llega from public.supplier_invoice o
     where o.company_id = p_company and o.id <> s.id and (o.discarded_at is not null or o.status in ('anulada', 'descartada'))
       and nullif(btrim(s.nif), '') is not null and o.issuer_tax_id = s.nif and nullif(btrim(s.numero), '') is not null and o.invoice_number = s.numero and o.invoice_date = s.dia;
    -- ¿La dedujo ya al pagarse un 303 presentado?
    u := null;
    select f.desde, f.hasta into u from public.tax_return_check k join public.tax_return r on r.id = k.tax_return_id
      cross join lateral public.conta_impuesto_periodo_fechas(r.fiscal_year, r.period) f
     where k.company_id = p_company and k.check_key = 'cash_basis_supplier' and k.detail -> 'deducidas' ?| v_ids::text[] and r.form_code = '303' and r.sequence = 1
       and r.status in ('filed', 'booked', 'paid', 'offset', 'refunded') order by f.hasta limit 1;
    -- ¿Va en caja?
    select * into t from public._conta_303_presentado_en(p_company, s.dia);
    select true, l.frozen ->> 'deducida_porque' into v_hay, v_porque from public.tax_return_line l
     where l.tax_return_id = t.ret and l.supplier_invoice_id = any (v_ids) and l.vat_book_entry_id is null limit 1;
    if u.hasta is not null then v_si := true;
    elsif v_hay and t.de_sumied then v_si := v_porque is not distinct from 'criterio_caja';
    elsif t.ret is not null and exists (select 1 from public.tax_return_check k join public.tax_return r on r.id = k.tax_return_id
            cross join lateral public.conta_impuesto_periodo_fechas(r.fiscal_year, r.period) f cross join lateral public._conta_303_presentado_en(p_company, f.desde) q
           where k.company_id = p_company and k.check_key = 'cash_basis_supplier' and k.detail -> 'pendientes' ?| v_ids::text[] and r.form_code = '303' and q.ret = r.id and q.de_sumied) then v_si := true;
    elsif t.ret is not null and exists (select 1 from public.tax_return r cross join lateral public.conta_impuesto_periodo_fechas(r.fiscal_year, r.period) f
            cross join lateral public._conta_303_presentado_en(p_company, f.desde) q
           where r.company_id = p_company and r.form_code = '303' and r.fiscal_year = extract(year from s.dia)::int and r.period ~ '^[2-4]T$' and r.sequence = 1
             and r.status in ('filed', 'booked', 'paid', 'offset', 'refunded') and f.desde > t.hasta and r.calculated_at >= v_llega and q.ret = r.id and q.de_sumied) then v_si := false;
    elsif not s.marcada then v_si := false;
    elsif t.ret is null then v_si := s.dia >= '2026-10-01';
    elsif not t.de_sumied then v_si := exists (select 1 from public.tax_return_box b where b.tax_return_id = t.ret and b.box = '74' and coalesce(b.value, 0) <> 0);
    else v_si := true; end if;
    if not v_si then continue; end if;
    doc := s.id; claves := coalesce(s.claves, '{}'); dia := s.dia; base := s.base; cuota := s.cuota; inversion := s.inversion; cobro := s.cobro_fecha;
    -- Pagada entera: con fecha y, si se sabe cuánto, al menos su total.
    pagada := case when s.cobro_importe is null or abs(s.cobro_importe) >= abs(s.total) - 0.005 then s.cobro_fecha end;
    deduce := make_date(extract(year from s.dia)::int + 1, 12, 31);
    if pagada is not null then deduce := least(greatest(pagada, s.dia), deduce); end if;
    select * into n from public._conta_303_presentado_en(p_company, deduce);
    if u.hasta is not null then
      -- En ese se queda; salvo que su periodo se presentara fuera y ese solo la regularizara.
      if deduce not between u.desde and u.hasta and not (n.ret is not null and not n.de_sumied and deduce < u.desde and extract(year from deduce) = extract(year from u.desde)) then
        deduce := u.hasta;
      end if;
    elsif n.ret is not null and n.de_sumied then
      -- Tocaba en uno ya presentado que no la llevó: al primero abierto.
      while n.ret is not null loop
        deduce := n.hasta + 1;
        select * into n from public._conta_303_presentado_en(p_company, deduce);
      end loop;
    end if;
    return next;
  end loop;
end $$;
revoke all on function public._conta_303_caja_docs(uuid) from public, anon, authenticated;
grant execute on function public._conta_303_caja_docs(uuid) to service_role;

-- Las que se deducen entre dos días, como apuntes del libro (con todo su I.V.A. deducible): para el 390.
create or replace function public._conta_303_caja_apuntes(p_company uuid, p_desde date, p_hasta date)
returns setof public.vat_book_entry
language sql stable security definer set search_path = public as $$
  select w.* from public._conta_303_caja_docs(p_company) d join public.supplier_invoice si on si.id = d.doc
    cross join lateral jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
      'account_id', si.account_id, 'company_id', si.company_id, 'book', case when d.inversion then 'investment' else 'received' end, 'invoice_type', 'F1',
      'number', si.invoice_number, 'issue_date', si.invoice_date, 'received_date', si.invoice_date, 'counterpart_tax_id', si.issuer_tax_id,
      'counterpart_name', si.issuer_name, 'counterpart_country', 'ES', 'operation_key', '01', 'tax_base', d.base, 'tax_amount', d.cuota,
      'deductible_amount', d.cuota, 'surcharge_amount', 0, 'deductible_later', false, 'reverse_charge', false, 'investment_good', d.inversion,
      'source_type', 'supplier_invoice', 'source_id', si.id)) w
   where d.deduce between p_desde and p_hasta
$$;
revoke all on function public._conta_303_caja_apuntes(uuid, date, date) from public, anon, authenticated;
grant execute on function public._conta_303_caja_apuntes(uuid, date, date) to service_role;

-- Las casillas del periodo: [74]/[75], las facturas de este periodo; [28]/[29] (o [30]/[31]), las que se deducen en él, sean de cuando sean.
create or replace function public.conta_impuesto_303_caja(p_company uuid, p_year integer, p_period text)
returns table (caja text, valor numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_desde date; v_hasta date;
begin
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, mira sus impuestos.' using errcode = '42501';
  end if;
  select f.desde, f.hasta into v_desde, v_hasta from public.conta_impuesto_periodo_fechas(p_year, p_period) f;
  return query
  select k.c, sum(k.v) from public._conta_303_caja_docs(p_company) d
    cross join lateral (values ('74'::text, d.base, d.dia), ('75', d.cuota, d.dia), (case when d.inversion then '30' else '28' end, d.base, d.deduce),
                               (case when d.inversion then '31' else '29' end, d.cuota, d.deduce)) k(c, v, cuando)
   where k.cuando between v_desde and v_hasta
   group by k.c having sum(k.v) <> 0;
end $$;
revoke all on function public.conta_impuesto_303_caja(uuid, integer, text) from public, anon;
grant execute on function public.conta_impuesto_303_caja(uuid, integer, text) to authenticated, service_role;

-- 3 · Una clave más en «Lo comprobado» ────────────────────────────────────────────────────────────────────────────────────────
do $$
declare v_viva text := (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conname = 'tax_return_check_check_key_check' and c.conrelid = 'public.tax_return_check'::regclass);
begin
  -- Si otra rama añadió una clave después de medir, no se le quita.
  if (select count(*) from regexp_matches(v_viva, '''[a-z0-9_]+''', 'g')) <> 38 + (strpos(v_viva, '''cash_basis_supplier''') > 0)::int then
    raise exception 'CAJ1: la lista de claves de tax_return_check no es la medida: no se toca. %', v_viva;
  end if;
end $$;
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization', 'cut_390', 'missing_303_390',
  'unmapped_390', 'payees_347_nif', 'payees_347_province', 'excluded_347', 'sum_347_vs_book', 'eu_349_vs_303', 'eu_349_nif', 'eu_349_key',
  'eu_349_sales', 'eu_349_correction', 'eu_349_isp_eu', 'eu_349_cadence', 'eu_349_roi', 'eu_349_nif_form', 'prorrata',
  'cash_basis_supplier'   -- CAJ1
]));

-- 4 · Las funciones que cambian ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function pg_temp.caj1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'CAJ1: no está %.', p_firma; end if;
  if strpos(v_def, 'CAJ1') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'CAJ1: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261223T0010_qmbbje_caj1_proveedor_en_caja');
  execute v_def;
end $$;

-- 4a · Traer de ERP10: la marca, junto a las otras (también de las ya traídas).
select pg_temp.caj1_cambiar('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  array['recargo_eq, gasto, prorrata /* PRO1 */)', 'recargo_eq, gasto, prorrata /* PRO1 */, criterio_caja /* CAJ1 */)', '1'],
  array['coalesce((r->>''prorrata'')::boolean, false))', 'coalesce((r->>''prorrata'')::boolean, false), coalesce((r->>''criterio_caja'')::boolean, false))', '1'],
  array['prorrata = excluded.prorrata, medido_en = now()', 'prorrata = excluded.prorrata, criterio_caja = excluded.criterio_caja, medido_en = now()', '1'],
  array['public.conta_estimacion_erp10_tipo.prorrata)', 'public.conta_estimacion_erp10_tipo.prorrata, public.conta_estimacion_erp10_tipo.criterio_caja)', '1'],
  array['excluded.gasto, excluded.prorrata);', 'excluded.gasto, excluded.prorrata, excluded.criterio_caja);', '1']
]);

-- 4b · Los apuntes del 303: la recibida en criterio de caja sigue en su fecha con 0 deducible; lo deducido lo pone conta_impuesto_303_caja.
select pg_temp.caj1_cambiar('public.conta_impuesto_303_apuntes(uuid,integer,text)', array[
  array['v_pt text; v_pp numeric;   -- PRO1' || chr(10), 'v_pt text; v_pp numeric;   -- PRO1' || chr(10) ||
        '  v_caja uuid[];   -- CAJ1' || chr(10), '1'],
  array['  select p.tipo, p.provisional into v_pt, v_pp from public._conta_prorrata(p_company, p_year) p;' || chr(10),
        '  select p.tipo, p.provisional into v_pt, v_pp from public._conta_prorrata(p_company, p_year) p;' || chr(10) ||
        '  -- CAJ1 · Las de un proveedor en criterio de caja: su apunte, en su fecha y sin deducir (lo decide _conta_303_caja_docs).' || chr(10) ||
        '  select array_agg(d.doc) into v_caja from public._conta_303_caja_docs(p_company) d where d.dia between v_desde and v_hasta;' || chr(10), '1'],
  array['''deductible_amount'', case when pp.pct is null then', '''deductible_amount'', case when coalesce(si.id = any (v_caja), false) then 0 when pp.pct is null then', '1'],
  array['when tp.recargo_eq then ''recargo_equivalencia'' when pp.pct is not null', 'when tp.recargo_eq then ''recargo_equivalencia'' when coalesce(si.id = any (v_caja), false) then ''criterio_caja'' when pp.pct is not null', '1']
]);

-- 4c · El cálculo: sus casillas, y dicho en «Lo comprobado».
select pg_temp.caj1_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)', array[
  array['  if coalesce(p.vat_cash_basis, false) then v_no :=',
        '  -- CAJ1 · Prorrata y proveedor en criterio de caja a la vez: nadie lo tiene; se dice y no se calcula a medias.' || chr(10) ||
        '  if v_est and exists (select 1 from public._conta_prorrata(p_company, p_year)) and exists (select 1 from public.conta_impuesto_303_caja(p_company, p_year, p_period)) then' || chr(10) ||
        '    v_no := v_no || jsonb_build_object(''motivo'', ''caja_y_prorrata'', ''texto'', ''La empresa aplica prorrata y tiene facturas de un proveedor en criterio de caja: Sumied todavía no declara las dos cosas juntas.'');' || chr(10) ||
        '  end if;' || chr(10) ||
        '  if coalesce(p.vat_cash_basis, false) then v_no :=', '1'],
  array['            union all select g.caja, g.valor from public.conta_impuesto_303_prorrata(p_company, p_year, p_period) g) s   -- PRO1: la [44]' || chr(10),
        '            union all select g.caja, g.valor from public.conta_impuesto_303_prorrata(p_company, p_year, p_period) g   -- PRO1: la [44]' || chr(10) ||
        '            union all select g.caja, g.valor from public.conta_impuesto_303_caja(p_company, p_year, p_period) g) s   -- CAJ1' || chr(10), '1'],
  array['               when v_lineas = 0 then ''No hay facturas',
        '               when v_lineas = 0 and exists (select 1 from public.conta_impuesto_303_caja(p_company, p_year, p_period)) then   -- CAJ1' || chr(10) ||
        '                 ''Ninguna factura es de este periodo: solo se deduce lo que se ha pagado de un proveedor en criterio de caja (abajo).''' || chr(10) ||
        '               when v_lineas = 0 then ''No hay facturas', '1'],
  array['  -- Lo que quedó por compensar antes: si no se sabe, se pide (no se da por 0).' || chr(10),
        '  -- CAJ1 · Las de un proveedor en criterio de caja, dichas: cuánto I.V.A. había por deducir = lo que se deduce aquí + lo que queda.' || chr(10) ||
        '  if v_est then' || chr(10) ||
        '    insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)' || chr(10) ||
        '    select r.id, c.account_id, p_company, ''cash_basis_supplier'', case when z.sin_fecha + z.a_medias + z.abonos + z.sin_marca + z.por_fecha > 0 then ''warning'' else ''ok'' end,' || chr(10) ||
        '           ''Facturas de un proveedor en criterio de caja: '' || case when z.n_ded + z.n_queda = 0 then ''ninguna por deducir en este periodo.'' else translate(to_char(z.ded + z.queda, e), '',.'', ''.,'') || '' € de I.V.A. por deducir de '' || (z.n_ded + z.n_queda) || case when z.n_ded + z.n_queda = 1 then '' factura'' else '' facturas'' end ||' || chr(10) ||
        '           '': '' || translate(to_char(z.ded, e), '',.'', ''.,'') || '' € se deducen en este 303 ('' || z.n_ded || '') y '' || translate(to_char(z.queda, e), '',.'', ''.,'') || '' € quedan para cuando se paguen ('' || z.n_queda || '').'' end ||' || chr(10) ||
        '           case when z.n_reg > 0 then '' Además, '' || translate(to_char(z.reg, e), '',.'', ''.,'') || '' € de '' || z.n_reg || case when z.n_reg = 1 then '' factura pagada'' else '' facturas pagadas'' end || '' en un trimestre ya presentado: si aquel 303 no lo llevó, se regulariza aquí.'' else '''' end ||' || chr(10) ||
        '           case when z.n74 > 0 then '' Las de este periodo ('' || z.n74 || ''), en la [74] y la [75].'' else '''' end ||' || chr(10) ||
        '           case when z.sin_fecha > 0 then '' Sin fecha de pago: '' || z.sin_fecha || ''. Si ya están pagadas, ponla en Facturas › Recibidas y vuelve a calcular; si no se pagan, se deducen el 31 de diciembre del año siguiente al de la factura.'' else '''' end ||' || chr(10) ||
        '           case when z.a_medias > 0 then '' Pagadas a medias: '' || z.a_medias || '', se deducen al completar el pago.'' else '''' end ||' || chr(10) ||
        '           case when z.abonos > 0 then '' Ojo: '' || z.abonos || case when z.abonos = 1 then '' abono marcado resta'' else '' abonos marcados restan'' end || '' por su fecha, aunque su factura no se haya deducido aún: míralo.'' else '''' end ||' || chr(10) ||
        '           case when z.sin_marca > 0 then '' Ojo: '' || z.sin_marca || case when z.sin_marca = 1 then '' factura'' else '' facturas'' end || '' de este periodo del mismo proveedor sin la marca: se deduce por su fecha. Si también es de criterio de caja, márcala en ERP10 y vuelve a traerla antes de presentar.'' else '''' end ||' || chr(10) ||
        '           case when z.por_fecha > 0 then '' Ojo: '' || z.por_fecha || case when z.por_fecha = 1 then '' factura marcada'' else '' facturas marcadas'' end || '' sin fecha de pago, de un trimestre que se presentó fuera sin la [74]: por su fecha, se regulariza aquí. Si no se ha pagado, míralo antes de presentar.'' else '''' end,' || chr(10) ||
        '           jsonb_build_object(''facturas'', z.n74, ''se_deducen'', z.n_ded, ''iva_deducido'', z.ded, ''quedan'', z.n_queda, ''iva_pendiente'', z.queda, ''sin_fecha'', z.sin_fecha, ''deducidas'', z.lista, ''pendientes'', z.pendientes)' || chr(10) ||
        '      from (select d.*, ot.abonos, ot.sin_marca, pf.por_fecha' || chr(10) ||
        '              from (select count(*) filter (where d.dia between v_desde and v_hasta) as n74,' || chr(10) ||
        '                           count(*) filter (where d.deduce between v_desde and v_hasta) as n_ded, coalesce(sum(d.cuota) filter (where d.deduce between v_desde and v_hasta), 0) as ded,' || chr(10) ||
        '                           count(*) filter (where d.dia <= v_hasta and d.deduce > v_hasta) as n_queda, coalesce(sum(d.cuota) filter (where d.dia <= v_hasta and d.deduce > v_hasta), 0) as queda,' || chr(10) ||
        '                           count(*) filter (where d.dia <= v_hasta and d.deduce > v_hasta and d.cobro is null) as sin_fecha,' || chr(10) ||
        '                           count(*) filter (where d.dia <= v_hasta and d.deduce > v_hasta and d.cobro is not null and d.pagada is null) as a_medias,' || chr(10) ||
        '                           count(*) filter (where d.antes and not d.contada) as n_reg, coalesce(sum(d.cuota) filter (where d.antes and not d.contada), 0) as reg,' || chr(10) ||
        '                           -- Las que este 303 deja deducidas: las suyas y, por trimestres, las de los ya presentados de este año (las regulariza).' || chr(10) ||
        '                           coalesce(jsonb_agg(d.doc::text order by d.doc) filter (where d.antes or d.deduce between v_desde and v_hasta), ''[]'') as lista,' || chr(10) ||
        '                           coalesce(jsonb_agg(d.doc::text order by d.doc) filter (where d.dia <= v_hasta and d.deduce > v_hasta), ''[]'') as pendientes' || chr(10) ||
        '                      from (select d.*, p_period ~ ''T$'' and d.deduce >= make_date(p_year, 1, 1) and d.deduce < v_desde' || chr(10) ||
        '                                        and (select q.ret from public._conta_303_presentado_en(p_company, d.deduce) q) is not null as antes,' || chr(10) ||
        '                                   exists (select 1 from public.tax_return_check k join public.tax_return t on t.id = k.tax_return_id where k.company_id = p_company and k.tax_return_id <> r.id' || chr(10) ||
        '                                              and k.check_key = ''cash_basis_supplier'' and k.detail -> ''deducidas'' ? d.doc::text and t.form_code = ''303'' and t.sequence = 1' || chr(10) ||
        '                                              and t.status in (''filed'', ''booked'', ''paid'', ''offset'', ''refunded'')) as contada' || chr(10) ||
        '                              from public._conta_303_caja_docs(p_company) d) d) d' || chr(10) ||
        '              cross join (select count(*) filter (where si.doc_kind = ''credit_note'' and m.marcada) as abonos,' || chr(10) ||
        '                                 count(*) filter (where cardinality(t.boxes) = 2 and not m.marcada and t.frozen ->> ''deducida_porque'' is distinct from ''criterio_caja''' || chr(10) ||
        '                                                    and nullif(btrim(si.issuer_tax_id), '''') is not null and si.issuer_tax_id in (' || chr(10) ||
        '                                   select s2.issuer_tax_id from public._conta_303_caja_docs(p_company) d2 join public.supplier_invoice s2 on s2.id = d2.doc where extract(year from d2.dia)::int = p_year)) as sin_marca' || chr(10) ||
        '                            from public.tax_return_line t join public.supplier_invoice si on si.id = t.supplier_invoice_id' || chr(10) ||
        '                            cross join lateral (select exists (select 1 from public.conta_estimacion_erp10 x join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id' || chr(10) ||
        '                                   and k.ejercicio = x.ejercicio and k.actividad = x.actividad and k.numero = x.numero where x.company_id = si.company_id and x.tipo = ''recibida''' || chr(10) ||
        '                                   and x.documento_id = si.id and k.criterio_caja) as marcada) m where t.tax_return_id = r.id) ot' || chr(10) ||
        '              -- Marcadas y sin pagar, llegadas después de presentarse fuera su trimestre sin la [74]: se regularizan aquí por su fecha.' || chr(10) ||
        '              cross join (select count(distinct si.id) as por_fecha from public.conta_estimacion_erp10_tipo k' || chr(10) ||
        '                            join public.conta_estimacion_erp10 x on x.company_id = k.company_id and x.ejercicio = k.ejercicio and x.actividad = k.actividad and x.numero = k.numero and x.tipo = ''recibida''' || chr(10) ||
        '                            join public.supplier_invoice si on si.id = x.documento_id and si.company_id = p_company' || chr(10) ||
        '                            join public.conta_estimacion_grupo g on g.company_id = si.company_id and g.documento = ''recibida'' and g.documento_id = si.id' || chr(10) ||
        '                            cross join lateral public._conta_303_presentado_en(p_company, si.invoice_date) q join public.tax_return t on t.id = q.ret' || chr(10) ||
        '                           where k.company_id = p_company and k.criterio_caja and p_period ~ ''T$'' and si.invoice_date >= make_date(p_year, 1, 1) and si.invoice_date < v_desde' || chr(10) ||
        '                             and si.discarded_at is null and si.status not in (''anulada'', ''descartada'') and si.tax_total > 0 and g.cobro_fecha is null and not q.de_sumied and si.created_at >= t.filed_at' || chr(10) ||
        '                             and not coalesce(si.exclude_from_vat_return, false) and not coalesce(si.deduction_rectification, false) and coalesce(k.tipo_factura, -1) not in (3, 5, 7) and not coalesce(k.recargo_eq, false)' || chr(10) ||
        '                             and not exists (select 1 from public._conta_303_caja_docs(p_company) d3 where d3.doc = si.id)) pf) z' || chr(10) ||
        '     where z.n74 + z.n_ded + z.n_queda + z.n_reg + z.abonos + z.sin_marca + z.por_fecha > 0;' || chr(10) ||
        '  end if;' || chr(10) || chr(10) ||
        '  -- Lo que quedó por compensar antes: si no se sabe, se pide (no se da por 0).' || chr(10), '1']
]);

-- 4d · Lo mismo desde el libro (la pantalla y el cuadre con ERP10), y en la regularización de los trimestres presentados.
select pg_temp.caj1_cambiar('public.conta_impuesto_303_desde_libro(uuid,integer,text)', array[
  array['                     union all select g.caja, g.valor from public.conta_impuesto_303_prorrata(p_company, p_year, p_period) g) s2   -- PRO1: la [44]' || chr(10),
        '                     union all select g.caja, g.valor from public.conta_impuesto_303_prorrata(p_company, p_year, p_period) g   -- PRO1: la [44]' || chr(10) ||
        '                     union all select g.caja, g.valor from public.conta_impuesto_303_caja(p_company, p_year, p_period) g) s2   -- CAJ1' || chr(10), '1'],
  array['''no_sabe'', v_no,' || chr(10),
        '''no_sabe'', v_no,' || chr(10) ||
        '                            ''caja'', coalesce((select jsonb_object_agg(g.caja, g.valor) from public.conta_impuesto_303_caja(p_company, p_year, p_period) g), ''{}''),   -- CAJ1' || chr(10) ||
        '                            ''caja_claves'', coalesce((select jsonb_agg(k) from public._conta_303_caja_docs(p_company) d, unnest(d.claves) k where d.dia between v_desde and v_hasta), ''[]''),   -- CAJ1' || chr(10), '1']
]);
select pg_temp.caj1_cambiar('public._conta_303_libro_por_casilla(uuid,integer,text)', array[
  array['from l where cardinality(cajas) = 4  -- REQ1' || chr(10),
        'from l where cardinality(cajas) = 4  -- REQ1' || chr(10) ||
        '    union all select g.caja, g.valor from public.conta_impuesto_303_caja(p_company, p_year, p_period) g  -- CAJ1' || chr(10), '1']
]);

-- 4e · El 390: lo deducido en el año (sean de cuando sean las facturas), por tramos; y las facturas del año, a la [656] y la [657].
select pg_temp.caj1_cambiar('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)', array[
  array['    select v as v, x.cajas from public.conta_libro_apuntes_anio(p_company, p_year) v cross join lateral public.conta_impuesto_303_cajas(v) x' || chr(10),
        '    select v as v, x.cajas from public.conta_libro_apuntes_anio(p_company, p_year) v cross join lateral public.conta_impuesto_303_cajas(v) x' || chr(10) ||
        '    union all   -- CAJ1 · las de un proveedor en criterio de caja que se deducen este año' || chr(10) ||
        '    select w, y.cajas from public._conta_303_caja_apuntes(p_company, make_date(p_year, 1, 1), make_date(p_year, 12, 31)) w cross join lateral public.conta_impuesto_303_cajas(w) y' || chr(10), '1'],
  array['        when cardinality(r3.cajas) = 0 then null' || chr(10),
        '        when (r3.v).id is null and (r3.v).deduction_reason = ''criterio_caja'' then ''caja''   -- CAJ1: informativa ([656]/[657])' || chr(10) ||
        '        when cardinality(r3.cajas) = 0 then null' || chr(10), '1']
]);
select pg_temp.caj1_cambiar('public.conta_impuesto_390_casillas(uuid,integer,jsonb,boolean,jsonb)', array[
  array['    select ''125'', coalesce((select sum(base) from l where fam = ''vol_122''), 0) union all' || chr(10),
        '    select ''125'', coalesce((select sum(base) from l where fam = ''vol_122''), 0) union all' || chr(10) ||
        '    -- CAJ1 · Compras a un proveedor en criterio de caja, por la fecha de la factura (un tramo exento no cuenta, como en el 303).' || chr(10) ||
        '    select ''656'', coalesce((select sum(base) from l where fam = ''caja'' and (pct is distinct from 0 or cuota <> 0)), 0) union all' || chr(10) ||
        '    select ''657'', coalesce((select sum(cuota) from l where fam = ''caja''), 0) union all' || chr(10), '1']
]);
