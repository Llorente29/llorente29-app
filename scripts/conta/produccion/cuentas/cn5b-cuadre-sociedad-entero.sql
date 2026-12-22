-- scripts/conta/produccion/cuentas/cn5b-cuadre-sociedad-entero.sql
--
-- CN5b (2350) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2350 añade una columna y una tabla vacías y funciones, y cambia cómo se cierra una pasada y el correo de la noche: no rellena ni toca
-- filas. Lo que hay junto al cuadre (sus pasadas y diferencias, y los vínculos con ERP10) no debe moverse (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · conta_erp10_cuadre' as clave, count(v.id)::text as valor
  from public.accounts c left join public.conta_erp10_cuadre v on v.account_id = c.id and v.noche <= date '2026-12-21' group by c.id
union all
select 'cuenta ' || c.id || ' · conta_erp10_cuadre_diferencia', count(d.id)::text
  from public.accounts c left join public.company e on e.account_id = c.id
  left join public.conta_erp10_cuadre_diferencia d on d.company_id = e.id and d.vista_desde <= date '2026-12-21' group by c.id
union all
select 'cuenta ' || c.id || ' · conta_erp10_vinculo', count(v.id)::text
  from public.accounts c left join public.conta_erp10_vinculo v on v.account_id = c.id and v.creado_en < timestamptz '2026-12-22 12:00:00+01' group by c.id
order by 1;
