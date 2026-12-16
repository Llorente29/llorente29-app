-- scripts/conta/produccion/cuentas/c0b-tarifas-a-base.sql
--
-- C0b · Tarifas en base (1900) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1900 cambia, en una sola empresa, el importe de sus tarifas y sus importes propios (de lo que se cobra a la base), sus
-- ajustes (precios sin IVA), sus servicios de vigilancia y Contasimple (sin retención) y la ficha de una cuota. Se mide por
-- cuenta (regla 9; también las que tienen cero) y con corte fijo (lo creado antes del 16/12/2026 a las 19:00 de Madrid):
-- cuántas tarifas y cuotas vivas hay y lo que suman (las sumas de la empresa bajan, las cuentas no cambian de número), las
-- empresas con tarifas sin IVA (sube en 1) y los servicios sin retención.
-- quieta: las cuentas solo se crean al dar de alta un cliente de Sumied, nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · tarifas' as clave,
       count(t.id)::text || ' · ' || coalesce(sum(t.importe), 0)::text as valor
  from public.accounts c
  left join public.conta_tarifa t on t.account_id = c.id and t.created_at < timestamptz '2026-12-16 19:00:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · cuotas con importe propio',
       count(l.id)::text || ' · ' || coalesce(sum(l.importe_propio), 0)::text
  from public.accounts c
  left join public.conta_linea l on l.account_id = c.id and l.importe_propio is not null
                                and l.created_at < timestamptz '2026-12-16 19:00:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · servicios sin retención', count(s.id)::text
  from public.accounts c
  left join public.conta_servicio s on s.account_id = c.id and s.sin_retencion and s.created_at < timestamptz '2026-12-16 19:00:00+01'
 group by c.id
union all
-- quieta: precios_con_iva solo lo cambia una tanda (esta) o un administrador en sus ajustes; las cuentas, como arriba.
select 'cuenta ' || c.id || ' · empresas con tarifas sin IVA', count(a.company_id)::text
  from public.accounts c
  left join public.conta_gestoria_ajustes a on a.account_id = c.id and a.precios_con_iva = false
 group by c.id
 order by 1;
