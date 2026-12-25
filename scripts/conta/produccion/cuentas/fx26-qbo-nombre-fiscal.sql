-- scripts/conta/produccion/cuentas/fx26-qbo-nombre-fiscal.sql
--
-- QBO · FX26, el nombre fiscal de una sociedad sin la persona entre paréntesis · LO QUE CUENTA LA TANDA (1130), antes y después. SOLO LEE. Sin QBO
-- (staging), 0. Sin nombres: el repositorio es público. Medido el 25/12: 1 → 0.
-- quieta: los datos fiscales de una ficha que ya existe solo los cambia una persona
select 'QBO: fichas con un paréntesis en el nombre fiscal' clave, count(*)::text valor
  from public.conta_cobro_cliente k join public.customer_fiscal f on f.party_id = k.party_id
 where k.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and f.legal_name like '%(%';
