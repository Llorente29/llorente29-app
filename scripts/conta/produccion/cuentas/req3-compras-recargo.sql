-- scripts/conta/produccion/cuentas/req3-compras-recargo.sql
--
-- REQ3 (1000) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1000 añade dos columnas a conta_estimacion_erp10_tipo (sin tocar filas) y una función, y cambia en caliente tres (misma firma).
-- Las filas del TipoFactura de ERP10, los 303 y sus casillas no se mueven; cada función sigue siendo una.
select clave, valor from (
  select 1 o, 'cuenta ' || k.account_id || ' · tipos de ERP10 de recibidas' clave, count(*)::text valor
    from public.conta_estimacion_erp10_tipo k -- quieta: solo la escribe «Traer de ERP10» (de noche, el alta en bloque; no durante el ensayo)
   group by k.account_id
  union all
  select 2, 'cuenta ' || t.account_id || ' · 303 guardados', count(*)::text
    from public.tax_return t -- quieta: solo la cambian los botones del 303 de una persona, no durante el ensayo
   where t.form_code = '303' group by t.account_id
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_estimacion_traer_erp10', 'conta_impuesto_303_apuntes', 'conta_impuesto_303_cajas')
   group by p.proname
) t order by o, clave;
