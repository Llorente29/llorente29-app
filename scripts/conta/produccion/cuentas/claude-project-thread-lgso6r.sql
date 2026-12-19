-- scripts/conta/produccion/cuentas/claude-project-thread-lgso6r.sql
--
-- GC1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2200 solo cambia una función de lectura (conta_lista_clientes): ninguna fila de clientes ni de cobros debe moverse.
-- Totales (no por cuenta: con cientos de cuentas en staging la medida de «antes» se corta y no compara).
select 'fichas del CRM (total)' as clave, count(*)::text as valor from public.conta_gestoria_cliente
union all
select 'cobro por cliente (total)', count(*)::text from public.conta_cobro_cliente
union all
select 'clientes de GoCardless con ficha (total)', count(*)::text from public.conta_gc_cliente where party_id is not null
order by 1;
