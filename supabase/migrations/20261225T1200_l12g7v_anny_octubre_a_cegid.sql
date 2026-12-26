-- supabase/migrations/20261225T1200_l12g7v_anny_octubre_a_cegid.sql
--
-- Anny: las compras de octubre también suben solas a su Cegid (Julio, 25/12: «Sí, desde el 1 de octubre»). Su salida empezaba el 01/11/2026 y
-- pasa a empezar el 01/10/2026, como ya hace la de los demás autónomos (SUB1, _conta_erp10_subida_encender).
--
-- Qué sale con esto (medido el 25/12 a las 10:50Z): las 3 compras de octubre que entraron por Drive y ya están en los libros (6,54 €), y las otras 4
-- cuando una persona las guarde (55,86 €). Las 17 que vinieron de Cegid no vuelven a subir (conta_erp10_recibidas_pendientes las deja fuera por su
-- origen y por estar unidas). De octubre no hay facturas emitidas ni asientos en Sumied, así que no sale nada más. Los frenos siguen igual: Cegid
-- recién leído y nada parecido allí (_conta_erp10_recibida_duda), y nada de un mes cerrado o presentado.
--
-- LA GUARDA: la salida sigue encendida y desde el 01/11; de octubre no hay emitidas ni asientos que puedan salir; y lo que saldría es solo de las 7
-- que entraron con DOC4T (conta_doc4t_respaldo). Si algo no está así, para sin cambiar nada.
-- No escribe en Cegid: lo hace la pasada de siempre (cada 5 min). Nada va a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1200_l12g7v_anny_octubre_a_cegid.down.sql
--
-- cambia: public.conta_erp10_salida_empresa · prueba: supabase/staging/sql/20261225_l12g7v_anny_octubre_prueba.sql
do $$
declare
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_z public.conta_erp10_salida_empresa; v_n int;
begin
  select * into v_z from public.conta_erp10_salida_empresa where company_id = v_anny for update;
  if not found then raise notice 'anny_octubre: esta base no tiene su salida a Cegid; no se cambia nada.'; return; end if;
  if v_z.desde = date '2026-10-01' then raise notice 'anny_octubre: ya empieza el 01/10; no se repite.'; return; end if;
  if v_z.desde <> date '2026-11-01' or not v_z.encendida or not v_z.recibidas_solas then
    raise exception 'anny_octubre: la salida no está como se midió (desde %, encendida %, gastos solos %). No se toca nada.', v_z.desde, v_z.encendida, v_z.recibidas_solas;
  end if;

  select count(*) into v_n from public.customer_invoice
   where company_id = v_anny and issue_date >= date '2026-10-01' and issue_date < date '2026-11-01' and status <> 'borrador';
  if v_n > 0 then raise exception 'anny_octubre: hay % facturas emitidas de octubre, que también podrían salir. No se toca nada.', v_n; end if;
  select count(*) into v_n from public.journal_entry
   where company_id = v_anny and entry_date >= date '2026-10-01' and entry_date < date '2026-11-01';
  if v_n > 0 then raise exception 'anny_octubre: hay % asientos de octubre, que también podrían salir. No se toca nada.', v_n; end if;

  select count(*) into v_n from public.supplier_invoice si
   where si.company_id = v_anny and si.invoice_date >= date '2026-10-01' and si.invoice_date < date '2026-11-01'
     and si.discarded_at is null and si.status not in ('anulada', 'descartada') and coalesce(si.source, '') <> 'traida' and si.import_run_id is null
     and not exists (select 1 from public.conta_doc4t_respaldo r where r.momento = 'nueva' and r.tabla = 'supplier_invoice' and r.clave = si.id);
  if v_n > 0 then raise exception 'anny_octubre: hay % compras de octubre que no son las que entraron de Drive el 25/12. No se toca nada.', v_n; end if;

  update public.conta_erp10_salida_empresa
     set desde = date '2026-10-01', cambiado_en = now(), cambiado_por_nombre = 'Claude, a petición de Julio (25/12)'
   where company_id = v_anny;
  raise notice 'anny_octubre: la salida a Cegid empieza el 01/10/2026.';
end $$;
