-- scripts/conta/produccion/cuentas/txc1-textos-cuotas.sql
--
-- QBO y Anny · TXC1, un solo nombre por servicio · LO QUE CUENTA LA TANDA (1100), antes y después. SOLO LEE. Sin las dos empresas (staging), 0.
--   1. Cuotas que siguen en un servicio suelto (medido 25/12: 36 → 0).
--   2. Servicios de la lista con el texto de GoCardless (medido 25/12: 5 → 0).
--   3 y 4. Lo que suman en enero de 2027 las cuotas mensuales y anuales de cada empresa, que NO cambia (medido 25/12: Anny 5659.58 sin IVA, QBO 24705.19).
select clave, valor from (
  -- quieta: las cuotas de estos servicios no cambian solas; la lectura nocturna de GoCardless no mueve una cuota de servicio
  select 1 o, 'QBO y Anny: cuotas en un servicio suelto' clave, (select count(*) from public.conta_linea x where x.servicio_id in
  ('c822528b-b281-4e11-9bbc-b1a915c5a256', 'e0a35963-9abf-40de-997f-a50ca1ab4479', '3da27712-1e74-4435-a4c6-684a12985a37',
   'd77c7738-1c8e-49a6-abf1-584bb67b5070', 'd552c2a4-4e06-4701-bf4a-1f7215efd0e1', 'b6a95506-7664-4894-b4b5-2a29ebb799e5',
   'cae1c9ef-1581-4ddb-9b03-63a6de983573', 'dade0b86-3a7a-40d1-9bde-795c421b296c', 'de63654e-e63c-4f50-a724-98847a4571cc',
   '8c741267-0bb1-4283-9039-aee0c66c9685', '369c104a-8a0b-450e-91bd-2f11a37161a8', 'ac52b0a7-0810-4d24-b391-8dad6e273e3d',
   '9ed0742a-9645-4988-bb42-dc26d36a8ea3', '17fea4e4-8afc-43a9-b6c7-b8cc203febbf', 'f8003364-4815-435b-8f48-126c693177eb',
   '856b2fa0-5c19-438e-9c74-d40828140c59', '22ca478a-7dbe-4dd0-b464-cf53fde80bf8', 'e4a61c5a-3bd3-41dc-a2a4-50f8f16d2267'))::text valor
  union all
  -- quieta: el nombre de un servicio solo lo cambia una persona o esta tanda
  select 2, 'QBO y Anny: servicios de la lista con el texto de GoCardless', (select count(*) from public.conta_servicio s
    where s.id in ('4ec1bc00-9dd6-46cc-a7bf-7556f170f34a', 'd1f3f847-94a4-4eb8-8dc6-77b1c7303fb5', 'f3ef0531-316a-48d3-8eca-c2e712a588ab', 'ff04138d-a959-41f8-a6c4-8402b5a1d3b5', '2987cea2-e3ee-4c76-88f1-1305ef0b0c10')
      and s.nombre not in ('Vigilancia de notificaciones', 'Contasimple', 'Oficina virtual'))::text
  union all
  -- quieta: las cuotas solo cambian a mano o con la lectura de GoCardless de madrugada
  select 3, 'Anny: lo que suman las cuotas en enero', (select coalesce(sum(public.conta_linea_al_mes(x.id, date '2027-01-01')), 0) from public.conta_linea x where x.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')::text
  union all
  -- quieta: igual que la 3
  select 4, 'QBO: lo que suman las cuotas en enero', (select coalesce(sum(public.conta_linea_al_mes(x.id, date '2027-01-01')), 0) from public.conta_linea x where x.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')::text
) x order by o;
