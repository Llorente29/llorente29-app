-- supabase/migrations/20261226T2230_w8i3b8_pdf_de_los_dias_y_de_just_eat.sql
--
-- PAP3 · LOS PDF QUE FALTABAN EN LA COLA DE ERP10 (Julio, 26/12: «sin pdf no valen los asientos»).
--   1. conta_erp10_pdf_pendientes(p_limite): también las ventas de un día de caja (sales_day), con el resumen de ventas de su asiento. El 26/12 había 85
--      de Frango en ERP10 sin él. NO vuelve a mandar el asiento ni lo toca: solo adjunta el PDF al que ya está.
--   2. En la misma, fuera el tope de 31 días: con ERP10 parado, un PDF dejaba de probarse sin que nadie lo supiera. Ahora, pasado el mes, una vez al día.
--   3. conta_correo_papeles_que_faltan(p_company): encuentra también la factura de Just Eat que se creó después de llegar el correo, por su liquidación.
--      Lo que busca pasa a _conta_correo_papeles_que_faltan(p_company), solo del servidor; la de siempre mira el permiso y la llama.
-- Mismas firmas, con su respaldo antes. No escribe en ninguna fila. Nada en el camino del pedido.
--
-- cambia: public.conta_erp10_pdf_pendientes(integer) · prueba: supabase/staging/sql/20261226_w8i3b8_pdf_de_los_dias_prueba.sql
-- cambia: public.conta_correo_papeles_que_faltan(uuid) · prueba: supabase/staging/sql/20261226_w8i3b8_pdf_de_los_dias_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261226T2230_w8i3b8_pdf_de_los_dias_y_de_just_eat.down.sql

select public._respaldar_funcion('public.conta_erp10_pdf_pendientes(integer)', '20261226T2230_w8i3b8_pdf_de_los_dias_y_de_just_eat');
select public._respaldar_funcion('public.conta_correo_papeles_que_faltan(uuid)', '20261226T2230_w8i3b8_pdf_de_los_dias_y_de_just_eat');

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
      union all
      -- PAP3 · Las ventas de un día de caja: el resumen de ventas de su asiento, que es su justificante.
      (select regexp_replace(jd.file_name, '\.pdf$', '', 'i'), jd.storage_path
         from public.journal_entry_document jd
        where v.clase = 'emitida' and e.source_type = 'sales_day' and e.entry_date >= z.desde and jd.entry_id = v.entry_id and jd.account_id = v.account_id
          and jd.kind = 'resumen_ventas' and jd.file_name ~* '\.pdf$'
        order by jd.created_at desc
        limit 1)
    ) d
   where v.clase in ('emitida', 'recibida') and v.estado = 'en_erp10' and v.lote_id is not null and not v.enlazada
     and v.erp10_ejercicio is not null and v.erp10_serie is not null and v.erp10_documento is not null
     and v.pdf is distinct from 'subido'
     -- ESP5 · A la que metió una persona a mano en ERP10 no se le sube nada.
     and v.como is distinct from 'excel'
     -- PAP3 · Uno que falla se prueba cada media hora el primer mes y, después, una vez al día: no se deja nunca de probar.
     and v.cambiado_en < now() - case when v.creado_en > now() - interval '31 days' then interval '30 minutes' else interval '1 day' end
   order by v.cambiado_en
   limit greatest(1, least(coalesce(p_limite, 5), 20))
$function$;

create or replace function public._conta_correo_papeles_que_faltan(p_company uuid)
 RETURNS TABLE(email_id text, factura_id uuid, numero text, account_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select x.email_id, x.id, x.invoice_number, x.account_id
    from (
      -- El mismo correo puede haber llegado dos veces: por factura, el último.
      select distinct on (si.id) l.email_id, l.received_at, si.id, si.invoice_number, si.account_id
        from public.inbound_email_log l
        join public.company c on c.id = l.company_id
        -- Con comparación de texto: una liquidación apuntada mal en el registro no rompe la lista.
        left join public.channel_settlement cs on cs.id::text = l.detail->>'liquidacion_id' and cs.account_id = c.account_id
        join public.supplier_invoice si on si.account_id = c.account_id and si.company_id = l.company_id
                                       and si.id = coalesce((l.detail->>'factura_id')::uuid, cs.commission_invoice_id)
       where l.company_id = p_company and l.outcome = 'liquidacion' and l.detail->>'plataforma' = 'justeat'
         and si.raw_document_url is null and si.status not in ('anulada', 'descartada')
       order by si.id, l.received_at desc, l.email_id
    ) x
   order by x.received_at, x.email_id
   limit 60
$function$;
comment on function public._conta_correo_papeles_que_faltan(uuid) is 'PAP3: las facturas de Just Eat que vinieron en el correo de su liquidación y no tienen PDF. Solo del servidor.';
revoke all on function public._conta_correo_papeles_que_faltan(uuid) from public, anon, authenticated;
grant execute on function public._conta_correo_papeles_que_faltan(uuid) to service_role;

create or replace function public.conta_correo_papeles_que_faltan(p_company uuid)
 RETURNS TABLE(email_id text, factura_id uuid, numero text, account_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_acc uuid;
begin
  select c.account_id into v_acc from public.company c where c.id = p_company;
  if v_acc is null or not public.belongs_to_account(v_acc) then raise exception 'Esa empresa no es de tu cuenta.' using errcode = '42501'; end if;
  if not public.current_user_is_admin_or_manager_of(v_acc) then
    raise exception 'Solo un administrador o un encargado pone el PDF a las facturas.' using errcode = '42501';
  end if;
  return query select f.email_id, f.factura_id, f.numero, f.account_id from public._conta_correo_papeles_que_faltan(p_company) f;
end $function$;
