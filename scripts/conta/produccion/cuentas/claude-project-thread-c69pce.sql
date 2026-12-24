-- quieta: mira los recuentos de siempre, para antes y después de SOC4. No escribe nada.
select clave, valor from (values
  (1, 'empresas activas', (select count(*) from public.company where is_active)),
  (2, 'asientos de las tres primeras sociedades', (select count(*) from public.journal_entry j join public.conta_alta_sociedad s on s.company_id = j.company_id where s.codigo in ('1562', '1567', '1510') and j.created_at < timestamptz '2026-12-24 07:00:00+00')),
  (3, 'facturas de las tres primeras sociedades', (select count(*) from public.supplier_invoice i join public.conta_alta_sociedad s on s.company_id = i.company_id where s.codigo in ('1562', '1567', '1510') and i.source = 'traida' and i.created_at < timestamptz '2026-12-24 07:00:00+00')),
  (4, 'sus compras con la retención quitada dos veces', (select count(*) from public.supplier_invoice i join public.conta_alta_sociedad s on s.company_id = i.company_id where i.source = 'traida' and i.status = 'aprobada' and i.withholding_amount > 0 and i.import_pending = i.grand_total - i.withholding_amount and i.created_at < timestamptz '2026-12-24 07:00:00+00')),
  (5, 'funciones de la cola de sociedades', (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname ~ '^_?conta_alta_sociedad_'))
) v(o, clave, valor) order by o;
