-- scripts/conta/produccion/cuentas/fx24-qbo-fichas-conceptos.sql
--
-- QBO · FX24, el cobro de dos clientes a su ficha y dos conceptos · LO QUE CUENTA LA TANDA (1000), antes y después. SOLO LEE. Sin QBO (staging), 0.
-- Sin identificadores: cada ficha y cada suscripción, por el md5 de su id (el repositorio es público).
--   1. De los 2 clientes, los que en enero cobran lo de GoCardless desde la ficha con la que se facturan, atados por persona (medido 25/12: 0 → 2).
--   2. De las 2 suscripciones sin concepto de Cegid, las que ya lo tienen (medido 25/12: 0 → 2).
--   3. Lo que suman en enero las cuotas de los 2 clientes, que NO cambia (medido 25/12: 326.70 € antes y después).
with buena (ficha, importe) as (values ('32c735bac0c7d53a0c956bbf65e9077a', 84.70), ('401866a6304acb0e9b7b343c746ae3eb', 242.00))
select clave, valor from (
  -- quieta: solo los pasa esta tanda; atados por persona, la lectura de GoCardless de madrugada no los mueve
  select 1 o, 'QBO: de los 2 clientes, los que cobran enero desde su ficha' clave, count(*)::text valor
    from public.conta_gc_enlace e
    join buena b on b.ficha = md5(e.party_id::text)
    join public.conta_cobro_cliente k on k.company_id = e.company_id and k.party_id = e.party_id and k.gc_cliente_id = e.gc_cliente_id
   where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.por = 'persona' and e.estado = 'atado'
     and (select sum(public.conta_linea_al_mes(l.id, date '2027-01-01')) from public.conta_linea l where l.company_id = e.company_id and l.party_id = e.party_id) = b.importe
  union all
  -- quieta: el concepto solo lo elige una persona
  select 2, 'QBO: de las 2 suscripciones sin concepto, las que lo tienen', count(*)::text
    from public.conta_cegid_concepto_elegido
   where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and que = 'suscripcion' and (md5(gc_id), concepto) in (('ca1ba97474c1c9f596044ce585041368', '00001'), ('da65337640ea0fb715eb4dfbb533cc08', '0008'))
  union all
  -- quieta: el importe de una cuota solo cambia con la lectura de GoCardless de madrugada
  select 3, 'QBO: lo que suman en enero las cuotas de los 2 clientes', coalesce(sum(public.conta_linea_al_mes(l.id, date '2027-01-01')), 0)::text
    from public.conta_linea l
   where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and md5(l.id::text) in ('82c592a71125bcb9cfc4b41471795d4a', '592141805ab27968e9769f434a4f092c')
) x order by o;
