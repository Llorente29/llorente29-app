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
-- 11-15 · Las conversaciones de correo sin cliente: con cuántos clientes coincide su correo y, si es con varios, de qué
-- tipo. Sin las funciones de la tanda (antes de la 0100 no existen): las mismas fuentes, escritas aquí.
sinc as (
  select c.id, c.account_id, regexp_replace(lower(c.contacto), '\s', '', 'g') v
    from public.conta_crm_canal_conversacion c
   where c.canal = 'correo' and c.creado_at < timestamptz '2026-12-19 11:00:00+00' and c.cliente_party_id is null
     and not exists (select 1 from public.conta_crm_registro r where r.id = c.registro_id and r.account_id = c.account_id and r.party_id is not null)),
cand as (
  select s.id, s.account_id, r.party_id, 'ficha' f from sinc s
    join public.conta_crm_registro r on r.account_id = s.account_id and r.party_id is not null and r.archivado_at is null and regexp_replace(lower(r.correo), '\s', '', 'g') = s.v
  union select s.id, s.account_id, f.party_id, case when f.tipo = 'company' then 'empresa' else 'contacto' end from sinc s
    join public.conta_crm_fuente f on f.account_id = s.account_id and f.party_id is not null and f.borrado_externo_at is null and s.v = any (regexp_split_to_array(lower(btrim(f.correo)), '[\s;,]+'))
  union select s.id, s.account_id, d.party_id, 'datos' from sinc s
    join public.conta_crm_cliente_dato d on d.account_id = s.account_id and s.v = any (regexp_split_to_array(lower(btrim(d.datos ->> 'correo')), '[\s;,]+'))
  union select s.id, s.account_id, g.party_id, 'gocardless' from sinc s
    join public.conta_gc_cliente g on g.account_id = s.account_id and g.party_id is not null and s.v = any (regexp_split_to_array(lower(btrim(g.correo)), '[\s;,]+'))
  union select s.id, s.account_id, gf.party_id, 'contacto' from sinc s
    join public.conta_gestoria_ficha gf on gf.account_id = s.account_id and gf.party_id is not null and jsonb_typeof(gf.ficha -> 'correos') = 'array'
     and exists (select 1 from jsonb_array_elements_text(gf.ficha -> 'correos') e where regexp_replace(lower(e), '\s', '', 'g') = s.v)),
porconv as (
  select k.id, k.account_id, min(s.v) v, count(distinct k.party_id) n, array_agg(distinct k.party_id) partes, array_agg(distinct k.f) fuentes
    from cand k join sinc s on s.id = k.id join public.party pa on pa.id = k.party_id and pa.account_id = k.account_id group by k.id, k.account_id),
desp as (
  select b.account_id, split_part(lower(btrim(b.correo)), '@', 2) dom from public.conta_crm_canal_buzon b where b.correo is not null
  union select r.account_id, split_part(lower(btrim(r.direccion)), '@', 2) from public.conta_crm_canal_correo_regla r),
tipo as (
  select p.account_id, p.n,
         case when p.n = 1 then 'un cliente'
              when exists (select 1 from public.conta_crm_persona pe where pe.account_id = p.account_id and regexp_replace(lower(pe.correo), '\s', '', 'g') = p.v) then 'varios · persona del equipo del despacho'
              when split_part(p.v, '@', 2) !~ '^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|aol|gmx|protonmail|proton|telefonica|movistar)\.' and exists (select 1 from desp d where d.account_id = p.account_id and d.dom = split_part(p.v, '@', 2)) then 'varios · dominio del despacho'
              when exists (select 1 from public.conta_crm_relacion rl where rl.account_id = p.account_id and rl.borrado_at is null
                            and rl.party_id = any (p.partes) and rl.con_party = any (p.partes)) then 'varios · mismo grupo (relación entre ellos)'
              when p.fuentes <@ array['contacto'] then 'varios · solo como persona de contacto de varias empresas'
              when split_part(p.v, '@', 2) ~ '^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|aol|gmx|protonmail|proton|telefonica|movistar)\.' then 'varios · correo público (gmail…) en fichas distintas'
              else 'varios · clientes distintos, mismo dominio propio' end t
    from porconv p),
-- 16-27 · Las tareas automáticas abiertas sin responsable: por qué no encuentran persona.
tsr as (
  select t.id, t.account_id, t.party_id, t.conversacion_id, t.origen_mensaje_id
    from public.conta_crm_tarea t
   where t.origen = 'automatica' and t.responsable_id is null and t.hecha_at is null and t.archivado_at is null and t.creado_at < timestamptz '2026-12-19 11:00:00+00'),
tmed as (
  select x.account_id,
         count(*) total,
         count(*) filter (where x.party_id is null) sin_cliente,
         count(*) filter (where exists (select 1 from public.conta_crm_cliente_responsable cr where cr.account_id = x.account_id and cr.party_id = x.party_id and cr.estado = 'vigente')) cliente_vigente,
         count(*) filter (where exists (select 1 from public.conta_crm_cliente_responsable cr where cr.account_id = x.account_id and cr.party_id = x.party_id and cr.estado <> 'vigente')) cliente_propuesta,
         count(*) filter (where exists (select 1 from public.conta_crm_registro r where r.account_id = x.account_id and r.party_id = x.party_id and r.archivado_at is null and r.responsable_id is not null)) fichas_con_resp,
         count(*) filter (where exists (select 1 from public.conta_crm_canal_conversacion c where c.id = x.conversacion_id and c.account_id = x.account_id and c.responsable is not null)) conv_con_persona,
         count(*) filter (where m.buzon_id is not null) msg_con_buzon,
         count(*) filter (where m.nuestra is not null and lower(btrim(m.nuestra)) = lower(btrim(b.correo))) msg_al_propio_buzon,
         count(*) filter (where rg.id is not null) msg_con_regla,
         count(*) filter (where rg.responsable_id is not null) regla_con_resp
    from tsr x
    left join public.conta_crm_canal_mensaje m on m.id = x.origen_mensaje_id and m.account_id = x.account_id
    left join public.conta_crm_canal_buzon b on b.id = m.buzon_id and b.account_id = x.account_id
    left join public.conta_crm_canal_correo_regla rg on rg.buzon_id = b.id and rg.direccion = lower(btrim(m.nuestra))
   group by x.account_id),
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
  select 11, 'cuenta ' || account_id || ' · conversaciones sin cliente que coinciden con ' || t, count(*)::text from tipo group by account_id, t
  union all
  select 16, 'cuenta ' || account_id || ' · tareas sin responsable: total · sin cliente', total || ' · ' || sin_cliente from tmed
  union all
  select 17, 'cuenta ' || account_id || ' · tareas sin responsable: cliente con responsable vigente · con propuesta sin aceptar · con fichas del CRM con responsable',
         cliente_vigente || ' · ' || cliente_propuesta || ' · ' || fichas_con_resp from tmed
  union all
  select 18, 'cuenta ' || account_id || ' · tareas sin responsable: conversación con persona · mensaje con buzón · al propio buzón · con regla · regla con responsable',
         conv_con_persona || ' · ' || msg_con_buzon || ' · ' || msg_al_propio_buzon || ' · ' || msg_con_regla || ' · ' || regla_con_resp from tmed
  union all
  select 19, 'cuenta ' || r.account_id || ' · reglas del buzón: total · con responsable', count(*) || ' · ' || count(*) filter (where r.responsable_id is not null)
    from public.conta_crm_canal_correo_regla r where r.creado_at < timestamptz '2026-12-19 11:00:00+00' group by r.account_id
  union all
  select 20, 'cuenta ' || cr.account_id || ' · responsables de cliente por estado: ' || cr.estado, count(distinct cr.party_id)::text
    from public.conta_crm_cliente_responsable cr where cr.creado_at < timestamptz '2026-12-19 11:00:00+00' group by cr.account_id, cr.estado
  union all
  select 21, 'cuenta ' || g.account_id || ' · fichas vivas del CRM con cliente: total · con responsable', count(*) || ' · ' || count(*) filter (where g.responsable_id is not null)
    from public.conta_crm_registro g where g.archivado_at is null and g.party_id is not null and g.creado_at < timestamptz '2026-12-19 11:00:00+00' group by g.account_id
  union all
  select 10, 'todas las cuentas · tokens medios de lo analizado (entrada · salida)', round(ent)::text || ' · ' || round(sal)::text from tok
) x order by o, clave;
