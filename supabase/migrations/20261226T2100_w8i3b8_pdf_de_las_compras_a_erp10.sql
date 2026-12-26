-- supabase/migrations/20261226T2100_w8i3b8_pdf_de_las_compras_a_erp10.sql
--
-- PAP2 · EL PDF DE UNA COMPRA QUE ENTRÓ EN ERP10 SIN ÉL SE REPONE SOLO, como ya se hacía con las facturas emitidas (ESP4). El 26/12 había 56 así
-- (45 de Frango y 11 de QBO): a 13 ERP10 les contestó 500 al guardar el PDF y las demás salieron sin él. Nadie las volvía a mirar.
--
-- conta_erp10_pdf_pendientes(p_limite) devuelve también las recibidas, con el documento de su asiento (journal_entry_document, el mismo que sube al
-- entrar). La salida sola (conta-erp10-cola) ya sabe subirlo: NO vuelve a mandar la factura ni toca su asiento, solo adjunta el PDF al que ya está.
-- Las mismas reglas que las emitidas: solo las que escribió Sumied, cada media hora como mucho y durante un mes. Y solo desde el día en que la empresa
-- empezó a salir a ERP10 («desde»): nada de lo de antes.
-- Misma firma, con su respaldo antes. No escribe en ninguna fila. Nada en el camino del pedido.
--
-- cambia: public.conta_erp10_pdf_pendientes(integer) · prueba: supabase/staging/sql/20261226_w8i3b8_pdf_de_las_compras_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261226T2100_w8i3b8_pdf_de_las_compras_a_erp10.down.sql

select public._respaldar_funcion('public.conta_erp10_pdf_pendientes(integer)', '20261226T2100_w8i3b8_pdf_de_las_compras_a_erp10');

create or replace function public.conta_erp10_pdf_pendientes(p_limite integer DEFAULT 5)
 RETURNS TABLE(envio_id uuid, account_id uuid, company_id uuid, entry_date date, ejercicio text, serie text, documento integer, numero text, ruta text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select v.id, v.account_id, v.company_id, e.entry_date, v.erp10_ejercicio, v.erp10_serie, v.erp10_documento, d.numero, d.ruta
    from public.conta_erp10_envio v
    join public.conta_erp10_salida_empresa z on z.company_id = v.company_id and z.account_id = v.account_id and z.encendida
    join public.journal_entry e on e.id = v.entry_id
    cross join lateral (
      select ci.number_text as numero, ci.pdf_path as ruta
        from public.customer_invoice ci
       where v.clase = 'emitida' and ci.entry_id = v.entry_id and ci.company_id = v.company_id and ci.pdf_path is not null
      union all
      -- PAP2 · Una compra: el documento de su asiento, uno (el mismo que elige conta_erp10_recibidas_por_salir). El nombre va sin «.pdf»: lo pone quien lo sube.
      (select regexp_replace(jd.file_name, '\.pdf$', '', 'i'), jd.storage_path
         from public.journal_entry_document jd
        where v.clase = 'recibida' and e.entry_date >= z.desde and jd.entry_id = v.entry_id and jd.account_id = v.account_id and jd.file_name ~* '\.pdf$'
        order by (jd.kind = 'factura_recibida') desc, jd.created_at desc
        limit 1)
    ) d
   where v.clase in ('emitida', 'recibida') and v.estado = 'en_erp10' and v.lote_id is not null and not v.enlazada
     and v.erp10_ejercicio is not null and v.erp10_serie is not null and v.erp10_documento is not null
     and v.pdf is distinct from 'subido'
     -- ESP5 · A la que metió una persona a mano en ERP10 no se le sube nada.
     and v.como is distinct from 'excel'
     -- Uno que falla se prueba cada media hora, y como mucho un mes.
     and v.cambiado_en < now() - interval '30 minutes' and v.creado_en > now() - interval '31 days'
   order by v.cambiado_en
   limit greatest(1, least(coalesce(p_limite, 5), 20))
$function$;
