-- scripts/conta/produccion/cuentas/c0-fiscal-del-cobro.sql
--
-- C0 · Lo fiscal del cobro (1300) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1300 no cambia filas: añade una columna que admite nulos (conta_servicio.sin_retencion) y dos funciones. Se mide que los
-- servicios y los ajustes de cobro no se mueven: por cuenta (regla 9; también las que tienen cero), con corte fijo: lo creado
-- antes del 16/12/2026 a las 13:00 de Madrid. Los ajustes de cobro no tienen fecha de alta: se cuentan las empresas con tarifas
-- sin IVA (ninguna antes del C0b).
-- quieta: las cuentas solo se crean al dar de alta un cliente de Sumied, nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · servicios' as clave, count(s.id)::text as valor
  from public.accounts c
  left join public.conta_servicio s on s.account_id = c.id and s.created_at < timestamptz '2026-12-16 13:00:00+01'
 group by c.id
union all
-- quieta: precios_con_iva solo lo cambia una tanda (el C0b) o un administrador en sus ajustes; las cuentas, como arriba.
select 'cuenta ' || c.id || ' · empresas con tarifas sin IVA', count(a.company_id)::text
  from public.accounts c
  left join public.conta_gestoria_ajustes a on a.account_id = c.id and a.precios_con_iva = false
 group by c.id
 order by 1;
