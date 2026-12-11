-- scripts/conta/produccion/cuentas/crt01-certificados.sql
--
-- CRT01 · Certificados y notificaciones (2125) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade tablas y funciones conta_cert_* nuevas; de lo común (party, conta_linea) y del CRM solo lee.
-- Se mide que lo que lee no se mueve, por cuenta (regla 9): clientes, líneas y tareas del CRM. Corte fijo: lo creado
-- antes del 11/12/2026 a las 00:00 de Madrid. Y los totales de toda la base, etiquetados así.
select clave, valor from (
  select 0 o, 'toda la base (todas las cuentas) · terceros, líneas de cuota y tareas del CRM' clave,
         (select count(*) from public.party where created_at < timestamptz '2026-12-11 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_linea where created_at < timestamptz '2026-12-11 00:00:00+01') || ' · ' ||
         (select count(*) from public.conta_crm_tarea where creado_at < timestamptz '2026-12-11 00:00:00+01') valor
  union all
  select 1, 'cuenta ' || l.account_id || ' · líneas de cuota', count(*)::text
    from public.conta_linea l where l.created_at < timestamptz '2026-12-11 00:00:00+01' group by l.account_id
  union all
  select 2, 'cuenta ' || t.account_id || ' · tareas del CRM', count(*)::text
    from public.conta_crm_tarea t where t.creado_at < timestamptz '2026-12-11 00:00:00+01' group by t.account_id
) t order by o, clave;
