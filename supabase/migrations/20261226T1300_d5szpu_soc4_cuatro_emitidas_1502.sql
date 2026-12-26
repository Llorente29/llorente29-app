-- supabase/migrations/20261226T1300_d5szpu_soc4_cuatro_emitidas_1502.sql
--
-- SOC4 · CUATRO EMITIDAS de la 1502 de ERP10 (dentro desde el 26/12) cuyo asiento sí entró y la factura no. Sus números son muy largos y acaban igual que los de otra
-- factura, y Sumied los tomó por repetidos. El programa se arregla en el mismo PR (paraLaBase.ts, serieQueCabe). Aquí entran las cuatro, cada una atada a su asiento.
-- Exentas y sin retención: ni un asiento, ni un saldo, ni una cuota de I.V.A. cambia. Los importes salen de cada asiento y lo pendiente da el saldo del cliente.
-- PARA, sin tocar nada, si algo no es lo medido el 26/12. Fuera de producción (sin esa empresa) no hace nada. Se puede pasar dos veces.
-- Ni nombres ni N.I.F. aquí (T11).
--
-- autorizo: 20261226T1300_d5szpu_soc4_cuatro_emitidas_1502.sql (Julio, 24/12 0:30: «ok a lo de sociedades, adelante on ello»; 19/12 17:58: los hilos aplican solos).
-- destruye: update de los avisos y del recuento del alta de esa sociedad (import_run y conta_alta_sociedad); las facturas solo se añaden. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1300_d5szpu_soc4_cuatro_emitidas_1502.down.sql

do $$
declare
  c constant uuid := '8119e801-23b1-4962-aaf6-a802824024db';
  v_run constant uuid := 'dfd982e8-6c91-4d2f-bee7-8c9b9e939a54';
  v_n integer; v_saldo numeric; v_pend numeric; x record; v_h public.customer_invoice;
begin
  if not exists (select 1 from public.company where id = c) then raise notice 'SOC4: esta base no tiene esa sociedad. No se hace nada.'; return; end if;
  select count(*) into v_n from public.customer_invoice where id::text like '50c40000-0000-4000-8000-00000000010_' and company_id = c;
  if v_n = 4 then raise notice 'SOC4: ya estaba hecho.'; return; end if;
  if v_n <> 0 then raise exception 'SOC4: hay % de las 4.', v_n; end if;
  -- Una de las que sí entraron en esa misma carga: de ella salen quién y cómo.
  select * into v_h from public.customer_invoice where company_id = c and import_run_id = v_run and origin = 'traida' order by issue_date, id limit 1;
  if v_h.id is null then raise exception 'SOC4: no está la carga de la 1502.'; end if;

  for x in
    select t.o, t.numero, t.serie, t.n, t.pendiente, j.id asiento, j.entry_date fecha, l.debit total, l.party_id, p.name nombre, p.tax_id nif,
           (select count(*) from public.journal_line y join public.company_account b on b.id = y.company_account_id where y.entry_id = j.id and b.code ~ '^47' and (y.debit <> 0 or y.credit <> 0)) impuestos
      from (values (1, '2', '092026534236240A001', '6240A-0D65', 1, 0.00), (2, '4', '102026534236240A002', '6240A-00A7', 2, 42.92),
                   (3, '5', '102026534283940A001', '3940A-3348', 1, 55.50), (4, '7', '112026534236240A003', '6240A-CE99', 3, 25.27)) t(o, documento, numero, serie, n, pendiente)
      join public.journal_entry j on j.company_id = c and j.external_series = '1' and j.external_number = t.documento and j.entry_date >= date '2026-10-01' and j.status = 'validado'
      join public.journal_line l on l.entry_id = j.id and l.debit <> 0 and l.concept like t.numero || '-%'
      join public.company_account a on a.id = l.company_account_id and a.code ~ '^43'
      join public.party p on p.id = l.party_id
     order by t.o
  loop
    if x.impuestos <> 0 or exists (select 1 from public.customer_invoice i where i.entry_id = x.asiento or (i.company_id = c and i.number_text = x.numero)) then
      raise exception 'SOC4: la % ya está o no es como se midió.', x.numero;
    end if;
    insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer,
        base, tax, withholding_amount, total, entry_id, created_by, created_by_name, issued_at, issued_by_name, import_run_id, import_pending, import_repeated)
    values (('50c40000-0000-4000-8000-00000000010' || x.o)::uuid, v_h.account_id, c, 'emitida', 'factura', 'traida', x.serie, 2026, x.n, x.numero, x.fecha, x.party_id,
        jsonb_build_object('nombre', x.nombre, 'nif', x.nif), x.total, 0, 0, x.total, x.asiento, v_h.created_by, v_h.created_by_name, now(), v_h.issued_by_name, v_run, x.pendiente, false);
  end loop;

  select count(*), sum(import_pending) into v_n, v_pend from public.customer_invoice where company_id = c and id::text like '50c40000-0000-4000-8000-00000000010_';
  if v_n <> 4 then raise exception 'SOC4: eran 4 y han entrado %.', v_n; end if;
  select sum(l.debit - l.credit) into v_saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id
   where j.company_id = c and j.status = 'validado' and l.company_account_id = (select y.company_account_id from public.journal_line y join public.company_account a on a.id = y.company_account_id
     where a.code ~ '^43' and y.entry_id = (select i.entry_id from public.customer_invoice i where i.id = '50c40000-0000-4000-8000-000000000101'));
  if v_saldo is distinct from v_pend then raise exception 'SOC4: lo pendiente (%) no da el saldo del cliente (%).', v_pend, v_saldo; end if;

  update public.import_run set counts = counts || '{"facturas_emitidas": 6, "mirar": 0}', detail = detail || jsonb_build_object('mirar', '[]'::jsonb, 'mirar_antes_soc4', detail->'mirar')
   where id = v_run and jsonb_array_length(detail->'mirar') = 4;
  if not found then raise exception 'SOC4: el alta de la 1502 no tiene cuatro avisos.'; end if;
  update public.conta_alta_sociedad set comprobacion = jsonb_set(jsonb_set(comprobacion, '{dentro,facturas}', '24'), '{dentro,facturas_fuera}', '[]'), cambiado_en = now()
   where company_id = c and codigo = '1502' and comprobacion->'dentro'->>'facturas' = '20' and comprobacion->'dentro'->>'facturas_erp10' = '24';
  if not found then raise exception 'SOC4: la 1502 no contaba 20 facturas de 24.'; end if;
  raise notice 'SOC4: las 4 emitidas de la 1502, dentro: 24 de 24 facturas, y lo pendiente da el saldo del cliente.';
end $$;
