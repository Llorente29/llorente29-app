-- scripts/conta/produccion/cuentas/claude-project-thread-y7i1ah.sql
--
-- SYN1 (1700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1700 añade una tabla y dos funciones y rellena la tabla nueva leyendo cuatro fuentes: ninguna de ellas debe moverse (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · conta_erp10_envio' as clave, count(v.id)::text as valor
  from public.accounts c left join public.conta_erp10_envio v on v.account_id = c.id and v.creado_en < timestamptz '2026-12-17 00:00:00+01' group by c.id
union all
select 'cuenta ' || c.id || ' · conta_estimacion_erp10', count(v.id)::text
  from public.accounts c left join public.conta_estimacion_erp10 v on v.account_id = c.id and v.traida_en < timestamptz '2026-12-17 00:00:00+01' group by c.id
union all
select 'cuenta ' || c.id || ' · conta_erp10_libro_salida_factura', count(v.id)::text
  from public.accounts c left join public.conta_erp10_libro_salida_factura v on v.account_id = c.id and v.creado_en < timestamptz '2026-12-17 00:00:00+01' group by c.id
union all
select 'cuenta ' || c.id || ' · journal_entry traídos de Diez', count(v.id)::text
  from public.accounts c left join public.journal_entry v on v.account_id = c.id and v.external_program = 'diez' and v.created_at < timestamptz '2026-12-17 00:00:00+01' group by c.id
order by 1;
