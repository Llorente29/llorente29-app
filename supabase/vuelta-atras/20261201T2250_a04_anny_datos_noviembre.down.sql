-- supabase/vuelta-atras/20261201T2250_a04_anny_datos_noviembre.down.sql
--
-- Vuelta atrás de la 2250 (A04): los códigos de cliente que puso, otra vez vacíos (solo si siguen siendo los que puso), y
-- fuera las dos decisiones de los traspasos (solo si siguen siendo las suyas). Después, la tabla de respaldo.
update public.conta_cobro_cliente c set codigo_cliente = null
  from public.conta_respaldo_a04_codigos r
 where r.company_id = c.company_id and r.party_id = c.party_id and c.codigo_cliente = r.codigo;
delete from public.conta_banco_decision
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and decision = 'no_es_cobro' and quien = 'Julio (01/12, A04)'
   and clave in ('mov:8f48d931-36dd-4c2f-a889-38c598a687ce', 'mov:a742195e-f585-40c6-b049-1d0fb37b9334');
drop table if exists public.conta_respaldo_a04_codigos;
