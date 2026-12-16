-- supabase/vuelta-atras/20261216T0540_num3_correo_ficha_desde_cegid.down.sql
--
-- Vuelta atrás de la 0540 (NUM3): quita de la ficha fiscal solo el correo que puso la 0540, y solo si sigue siendo el mismo (si
-- alguien lo ha cambiado después, se queda); borra las fichas fiscales que creó, solo si su correo sigue siendo el puesto. Y fuera
-- su tabla de apuntes.
update public.customer_fiscal cf set email = null
  from public.conta_num3_correo_puesto p
 where cf.party_id = p.party_id and not p.ficha_nueva and lower(btrim(cf.email)) = p.correo;
delete from public.customer_fiscal cf
 using public.conta_num3_correo_puesto p
 where cf.party_id = p.party_id and p.ficha_nueva and lower(btrim(cf.email)) = p.correo;
drop table if exists public.conta_num3_correo_puesto;
