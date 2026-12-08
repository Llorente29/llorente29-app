-- scripts/conta/produccion/cuentas/e7a-seleccion-empresa.sql
--
-- E7a · Selección de empresa y Despacho › Empresas · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0100 añade una columna con valor por defecto a accounts, dos tablas y funciones: no cambia ninguna fila.
-- La 0101 solo inserta en la tabla nueva (por despacho, cuántas filas, con código y enlazadas a otra cuenta).
-- La 0102 pone «vienen de ERP10» en Asesoría QBO, solo si sigue con lo de fábrica.
-- Se mide que las cuentas no se mueven: cuántas hay y, de cada una, si tiene nombre y si es despacho (sí/no; ningún dato).
-- Corte fijo: las cuentas creadas antes del 08/12/2026 a las 00:00 de Madrid. Antes de la 0100, lo nuevo no existe: va
-- dentro de query_to_xml, que solo se analiza si se llama.
select clave, valor from (
  select 1 o, 'todas · cuentas' clave, count(*)::text valor from public.accounts where created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 2, 'cuenta ' || a.id || ' · nombre/despacho', concat_ws('/', (a.name is not null)::int, (a.tax_advisor_since is not null)::int)
    from public.accounts a where a.created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  -- quieta: una sola fila, por su id; solo la cambian esta tanda (0102) o el administrador de QBO en Despacho › Empresas.
  select 3, 'Asesoría QBO · de dónde vienen las empresas',
         case when not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'accounts' and column_name = 'despacho_empresas_de') then 'sin columna'
              else (xpath('/row/v/text()', query_to_xml('select coalesce((select despacho_empresas_de from public.accounts where id = ''f4e8032d-510a-4e57-914c-4b67732d8655''), ''no está'') v', false, true, '')))[1]::text end
  union all
  -- quieta: conta_despacho_empresa es nueva y solo la escriben esta tanda (0101) y las funciones de la pantalla; de company
  -- solo se lee la cuenta de las empresas ya enlazadas (una empresa nueva no entra en la medida).
  select 4, 'empresas del despacho · filas/con código/de otra cuenta, por despacho',
         case when to_regclass('public.conta_despacho_empresa') is null then 'sin tabla'
              else coalesce((xpath('/row/v/text()', query_to_xml(
                'select string_agg(x, '' ; '' order by x) v from (select d.account_id || '': '' || count(*) || ''/'' || count(d.codigo) || ''/'' || count(*) filter (where c.account_id <> d.account_id) x
                   from public.conta_despacho_empresa d left join public.company c on c.id = d.company_id group by d.account_id) s', false, true, '')))[1]::text, 'ninguna') end
) t order by o, clave;
