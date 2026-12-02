-- supabase/vuelta-atras/20261202T1010_a07_enlaces_a_mano_datos.down.sql
--
-- Vuelta atrás de la 1010 (A07): conta_gc_cliente.party_id como estaba y la ficha casada por correo con su cliente de GoCardless
-- (solo si siguen como los dejó la 1010). Después, la tabla de respaldo.

update public.conta_gc_cliente g set party_id = nullif(r.antes->>'party_id', '')::uuid, casado_por = r.antes->>'casado_por'
  from public.conta_respaldo_a07 r
 where r.que = 'gc_cliente' and g.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and g.gc_id = r.clave and g.casado_por = 'persona';
update public.conta_cobro_cliente c set gc_cliente_id = r.antes->>'gc_cliente_id', gc_casado_por = r.antes->>'gc_casado_por',
       updated_at = nullif(r.antes->>'updated_at', '')::timestamptz, updated_by_name = r.antes->>'updated_by_name'
  from public.conta_respaldo_a07 r
 where r.que = 'cobro_cliente' and c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and c.party_id = r.clave::uuid and c.gc_cliente_id is null;
drop table if exists public.conta_respaldo_a07;
