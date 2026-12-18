-- scripts/conta/produccion/cuentas/claude-project-thread-v3fr3o.sql
--
-- CN2a (2230) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2230 añade una tabla, cuatro funciones y un cron y no rellena nada: lo que ya existe junto al cuadre (los vínculos con ERP10 y la salida a
-- ERP10 de cada empresa) no debe moverse (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · conta_erp10_vinculo' as clave, count(v.id)::text as valor
  from public.accounts c left join public.conta_erp10_vinculo v on v.account_id = c.id and v.creado_en < timestamptz '2026-12-18 22:30:00+01' group by c.id
union all
select 'cuenta ' || c.id || ' · conta_erp10_salida_empresa', count(v.company_id)::text
  from public.accounts c left join public.conta_erp10_salida_empresa v on v.account_id = c.id and v.cambiado_en < timestamptz '2026-12-18 22:30:00+01' group by c.id
order by 1;
