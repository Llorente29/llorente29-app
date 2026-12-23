-- scripts/conta/produccion/cuentas/claude-project-thread-clyhw4.sql
--
-- MIG1 · Cómo está cada cliente que viene de ERP10: Drive, contabilizar solo y espejo con ERP10. SOLO LEE. Solo recuentos (T11).
with s as (
  select z.*, c.is_active, p.tax_regime, d.party_id,
         exists (select 1 from public.conta_drive_carpeta k where k.company_id = z.company_id and k.activa) drive,
         (select ps.post_safe_invoices from public.company_purchase_setting ps where ps.company_id = z.company_id) solas,
         case when z.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4') then 'qbo' when z.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' then 'anny'
              when p.tax_regime in ('directa_normal', 'directa_simplificada') then 'directa' else 'otro' end g
    from public.conta_erp10_salida_empresa z join public.company c on c.id = z.company_id
    left join public.company_tax_profile p on p.company_id = z.company_id
    left join lateral (select x.party_id from public.conta_despacho_empresa x where x.company_id = z.company_id and x.party_id is not null limit 1) d on true
   where not coalesce(z.es_pruebas, false) and nullif(btrim(z.codigo_erp10), '') is not null and public.cuenta_puede_salir(z.account_id)),
u as (
  select s.*, (select q.estado from public.conta_erp10_cuadre q where q.company_id = s.company_id and q.origen = 'noche' order by q.noche desc limit 1) cuadre,
         (select count(*) from public.supplier_invoice i where i.company_id = s.company_id and i.status = 'en_revision' and i.discarded_at is null and coalesce(i.source, '') <> 'traida') porver
    from s)
select clave, valor from (
  select g.o * 100 + m.k o, g.g || ' · ' || m.que clave, (select case m.k
      when 1 then count(*) when 2 then count(*) filter (where u.encendida) when 3 then count(*) filter (where u.en_prueba_item is not null)
      when 4 then count(*) filter (where u.libro_sola) when 5 then count(*) filter (where u.recibidas_solas) when 6 then count(*) filter (where u.solas)
      when 7 then count(*) filter (where u.solas is false) when 8 then count(*) filter (where u.drive) when 9 then count(*) filter (where u.party_id is not null)
      when 10 then count(*) filter (where exists (select 1 from public.conta_drive_cliente k where k.party_id = u.party_id and k.account_id = u.account_id))
      when 11 then count(*) filter (where u.cuadre = 'cuadra') when 12 then count(*) filter (where u.cuadre = 'no_cuadra') when 13 then count(*) filter (where u.cuadre = 'no_se_pudo')
      when 14 then count(*) filter (where u.cuadre is null) when 15 then coalesce(sum(u.porver), 0) when 16 then count(*) filter (where u.porver > 0)
      when 17 then count(*) filter (where exists (select 1 from public.conta_erp10_traida_libros t where t.company_id = u.company_id and t.ultima_bien_en is not null)) end
     from u where u.g = g.g)::text valor
    from (values (1, 'directa'), (2, 'otro'), (3, 'anny'), (4, 'qbo')) g(o, g)
    cross join (values (1, 'empresas con código'), (2, 'salida encendida'), (3, 'en prueba'), (4, 'emitidas solas a ERP10'), (5, 'recibidas solas a ERP10'), (6, 'apunta solo lo seguro'),
      (7, 'apagado a mano'), (8, 'carpeta de Drive encendida'), (9, 'unidas a su cliente'), (10, 'su cliente tiene carpeta de Drive'), (11, 'último cuadre cuadra'), (12, 'último cuadre no cuadra'),
      (13, 'último cuadre no se pudo'), (14, 'nunca cuadrada'), (15, 'recibidas por revisar'), (16, 'empresas con recibidas por revisar'), (17, 'traída sola leída bien')) m(k, que)
  union all select 1001, 'traída sola de autónomos: ' || t.modo, count(*)::text from public.conta_erp10_traida_libros_cuenta t group by t.modo
  union all select 1010, 'Drive de guardar: ' || x.estado || case when x.activa then ' encendida' else ' apagada' end || case when x.carpeta_madre_id is null then ' sin CLIENTES' else ' con CLIENTES' end, count(*)::text
              from public.conta_drive_conexion x group by x.estado, x.activa, x.carpeta_madre_id is null
  union all select 1020, 'carpetas de cliente apuntadas · ' || k.origen, count(*)::text from public.conta_drive_cliente k group by k.origen
  union all select 1030, 'carpetas de gastos · ' || case when k.activa then 'encendida' else 'apagada' end || case when k.ultimo_fallo is null then '' else ' con fallo' end, count(*)::text from public.conta_drive_carpeta k group by k.activa, k.ultimo_fallo is null
  union all select 1040, 'ficheros de Drive · ' || f.estado, count(*)::text from public.conta_drive_fichero f group by f.estado
) t order by o, clave;
