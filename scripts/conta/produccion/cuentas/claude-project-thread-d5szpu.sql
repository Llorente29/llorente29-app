-- scripts/conta/produccion/cuentas/claude-project-thread-d5szpu.sql
--
-- SOC5 · Las recibidas con retención antes y después. SOLO LEE. Con corte de fecha, para que lo que entra solo no pare el ensayo.
select clave, valor from (
  select 1 o, 'recibidas con retención' clave, count(*) || ' · ' || sum(withholding_amount) || ' · ' || sum(withholding_base) valor from public.supplier_invoice where withholding_rate_id is not null and created_at < timestamptz '2026-12-28 21:00:00+00'
  union all select 2, 'recibidas con la retención en negativo', count(*)::text from public.supplier_invoice where withholding_amount < 0 and created_at < timestamptz '2026-12-28 21:00:00+00'
  union all select 3, 'la regla está y comprobada', count(*)::text from pg_constraint where conrelid = 'public.supplier_invoice'::regclass and conname = 'supplier_invoice_retencion_completa' and convalidated
) t order by o;
