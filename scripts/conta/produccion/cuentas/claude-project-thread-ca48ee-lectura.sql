-- scripts/conta/produccion/cuentas/claude-project-thread-ca48ee-lectura.sql
--
-- LECTURA: los clientes de ERP10 que faltan en Sumied. SOLO LEE. Solo recuentos y horas; provisional, no va a main.
-- quieta: lectura provisional
with emi as materialized (
  select i.id, i.account_id, i.party_id, public._conta_nif_clave(i.customer ->> 'nif') nif
    from public.conta_emisor_a_clientes m join public.customer_invoice i on i.company_id = m.company_id and i.account_id = m.account_id
   where i.status = 'emitida' and i.issue_date between m.desde and m.hasta
), l as materialized (
  select d.id, d.account_id, d.party_id, regexp_replace(upper(d.codigo), '^0+', '') cod, d.erp10_falta_desde is not null fuera, d.company_id is not null con_empresa,
         public._conta_nif_clave(coalesce(nullif(d.erp10 ->> 'nif', ''), p.tax_id)) nif, d.erp10 ->> 'contabilidad' cont,
         coalesce((d.erp10 ->> 'obligaciones')::boolean, false) obl, coalesce((d.erp10 ->> 'facturacion')::boolean, false) or coalesce((d.erp10 ->> 'facturacion_servicios')::boolean, false) fac,
         coalesce((d.erp10 ->> 'laboral')::boolean, false) lab, coalesce((d.erp10 ->> 'renta')::boolean, false) ren,
         case when d.erp10 ->> 'baja' ~ '^\d{4}-\d{2}-\d{2}$' and (d.erp10 ->> 'baja')::date <= date '2026-12-23' then 'baja' else 'activa' end vig
    from public.conta_despacho_empresa d left join public.party p on p.id = d.party_id
   where d.erp10 is not null and d.codigo is not null
), emp as materialized (select c.account_id, public._conta_nif_clave(c.tax_id) nif from public.company c where c.account_id in (select account_id from l)
), par as materialized (select e.id, (select l.id from l where l.account_id = e.account_id and (l.party_id = e.party_id or (length(e.nif) >= 8 and l.nif = e.nif)) order by (l.party_id = e.party_id) desc nulls last, l.fuera, l.id limit 1) lid from emi e
), nf as materialized (select lid, count(*)::int n from par where lid is not null group by lid
), it as materialized (select distinct on (account_id, codigo) account_id, codigo, estado from public.conta_alta_bloque_item order by account_id, codigo, creado_en desc
), b as materialized (
  select l.*, case when l.nif ~ '^[ABCDEFGHJNPQRSUVW][0-9]{7}[0-9A-J]$' then 'soc' when length(l.nif) >= 8 then 'aut' else 'sin_nif' end tipo,
         l.con_empresa or exists (select 1 from emp where emp.account_id = l.account_id and length(l.nif) >= 8 and emp.nif = l.nif) ya,
         coalesce(nf.n, 0) nfac, it.estado it, s.id sid, s.quitado_en is not null quit, s.leido_en is not null and s.error is null leido, s.error err, coalesce(s.error ~ '\(500\)', false) e500,
         s.tipo_contabilidad tc, (s.lectura #>> '{actividad,movimientos}')::int mov
    from l left join nf on nf.lid = l.id left join it on it.account_id = l.account_id and it.codigo = l.cod
    left join public.conta_semaforo_autonomo s on s.account_id = l.account_id and s.codigo = l.cod
)
select clave, valor from (
  -- quieta: lectura provisional
  select 1 o, 'lista ERP10' clave, (select count(*) from b where true)::text valor
  union all
  select 2 o, 'ya no salen de ERP10' clave, (select count(*) from b where fuera)::text valor
  union all
  select 3 o, 'soc activa total' clave, (select count(*) from b where not fuera and tipo = 'soc' and vig = 'activa')::text valor
  union all
  select 4 o, 'soc activa en Sumied' clave, (select count(*) from b where not fuera and tipo = 'soc' and vig = 'activa' and ya)::text valor
  union all
  select 5 o, 'soc baja total' clave, (select count(*) from b where not fuera and tipo = 'soc' and vig = 'baja')::text valor
  union all
  select 6 o, 'soc baja en Sumied' clave, (select count(*) from b where not fuera and tipo = 'soc' and vig = 'baja' and ya)::text valor
  union all
  select 7 o, 'aut activa total' clave, (select count(*) from b where not fuera and tipo = 'aut' and vig = 'activa')::text valor
  union all
  select 8 o, 'aut activa en Sumied' clave, (select count(*) from b where not fuera and tipo = 'aut' and vig = 'activa' and ya)::text valor
  union all
  select 9 o, 'aut baja total' clave, (select count(*) from b where not fuera and tipo = 'aut' and vig = 'baja')::text valor
  union all
  select 10 o, 'aut baja en Sumied' clave, (select count(*) from b where not fuera and tipo = 'aut' and vig = 'baja' and ya)::text valor
  union all
  select 11 o, 'sin_nif activa total' clave, (select count(*) from b where not fuera and tipo = 'sin_nif' and vig = 'activa')::text valor
  union all
  select 12 o, 'sin_nif activa en Sumied' clave, (select count(*) from b where not fuera and tipo = 'sin_nif' and vig = 'activa' and ya)::text valor
  union all
  select 13 o, 'sin_nif baja total' clave, (select count(*) from b where not fuera and tipo = 'sin_nif' and vig = 'baja')::text valor
  union all
  select 14 o, 'sin_nif baja en Sumied' clave, (select count(*) from b where not fuera and tipo = 'sin_nif' and vig = 'baja' and ya)::text valor
  union all
  select 15 o, 'falta soc contab general' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and cont = 'general')::text valor
  union all
  select 16 o, 'falta soc contab directa' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and cont = 'directa')::text valor
  union all
  select 17 o, 'falta soc contab modulos' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and cont = 'modulos')::text valor
  union all
  select 18 o, 'falta soc contab nula' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and cont is null)::text valor
  union all
  select 19 o, 'falta soc obligaciones' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and obl)::text valor
  union all
  select 20 o, 'falta soc facturacion' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and fac)::text valor
  union all
  select 21 o, 'falta soc laboral' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and lab)::text valor
  union all
  select 22 o, 'falta soc renta' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and ren)::text valor
  union all
  select 23 o, 'falta soc con obl o fac' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and (obl or fac))::text valor
  union all
  select 24 o, 'falta soc solo laboral/renta' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and not (obl or fac) and (lab or ren))::text valor
  union all
  select 25 o, 'falta soc sin ningun servicio' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and not (obl or fac or lab or ren))::text valor
  union all
  select 26 o, 'falta soc con ficha de cliente' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and party_id is not null)::text valor
  union all
  select 27 o, 'falta soc con facturas 4T' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and nfac > 0)::text valor
  union all
  select 28 o, 'falta soc con facturas 4T y obl/fac' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and nfac > 0 and (obl or fac))::text valor
  union all
  select 29 o, 'falta soc con facturas 4T sin obl/fac' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc' and nfac > 0 and not (obl or fac))::text valor
  union all
  select 30 o, 'falta soc n facturas 4T' clave, (select coalesce(sum(nfac), 0) from b where not fuera and not ya and vig = 'activa' and tipo = 'soc')::text valor
  union all
  select 31 o, 'falta aut contab general' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and cont = 'general')::text valor
  union all
  select 32 o, 'falta aut contab directa' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and cont = 'directa')::text valor
  union all
  select 33 o, 'falta aut contab modulos' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and cont = 'modulos')::text valor
  union all
  select 34 o, 'falta aut contab nula' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and cont is null)::text valor
  union all
  select 35 o, 'falta aut obligaciones' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and obl)::text valor
  union all
  select 36 o, 'falta aut facturacion' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and fac)::text valor
  union all
  select 37 o, 'falta aut laboral' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and lab)::text valor
  union all
  select 38 o, 'falta aut renta' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and ren)::text valor
  union all
  select 39 o, 'falta aut con obl o fac' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and (obl or fac))::text valor
  union all
  select 40 o, 'falta aut solo laboral/renta' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and not (obl or fac) and (lab or ren))::text valor
  union all
  select 41 o, 'falta aut sin ningun servicio' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and not (obl or fac or lab or ren))::text valor
  union all
  select 42 o, 'falta aut con ficha de cliente' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and party_id is not null)::text valor
  union all
  select 43 o, 'falta aut con facturas 4T' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and nfac > 0)::text valor
  union all
  select 44 o, 'falta aut con facturas 4T y obl/fac' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and nfac > 0 and (obl or fac))::text valor
  union all
  select 45 o, 'falta aut con facturas 4T sin obl/fac' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and nfac > 0 and not (obl or fac))::text valor
  union all
  select 46 o, 'falta aut n facturas 4T' clave, (select coalesce(sum(nfac), 0) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut')::text valor
  union all
  select 47 o, 'falta sin_nif contab general' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and cont = 'general')::text valor
  union all
  select 48 o, 'falta sin_nif contab directa' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and cont = 'directa')::text valor
  union all
  select 49 o, 'falta sin_nif contab modulos' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and cont = 'modulos')::text valor
  union all
  select 50 o, 'falta sin_nif contab nula' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and cont is null)::text valor
  union all
  select 51 o, 'falta sin_nif obligaciones' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and obl)::text valor
  union all
  select 52 o, 'falta sin_nif facturacion' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and fac)::text valor
  union all
  select 53 o, 'falta sin_nif laboral' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and lab)::text valor
  union all
  select 54 o, 'falta sin_nif renta' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and ren)::text valor
  union all
  select 55 o, 'falta sin_nif con obl o fac' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and (obl or fac))::text valor
  union all
  select 56 o, 'falta sin_nif solo laboral/renta' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and not (obl or fac) and (lab or ren))::text valor
  union all
  select 57 o, 'falta sin_nif sin ningun servicio' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and not (obl or fac or lab or ren))::text valor
  union all
  select 58 o, 'falta sin_nif con ficha de cliente' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and party_id is not null)::text valor
  union all
  select 59 o, 'falta sin_nif con facturas 4T' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and nfac > 0)::text valor
  union all
  select 60 o, 'falta sin_nif con facturas 4T y obl/fac' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and nfac > 0 and (obl or fac))::text valor
  union all
  select 61 o, 'falta sin_nif con facturas 4T sin obl/fac' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif' and nfac > 0 and not (obl or fac))::text valor
  union all
  select 62 o, 'falta sin_nif n facturas 4T' clave, (select coalesce(sum(nfac), 0) from b where not fuera and not ya and vig = 'activa' and tipo = 'sin_nif')::text valor
  union all
  select 63 o, 'facturas 4T de bajas que faltan' clave, (select coalesce(sum(nfac), 0) from b where not fuera and not ya and vig = 'baja')::text valor
  union all
  select 64 o, 'aut en cola del lote' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it = 'pendiente')::text valor
  union all
  select 65 o, 'aut saltado territorio' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it = 'saltado')::text valor
  union all
  select 66 o, 'aut fallo' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it = 'fallo')::text valor
  union all
  select 67 o, 'aut nunca en lote' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null)::text valor
  union all
  select 68 o, 'aut no en semaforo' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and sid is null)::text valor
  union all
  select 69 o, 'aut quitado del semaforo' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and quit)::text valor
  union all
  select 70 o, 'aut leido directa' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and leido and tc = 1)::text valor
  union all
  select 71 o, 'aut leido modulos' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and leido and tc = 2)::text valor
  union all
  select 72 o, 'aut leido otro tipo' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and leido and coalesce(tc, 0) not in (1, 2))::text valor
  union all
  select 73 o, 'aut error 500' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and e500)::text valor
  union all
  select 74 o, 'aut error 500 con obl/fac' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and e500 and (obl or fac))::text valor
  union all
  select 75 o, 'aut otro error' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and err is not null and not e500)::text valor
  union all
  select 76 o, 'aut sin leer' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and sid is not null and not leido and err is null)::text valor
  union all
  select 77 o, 'aut leido mov 0' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and leido and mov = 0)::text valor
  union all
  select 78 o, 'aut leido mov 1-20' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and leido and mov between 1 and 20)::text valor
  union all
  select 79 o, 'aut leido mov >20' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and leido and mov > 20)::text valor
  union all
  select 80 o, 'aut leido mov sin dato' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and leido and mov is null)::text valor
  union all
  select 81 o, 'aut directa con facturas 4T' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and leido and tc = 1 and nfac > 0)::text valor
  union all
  select 82 o, 'aut modulos con facturas 4T' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and leido and tc = 2 and nfac > 0)::text valor
  union all
  select 83 o, 'aut 500 con facturas 4T' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it is null and e500 and nfac > 0)::text valor
  union all
  select 84 o, 'aut territorio con facturas 4T' clave, (select count(*) from b where not fuera and not ya and vig = 'activa' and tipo = 'aut' and it = 'saltado' and nfac > 0)::text valor
  union all
  select 85 o, 'facturas 4T cliente solo en ERP10' clave, (select coalesce(sum(nfac), 0) from b where not fuera and not ya)::text valor
  union all
  select 86 o, 'items pendiente' clave, (select count(*) from public.conta_alta_bloque_item where estado = 'pendiente')::text valor
  union all
  select 87 o, 'items en_curso' clave, (select count(*) from public.conta_alta_bloque_item where estado = 'en_curso')::text valor
  union all
  select 88 o, 'items en_prueba' clave, (select count(*) from public.conta_alta_bloque_item where estado = 'en_prueba')::text valor
  union all
  select 89 o, 'items saltado' clave, (select count(*) from public.conta_alta_bloque_item where estado = 'saltado')::text valor
  union all
  select 90 o, 'items fallo' clave, (select count(*) from public.conta_alta_bloque_item where estado = 'fallo')::text valor
  union all
  select 91 o, 'lotes en marcha' clave, (select count(*) from public.conta_alta_bloque where estado in ('esperando', 'en_marcha'))::text valor
  union all
  select 92 o, 'lotes frenado' clave, (select count(*) from public.conta_alta_bloque where estado = 'frenado')::text valor
  union all
  select 93 o, 'ultimo mov DDHHMM' clave, (select coalesce(to_char(max(actualizado_en) at time zone 'Europe/Madrid','DDHH24MI')::int, -1) from public.conta_alta_bloque_item)::text valor
  union all
  select 94 o, 'lista leida DDHHMM' clave, (select coalesce(to_char(max(leida_en) at time zone 'Europe/Madrid','DDHH24MI')::int, -1) from public.conta_despacho_erp10_lectura)::text valor
) t order by o;
