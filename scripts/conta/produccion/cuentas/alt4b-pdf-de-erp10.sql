-- scripts/conta/produccion/cuentas/alt4b-pdf-de-erp10.sql
--
-- ALT4b (1700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1700 añade una tabla (conta_estimacion_erp10_pdf), cuatro funciones y un cron. Ninguna empresa ni documento se mueve.
select clave, valor from (
  select 1 o, 'cuenta ' || c.account_id || ' · empresas' clave, count(*)::text valor
    from public.company c where c.created_at < timestamptz '2026-12-19 17:00:00+00' group by c.account_id   -- quieta: corte fijo
  union all
  select 2, 'lo traído de ERP10 (conta_estimacion_erp10)', count(*)::text from public.conta_estimacion_erp10 k where k.traida_en < timestamptz '2026-12-19 17:00:00+00'
  union all
  select 3, 'tabla conta_estimacion_erp10_pdf', count(*)::text from pg_class where relnamespace = 'public'::regnamespace and relname = 'conta_estimacion_erp10_pdf'   -- 0 antes, 1 después
  union all
  select 4, 'funciones conta_estimacion_erp10_pdf_*', count(*)::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'conta_estimacion_erp10_pdf\_%'   -- 0 antes, 5 después
) t order by o, clave;
