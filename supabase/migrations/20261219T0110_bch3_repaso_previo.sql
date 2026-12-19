-- supabase/migrations/20261219T0110_bch3_repaso_previo.sql
--
-- BCH · Repaso ÚNICO de lo que llegó ANTES del arranque del análisis (TAUTO, 1945: sin retroactivo; TAUTO2 solo
-- recuperó el 17/12 desde las 15:00). Va DESPUÉS de la 0105, que enlaza antes las conversaciones a su cliente.
--   · Corte fijo: desde el 01/12/2026 a las 00:00 de Madrid (= 2026-11-30 23:00:00 UTC, regla 4) hasta el arranque
--     (conta_crm_analisis_ajuste.desde_at, que no se mueve).
--   · Una por hilo: el ÚLTIMO entrante con texto del hilo (conversación + hilo), si es de un correo, la conversación no
--     está cerrada, tiene cliente (misma función que los disparadores) y NO hay un saliente posterior en ese hilo.
--     Siempre por account_id.
--   · SOLO AÑADE filas 'pendiente' a la cola conta_crm_mensaje_analisis, marcadas con origen = 'repaso_previo_20261219'
--     (el reloj las procesa con su tope diario y sus reintentos de siempre). No toca el ajuste ni ningún disparador.
--     Idempotente: on conflict (mensaje_id) do nothing y not exists sobre la cola.
--   · El repaso no escribe al cliente ni manda nada fuera: la IA solo propone tareas internas (TAUTO).
--   · COSTE, antes de añadir (RAISE WARNING, solo cifras): por cuenta, hilos y dólares estimados con los tokens medios de
--     lo ya analizado (si aún no hay nada, 4.000 de entrada y 400 de salida) y el precio de lista de Haiku 5.5
--     (0,10 $ / 0,50 $ por millón). Si una cuenta pasa de 1 $, PARA (raise exception) sin añadir nada.
-- Vuelta atrás: supabase/vuelta-atras/20261219T0110_bch3_repaso_previo.down.sql

set local lock_timeout = '20s';

drop table if exists bch3_cand;
create temporary table bch3_cand on commit drop as
select m.account_id, m.id mensaje_id, m.conversacion_id, c.canal, m.hilo,
       public._conta_crm_conversacion_cliente(m.conversacion_id) party_id
  from public.conta_crm_canal_mensaje m
  join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id and c.account_id = m.account_id
  cross join public.conta_crm_analisis_ajuste aj
 where aj.id and c.canal = 'correo' and c.estado <> 'cerrada' and m.direccion = 'entrada'
   and nullif(btrim(coalesce(m.texto, '')), '') is not null
   and m.momento_at >= timestamptz '2026-11-30 23:00:00+00'
   and m.momento_at < coalesce(aj.desde_at, timestamptz '2026-11-30 23:00:00+00')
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
   -- ni ya en la cola, ni ya analizado otro mensaje de ese hilo después
   and not exists (select 1 from public.conta_crm_mensaje_analisis a where a.mensaje_id = m.id)
   and not exists (select 1 from public.conta_crm_mensaje_analisis a
                    where a.account_id = m.account_id and a.conversacion_id = m.conversacion_id and coalesce(a.hilo, '') = coalesce(m.hilo, ''));
delete from bch3_cand where party_id is null;  -- sin cliente: no entra (la 0105 ya enlazó lo que se podía)

do $$
declare r record; v_ent numeric; v_sal numeric; v_total integer; v_caro boolean := false;
begin
  select avg(tokens_entrada), avg(tokens_salida) into v_ent, v_sal
    from public.conta_crm_mensaje_analisis where estado = 'hecho' and tokens_entrada is not null;
  v_ent := coalesce(v_ent, 4000); v_sal := coalesce(v_sal, 400);
  select count(*) into v_total from bch3_cand;
  raise warning 'BCH3 · repaso: % hilos (correo, sin contestar, desde 2026-11-30 23:00 UTC hasta el arranque). Tokens medios: % de entrada, % de salida.',
    v_total, round(v_ent), round(v_sal);
  for r in select account_id, count(*) n from bch3_cand group by 1 order by 1 loop
    raise warning 'BCH3 · cuenta % · % hilos · coste estimado % $', r.account_id, r.n,
      round(r.n * (v_ent * 0.10 + v_sal * 0.50) / 1000000, 4);
    if r.n * (v_ent * 0.10 + v_sal * 0.50) / 1000000 > 1 then v_caro := true; end if;
  end loop;
  if v_caro then
    raise exception 'BCH3 · el repaso pasa de 1 $ en alguna cuenta: no se añade nada. Avisar antes de seguir.';
  end if;
end $$;

insert into public.conta_crm_mensaje_analisis (account_id, mensaje_id, conversacion_id, canal, hilo, party_id, origen)
select account_id, mensaje_id, conversacion_id, canal, hilo, party_id, 'repaso_previo_20261219' from bch3_cand
on conflict (mensaje_id) do nothing;
