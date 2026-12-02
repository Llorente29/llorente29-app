-- supabase/vuelta-atras/20261202T0900_a06_anny_nif_ficha.down.sql
--
-- Vuelta atrás de la 0900 (A06): la ficha con el NIF que tenía (solo si sigue con el que puso la 0900), su tipo de NIF
-- como estaba, fuera el cambio apuntado y los avisos de choque que cerró, abiertos otra vez. Después, la tabla de respaldo.

update public.party p set tax_id = r.tax_id, updated_at = now()
  from public.conta_respaldo_a06_nif r, public.conta_cegid_cliente k
 where p.id = r.party_id and k.company_id = r.company_id and k.codigo = 1508 and p.tax_id = public.party_nif(k.nif);
update public.customer_fiscal f set tax_id_type = r.tax_id_type, updated_at = now()
  from public.conta_respaldo_a06_nif r where f.party_id = r.party_id;
delete from public.conta_cliente_dato_cambio c using public.conta_respaldo_a06_nif r
 where c.party_id = r.party_id and c.company_id = r.company_id and c.campo = 'nif' and c.hecho_por_nombre = 'Julio (02/12, A06)';
update public.conta_gestoria_diferencia d set vigente = true
  from public.conta_respaldo_a06_nif r where d.party_id = r.party_id and d.id = any (r.diferencias) and not d.vigente;
drop table if exists public.conta_respaldo_a06_nif;
