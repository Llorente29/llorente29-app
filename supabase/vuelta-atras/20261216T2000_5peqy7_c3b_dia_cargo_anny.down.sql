-- supabase/vuelta-atras/20261216T2000_5peqy7_c3b_dia_cargo_anny.down.sql
-- sin prueba con datos: la empresa de Anny solo está en producción; el ensayo de la vuelta atrás la pasa allí.
--
-- C3b · La vuelta atrás: cada cliente de Anny vuelve al día que tenía antes de unificar, desde conta_c3b_respaldo.
update public.conta_cobro_dia_cargo d
   set dia = r.dia, origen = r.origen, fijado_at = now()
  from public.conta_c3b_respaldo r
 where r.company_id = d.company_id and r.party_id = d.party_id;
drop table if exists public.conta_c3b_respaldo;
