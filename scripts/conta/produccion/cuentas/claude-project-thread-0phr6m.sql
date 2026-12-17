-- scripts/conta/produccion/cuentas/claude-project-thread-0phr6m.sql
--
-- SYN2 (1800) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1800 solo añade; ninguna factura ni salida apuntada debe moverse (por cuenta, regla 9).
select 'cuenta ' || c.account_id || ' · salidas' as clave, count(s.id)::text as valor
  from public.company c left join public.conta_erp10_libro_salida s on s.company_id = c.id and s.account_id = c.account_id
 group by c.account_id
union all
select 'cuenta ' || c.account_id || ' · salidas_factura', count(f.id)::text
  from public.company c left join public.conta_erp10_libro_salida_factura f on f.company_id = c.id and f.account_id = c.account_id
 group by c.account_id;
