-- scripts/conta/produccion/cuentas/crm-tarea-mensaje-en-chat.sql
--
-- TAUTO · Responder al cliente desde la tarea (0205 y 0206) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade y cambia funciones: no se mueve nada. Se mide, por cuenta (regla 9) y con un corte fijo
-- (20/12/2026 a las 00:00 de Madrid), lo que esas funciones leen: las conversaciones de correo con ficha y los correos
-- que salieron; y el total de correos de toda la base, que sale aunque las otras estén vacías.
select clave, valor from (
  select 1 o, 'cuenta ' || c.account_id || ' · conversaciones de correo con ficha' clave, count(*)::text valor
    from public.conta_crm_canal_conversacion c
   where c.canal = 'correo' and c.registro_id is not null and c.creado_at < timestamptz '2026-12-20 00:00:00+01' group by c.account_id
  union all
  select 2, 'cuenta ' || m.account_id || ' · correos que salieron', count(*)::text
    from public.conta_crm_canal_mensaje m
   where m.tipo = 'correo' and m.direccion = 'salida' and m.momento_at < timestamptz '2026-12-20 00:00:00+01' group by m.account_id
  union all
  -- Total de toda la base (de todas las cuentas, a propósito): sale siempre.
  select 3, 'todas las cuentas · correos guardados', count(*)::text
    from public.conta_crm_canal_mensaje where tipo = 'correo' and momento_at < timestamptz '2026-12-20 00:00:00+01'
) x order by o, clave;
