-- scripts/conta/produccion/cuentas/claude-project-thread-fkssnv.sql
--
-- FRC4 · Lo que toca la tanda y lo que no puede mover. SOLO LEE. Solo recuentos y sumas (T11). En staging no está QBO: sale 0.
with qbo as (select '58e574ec-012a-4483-9f5b-3501cc023ba4'::uuid as id)
select clave, valor from (
  -- se mueve: 0 antes, 1 después (lo enciende esta tanda)
  -- quieta: cuenta la fila de una sola sociedad por abonos_solos, y ese interruptor no lo escribe ningún proceso, solo esta tanda
  select 1 as o, 'los abonos de proveedor de QBO, por la conexion' as clave,
         (select count(*)::text from public.conta_erp10_salida_empresa z where z.company_id = (select id from qbo) and z.abonos_solos) as valor
  union all
  -- quieta: los de las demás sociedades no los toca esta tanda
  select 2, 'otras sociedades con los abonos por la conexion',
         (select count(*)::text from public.conta_erp10_salida_empresa z where z.abonos_solos and z.company_id <> (select id from qbo))
  union all
  -- quieta: la fecha desde la que sale QBO no la toca esta tanda
  select 3, 'QBO sale a ERP10 desde', coalesce((select z.desde::text from public.conta_erp10_salida_empresa z where z.company_id = (select id from qbo)), '0')
) z order by o;
