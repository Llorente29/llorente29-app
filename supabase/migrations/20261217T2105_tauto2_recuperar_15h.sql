-- añade: public.conta_crm_mensaje_analisis (columna nula origen y filas pendientes) · prueba: supabase/staging/sql/20261217_tauto2_recuperar_15h_prueba.sql
--
-- supabase/migrations/20261217T2105_tauto2_recuperar_15h.sql
--
-- TAUTO2 · Recuperación ÚNICA de los correos sin contestar de hoy (17/12/2026) desde las 15:00 de Madrid
-- (= 2026-12-17 14:00:00+00, regla 4). La 1945 no es retroactiva (cuenta desde desde_at del ajuste); Julio quiere los
-- que llegaron hoy y siguen esperando respuesta.
--   · SOLO AÑADE filas a la cola conta_crm_mensaje_analisis, como 'pendiente' (el reloj las procesa con su tope y sus
--     reintentos de siempre). No toca el ajuste ni desde_at ni ningún disparador.
--   · Una por hilo: el ÚLTIMO entrante con texto del hilo (conversación + hilo), si es de un correo, la conversación
--     tiene cliente (misma función que los disparadores) y NO hay un saliente posterior en ese hilo. Siempre por account_id.
--   · Idempotente: on conflict (mensaje_id) do nothing y not exists sobre la cola; pasarla dos veces no duplica.
--   · Las filas quedan MARCADAS con origen = 'recuperar_15h_20261217' (columna nueva, nula en las demás) para que la
--     vuelta atrás borre solo estas y solo mientras sigan pendientes.
--   · ANTES del insert, RAISE NOTICE con la simulación: hilos que entran, por cuenta y por responsable previsto
--     (conta_crm_responsable_de, área general; solo user_id, ningún dato de clientes: el log es público). El ensayo en
--     producción (rollback) hace de simulación.
-- Nada se envía a clientes. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261217T2105_tauto2_recuperar_15h.down.sql

set local lock_timeout = '20s';

alter table public.conta_crm_mensaje_analisis add column if not exists origen text;
comment on column public.conta_crm_mensaje_analisis.origen is
  'TAUTO2 · De dónde viene la fila si no la encoló un disparador (nulo = disparador). recuperar_15h_20261217 = la recuperación única de los correos sin contestar de ese día.';

drop table if exists tauto2_cand;
create temporary table tauto2_cand on commit drop as
select m.account_id, m.id mensaje_id, m.conversacion_id, c.canal, m.hilo,
       public._conta_crm_conversacion_cliente(m.conversacion_id) party_id
  from public.conta_crm_canal_mensaje m
  join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id and c.account_id = m.account_id
 where c.canal = 'correo' and m.direccion = 'entrada'
   and nullif(btrim(coalesce(m.texto, '')), '') is not null
   and m.momento_at >= timestamptz '2026-12-17 14:00:00+00'
   -- el último entrante con texto de su hilo
   and not exists (select 1 from public.conta_crm_canal_mensaje x
                    where x.account_id = m.account_id and x.conversacion_id = m.conversacion_id
                      and coalesce(x.hilo, '') = coalesce(m.hilo, '') and x.direccion = 'entrada'
                      and nullif(btrim(coalesce(x.texto, '')), '') is not null
                      and (x.momento_at, x.id) > (m.momento_at, m.id))
   -- sin contestar: ningún saliente posterior en ese hilo
   and not exists (select 1 from public.conta_crm_canal_mensaje s
                    where s.account_id = m.account_id and s.conversacion_id = m.conversacion_id
                      and coalesce(s.hilo, '') = coalesce(m.hilo, '') and s.direccion = 'salida'
                      and s.momento_at > m.momento_at)
   and not exists (select 1 from public.conta_crm_mensaje_analisis a where a.mensaje_id = m.id);
delete from tauto2_cand where party_id is null;  -- sin cliente: no entra

do $$
declare r record; v_total integer;
begin
  select count(*) into v_total from tauto2_cand;
  raise warning 'TAUTO2 · simulación: entran % hilos en la cola (correo, sin contestar, desde 2026-12-17 14:00 UTC).', v_total;
  for r in
    select c.account_id, coalesce((select rr.user_id::text from public.conta_crm_responsable_de(c.account_id, c.party_id, 'general') rr limit 1), 'sin responsable') resp, count(*) n
      from tauto2_cand c group by 1, 2 order by 1, 2
  loop
    raise warning 'TAUTO2 · cuenta % · responsable previsto % · % hilos', r.account_id, r.resp, r.n;
  end loop;
end $$;

insert into public.conta_crm_mensaje_analisis (account_id, mensaje_id, conversacion_id, canal, hilo, party_id, origen)
select account_id, mensaje_id, conversacion_id, canal, hilo, party_id, 'recuperar_15h_20261217' from tauto2_cand
on conflict (mensaje_id) do nothing;
