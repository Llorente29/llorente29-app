-- scripts/conta/produccion/cuentas/claude-project-thread-azc5lc.sql
--
-- CN6 · Qué sociedades se cuadran cada noche con ERP10. SOLO LEE. Solo recuentos (T11). La cola de QBO, la misma antes y después.
select clave, valor from (
  select 1 o, 'sociedades en la cola de las 03:00' clave, count(*)::text valor from public.conta_erp10_cuadre_sociedades_pendientes(date '2030-01-01')
  -- quieta: con una noche de 2030 no hay pasadas hechas; solo cambia si otra sociedad empieza a emitir desde Sumied
  union all select 2, 'sociedades dadas de alta desde ERP10', count(*)::text from public.conta_alta_sociedad where estado = 'dentro' and dentro_en < timestamptz '2026-12-26 06:00:00+00'
) t order by o;
