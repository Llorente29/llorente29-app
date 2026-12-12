-- scripts/conta/produccion/cuentas/f3e-lecturas.sql
--
-- F3e · Clientes de ERP10 cada noche (1749) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1749 no escribe en ninguna fila al aplicarse (solo añade una función y un trabajo de pg_cron). La copia de clientes
-- de ERP10 (conta_cegid_cliente) no se mide aquí: la rehace entera cualquier «Volver a leer» de una persona, y pararía el
-- ensayo sin culpa de la tanda. Se cuenta lo que añade: la función (antes 0, después 1) y el trabajo de cron (antes 0,
-- después 1).
select clave, valor from (
  select 1 o, 'todas las cuentas · función conta_cegid_clientes_despertar' clave, count(*)::text valor
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'conta_cegid_clientes_despertar'
  union all
  select 2, 'todas las cuentas · trabajos de cron de clientes de ERP10', count(*)::text
    from cron.job where jobname = 'conta-cegid-clientes-noche'
) t order by o, clave;
