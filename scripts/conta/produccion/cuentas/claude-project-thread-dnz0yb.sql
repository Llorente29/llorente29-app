-- scripts/conta/produccion/cuentas/claude-project-thread-dnz0yb.sql
--
-- IND-C2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2130 solo añade una tabla vacía de marcas y funciones: ninguna cuota debe moverse (por cuenta, regla 9, con corte fijo).
select 'cuenta ' || c.id || ' · cuotas' as clave, count(l.id)::text as valor
  from public.accounts c left join public.conta_linea l on l.account_id = c.id
                                                       and l.created_at < timestamptz '2026-12-19 21:30:00+00'
 group by c.id
order by 1;
