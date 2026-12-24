-- scripts/conta/produccion/cuentas/cf8-qbo-cuotas-ficha.sql
--
-- QBO · CF8, las cuotas de ocho clientes a la ficha con la que se les cobra · LO QUE CUENTA LA TANDA (1430), antes y después. SOLO LEE.
-- Sin QBO (staging), 0 antes y después. Los ocho pares, los de la tanda.
--   1. Cuotas y precios propios que siguen en la ficha que no es (medido 24/12: 25 cuotas y 14 precios, 39 → 0).
--   2. Fichas buenas que en enero no suman lo que les cobra GoCardless (medido 24/12: 8 → 0).
--   3. Lo que les cobra GoCardless en enero a las ocho, que NO cambia (medido 24/12: 1361.25 € antes y después).
with par (vieja, buena, gc) as (values
  ('89f7a51b-c23e-4a64-9edb-b304b7b2c6a6'::uuid, '3ec86880-e7a1-4855-a1c0-8eaf65110f11'::uuid, 'CU01KFR8E5Y8G7'),
  ('66b5622b-21b1-42f4-bcec-6576dc061253', '3a603a26-8a7e-4996-81c6-295ad2079012', 'CU01KVQ6HBY1T8'),
  ('8fabc2f5-b670-4849-927a-be597ba1b20f', '140158a0-946a-4c07-9f10-f4dea1fe9ab2', 'CU01KGFJ1NFFHT'),
  ('30f60cca-8cf4-4c0e-a279-c698978d5acc', '31f7458e-2143-4a82-85b0-ffb9f0d3570a', 'CU0044R2PV5TFQ'),
  ('b9fdeedc-2f59-4ae6-b645-d4d02fb5dd79', '67551484-bac4-4c61-8daa-a40b075cadd2', 'CU01KK31D04CM3'),
  ('1e19ccb2-549b-40b2-9660-77f1eb9973ea', 'af64d64b-5380-4af6-91b4-a3bab0b6fcdc', 'CU01KJX7F3K6Z3'),
  ('b9bd9b9c-2682-4486-84f0-de1561f0a512', '74602ca5-4e01-4013-b736-b4ca0a6ce012', 'CU01M47QWWDSM1JK2S0BM7MQRJWC'),
  ('e89f74ef-98ff-4b1d-a4e1-783048fb7a37', '8a87f966-11d3-433c-a46c-a3b6ff00851b', 'CU01MCZ5FB6ASW1DWA9H4XAETW3J')
), gc as (
  select p.buena, coalesce(sum(su.importe), 0) importe from par p
    left join public.conta_gc_suscripcion su on su.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and su.gc_cliente_id = p.gc and su.estado = 'active' and su.intervalo = 'monthly'
   group by p.buena
)
select clave, valor from (
  -- quieta: las cuotas y los precios de estas fichas no cambian solos; la lectura nocturna de GoCardless no mueve una cuota de ficha
  select 1 o, 'QBO: cuotas y precios de los 8 clientes en la ficha que no es' clave,
         ((select count(*) from public.conta_linea x join par p on p.vieja = x.party_id where x.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
          + (select count(*) from public.conta_tarifa t join par p on p.vieja = t.party_id where t.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'))::text valor
  union all
  -- quieta: igual que la 1; las suscripciones solo cambian con la lectura de GoCardless de madrugada
  select 2, 'QBO: fichas buenas que en enero no suman lo de GoCardless',
         (select count(*) from gc where gc.importe is distinct from coalesce((select sum(public.conta_linea_al_mes(x.id, date '2027-01-01')) from public.conta_linea x
           where x.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and x.party_id = gc.buena), 0))::text
  union all
  -- quieta: las suscripciones solo cambian con la lectura de GoCardless de madrugada
  select 3, 'QBO: lo que GoCardless cobra en enero a los 8', (select sum(importe) from gc)::text
) x order by o;
