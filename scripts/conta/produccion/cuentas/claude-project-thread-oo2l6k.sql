-- scripts/conta/produccion/cuentas/claude-project-thread-oo2l6k.sql
--
-- RET2b · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Solo añade columnas nulas y cambia una función de traer: ninguna emitida debe aparecer ni desaparecer (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · emitidas de estimación' as clave, count(e.id)::text as valor
  from public.accounts c left join public.conta_estimacion_emitida e on e.account_id = c.id and e.created_at < timestamptz '2026-12-19 18:30:00+01'
 group by c.id
order by 1;
