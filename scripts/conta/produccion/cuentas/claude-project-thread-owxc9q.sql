-- scripts/conta/produccion/cuentas/claude-project-thread-owxc9q.sql
--
-- ALT8 (0900) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Cambia conta_estimacion_traer_erp10 y añade _conta_alt8_corregir_recibida. Ninguna fila se mueve hasta que alguien pulse «Traer de
-- ERP10». Se cuentan, por cuenta (regla 9) y con un corte fijo (20/12/2026 a las 09:00 de Madrid): las recibidas traídas de ERP10 y sus
-- tramos, las filas de TipoFactura de ERP10 (no deben cambiar), y cuántas funciones hay con esos nombres (mismo número: sin sobrecargas).
select clave, valor from (
  select 1 o, 'cuenta ' || k.account_id || ' · recibidas traídas de ERP10' clave, count(*)::text valor
    from public.conta_estimacion_erp10 k where k.tipo = 'recibida' and k.traida_en < timestamptz '2026-12-20 09:00:00+01' group by k.account_id
  union all
  select 2, 'cuenta ' || t.account_id || ' · tramos de recibidas traídas (filas · suma de bases)', count(*)::text || ' · ' || coalesce(sum(t.base), 0)::text
    from public.supplier_invoice_tax t join public.supplier_invoice i on i.id = t.supplier_invoice_id
   where i.source = 'traida' and t.created_at < timestamptz '2026-12-20 09:00:00+01' group by t.account_id
  union all
  select 3, 'cuenta ' || t.account_id || ' · TipoFactura de ERP10 guardados', count(*)::text
    from public.conta_estimacion_erp10_tipo t where t.medido_en < timestamptz '2026-12-20 09:00:00+01' group by t.account_id
  union all
  select 4, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_estimacion_traer_erp10', '_conta_alt8_corregir_recibida') group by p.proname
) t order by o, clave;
