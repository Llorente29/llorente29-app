-- scripts/conta/produccion/cuentas/x36b-url-documento.sql
--
-- X36b · El PDF de cada emitida que sale a ERP10, por «Url documento» · LO QUE CUENTA LA TANDA, antes y después. SOLO
-- LEE. La 2012 añade una tabla, una columna que admite nulos y una función, y cambia servir y retirar los enlaces de los
-- PDF: no escribe en ninguna fila. Se mide que no se mueve nada de lo de Diez (las llaves, sus accesos y las facturas
-- de venta con PDF), por cuenta (regla 9), y siempre una fila con todas las cuentas juntas. Corte fijo: lo creado
-- antes del 30/11/2026 a las 21:00 de Madrid.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · llaves de PDF de Diez: filas · huella (retirada, accesos)' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', k.account_id, k.id, k.retirada_en, k.accesos), ';' order by k.account_id, k.id)), 12), 'ninguna') valor
    from public.conta_pdf_llave k where k.creada_en < timestamptz '2026-11-30 21:00:00+01'
  union all
  select 0, null, 'todas las cuentas · accesos a los PDF: filas',
         count(*)::text from public.conta_pdf_acceso a where a.en < timestamptz '2026-11-30 21:00:00+01'
  union all
  select 1, ci.account_id, 'cuenta ' || ci.account_id || ' · facturas de venta emitidas con su PDF',
         count(*)::text from public.customer_invoice ci
   where ci.status = 'emitida' and ci.pdf_path is not null and ci.created_at < timestamptz '2026-11-30 21:00:00+01'
   group by ci.account_id
) t order by o, account_id, clave;
