-- Vuelta atrás de la 1210 (VEN1): la cuota de la recibida n.º 270 del 1437, como estaba (+2,72), en la factura y en su línea del libro.
-- sin prueba con datos: la fila solo está en producción.
update public.supplier_invoice set tax_total = 2.72 where id = '4f389611-c851-4a9c-8138-9fc640ad135d' and tax_total = -2.72;
update public.conta_estimacion_linea l set iva = 2.72 from public.conta_estimacion_grupo g
 where g.id = l.grupo_id and g.documento = 'recibida' and g.documento_id = '4f389611-c851-4a9c-8138-9fc640ad135d' and l.iva = -2.72;
