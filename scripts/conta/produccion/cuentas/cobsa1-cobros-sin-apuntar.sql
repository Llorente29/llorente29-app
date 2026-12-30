-- scripts/conta/produccion/cuentas/cobsa1-cobros-sin-apuntar.sql
--
-- COBSA1 · Aviso de cobros sin apuntar (20261230T0800) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0800 solo añade una tabla y una función con su cron: no escribe ninguna fila de lo que ya existe.
-- Por cuenta (regla 9; también las que tienen cero).
-- quieta: los cobros de GoCardless ya preparados antes de la tanda.
select 'cuenta ' || c.id || ' · cobros de GoCardless preparados' as clave, count(g.gc_id)::text as valor
  from public.accounts c
  left join public.conta_gc_asiento g on g.account_id = c.id and g.clase = 'cobro' and g.preparado_en < timestamptz '2026-12-30 08:00:00+01'
 group by c.id
 order by 1;
