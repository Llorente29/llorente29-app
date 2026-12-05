-- scripts/conta/produccion/cuentas/a21d-fuera-dos-asientos.sql
-- A21d (2200) · LO QUE CUENTA LA TANDA. SOLO LEE.
select clave, valor from (
  -- quieta: la carga de 2026 de QBO está en prueba y solo la toca esta tanda
  select 1 o, 'Asientos de la carga de 2026 de QBO' clave,
         (select count(*)::text from public.journal_entry where import_run_id = '8b1f275b-f03e-4313-bf3c-cf0e46def7a6') valor
  union all
  -- quieta: solo los toca esta tanda
  select 2, 'Los 3/2289 y 3/2597 en la carga',
         (select count(*)::text from public.journal_entry where import_run_id = '8b1f275b-f03e-4313-bf3c-cf0e46def7a6' and external_series = '3' and external_number in ('2289', '2597'))
) q order by o;
