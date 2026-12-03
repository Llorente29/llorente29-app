-- scripts/conta/produccion/cuentas/a16-nombre-remitente.sql
--
-- A16 · El nombre del remitente de las facturas por correo · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0145
-- añade tres columnas que admiten nulos en conta_envio_gmail y una función, y cambia (misma firma) lo que lee la pantalla
-- y la puerta del envío: no escribe en ninguna fila. Se mide que no se mueve nada del envío de facturas: la conexión con
-- Gmail de cada empresa, su interruptor y los envíos; por cuenta (regla 9), y siempre una fila con todas las cuentas
-- juntas. Corte fijo: lo cambiado o creado antes del 03/12/2026 a las 02:45 de Madrid.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · Gmail de la empresa: filas · huella (estado, desde, comprobado)' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', g.account_id, g.company_id, g.estado, g.desde, g.desde_comprobado_at), ';' order by g.account_id, g.company_id)), 12), 'ninguna') valor
    from public.conta_envio_gmail g where g.cambiado_at < timestamptz '2026-12-03 02:45:00+01'
  union all
  select 0, null, 'todas las cuentas · envío de facturas por empresa: filas · huella (encendido, por dónde)',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', a.account_id, a.company_id, a.encendido, a.via), ';' order by a.account_id, a.company_id)), 12), 'ninguna')
    from public.conta_envio_facturas_ajuste a where a.cambiado_at < timestamptz '2026-12-03 02:45:00+01'
  union all
  select 1, v.account_id, 'cuenta ' || v.account_id || ' · envíos de facturas: filas · huella (estado)',
         count(*) || ' · ' || left(md5(string_agg(concat_ws('|', v.id, v.estado), ';' order by v.id)), 12)
    from public.conta_factura_envio v where v.creado_at < timestamptz '2026-12-03 02:45:00+01'
   group by v.account_id
) t order by o, account_id, clave;
