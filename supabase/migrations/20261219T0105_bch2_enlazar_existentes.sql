-- supabase/migrations/20261219T0105_bch2_enlazar_existentes.sql
--
-- BCH · Las conversaciones de correo que YA existen sin cliente: se enlazan por su correo con la misma función que el
-- disparador de la 0100 (_conta_crm_correo_cliente, siempre por account_id). Las que coinciden con varios clientes no se
-- eligen: se marcan para revisar. CAMBIA DATOS (pide «autorizo»).
--   · Corte fijo: conversaciones creadas antes del 19/12/2026 a las 12:00 de Madrid (= 11:00 UTC).
--   · Cada fila cambiada queda apuntada en conta_crm_bch_cambio con lo de antes, para la vuelta atrás.
--   · Al poner cliente_party_id salta el disparador de TAUTO (conta_crm_canal_conversacion_tauto_cliente), que encola lo
--     que entró desde el arranque del análisis en los últimos 14 días (como siempre). Lo anterior lo repasa la 0110.
--   · ANTES, la simulación (RAISE WARNING): por cuenta, cuántas se enlazan y cuántas quedan para revisar. Solo cifras.
-- Nada se envía a clientes. Vuelta atrás: supabase/vuelta-atras/20261219T0105_bch2_enlazar_existentes.down.sql

set local lock_timeout = '5s';

drop table if exists bch2_cand;
create temporary table bch2_cand on commit drop as
select c.id, c.account_id, k.party_id, k.candidatos
  from public.conta_crm_canal_conversacion c
  cross join lateral public._conta_crm_correo_cliente(c.account_id, c.contacto) k
 where c.canal = 'correo' and c.cliente_party_id is null and c.cliente_revisar_at is null
   and c.creado_at < timestamptz '2026-12-19 11:00:00+00'
   and not exists (select 1 from public.conta_crm_registro r where r.id = c.registro_id and r.account_id = c.account_id and r.party_id is not null)
   and k.candidatos > 0;

do $$
declare r record;
begin
  for r in select account_id, count(*) filter (where party_id is not null) enlazan, count(*) filter (where party_id is null) revisar
             from bch2_cand group by 1 order by 1 loop
    raise warning 'BCH2 · cuenta % · conversaciones que se enlazan: % · para revisar (varios clientes): %', r.account_id, r.enlazan, r.revisar;
  end loop;
end $$;

insert into public.conta_crm_bch_cambio (que, id, account_id, cliente_party_id, cliente_nombre)
select 'conversacion', c.id, c.account_id, c.cliente_party_id, c.cliente_nombre
  from public.conta_crm_canal_conversacion c join bch2_cand k on k.id = c.id
on conflict (que, id) do nothing;

update public.conta_crm_canal_conversacion c
   set cliente_party_id = k.party_id,
       cliente_nombre = coalesce(c.cliente_nombre, (select left(pa.name, 200) from public.party pa where pa.id = k.party_id and pa.account_id = c.account_id))
  from bch2_cand k
 where k.id = c.id and k.account_id = c.account_id and k.party_id is not null;

update public.conta_crm_canal_conversacion c
   set cliente_revisar_at = now(), cliente_candidatos = k.candidatos
  from bch2_cand k
 where k.id = c.id and k.account_id = c.account_id and k.party_id is null and k.candidatos > 1;
