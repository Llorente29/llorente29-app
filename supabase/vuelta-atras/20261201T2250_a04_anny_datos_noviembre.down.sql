-- supabase/vuelta-atras/20261201T2250_a04_anny_datos_noviembre.down.sql
--
-- Vuelta atrás de la 2250 (A04): los códigos de cliente que puso, otra vez vacíos (solo si siguen siendo los que puso), y
-- fuera las dos decisiones de los traspasos (solo si siguen siendo las suyas). Después, la tabla de respaldo.
-- Antes, los 16 enlaces de sus clientes de GoCardless (paso 3), como estaban: el cliente de GoCardless, su enlace, la ficha y
-- las otras fichas que lo tenían; y fuera del historial de «Atar a Cegid» lo que apuntó.

-- 3 · Los enlaces, en orden inverso.
delete from public.conta_cegid_atado a using public.conta_respaldo_a04_enlaces r
 where a.company_id = r.company_id and a.party_id = r.party_id and a.codigo = r.codigo and a.quien = 'Julio (01/12, A04)';
update public.conta_gc_cliente g set party_id = nullif(r.gc_cliente->>'party_id', '')::uuid, casado_por = r.gc_cliente->>'casado_por'
  from public.conta_respaldo_a04_enlaces r where g.company_id = r.company_id and g.gc_id = r.gc_cliente_id;
delete from public.conta_gc_enlace e using public.conta_respaldo_a04_enlaces r
 where e.company_id = r.company_id and e.gc_cliente_id = r.gc_cliente_id and r.enlace is null;
update public.conta_gc_enlace e set party_id = nullif(r.enlace->>'party_id', '')::uuid, por = r.enlace->>'por', estado = r.enlace->>'estado',
       porque = r.enlace->>'porque', quien = nullif(r.enlace->>'quien', '')::uuid, quien_name = r.enlace->>'quien_name',
       decidido_at = nullif(r.enlace->>'decidido_at', '')::timestamptz, updated_at = nullif(r.enlace->>'updated_at', '')::timestamptz
  from public.conta_respaldo_a04_enlaces r where e.company_id = r.company_id and e.gc_cliente_id = r.gc_cliente_id and r.enlace is not null;
-- La ficha: si no tenía fila, fuera la fila (el paso 1 no la tocó: sin fila no tenía nada que rellenar); si la tenía, como
-- estaba, salvo el código que el paso 1 puso por su NIF (ése lo devuelve el paso 1, abajo).
delete from public.conta_cobro_cliente c using public.conta_respaldo_a04_enlaces r
 where c.company_id = r.company_id and c.party_id = r.party_id and r.cobro_cliente is null;
update public.conta_cobro_cliente c set gc_cliente_id = r.cobro_cliente->>'gc_cliente_id', gc_casado_por = r.cobro_cliente->>'gc_casado_por',
       forma_cobro = r.cobro_cliente->>'forma_cobro', codigo_cliente = coalesce(nullif(r.cobro_cliente->>'codigo_cliente', '')::int,
         (select a.codigo from public.conta_respaldo_a04_codigos a where a.company_id = c.company_id and a.party_id = c.party_id)),
       updated_at = nullif(r.cobro_cliente->>'updated_at', '')::timestamptz, updated_by_name = r.cobro_cliente->>'updated_by_name'
  from public.conta_respaldo_a04_enlaces r where c.company_id = r.company_id and c.party_id = r.party_id and r.cobro_cliente is not null;
-- Las otras fichas que tenían ese cliente de GoCardless, con él otra vez.
update public.conta_cobro_cliente c set gc_cliente_id = o->>'gc_cliente_id', gc_casado_por = o->>'gc_casado_por',
       updated_at = nullif(o->>'updated_at', '')::timestamptz, updated_by_name = o->>'updated_by_name'
  from public.conta_respaldo_a04_enlaces r, jsonb_array_elements(r.otras) o
 where c.company_id = r.company_id and c.party_id = (o->>'party_id')::uuid;
drop table if exists public.conta_respaldo_a04_enlaces;

-- 2 y 1 · Las decisiones y los códigos.
update public.conta_cobro_cliente c set codigo_cliente = null
  from public.conta_respaldo_a04_codigos r
 where r.company_id = c.company_id and r.party_id = c.party_id and c.codigo_cliente = r.codigo;
delete from public.conta_banco_decision
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and decision = 'no_es_cobro' and quien = 'Julio (01/12, A04)'
   and clave in ('mov:8f48d931-36dd-4c2f-a889-38c598a687ce', 'mov:a742195e-f585-40c6-b049-1d0fb37b9334');
drop table if exists public.conta_respaldo_a04_codigos;
