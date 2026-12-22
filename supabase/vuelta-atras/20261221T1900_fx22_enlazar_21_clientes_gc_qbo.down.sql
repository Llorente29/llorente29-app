-- FX22 · vuelta atrás: los 21 clientes enlazados por «Julio (OK 21/12)» vuelven a como estaban (sin ficha; enlace como antes o fuera).
-- ORDEN: primero conta_gc_cliente (lee e.antes y e.party_id), luego las diferencias, luego el enlace, al final las decisiones.
update public.conta_gc_cliente g set party_id = null, casado_por = e.antes->'gc_cliente'->>'casado_por'
  from public.conta_gc_enlace e
 where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.company_id = g.company_id and e.gc_cliente_id = g.gc_id
   and e.quien_name = 'Julio (OK 21/12)' and e.porque like 'Julio dijo «ok» (21/12)%' and g.party_id = e.party_id;
update public.conta_gestoria_diferencia d set vigente = true
 where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.id in (
   select (jsonb_array_elements_text(e.antes->'gc_cliente'->'diferencias'))::uuid from public.conta_gc_enlace e
    where e.company_id = d.company_id and e.quien_name = 'Julio (OK 21/12)' and e.porque like 'Julio dijo «ok» (21/12)%');
delete from public.conta_gc_enlace e
 where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.quien_name = 'Julio (OK 21/12)' and e.porque like 'Julio dijo «ok» (21/12)%'
   and jsonb_typeof(e.antes->'enlace') is distinct from 'object';
update public.conta_gc_enlace e set party_id = nullif(e.antes->'enlace'->>'party_id','')::uuid, por = e.antes->'enlace'->>'por', estado = e.antes->'enlace'->>'estado',
  porque = e.antes->'enlace'->>'porque', quien_name = e.antes->'enlace'->>'quien_name', decidido_at = nullif(e.antes->'enlace'->>'decidido_at','')::timestamptz,
  updated_at = (e.antes->'enlace'->>'updated_at')::timestamptz, antes = null
 where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.quien_name = 'Julio (OK 21/12)' and e.porque like 'Julio dijo «ok» (21/12)%';
delete from public.conta_gestoria_decision where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and quien_name = 'Julio (OK 21/12)' and tipo = 'enlace' and frase like '%OK de Julio 21/12%';
