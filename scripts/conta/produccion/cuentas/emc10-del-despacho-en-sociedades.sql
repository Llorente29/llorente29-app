-- scripts/conta/produccion/cuentas/emc10-del-despacho-en-sociedades.sql
--
-- EMC10 (0230) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Añade seis funciones y un cron y cambia una; al aplicarse no apunta nada: lo hace el cron después.
-- Sin nombres ni N.I.F.: el código de la empresa en el despacho, el número de la factura y las cuentas.
with por as materialized (
  select v.id, v.invoice_number n, (select min(d.codigo) from public.conta_despacho_empresa d where d.company_id = v.company_id) cod
    from public.conta_emitida_a_cliente e join public.supplier_invoice v on v.id = e.recibida_id and v.company_id = e.company_id
   where e.creado_en < timestamptz '2026-12-28 22:00:00+00' and v.status = 'en_revision' and v.discarded_at is null and v.journal_entry_id is null and v.invoice_date >= date '2026-10-01'
     and not public._conta_303_estimacion(v.company_id)
), dicho as materialized (
  select p.*, case when to_regprocedure('public._conta_del_despacho_segura(uuid)') is not null then
      convert_from(decode((xpath('//r/text()', query_to_xml(format('select encode(convert_to(public._conta_del_despacho_segura(%L::uuid)::text, ''UTF8''), ''hex'') as r', p.id), false, true, '')))[1]::text, 'hex'), 'UTF8')::jsonb end r
    from por p
), dos as materialized (
  select n, cod, case when r is null then 'sin la regla' when (r->>'seguro')::boolean then 'se apunta sola' when r->>'motivo' like 'No consta leído%' then 'espera a leer su Cegid'
                      else 'la mira una persona: ' || regexp_replace(split_part(r->>'motivo', ':', 1), '[^[:alnum:] «»./]', '', 'g') end que,
         case when (r->>'seguro')::boolean then concat_ws(' ', r->>'gasto', r->>'ret', r->>'proveedor') end ctas
    from dicho
)
select clave, valor from (
  -- quieta: corte fijo por el día en que se enlazaron, y ninguna otra cosa las apunta
  select 1 o, 'Del despacho, por revisar en sociedades' clave, (select count(*) from por)::text valor
  union all
  -- quieta: corte fijo por el día en que se enlazaron
  select 2, 'De ellas: ' || que, count(*)::text from dos group by que
  union all
  -- quieta: corte fijo por el día en que se enlazaron
  select 3, 'Cuentas · ' || cod || ' · ' || ctas, string_agg(n, ' ' order by n) from dos where ctas is not null group by cod, ctas
  union all
  -- quieta: corte fijo por el día en que se enlazaron
  select 4, 'Se quedan · ' || cod || ' · ' || que, string_agg(n, ' ' order by n) from dos where ctas is null and que <> 'sin la regla' group by cod, que
) x order by o, clave;
