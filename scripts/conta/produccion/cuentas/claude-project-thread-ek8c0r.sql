-- scripts/conta/produccion/cuentas/claude-project-thread-ek8c0r.sql
--
-- TIEMPOS3 · La tanda añade una función de lectura, no toca filas. SOLO LEE y solo recuentos (T11). Con corte de fecha, para que lo que entra solo no
-- pare el ensayo: antes y después tiene que salir lo mismo.
select 'recibidas de antes del 26/12' clave, count(*)::text valor from public.supplier_invoice where created_at < timestamptz '2026-12-26 07:00:00+00';
