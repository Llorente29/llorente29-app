-- supabase/seeds/conta/seed_k13r_calco_sin_analitica_staging.sql
--
-- ============================================================================
-- K13r · Las recibidas de la e2e de calco SIN analítica (tests/e2e/conta/k13/calco.spec.ts; maqueta 17d «sin
-- analítica»), en la gestoría de la cuenta del núcleo (semilla K02), que no tiene ningún eje encendido. SOLO STAGING. La
-- e2e solo las abre y mide: no escribe nada.
-- ----------------------------------------------------------------------------
-- Como las del restaurante (semilla K13): una línea por tipo de IVA (21, 10 y 4 %), con todo inventado (T11):
--   · «Proveedor de Prueba K13, S.L.» (el de la semilla K13, de la cuenta), con su subcuenta 40000113 en la gestoría;
--   · K13R-CALCO-5, por revisar: la ficha sin duda;
--   · K13R-CALCO-6, por revisar, de un emisor que no se conoce: la ficha con una duda.
-- Solo añade, con ids fijos: aplicarla dos veces deja lo mismo (W07).
-- Guarda: aborta si al otro lado hay cuentas de producción, si falta la gestoría, el proveedor (semilla K13) o la 472 de
-- cada tipo, o si la gestoría tiene algún eje de analítica encendido (entonces no sería «sin analítica»).
-- ============================================================================

do $$
declare
  k_cuenta  constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
  k_emp     constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  k_prov    constant uuid := 'c0f14000-0000-4000-8000-0000000000a1';
  v_cuando  constant timestamptz := '2026-12-05 00:00:00+00';
  v_n int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'Semilla K13r ABORTADA: al otro lado hay cuentas de producción. ¿Es staging-conta?';
  end if;
  if not exists (select 1 from public.company where id = k_emp) then
    raise exception 'Semilla K13r: falta la gestoría de la cuenta del núcleo (semilla K02).';
  end if;
  if not exists (select 1 from public.supplier where id = k_prov) then
    raise exception 'Semilla K13r: falta el proveedor de prueba K13 (semilla K13).';
  end if;
  if exists (select 1 from public.conta_eje_analitico where company_id = k_emp and activo) then
    raise exception 'Semilla K13r: la gestoría tiene algún eje de analítica encendido; el calco «sin analítica» no sería sin analítica.';
  end if;
  if (select count(distinct t.rate) from public.company_account_link l join public.tax_rate t on t.id::text = l.entity_id
       where l.company_id = k_emp and l.entity = 'tax_rate' and l.role = 'soportado' and t.rate in (4, 10, 21)) <> 3 then
    raise exception 'Semilla K13r: la gestoría no tiene la 472 del 4, el 10 y el 21 %% enlazada a su tipo.';
  end if;

  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_at, updated_at)
  values (k_cuenta, k_emp, coalesce((select plan from public.company_account where company_id = k_emp limit 1), 'pymes'), '40000113', '4000', 'Proveedor de Prueba K13', 'own', 'manual', v_cuando, v_cuando)
  on conflict (company_id, code) do nothing;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select k_cuenta, k_emp, a.id, 'supplier', k_prov, 'principal', 'manual'
    from public.company_account a where a.company_id = k_emp and a.code = '40000113'
  on conflict (company_id, entity, entity_id, role) do nothing;

  -- Base 350,00: 100,00 al 21 %, 200,00 al 10 % y 50,00 al 4 % (cuotas 21,00, 20,00 y 2,00; total 393,00).
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, due_date, status, source,
    grand_total, tax_base_total, tax_total, needs_review, created_by_name, arrival_channel, reading_confidence, reading, created_at, updated_at)
  select x.id::uuid, k_cuenta, k_emp, x.prov, x.numero, date '2026-11-03', date '2026-12-03', 'en_revision', 'ocr',
         393.00, 350.00, 43.00, true, 'Semilla K13r', 'correo', 'probable',
         jsonb_build_object(
           'porque', jsonb_build_array('Leída de su PDF (semilla K13r).'), 'comprobaciones', '[]'::jsonb, 'confianza', 'probable',
           'factura', jsonb_build_object(
             'proveedor', jsonb_build_object('nombre', x.nombre, 'nif', x.nif),
             'destinatario', jsonb_build_object('nombre', 'Gestoría de Ejemplo Núcleo, S.L.', 'nif', 'B00000038'),
             'numero', x.numero, 'fecha', '2026-11-03', 'vencimiento', '2026-12-03',
             'base', 350.00, 'cuota', 43.00, 'total', 393.00, 'desgloseDe', 'papel')),
         v_cuando + x.n * interval '1 minute', v_cuando + x.n * interval '1 minute'
    from (values ('c0f14000-0000-4000-8000-0000000000f5', 'K13R-CALCO-5', 5, k_prov, 'Proveedor de Prueba K13, S.L.', 'B00013118'),
                 ('c0f14000-0000-4000-8000-0000000000f6', 'K13R-CALCO-6', 6, null::uuid, 'Emisor Desconocido de Prueba K13 Seis, S.L.', 'B00013142')) x(id, numero, n, prov, nombre, nif)
  on conflict (id) do nothing;
  insert into public.conta_proveedor_solo (invoice_id, account_id, company_id, que, supplier_id, nif, cuando, created_at, deshecho_at, deshecho_por)
  values ('c0f14000-0000-4000-8000-0000000000f6', k_cuenta, k_emp, 'alta', null, 'B00013142', 'al_leer', v_cuando, v_cuando, 'Semilla K13r')
  on conflict (invoice_id) do nothing;
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount)
  select k_cuenta, i.id, x.pct, x.base, x.cuota
    from public.supplier_invoice i, (values (21, 100.00, 21.00), (10, 200.00, 20.00), (4, 50.00, 2.00)) x(pct, base, cuota)
   where i.company_id = k_emp and i.created_by_name = 'Semilla K13r'
     and not exists (select 1 from public.supplier_invoice_tax z where z.supplier_invoice_id = i.id and z.vat_pct = x.pct);
  insert into public.supplier_invoice_line (supplier_invoice_id, raw_text, qty, unit_price, line_amount, vat_pct, position, expense_account_code)
  select i.id, 'Mercaderías de prueba K13r al ' || x.pct || ' %', 1, null, x.base, x.pct, x.pos, '60000000'
    from public.supplier_invoice i, (values (1, 21, 100.00), (2, 10, 200.00), (3, 4, 50.00)) x(pos, pct, base)
   where i.id in ('c0f14000-0000-4000-8000-0000000000f5', 'c0f14000-0000-4000-8000-0000000000f6')
     and not exists (select 1 from public.supplier_invoice_line z where z.supplier_invoice_id = i.id and z.position = x.pos);

  select count(*) into v_n from public.supplier_invoice where company_id = k_emp and created_by_name = 'Semilla K13r';
  if v_n <> 2 then raise exception 'Semilla K13r: hay % facturas y tenían que ser 2.', v_n; end if;
  if exists (select 1 from public.supplier where account_id = k_cuenta and tax_id = 'B00013142') then
    raise exception 'Semilla K13r: el NIF del emisor que no se conoce ya es de un proveedor de la cuenta.';
  end if;
  raise notice 'Semilla K13r OK: en la gestoría (sin analítica), por revisar, K13R-CALCO-5 (sin duda) y K13R-CALCO-6 (de un emisor que no se conoce).';
end $$;

-- Los disparadores diferidos, ya: así una migración de la misma tanda puede cambiar supplier_invoice detrás (si no, «pending trigger events»).
set constraints all immediate;
