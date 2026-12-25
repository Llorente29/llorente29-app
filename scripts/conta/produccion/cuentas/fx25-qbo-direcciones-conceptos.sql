-- scripts/conta/produccion/cuentas/fx25-qbo-direcciones-conceptos.sql
--
-- QBO · FX25, dos fichas completas y dos conceptos · LO QUE CUENTA LA TANDA (1030), antes y después. SOLO LEE. Sin QBO (staging), 0.
-- Sin identificadores: cada ficha y cada cargo, por el md5 de su id (el repositorio es público).
--   1. De las 2 fichas, las que tienen todo lo que pide la factura: NIF, dirección, correo y número (medido 25/12: 0 → 2).
--   2. De los 2 cargos sueltos sin concepto de Cegid, los que ya lo tienen (medido 25/12: 0 → 2).
select clave, valor from (
  -- quieta: los datos fiscales de una ficha que ya existe solo los cambia una persona
  select 1 o, 'QBO: de las 2 fichas, las que tienen todo para facturar' clave, count(*)::text valor
    from public.conta_cobro_cliente k join public.customer_fiscal f on f.party_id = k.party_id
   where k.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and md5(k.party_id::text) in ('12a0529a8d8329b790f17e2454feb8f9', '2668c5c2c5b291b7b7da5860d412eb0f')
     and k.codigo_cliente is not null and f.email is not null and public._conta_f3_ficha(k.company_id, k.codigo_cliente) is null
  union all
  -- quieta: el concepto solo lo elige una persona
  select 2, 'QBO: de los 2 cargos sin concepto, los que lo tienen', count(*)::text
    from public.conta_cegid_concepto_elegido
   where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and que = 'cobro' and concepto = '00001' and md5(gc_id) in ('ed6318ce0d015bb29625aa471a4845b1', 'd31203bb0a80a009dc24ed22a766026b')
) x order by o;
