-- scripts/conta/produccion/cuentas/crm20-chat.sql
--
-- CRM20 · Chat interno (1415 y 1416) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade tablas y
-- funciones, amplía las comprobaciones de «objeto» y cambia tres funciones con la misma firma: no cambia ninguna fila.
-- Se mide que los comentarios, leídos, archivos y avisos de antes no se mueven, en toda la base (etiquetado así,
-- regla 9) y por cuenta. Corte fijo: lo creado antes del 14/12/2026 a las 13:00 de Madrid.
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · comentarios por objeto: ' || objeto clave, count(*)::text valor
    from public.conta_crm_comentario where creado_at < timestamptz '2026-12-14 13:00:00+01' group by objeto
  union all
  select 2, 'toda la base (todas las cuentas) · avisos', count(*)::text
    from public.conta_crm_aviso where creado_at < timestamptz '2026-12-14 13:00:00+01'
  union all
  select 3, 'toda la base (todas las cuentas) · archivos', count(*)::text
    from public.conta_crm_archivo where creado_at < timestamptz '2026-12-14 13:00:00+01'
  union all
  select 4, 'toda la base (todas las cuentas) · departamentos vivos', count(*)::text
    from public.conta_crm_departamento where borrado_at is null and creado_at < timestamptz '2026-12-14 13:00:00+01'
  union all
  select 5, 'cuenta ' || c.account_id || ' · comentarios', count(*)::text
    from public.conta_crm_comentario c where c.creado_at < timestamptz '2026-12-14 13:00:00+01' group by c.account_id
) t order by o, clave;
