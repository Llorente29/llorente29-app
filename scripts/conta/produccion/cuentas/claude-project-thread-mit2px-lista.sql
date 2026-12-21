-- scripts/conta/produccion/cuentas/claude-project-thread-mit2px-lista.sql
--
-- FC3 · SOLO LEE. SOLO NÚMEROS (T11). QBO, después de la 2130: cuántas fichas de clientes con facturación están completas y, de los
-- facturados en 2026, el código de cliente de ERP10 de cada uno al que le falta un dato (Julio lo busca en la app). 0 = sin código.
with pob as (
    select p.id, exists (select 1 from public.customer_invoice i where i.company_id = c.id and i.party_id = p.id and i.status = 'emitida' and i.issue_date >= date '2026-01-01') de2026,
           coalesce((select k.codigo_cliente from public.conta_cobro_cliente k where k.company_id = c.id and k.party_id = p.id),
                    (select max(k.codigo) from public.conta_cegid_cliente k where k.company_id = c.id and public.party_nif(k.nif) = p.tax_id), 0) codigo,
           nullif(btrim(p.tax_id), '') is null as f_nif, nullif(btrim(f.legal_name), '') is null as f_nombre, nullif(btrim(f.entity_kind), '') is null as f_tipo, nullif(btrim(f.fiscal_street), '') is null as f_calle, nullif(btrim(f.fiscal_postal_code), '') is null as f_cp, nullif(btrim(f.fiscal_city), '') is null as f_ciudad, nullif(btrim(f.fiscal_province), '') is null as f_provincia, nullif(btrim(f.email), '') is null as f_correo, nullif(btrim(f.phone), '') is null as f_telefono
      from public.company c join public.party p on p.account_id = c.account_id and p.archived_at is null left join public.customer_fiscal f on f.party_id = p.id
     where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' -- quieta: solo se mide, y las fichas no se trabajan mientras se ensaya
       and (exists (select 1 from public.customer_invoice i where i.company_id = c.id and i.party_id = p.id and i.status = 'emitida')
         or exists (select 1 from public.conta_linea l where l.company_id = c.id and l.party_id = p.id and l.desde <= current_date and (l.hasta is null or l.hasta >= date_trunc('month', current_date))))
  ), falta as (select pob.*, f_nif or f_nombre or f_tipo or f_calle or f_cp or f_ciudad or f_provincia or f_correo or f_telefono as incompleta from pob)
select clave, valor from (
  select 1 o, 'QBO · con facturación' clave, count(*)::text valor from falta
  union all select 2, 'QBO · completas', count(*) filter (where not incompleta)::text from falta
  union all select 3, 'QBO · facturados en 2026', count(*) filter (where de2026)::text from falta
  union all select 4, 'QBO · facturados en 2026 completos', count(*) filter (where de2026 and not incompleta)::text from falta
  union all select 10, '2026 · nif: falta', count(*) filter (where de2026 and f_nif)::text from falta
  union all select 11, '2026 · nombre: falta', count(*) filter (where de2026 and f_nombre)::text from falta
  union all select 12, '2026 · tipo: falta', count(*) filter (where de2026 and f_tipo)::text from falta
  union all select 13, '2026 · calle: falta', count(*) filter (where de2026 and f_calle)::text from falta
  union all select 14, '2026 · cp: falta', count(*) filter (where de2026 and f_cp)::text from falta
  union all select 15, '2026 · ciudad: falta', count(*) filter (where de2026 and f_ciudad)::text from falta
  union all select 16, '2026 · provincia: falta', count(*) filter (where de2026 and f_provincia)::text from falta
  union all select 17, '2026 · correo: falta', count(*) filter (where de2026 and f_correo)::text from falta
  union all select 18, '2026 · telefono: falta', count(*) filter (where de2026 and f_telefono)::text from falta
  union all select 30, '2026 · nif: cliente ' || row_number() over (order by codigo, id), codigo::text from falta where de2026 and f_nif
  union all select 31, '2026 · nombre: cliente ' || row_number() over (order by codigo, id), codigo::text from falta where de2026 and f_nombre
  union all select 32, '2026 · tipo: cliente ' || row_number() over (order by codigo, id), codigo::text from falta where de2026 and f_tipo
  union all select 33, '2026 · calle: cliente ' || row_number() over (order by codigo, id), codigo::text from falta where de2026 and f_calle
  union all select 34, '2026 · cp: cliente ' || row_number() over (order by codigo, id), codigo::text from falta where de2026 and f_cp
  union all select 35, '2026 · ciudad: cliente ' || row_number() over (order by codigo, id), codigo::text from falta where de2026 and f_ciudad
  union all select 36, '2026 · provincia: cliente ' || row_number() over (order by codigo, id), codigo::text from falta where de2026 and f_provincia
  union all select 37, '2026 · correo: cliente ' || row_number() over (order by codigo, id), codigo::text from falta where de2026 and f_correo
  union all select 38, '2026 · telefono: cliente ' || row_number() over (order by codigo, id), codigo::text from falta where de2026 and f_telefono
) x order by o, length(clave), clave;
