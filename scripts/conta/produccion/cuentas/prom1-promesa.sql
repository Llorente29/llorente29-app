-- scripts/conta/produccion/cuentas/prom1-promesa.sql
--
-- PROM1 · La promesa de pago del CRM pausa los avisos (20261218T0900) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0900 no cambia ninguna fila: añade dos funciones y cambia dos con respaldo (una línea cada una). Se mide, por cuenta (regla 9;
-- también las que tienen cero), que no se mueven las gestiones de cobranza del CRM, los avisos de impagado, los envíos ni los recibos.
-- quieta: las cuentas no se crean a mitad de un ensayo.
select 'cuenta ' || c.id || ' · gestiones de cobranza del CRM' as clave, count(g.id)::text as valor
  from public.accounts c
  left join public.conta_crm_cobranza_gestion g on g.account_id = c.id and g.creado_at < timestamptz '2026-12-18 11:00:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · avisos de impagado', count(a.id)::text
  from public.accounts c
  left join public.conta_recobro_aviso a on a.account_id = c.id and a.creado_at < timestamptz '2026-12-18 11:00:00+01'
 group by c.id
union all
-- quieta: solo los recibos devueltos antes de hoy; la tanda no los toca.
select 'cuenta ' || c.id || ' · recibos en recobro (cent)', coalesce(sum(r.devuelto_cent), 0)::text
  from public.accounts c
  left join public.conta_recibo_control r on r.account_id = c.id and r.devuelto_el < date '2026-12-18'
 group by c.id
 order by 1;
