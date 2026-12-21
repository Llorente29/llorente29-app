-- scripts/conta/produccion/cuentas/desb1-modificar-emitida.sql
--
-- DESB1 (1730) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1730 cambia en caliente conta_venta_se_puede_modificar y conta_venta_modificar_emitida (misma firma), añade
-- _conta_iva_trimestre_cerrado y no toca filas: las facturas, los asientos y los 303 no se mueven por ella.
select clave, valor from (
  select 1 o, 'cuenta ' || f.account_id || ' · facturas emitidas' clave, count(*)::text valor
    from public.customer_invoice f -- quieta: solo la cambian las personas al facturar o modificar
   where f.status = 'emitida' group by f.account_id
  union all
  select 2, 'cuenta ' || r.account_id || ' · líneas de 303 sin presentar', count(t.id)::text
    from public.tax_return r join public.tax_return_line t on t.tax_return_id = r.id -- quieta: solo la cambia calcular un 303
   where r.form_code = '303' and r.status in ('pending', 'draft', 'reviewed') group by r.account_id
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_venta_se_puede_modificar', 'conta_venta_modificar_emitida')
   group by p.proname
) t order by o, clave;
