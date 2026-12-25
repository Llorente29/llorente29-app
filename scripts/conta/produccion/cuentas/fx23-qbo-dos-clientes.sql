-- scripts/conta/produccion/cuentas/fx23-qbo-dos-clientes.sql
--
-- QBO · FX23, dos clientes de GoCardless a su ficha · LO QUE CUENTA LA TANDA (2030), antes y después. SOLO LEE. Sin QBO (staging), 0 y 0.
--   1. De los dos, los que siguen sin ficha (medido 24/12: 2 → 0).
--   2. Los atados por esta tanda en los tres sitios (0 → 2).
--   3. Lo que GoCardless les cobra en enero, que NO cambia (medido 24/12: 326.70 € antes y después).
select clave, valor from (
  -- quieta: solo los ata esta tanda; la lectura de GoCardless de madrugada no los casa sola (ni N.I.F. ni correo coinciden)
  select 1 o, 'QBO: de los 2 clientes de GoCardless, sin ficha' clave, count(*)::text valor from public.conta_gc_cliente
   where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and party_id is null and gc_id in ('CU01MJV5M6RXHHBZX9B3DM95RHM6', 'CU01MK4N0VA6YV1ZXAQBR112MB4J')
  union all
  -- quieta: solo la escribe esta tanda
  select 2, 'QBO: atados por la FX23 en los tres sitios', count(*)::text from public.conta_gc_enlace e
    join public.conta_gc_cliente g on g.company_id = e.company_id and g.gc_id = e.gc_cliente_id and g.party_id = e.party_id
    join public.conta_cobro_cliente k on k.company_id = e.company_id and k.party_id = e.party_id and k.gc_cliente_id = e.gc_cliente_id
   where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.quien_name = 'Julio (24/12, FX23)' and e.estado = 'atado'
  union all
  -- quieta: las suscripciones solo cambian con la lectura de GoCardless de madrugada
  select 3, 'QBO: lo que GoCardless cobra en enero a los 2', coalesce(sum(proximo_cobro_importe), 0)::text from public.conta_gc_suscripcion
   where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and estado = 'active' and proximo_cobro_fecha between '2027-01-01' and '2027-01-31'
     and gc_cliente_id in ('CU01MJV5M6RXHHBZX9B3DM95RHM6', 'CU01MK4N0VA6YV1ZXAQBR112MB4J')
) x order by o;
