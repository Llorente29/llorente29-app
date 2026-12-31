-- supabase/vuelta-atras/20261231T1900_dj47ip_prev5_nota_anulada_no_cuenta.down.sql
-- PREV5 · la vuelta atrás: la función, como la dejó CUO4 (20261221T2300). No toca ninguna fila.
set local lock_timeout = '20s';

create or replace function public._conta_cobro_fuera_del_mes(p_company uuid, p_mes text)
returns table (o_party uuid, o_motivo text) language sql stable security definer set search_path = public as $$
  select distinct on (z.party_id) z.party_id, z.motivo from (
    select x.party_id, x.motivo, 0 o from public.conta_cobro_fuera_mes x where x.company_id = p_company and x.mes = p_mes and x.vuelto_at is null
    union all
    select r.party_id, 'su nota está en «este mes no»', 1 from public.conta_recibo r where r.company_id = p_company and r.mes = p_mes and r.decision = 'este_mes_no' and r.anulada_motivo is null) z
  order by z.party_id, z.o
$$;
revoke all on function public._conta_cobro_fuera_del_mes(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cobro_fuera_del_mes(uuid, text) to service_role;
