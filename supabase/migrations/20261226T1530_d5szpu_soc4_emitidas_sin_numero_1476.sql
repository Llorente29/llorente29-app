-- supabase/migrations/20261226T1530_d5szpu_soc4_emitidas_sin_numero_1476.sql
--
-- SOC4 · LAS CINCO EMITIDAS DE LA 1476 QUE NO LLEVAN NINGUNA CIFRA EN SU NÚMERO («MAYO», «JUNIO», «JULIO», «AGOSTO» y «SEPTIEMBRE»: las ventas de cada mes de 2026).
-- Su asiento y su línea del libro de I.V.A. ya entraron con el alta, iguales que en ERP10; la factura no, porque Sumied guarda el número en cifras. El programa se
-- arregla en el mismo PR (numeroDeEmitida, conexion.ts) y esto es lo que él haría: serie «ERP10-1», el número de su asiento, y «MAYO» como número a la vista.
-- AÑADE cinco facturas, cada una atada a su asiento; los importes salen de él. Las cinco están cobradas en su mes: nada pendiente. No cambia ni un asiento, ni un
-- saldo, ni una casilla de I.V.A. PARA si algo no es lo medido el 26/12. Fuera de producción (sin esa sociedad) no hace nada. Se puede pasar dos veces. Sin nombres (T11).
-- Prueba: supabase/staging/sql/20261226_d5szpu_soc4_emitidas_sin_numero_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261226T1530_d5szpu_soc4_emitidas_sin_numero_1476.down.sql

do $$
declare
  c constant uuid := 'e32eebba-66dd-436d-b4d5-7f7f7b33f914';
  v_h public.customer_invoice; v_n integer; v_total numeric; v_libro numeric; v_cuenta uuid; v_saldo numeric;
begin
  if not exists (select 1 from public.company where id = c) then raise notice 'SOC4: esta base no tiene esa sociedad. No se hace nada.'; return; end if;
  select count(*) into v_n from public.customer_invoice where company_id = c and series_code = 'ERP10-1' and origin = 'traida';
  if v_n = 5 then raise notice 'SOC4: ya estaba hecho.'; return; end if;
  if v_n <> 0 then raise exception 'SOC4: hay % de las 5.', v_n; end if;
  -- Una de las que sí entraron en esa misma carga: de ella salen quién y cómo.
  select * into v_h from public.customer_invoice where company_id = c and origin = 'traida' and number_text = '3006';
  if v_h.id is null or v_h.import_run_id is null then raise exception 'SOC4: no está la carga de la 1476.'; end if;

  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer,
      base, tax, withholding_amount, total, entry_id, created_by, created_by_name, issued_at, issued_by_name, import_run_id, import_pending, import_repeated)
  select ('50c40000-0000-4000-8000-00000000020' || t.documento)::uuid, v_h.account_id, c, 'emitida', 'factura', 'traida', 'ERP10-1', 2026, t.documento::int, t.numero, j.entry_date, null, v_h.customer,
         b.tax_base, b.tax_amount, 0, l.debit, j.id, v_h.created_by, v_h.created_by_name, now(), v_h.issued_by_name, v_h.import_run_id, 0, false
    from (values ('1', 'MAYO'), ('3', 'JUNIO'), ('4', 'JULIO'), ('5', 'AGOSTO'), ('6', 'SEPTIEMBRE')) t(documento, numero)
    join public.journal_entry j on j.company_id = c and j.external_series = '1' and j.external_number = t.documento and j.status = 'validado'
     and j.entry_date between date '2026-01-01' and date '2026-12-31' and j.concept like t.numero || '-%'
    join public.vat_book_entry b on b.entry_id = j.id and b.book = 'issued' and b.voided_at is null
    join public.journal_line l on l.entry_id = j.id and l.debit = b.tax_base + b.tax_amount
    join public.company_account a on a.id = l.company_account_id and a.code ~ '^43'
   where not exists (select 1 from public.customer_invoice i where i.entry_id = j.id);

  select count(*), sum(total), sum(base) into v_n, v_total, v_libro from public.customer_invoice where company_id = c and series_code = 'ERP10-1' and origin = 'traida';
  if v_n <> 5 or v_total <> 20437.65 or v_libro <> 18579.69 then raise exception 'SOC4: eran 5, de 20.437,65 € y base 18.579,69 €, y salen %, % y %.', v_n, v_total, v_libro; end if;
  -- Las cinco y la de muestra son del mismo cliente, y no debe nada: su cuenta está a cero.
  select count(distinct l.company_account_id) into v_n from public.customer_invoice i join public.journal_line l on l.entry_id = i.entry_id join public.company_account a on a.id = l.company_account_id
   where i.company_id = c and a.code ~ '^43' and (i.id = v_h.id or (i.series_code = 'ERP10-1' and i.origin = 'traida'));
  if v_n <> 1 then raise exception 'SOC4: las cinco no son todas del mismo cliente.'; end if;
  select l.company_account_id into v_cuenta from public.journal_line l join public.company_account a on a.id = l.company_account_id
   where a.code ~ '^43' and l.debit <> 0 and l.entry_id = (select entry_id from public.customer_invoice where company_id = c and series_code = 'ERP10-1' and number = 1);
  select sum(l.debit - l.credit) into v_saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id where l.company_account_id = v_cuenta and j.status = 'validado' and j.entry_date <= date '2026-09-30';
  if v_saldo is distinct from 0 then raise exception 'SOC4: ese cliente debe % y las cinco van como cobradas.', v_saldo; end if;
  raise notice 'SOC4: cinco emitidas de la 1476, 20.437,65 €.';
end $$;
