-- supabase/migrations/20261230T1700_lfbg0u_parada_por_su_pdf.sql
--
-- UNA FACTURA PARADA POR NO TENER SU PDF SALE SOLA A CEGID EN CUANTO LO TIENE (autónomos que emiten desde Sumied: hoy, solo Anny).
-- La cola del libro mira cada minuto. Una factura emitida por una tanda, o con el navegador cerrado antes de hacer el PDF, se cogía sin él y
-- quedaba «parada» para siempre; a las dos horas el servidor hace el PDF (20261229T1500), pero nadie la volvía a coger.
-- Medido en producción el 30/12: 9 paradas, todas por eso y todas ya con su PDF (Anny, 2026/1/690 a 698). Ninguna está en Cegid.
-- Desde ahora, la parada por falta de PDF vuelve a la cola cuando el PDF está. Cualquier otra parada sigue parada, como hasta hoy.
-- No duplica: antes de escribir, la cola busca el número de la factura en Cegid (mandarUna), y si está no la escribe: la da por salida y apunta su vínculo.
-- NADA se envía a ningún cliente.
--
-- cambia: conta_erp10_libro_pendientes · prueba: supabase/staging/sql/20261230_lfbg0u_parada_por_su_pdf_prueba.sql
-- Mismos parámetros, misma vuelta y mismos permisos. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261230T1700_lfbg0u_parada_por_su_pdf.down.sql

select public._respaldar_funcion('public.conta_erp10_libro_pendientes(integer)', '20261230T1700_lfbg0u_parada_por_su_pdf');

create or replace function public.conta_erp10_libro_pendientes(p_limite integer default 10)
returns table (invoice_id uuid, account_id uuid, company_id uuid, mes date)
language sql stable security definer set search_path = public as $$
  select ci.id, ci.account_id, ci.company_id, date_trunc('month', ci.issue_date)::date
    from public.customer_invoice ci
    join public.conta_erp10_salida_empresa z on z.company_id = ci.company_id and z.account_id = ci.account_id and z.encendida and z.libro_sola
    join public.conta_erp10_libro_ingresos m on m.company_id = ci.company_id and m.account_id = ci.account_id and m.modo = 'libro_ingresos' and m.actividad is not null
   where ci.status <> 'borrador' and ci.import_run_id is null and coalesce(ci.origin, '') <> 'traida'
     and ci.issue_date >= z.desde
     and not public.conta_mes_cerrado(ci.company_id, ci.issue_date)
     and not exists (select 1 from public.conta_erp10_libro_salida_factura f where f.invoice_id = ci.id and f.estado = 'salida')
     and not exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = ci.id and k.tipo = 'emitida' and k.company_id = ci.company_id)
     and exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                  where k.code = 'erp10' and ac.account_id = ci.account_id and ac.scope = 'company' and ac.company_id = ci.company_id
                    and ac.status = 'connected' and coalesce(btrim(ac.external_account_id), '') <> '')
     and not exists (select 1 from public.conta_erp10_libro_cola q where q.invoice_id = ci.id and (
            (q.estado = 'parada' and not (coalesce(btrim(ci.pdf_path), '') <> '' and coalesce(q.ultimo_error, '') like 'No tiene su PDF en Sumied%'))
         or (q.estado = 'enviando' and q.cambiado_en > now() - interval '10 minutes')
         or (q.estado = 'fallo' and q.cambiado_en > now() - interval '5 minutes')))
   order by ci.issue_date, ci.number nulls last, ci.id
   limit greatest(1, least(coalesce(p_limite, 10), 50))
$$;
comment on function public.conta_erp10_libro_pendientes(integer) is
  'SYN2: las facturas de autónomos que le toca llevar a ERP10 ahora a conta-erp10-libro-cola. Una parada por no tener su PDF vuelve en cuanto lo tiene. Solo servicio.';
revoke all on function public.conta_erp10_libro_pendientes(integer) from public, anon, authenticated;
grant execute on function public.conta_erp10_libro_pendientes(integer) to service_role;
