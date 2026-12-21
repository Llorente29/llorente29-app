-- fx22 · Enlazar 21 clientes de GoCardless de QBO con su ficha · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Antes: 31 clientes con suscripción activa y sin ficha enlazada; después: 10 (los 8 dudosos, Motivex y Figueira). No toca importes.
select clave, valor from (
  select 1 o, 'clientes GC QBO con sub activa y sin ficha' clave, count(*)::text valor from conta_gc_cliente where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and party_id is null and suscripciones_activas > 0
  union all select 2, 'enlaces atados por Julio (OK 21/12)', count(*)::text from conta_gc_enlace where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and quien_name = 'Julio (OK 21/12)' and estado = 'atado'
  union all select 3, 'clientes GC con ficha, total', count(*)::text from conta_gc_cliente where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and party_id is not null
) x order by o, clave;
