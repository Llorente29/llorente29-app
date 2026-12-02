-- supabase/vuelta-atras/20261202T1340_a05_anny_remates_datos.down.sql
--
-- Vuelta atrás de la 1340 (A05): la ficha de BUBBLEDETAIL como estaba (solo si sigue como la dejó la 1340) y fuera la
-- corrección «Renta anual 2025» que apuntó (solo la suya). Después, la tabla de respaldo.

update public.party p set name = r.antes->>'name'
  from public.conta_respaldo_a05 r where r.que = 'ficha' and p.id = r.clave::uuid and p.name = 'BUBBLEDETAIL SL';
update public.customer_fiscal f set legal_name = r.antes->>'legal_name', fiscal_street = r.antes->>'fiscal_street',
       fiscal_postal_code = r.antes->>'fiscal_postal_code', fiscal_city = r.antes->>'fiscal_city', fiscal_province = r.antes->>'fiscal_province'
  from public.conta_respaldo_a05 r where r.que = 'ficha' and f.party_id = r.clave::uuid and f.legal_name = 'BUBBLEDETAIL SL';
delete from public.conta_factura_correccion c using public.conta_respaldo_a05 r
 where r.que = 'correccion' and c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and c.clave = r.clave and c.quien = 'Julio (02/12, A05)';
drop table if exists public.conta_respaldo_a05;
