-- scripts/conta/produccion/cuentas/claude-project-thread-ec3ly3.sql
--
-- RET2c · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1900 solo cambia funciones de cálculo: ninguna declaración 190/180 debe aparecer ni desaparecer (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · tax_return 190/180' as clave, count(t.id)::text as valor
  from public.accounts c left join public.tax_return t on t.account_id = c.id and t.form_code in ('190', '180')
                                                      and t.created_at < timestamptz '2026-12-19 19:00:00+01'
 group by c.id
order by 1;
