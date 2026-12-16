-- scripts/conta/produccion/cuentas/c3-cobro-real.sql
--
-- C3 · El cobro real por empresa (1830) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1830 no cambia filas que existan: añade columnas a conta_cobro_gocardless (nulas o con valor por defecto) y dos tablas
-- nuevas, y cambia dos funciones. Se mide que las conexiones de GoCardless y los recibos del cobro no se mueven: por cuenta
-- (regla 9; también las que tienen cero), con corte fijo: lo de antes del 16/12/2026 a las 18:30 de Madrid.
-- quieta: las cuentas solo se crean al dar de alta un cliente de Sumied, nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · conexiones de GoCardless' as clave, count(g.company_id)::text as valor
  from public.accounts c
  left join public.conta_cobro_gocardless g on g.account_id = c.id and g.created_at < timestamptz '2026-12-16 18:30:00+01'
 group by c.id
union all
-- quieta: un recibo preparado solo lo crea «Preparar el cobro», que nadie lanza a mitad de un ensayo.
select 'cuenta ' || c.id || ' · recibos del cobro', count(r.id)::text
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id and r.preparado_at < timestamptz '2026-12-16 18:30:00+01'
 group by c.id
union all
-- quieta: el entorno de una conexión solo lo cambia una persona al conectar GoCardless, nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · conexiones reales de GoCardless', count(g.company_id)::text
  from public.accounts c
  left join public.conta_cobro_gocardless g on g.account_id = c.id and g.entorno = 'real' and g.created_at < timestamptz '2026-12-16 18:30:00+01'
 group by c.id
 order by 1;
