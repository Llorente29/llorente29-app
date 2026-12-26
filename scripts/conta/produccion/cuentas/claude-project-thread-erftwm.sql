-- scripts/conta/produccion/cuentas/claude-project-thread-erftwm.sql
--
-- TRR1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE y solo números. La tanda no cambia ninguna fila ni crea ninguna tarea.
with a as (select 'f4e8032d-510a-4e57-914c-4b67732d8655'::uuid cuenta),
act as (select p.id from public.party p join public.conta_crm_cliente_estado e on e.party_id = p.id and e.account_id = p.account_id and e.estado = 'activo', a where p.account_id = a.cuenta and p.archived_at is null)
select clave, valor from (
  select 1 o, 'clientes activos del despacho' clave, count(*) valor from act -- quieta: los recalcula el reloj
  union all select 2, 'de ellos, con algún modelo apuntado', count(*) from act where exists (select 1 from public.conta_crm_cliente_modelo m where m.party_id = act.id and m.valid_to is null) -- quieta: se apuntan a mano
  union all select 3, 'modelos apuntados: 303', count(*) from public.conta_crm_cliente_modelo m, a where m.account_id = a.cuenta and m.valid_to is null and m.form_code = '303' -- quieta: se apuntan a mano
  union all select 4, 'modelos apuntados: 111', count(*) from public.conta_crm_cliente_modelo m, a where m.account_id = a.cuenta and m.valid_to is null and m.form_code = '111' -- quieta: se apuntan a mano
  union all select 5, 'modelos apuntados: los demás', count(*) from public.conta_crm_cliente_modelo m, a where m.account_id = a.cuenta and m.valid_to is null and m.form_code not in ('303', '111') -- quieta: se apuntan a mano
  union all select 6, 'clientes con quien lleve lo fiscal o lo general', count(*) from act where exists (select 1 from public.conta_crm_cliente_responsable r where r.party_id = act.id and r.estado = 'vigente' and r.area in ('fiscal', 'general')) -- quieta: se ponen a mano
  union all select 7, 'servicios activos de laboral o nóminas', count(*) from public.conta_servicio s, a where s.account_id = a.cuenta and s.activo and s.nombre ~* '(labora|n[oó]mina)' -- quieta: se ponen a mano
  union all select 8, 'clientes con uno de ellos contratado', count(distinct l.party_id) from public.conta_linea l join public.conta_servicio s on s.id = l.servicio_id, a
     where l.account_id = a.cuenta and l.tipo = 'cuota' and s.nombre ~* '(labora|n[oó]mina)' and l.desde <= '2026-12-01' and (l.baja_el is null or l.baja_el >= '2026-12-01') and (l.hasta is null or l.hasta >= '2026-12-01') -- quieta: se contratan a mano
  union all select 9, 'plantillas de tareas vivas', count(*) from public.conta_crm_tarea_plantilla p, a where p.account_id = a.cuenta and p.archivado_at is null -- quieta: se ponen a mano
  union all select 10, 'tareas creadas antes del 26/12 a las 19:00', count(*) from public.conta_crm_tarea t, a where t.account_id = a.cuenta and t.creado_at < '2026-12-26T19:00:00+01:00'
) x order by o;
