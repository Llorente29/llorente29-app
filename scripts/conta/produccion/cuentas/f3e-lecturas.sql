-- scripts/conta/produccion/cuentas/f3e-lecturas.sql
--
-- F3e · Clientes de ERP10 cada noche (1749) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1749 no escribe en ninguna fila al aplicarse: la copia de clientes de ERP10 no se mueve. Por cuenta y empresa
-- (regla 9): cuántos clientes de ERP10 hay copiados y cuándo se leyeron por última vez; y cuántos trabajos de cron de
-- ERP10 hay (antes 0, después 1).
select clave, valor from (
  select 1 o, 'cuenta ' || k.account_id || ' · empresa ' || k.company_id || ' · clientes de ERP10 copiados' clave, count(*)::text valor
    from public.conta_cegid_cliente k group by k.account_id, k.company_id
  union all
  select 2, 'cuenta ' || k.account_id || ' · empresa ' || k.company_id || ' · última lectura de clientes de ERP10', to_char(max(k.leido_at) at time zone 'Europe/Madrid', 'YYYY-MM-DD HH24:MI')
    from public.conta_cegid_cliente k group by k.account_id, k.company_id
  union all
  select 3, 'todas las cuentas · trabajos de cron de clientes de ERP10', count(*)::text
    from cron.job where jobname = 'conta-cegid-clientes-noche'
) t order by o, clave;
