-- scripts/conta/produccion/cuentas/claude-project-thread-clyhw4-b.sql
--
-- MIG1b · Los autónomos que empiezan a subir solos a ERP10 y qué saldría de golpe. SOLO LEE. Solo recuentos (T11), siempre las mismas filas.
-- quieta: son las pocas empresas con la salida encendida, y sus facturas pendientes solo cambian si alguien las guarda en ese par de minutos.
with z as materialized (
  select s.*, coalesce((select q.estado = 'cuadra' and q.diferencias = 0 from public.conta_erp10_cuadre q where q.company_id = s.company_id order by q.empezado_en desc limit 1), false) cuadra
    from public.conta_erp10_salida_empresa s join public.company c on c.id = s.company_id and c.is_active
    join public.company_tax_profile p on p.company_id = s.company_id and p.tax_regime in ('directa_normal', 'directa_simplificada')
   where s.encendida and not coalesce(s.es_pruebas, false) and nullif(btrim(s.codigo_erp10), '') is not null and public.cuenta_puede_salir(s.account_id)
     and s.company_id <> 'dc43e21d-2992-4eb3-a378-c867f86d6644'),
r as materialized (
  select si.id, si.invoice_date f from z join public.conta_estimacion_grupo g on g.company_id = z.company_id and g.documento = 'recibida' and g.numero is not null
    join public.supplier_invoice si on si.id = g.documento_id
   where z.cuadra and si.invoice_date >= z.desde and si.discarded_at is null and si.status not in ('anulada', 'descartada') and coalesce(si.source, '') <> 'traida' and si.import_run_id is null
     and not exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = si.id and k.tipo = 'recibida')
     and not exists (select 1 from public.conta_erp10_vinculo v where v.doc_id = si.id and v.modo = 'estimacion' and v.clase = 'recibida')
     and not public.conta_mes_cerrado(si.company_id, si.invoice_date) and public._conta_iva_trimestre_cerrado(si.company_id, si.invoice_date) is null),
e as materialized (
  select ci.id, ci.issue_date f from z join public.customer_invoice ci on ci.company_id = z.company_id
   where z.cuadra and ci.status <> 'borrador' and ci.import_run_id is null and coalesce(ci.origin, '') <> 'traida' and ci.issue_date >= z.desde and not public.conta_mes_cerrado(ci.company_id, ci.issue_date)
     and not exists (select 1 from public.conta_erp10_libro_salida_factura x where x.invoice_id = ci.id and x.estado = 'salida')
     and not exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = ci.id and k.tipo = 'emitida'))
select clave, valor from (values
  (1, 'con la salida encendida', (select count(*) from z)), (2, 'cuadran', (select count(*) from z where cuadra)),
  (3, 'suben solas', (select count(*) from z where libro_sola and recibidas_solas)), (4, 'solo a medias', (select count(*) from z where libro_sola <> recibidas_solas)),
  (5, 'recibidas que saldrían ya', (select count(*) from r)), (6, 'de ellas, de antes de octubre', (select count(*) from r where f < '2026-10-01')),
  (7, 'emitidas que saldrían ya', (select count(*) from e)), (8, 'de ellas, de antes de octubre', (select count(*) from e where f < '2026-10-01'))) v(o, clave, valor) order by o;
