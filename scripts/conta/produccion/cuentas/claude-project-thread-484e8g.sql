-- scripts/conta/produccion/cuentas/claude-project-thread-484e8g.sql
--
-- RET2a · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1600 y la 1601 solo cambian funciones de lectura y cálculo: ninguna fila de las declaraciones debe moverse (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · tax_return 111/115' as clave, count(t.id)::text as valor
  from public.accounts c left join public.tax_return t on t.account_id = c.id and t.form_code in ('111', '115') group by c.id
union all
select 'cuenta ' || c.id || ' · tax_return_box 111/115', count(b.tax_return_id)::text
  from public.accounts c left join public.tax_return t on t.account_id = c.id and t.form_code in ('111', '115')
  left join public.tax_return_box b on b.tax_return_id = t.id group by c.id
order by 1;
