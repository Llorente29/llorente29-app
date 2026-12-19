-- scripts/conta/produccion/cuentas/crm-bandeja-correos-huerfanos.sql
--
-- BCH · Bandeja: correos huérfanos · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Solo cifras, por cuenta
-- (regla 9), ni nombres ni correos (el registro es público). Corte fijo: lo creado antes del 19/12/2026 a las 12:00
-- de Madrid (= 11:00 UTC). Las columnas nuevas se leen con to_jsonb (antes de la tanda no existen).
--   1 · conversaciones de correo con cliente y sin cliente; para revisar (varios clientes)  → la 0105
--   2 · hilos que entrarían en el repaso (antes del arranque, desde el 01/12, sin contestar, con cliente) y la cola
--       marcada con el repaso, con su coste estimado                                          → la 0110
--   3 · tareas automáticas abiertas sin responsable, y cuántas en la cola de la bandeja        → la 0115
with conv as (
  select c.account_id, c.id, public._conta_crm_conversacion_cliente(c.id) party, to_jsonb(c) ->> 'cliente_revisar_at' revisar
    from public.conta_crm_canal_conversacion c where c.canal = 'correo' and c.creado_at < timestamptz '2026-12-19 11:00:00+00'),
ult as (
  select m.account_id, m.id, m.conversacion_id
    from public.conta_crm_canal_mensaje m
    join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id and c.account_id = m.account_id
    cross join public.conta_crm_analisis_ajuste aj
   where aj.id and c.canal = 'correo' and c.estado <> 'cerrada' and m.direccion = 'entrada'
     and nullif(btrim(coalesce(m.texto, '')), '') is not null
     and m.momento_at >= timestamptz '2026-11-30 23:00:00+00' and m.momento_at < coalesce(aj.desde_at, timestamptz '2026-11-30 23:00:00+00')
     and m.momento_at < timestamptz '2026-12-19 11:00:00+00' and c.creado_at < timestamptz '2026-12-19 11:00:00+00'
     and not exists (select 1 from public.conta_crm_canal_mensaje x where x.account_id = m.account_id and x.conversacion_id = m.conversacion_id
                      and coalesce(x.hilo, '') = coalesce(m.hilo, '') and x.direccion = 'entrada' and nullif(btrim(coalesce(x.texto, '')), '') is not null
                      and (x.momento_at, x.id) > (m.momento_at, m.id))
     and not exists (select 1 from public.conta_crm_canal_mensaje s where s.account_id = m.account_id and s.conversacion_id = m.conversacion_id
                      and coalesce(s.hilo, '') = coalesce(m.hilo, '') and s.direccion = 'salida' and s.momento_at > m.momento_at)),
tok as (
  select coalesce(avg(tokens_entrada), 4000) ent, coalesce(avg(tokens_salida), 400) sal
    from public.conta_crm_mensaje_analisis where estado = 'hecho' and tokens_entrada is not null and analizado_at < timestamptz '2026-12-19 11:00:00+00')
select clave, valor from (
  select 1 o, 'cuenta ' || account_id || ' · conversaciones de correo con cliente' clave, count(*) filter (where party is not null)::text valor from conv group by account_id
  union all
  select 2, 'cuenta ' || account_id || ' · conversaciones de correo sin cliente', count(*) filter (where party is null)::text from conv group by account_id
  union all
  select 3, 'cuenta ' || account_id || ' · conversaciones para revisar (varios clientes)', count(*) filter (where revisar is not null and party is null)::text from conv group by account_id
  union all
  select 4, 'cuenta ' || u.account_id || ' · repaso: hilos sin contestar antes del arranque, con cliente', count(*) filter (where public._conta_crm_conversacion_cliente(u.conversacion_id) is not null)::text
    from ult u group by u.account_id
  union all
  select 5, 'cuenta ' || u.account_id || ' · repaso: hilos sin contestar antes del arranque, sin cliente', count(*) filter (where public._conta_crm_conversacion_cliente(u.conversacion_id) is null)::text
    from ult u group by u.account_id
  union all
  select 6, 'cuenta ' || a.account_id || ' · cola, filas del repaso (origen) y coste estimado $', count(*)::text || ' · ' || round(count(*) * (max(tok.ent) * 0.10 + max(tok.sal) * 0.50) / 1000000, 4)::text
    from public.conta_crm_mensaje_analisis a join public.conta_crm_canal_mensaje m on m.id = a.mensaje_id and m.account_id = a.account_id, tok
   where to_jsonb(a) ->> 'origen' = 'repaso_previo_20261219' and m.momento_at < timestamptz '2026-12-19 11:00:00+00' group by a.account_id
  union all
  select 7, 'cuenta ' || t.account_id || ' · tareas automáticas abiertas sin responsable', count(*)::text
    from public.conta_crm_tarea t where t.origen = 'automatica' and t.responsable_id is null and t.hecha_at is null and t.archivado_at is null and t.creado_at < timestamptz '2026-12-19 11:00:00+00' group by t.account_id
  union all
  select 8, 'cuenta ' || t.account_id || ' · tareas automáticas abiertas en la cola de la bandeja', count(*)::text
    from public.conta_crm_tarea t where t.origen = 'automatica' and to_jsonb(t) ->> 'cola' = 'bandeja' and t.responsable_id is null and t.hecha_at is null and t.archivado_at is null and t.creado_at < timestamptz '2026-12-19 11:00:00+00' group by t.account_id
  union all
  select 9, 'cuenta ' || t.account_id || ' · tareas automáticas abiertas con responsable', count(*)::text
    from public.conta_crm_tarea t where t.origen = 'automatica' and t.responsable_id is not null and t.hecha_at is null and t.archivado_at is null and t.creado_at < timestamptz '2026-12-19 11:00:00+00' group by t.account_id
  union all
  select 10, 'todas las cuentas · tokens medios de lo analizado (entrada · salida)', round(ent)::text || ' · ' || round(sal)::text from tok
) x order by o, clave;
