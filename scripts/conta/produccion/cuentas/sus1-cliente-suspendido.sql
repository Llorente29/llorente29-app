-- scripts/conta/produccion/cuentas/sus1-cliente-suspendido.sql
--
-- SUS1 · Cliente suspendido (1912 y 1913) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade tablas y
-- funciones y pone un disparador nuevo en conta_recobro_suspension y otro en conta_recibo_control: no cambia ninguna fila.
-- Se mide que los recibos, sus estados y las suspensiones enviadas de antes no se mueven, en toda la base (etiquetado así,
-- regla 9) y por cuenta. Las suspensiones, con corte fijo (creadas antes del 14/12/2026 a las 19:12 de Madrid); los recibos, todos (no tienen fecha de alta).
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · recibos por estado: ' || estado clave, count(*)::text valor
    from public.conta_recibo_control group by estado
  union all
  select 2, 'toda la base (todas las cuentas) · suspensiones de recibo por estado: ' || estado, count(*)::text
    from public.conta_recobro_suspension where creado_at < timestamptz '2026-12-14 19:12:00+01' group by estado
  union all
  select 3, 'cuenta ' || r.account_id || ' · recibos', count(*)::text
    from public.conta_recibo_control r group by r.account_id
) t order by o, clave;
