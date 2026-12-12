-- scripts/conta/produccion/cuentas/claude-crm-correo-clasificar.sql
--
-- CW5 · Correo «Por clasificar» (1705) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1705 archiva los prospectos que el correo creó solo y nadie tocó, deja sus conversaciones sin ficha (o las quita
-- si son de organismos o servicios) y pasa a «clasificar» el buzón que estaba en «prospecto». Se mide, por cuenta
-- (regla 9), lo que tiene que moverse y lo que no: fichas vivas y archivadas de origen correo y del resto, conversaciones
-- con y sin ficha, mensajes y buzones por modo. Corte fijo: lo creado antes del 11/12/2026 a las 17:00 de Madrid (el
-- canal puede recibir correos a mitad del ensayo). Y unos totales de toda la base, que salen aunque el CRM esté vacío.
select clave, valor from (
  select 1 o, 'cuenta ' || g.account_id || ' · fichas ' || case when g.origen = 'correo' then 'del correo' else 'del resto' end
           || case when g.archivado_at is null then ' vivas' else ' archivadas' end clave, count(*)::text valor
    from public.conta_crm_registro g where g.creado_at < timestamptz '2026-12-11 17:00:00+01'
   group by g.account_id, g.origen = 'correo', g.archivado_at is null
  union all
  select 2, 'cuenta ' || c.account_id || ' · conversaciones ' || c.canal || case when c.registro_id is null then ' sin ficha' else ' con ficha' end, count(*)::text
    from public.conta_crm_canal_conversacion c where c.creado_at < timestamptz '2026-12-11 17:00:00+01'
   group by c.account_id, c.canal, c.registro_id is null
  union all
  select 3, 'cuenta ' || m.account_id || ' · mensajes ' || m.direccion, count(*)::text
    from public.conta_crm_canal_mensaje m where m.momento_at < timestamptz '2026-12-11 17:00:00+01' group by m.account_id, m.direccion
  union all
  select 4, 'cuenta ' || b.account_id || ' · buzones ' || b.estado || ' · ' || coalesce(b.desconocidos, '-'), count(*)::text
    from public.conta_crm_canal_buzon b where b.creado_at < timestamptz '2026-12-11 17:00:00+01' group by b.account_id, b.estado, b.desconocidos
  union all
  select 5, 'cuenta ' || t.account_id || ' · tareas abiertas', count(*)::text
    from public.conta_crm_tarea t where t.hecha_at is null and t.creado_at < timestamptz '2026-12-11 17:00:00+01' group by t.account_id
  union all
  -- Totales de toda la base (de todas las cuentas, a propósito): salen siempre, también con el CRM vacío (staging).
  select 6, 'todas las cuentas · fichas del CRM (vivas)', count(*)::text from public.conta_crm_registro
   where archivado_at is null and creado_at < timestamptz '2026-12-11 17:00:00+01'
  union all
  select 6, 'todas las cuentas · conversaciones del canal', count(*)::text from public.conta_crm_canal_conversacion
   where creado_at < timestamptz '2026-12-11 17:00:00+01'
  union all
  select 6, 'todas las cuentas · buzones del canal', count(*)::text from public.conta_crm_canal_buzon
   where creado_at < timestamptz '2026-12-11 17:00:00+01'
) t order by o, clave;
