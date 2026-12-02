-- scripts/conta/produccion/cuentas/a09-partir-cobro.sql
--
-- A09 · Partir un cobro en líneas como Cegid · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1700 añade columnas que admiten nulos (conta_banco_decision_linea y conta_cegid_incidencia), dos funciones y cambia
-- conta_qbo_emitir (solo para una factura con alguna línea partida como Cegid; hoy, ninguna). No escribe en ninguna fila.
-- Se mide, de noviembre de QBO y de la autónoma (regla 9: por empresa), que las facturas del mes (lo mandado vivo, por cliente
-- y serie) y sus cifras no se mueven, que ninguna lleva una línea partida, y que las líneas de las decisiones del banco quedan igual.
select clave, valor from (
  select 0 o, i.company_id, 'noviembre · facturas (cliente y serie) · líneas · base · total · huella' clave,
         count(distinct (i.cliente, i.serie)) || ' · ' || count(*) || ' · ' || coalesce(sum(i.base), 0) || ' · ' || coalesce(sum(i.total), 0) || ' · '
         || coalesce(left(md5(string_agg(concat_ws('|', i.gc_cobro_id, i.cliente, i.serie, i.base, i.total), ';' order by i.gc_cobro_id)), 12), 'ninguna') valor
    from public.conta_cegid_incidencia i
   where i.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and i.mes = '2026-11' and i.estado in ('mandando', 'mandada', 'facturada')
   group by i.company_id
    -- quieta: nadie manda ni corrige lo de noviembre durante el ensayo (lo avisa Julio); si se mueve, para y se repite
  union all
  select 1, i.company_id, 'noviembre · facturas cuyo IVA línea a línea no es el de la suma (las que cambiarían con el IVA sobre la suma)',
         count(*)::text
    from (select company_id, cliente, serie from public.conta_cegid_incidencia
           where company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and mes = '2026-11' and estado in ('mandando', 'mandada', 'facturada')
           group by 1, 2, 3 having sum(round(base * 0.21, 2)) <> round(sum(base) * 0.21, 2)) i
   group by i.company_id
    -- quieta: nadie manda ni corrige lo de noviembre durante el ensayo; 1 en QBO y 0 en la autónoma el 02/12, y con la A09 siguen con el IVA línea a línea
  union all
  select 2, null, 'líneas de decisiones del banco: filas · huella', count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', company_id, clave, n, concepto, cent), ';' order by company_id, clave, n)), 12), 'ninguna')
    from public.conta_banco_decision_linea
    -- quieta: nadie decide un cobro del banco durante el ensayo (lo avisa Julio)
) t order by o, company_id, clave;
