-- scripts/conta/produccion/cuentas/claude-project-thread-7sc82h.sql
--
-- CIE1 (1400) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1400 cambia en caliente conta_modelo_traer_erp10 (misma firma). No toca filas por sí sola: solo bloquea meses cuando
-- alguien trae 130 presentados de ERP10. Se mide que los 130 y los bloqueos no se mueven durante el ensayo.
select clave, valor from (
  select 1 o, 'cuenta ' || f.account_id || ' · 130 guardados' clave, count(*)::text valor
    from public.conta_modelo_fraccionado f where f.modelo = '130' group by f.account_id
  union all
  select 2, 'cuenta ' || l.account_id || ' · meses bloqueados vivos', count(*)::text
    from public.fiscal_period_lock l where l.reopened_at is null group by l.account_id
  union all
  select 3, 'todas las cuentas · funciones conta_modelo_traer_erp10', count(*)::text from pg_proc where proname = 'conta_modelo_traer_erp10'
) t order by o, clave;
