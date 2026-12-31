-- supabase/migrations/20261231T1900_dj47ip_prev5_nota_anulada_no_cuenta.sql
--
-- cambia: public._conta_cobro_fuera_del_mes · prueba: supabase/staging/sql/20261231_dj47ip_prev5_nota_anulada_prueba.sql
--
-- PREV5 · QUIEN TIENE SU NOTA DEL MES ANULADA NO CUENTA EN LO QUE SE COBRA (Julio, 31/12: «si cancelé o anulé algo será verdad»).
-- Una nota anulada no se vuelve a preparar ni se carga nunca (conta_cobro_guardar, conta_cobro_para_enviar), pero sus cuotas y sus trabajos extra «con la
-- cuota» seguían sumando en lo que se aprueba, y la baja salía como «ya no coincide con lo aprobado». Ahora queda fuera del mes, con su motivo.
--   · SOLO si no le queda nada que cobrar: ni un cargo suyo en GoCardless ese mes (suelto, atrasado o de una suscripción sin pausar), ni
--     un trabajo extra que se cobra aparte. Si le queda algo, sigue contando como hasta ahora.
--   · No cambia ninguna fila, no cancela ni crea cargos, no borra el trabajo extra. Misma firma. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261231T1900_dj47ip_prev5_nota_anulada_no_cuenta.down.sql

set local lock_timeout = '20s';

select public._respaldar_funcion('public._conta_cobro_fuera_del_mes(uuid,text)', '20261231T1900_dj47ip_prev5_nota_anulada_no_cuenta');

create or replace function public._conta_cobro_fuera_del_mes(p_company uuid, p_mes text)
returns table (o_party uuid, o_motivo text) language sql stable security definer set search_path = public as $$
  with anulada as materialized (
    select r.party_id, r.numero from public.conta_recibo r
     where r.company_id = p_company and r.mes = p_mes and r.anulada_motivo is not null),  -- una por cliente y mes (conta_recibo_clave_de_verdad)
  cobra as materialized (
    select g.o_party party_id from public._conta_gc_del_mes(p_company, p_mes) g where exists (select 1 from anulada) and g.o_party is not null and (g.o_tipo <> 'cuota' or not g.o_pausada)
    union
    select e.o_party from public._conta_cobro_extras_del_mes(p_company, p_mes) e where exists (select 1 from anulada) and e.o_forma = 'aparte')
  select distinct on (z.party_id) z.party_id, z.motivo from (
    select x.party_id, x.motivo, 0 o from public.conta_cobro_fuera_mes x where x.company_id = p_company and x.mes = p_mes and x.vuelto_at is null
    union all
    select r.party_id, 'su nota está en «este mes no»', 1 from public.conta_recibo r where r.company_id = p_company and r.mes = p_mes and r.decision = 'este_mes_no' and r.anulada_motivo is null
    union all
    select a.party_id, 'su nota' || coalesce(' ' || a.numero, '') || ' está anulada', 2 from anulada a where not exists (select 1 from cobra c where c.party_id = a.party_id)) z
  order by z.party_id, z.o
$$;
revoke all on function public._conta_cobro_fuera_del_mes(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cobro_fuera_del_mes(uuid, text) to service_role;
