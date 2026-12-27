-- scripts/conta/produccion/cuentas/aut2-ya-en-los-libros.sql
--
-- AUT2 · los autónomos en estimación y la cola de «Facturas recibidas» · SOLO LEE y solo saca números. La tanda no puede cambiar ninguno.
-- La cola se cuenta con la vara de conta_documentos_recibidos: 12 meses, ni anuladas ni descartadas y sin asiento validado; «por revisar» si tiene
-- proveedor y se leyó bien, «por aclarar» si no. La que aún no tiene empresa sale en todas las de su cuenta, como en la pantalla.
with v as (
  select (date_trunc('month', (now() at time zone 'Europe/Madrid')) - interval '11 months')::date ini,
         (date_trunc('month', (now() at time zone 'Europe/Madrid')) + interval '1 month' - interval '1 day')::date fin
), emp as materialized (
  select c.id, c.account_id, coalesce(t.tax_regime, 'sin_poner') regimen, public._conta_303_estimacion(c.id) est,
         upper(regexp_replace(coalesce(c.tax_id, ''), '[^A-Za-z0-9]', '', 'g')) ~ '^([0-9XYZKLM][0-9]{7}[A-Z])$' fisica
    from public.company c left join public.company_tax_profile t on t.company_id = c.id
   where c.account_id <> '00000000-0000-0000-0000-000000000001'
), grupo as materialized (
  select company_id, documento_id, numero from public.conta_estimacion_grupo where documento = 'recibida'
), fac as materialized (
  select e.id empresa, i.id, i.company_id is null sin_empresa,
         case when i.supplier_id is null or i.reading_confidence = 'duda' or i.status = 'con_discrepancias' then 'aclarar' else 'mirar' end cola,
         exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = i.id and g.company_id = e.id) en_libro,
         exists (select 1 from public.journal_entry j where j.account_id = e.account_id and j.company_id = e.id and j.source_type = 'supplier_invoice'
                    and j.source_id = i.id and j.status = 'validado') con_asiento
    from emp e cross join v join public.supplier_invoice i on i.account_id = e.account_id and (i.company_id = e.id or i.company_id is null)
   where e.est and i.status not in ('anulada', 'descartada')
     and coalesce(i.invoice_date, (i.created_at at time zone 'Europe/Madrid')::date) between v.ini and v.fin
), la as (
  -- La de la captura: la que tiene guardada con el número 98 la factura 2026/1/2967.
  select g.company_id id from grupo g join public.supplier_invoice i on i.id = g.documento_id where i.invoice_number = '2026/1/2967' and g.numero = 98
), por as (
  select empresa, count(*) filter (where not con_asiento) n, count(*) filter (where not con_asiento and en_libro) ya from fac group by 1
), act as (
  select e.id, bool_or(a.kind = 'business') empresarial from emp e join public.company_activity a on a.company_id = e.id and a.ended_on is null group by 1
)
select clave, valor::text from (
  select 1 o, 'La de la captura: cuántas empresas casan (1)' clave, (select count(*) from la) valor
  union all select 2, 'La de la captura: por revisar', (select count(*) from fac where empresa in (select id from la) and not con_asiento and cola = 'mirar')
  union all select 3, 'La de la captura: por revisar y ya en el libro', (select count(*) from fac where empresa in (select id from la) and not con_asiento and cola = 'mirar' and en_libro)
  union all select 4, 'La de la captura: por aclarar', (select count(*) from fac where empresa in (select id from la) and not con_asiento and cola = 'aclarar')
  union all select 5, 'La de la captura: por aclarar y ya en el libro', (select count(*) from fac where empresa in (select id from la) and not con_asiento and cola = 'aclarar' and en_libro)
  union all select 6, 'La de la captura: en su cola, sin empresa puesta', (select count(*) from fac where empresa in (select id from la) and not con_asiento and sin_empresa)
  union all select 7, 'Empresas en estimación', (select count(*) from emp where est)
  union all select 8, 'En estimación con algo en la cola', (select count(*) from por join emp on emp.id = por.empresa where n > 0)
  union all select 9, 'En estimación con algo en la cola que ya está en su libro', (select count(*) from por where ya > 0)
  union all select 10, 'Facturas en la cola de todas ellas (cada una en su empresa)', (select count(*) from fac where not con_asiento and not sin_empresa)
  union all select 11, 'De esas, ya en el libro', (select count(*) from fac where not con_asiento and not sin_empresa and en_libro)
  union all select 12, 'De esas ya en el libro, por revisar', (select count(*) from fac where not con_asiento and not sin_empresa and en_libro and cola = 'mirar')
  union all select 13, 'En el libro y además con asiento validado', (select count(*) from fac where con_asiento and en_libro)
  union all select 14, 'Con asiento validado y fuera del libro', (select count(*) from fac where con_asiento and not en_libro)
  union all select 15, 'En estimación con un ejercicio contable abierto', (select count(*) from emp e where est and exists (select 1 from public.fiscal_year y where y.company_id = e.id))
  union all select 16, 'Personas físicas', (select count(*) from emp where fisica)
  union all select 17, 'Personas físicas en directa simplificada', (select count(*) from emp where fisica and regimen = 'directa_simplificada')
  union all select 18, 'Personas físicas en directa normal', (select count(*) from emp where fisica and regimen = 'directa_normal')
  union all select 19, 'Personas físicas en módulos', (select count(*) from emp where fisica and regimen = 'objetiva')
  union all select 20, 'Personas físicas en plan general, puesto', (select count(*) from emp where fisica and regimen = 'plan_general')
  union all select 21, 'Personas físicas sin régimen puesto', (select count(*) from emp where fisica and regimen = 'sin_poner')
  union all select 22, 'Directa normal con actividad empresarial', (select count(*) from emp join act on act.id = emp.id where fisica and regimen = 'directa_normal' and empresarial)
  union all select 23, 'En estimación que no son personas físicas', (select count(*) from emp where est and not fisica)
) x order by o;
