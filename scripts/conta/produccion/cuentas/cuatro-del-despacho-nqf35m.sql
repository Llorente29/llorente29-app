-- scripts/conta/produccion/cuentas/cuatro-del-despacho-nqf35m.sql
--
-- LO QUE CUENTA LA TANDA (1820), antes y después. SOLO LEE. Al aplicarse no apunta nada: lo hacen los procesos de siempre, después. Sin nombres ni N.I.F.
-- Las funciones se llaman por su nombre en texto: en staging puede no estar alguna.
with f(o, n, fn, id) as (values
  (1, 'La 2026/1/2519 · 834', 'public._conta_del_despacho_segura', 'e1d8af61-c58c-43ce-8e83-05f796e1247f'::uuid),
  (2, 'La 2026/2/37 · 1201', 'public._conta_estimacion_recibida_segura', '28420eb5-4071-4393-8410-e3b715ee7ba9'),
  (3, 'La 2026/1/2746 · 1044', 'public._conta_factura_segura', 'e6fc3f08-d677-4012-b91b-d118730c3fd9')
), dicho as materialized (
  select f.o, f.n, case when to_regprocedure(f.fn || '(uuid)') is not null then
      convert_from(decode((xpath('//r/text()', query_to_xml(format('select encode(convert_to(%s(%L::uuid)::text, ''UTF8''), ''hex'') as r', f.fn, f.id), false, true, '')))[1]::text, 'hex'), 'UTF8')::jsonb end r from f
)
select clave, valor from (
  -- quieta: tres facturas fijas, por su id
  select o, n clave, case when r is null then 'sin la regla' when coalesce((r->>'seguro')::boolean, (r->>'segura')::boolean, false) then concat_ws(' ', 'se apunta sola', r->>'gasto', r->>'grupo', r->>'sup_cta', r->>'suplidos', r->>'proveedor')
                          else 'no · ' || (r->>'motivo') end valor from dicho
  union all
  -- quieta: una factura fija, por su id; de 0 a 1 (en staging, 0)
  select 4, 'La 2026/1/2729 · 1429, a la espera de su PDF con el modelo', case when to_regprocedure('public.conta_facturas_sin_pdf(integer)') is null then '0'
      else (xpath('//r/text()', query_to_xml('select count(*) as r from public.conta_facturas_sin_pdf(20) q where q.id = ''bf7bb3fb-53e7-4b8a-8dfe-6ae19bcd50e8''', false, true, '')))[1]::text end
) x order by o;
