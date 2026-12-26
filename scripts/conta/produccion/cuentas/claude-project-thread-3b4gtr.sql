-- scripts/conta/produccion/cuentas/claude-project-thread-3b4gtr.sql
--
-- El alta del cliente ganado · SOLO LEE. Solo recuentos (T11). La tanda no escribe en ninguna fila de antes: no cambia ningún presupuesto y el
-- almacén de los documentos de identidad no puede ser público.
select clave, valor from (
  -- quieta: siempre es 0, antes porque no existe y después porque nace privado.
  select 1 o, 'almacenes públicos con documentos de identidad' clave, count(*)::text valor from storage.buckets where id = 'conta-identificacion' and public
  union all
  -- quieta: compara cada presupuesto con su propio estado; uno nuevo a mitad del ensayo también cumple.
  select 2, 'presupuestos pagados sin fecha de pago', count(*)::text from public.conta_crm_presupuesto where estado = 'pagado' and pagado_at is null
) t order by o;
