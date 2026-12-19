-- scripts/conta/produccion/cuentas/claude-project-thread-lgso6r.sql
--
-- GC1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2200 solo cambia una función de lectura (conta_lista_clientes): ninguna ficha del CRM debe moverse. Un total con corte
-- fijo (por cuenta, en staging, la medida de «antes» se cortaba). conta_cobro_cliente y conta_gc_cliente no tienen fecha de
-- alta: la huella de la función ya la compara el ensayo, definición a definición.
select 'fichas del CRM (total, hasta el 19/12 22:00)' as clave, count(*)::text as valor
  from public.conta_gestoria_cliente where created_at < timestamptz '2026-12-19 22:00:00+01';
