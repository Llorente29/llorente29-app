-- supabase/vuelta-atras/20261219T0115_bch4_tareas_sin_responsable.down.sql
--
-- BCH · Vuelta atrás del reparto de las tareas automáticas sin responsable: cada tarea apuntada en conta_crm_bch_cambio
-- vuelve a su responsable y a su detalle de antes, y sale de la cola; solo si nadie la ha tocado después (sigue con el
-- responsable que le puso la 0115 o en la cola, y abierta). Lo que alguien reasignó a mano se queda.
-- sin prueba con datos aparte: la prueba de staging de la tanda la ensaya.
set local lock_timeout = '5s';
update public.conta_crm_tarea t
   set responsable_id = b.responsable_id, detalle = b.detalle, cola = null
  from public.conta_crm_bch_cambio b
 where b.que = 'tarea' and b.id = t.id and b.account_id = t.account_id
   and t.hecha_at is null and t.archivado_at is null;
delete from public.conta_crm_bch_cambio where que = 'tarea';
