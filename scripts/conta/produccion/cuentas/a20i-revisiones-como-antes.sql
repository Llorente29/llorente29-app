-- scripts/conta/produccion/cuentas/a20i-revisiones-como-antes.sql
--
-- A20i (0900) · LO QUE CUENTA LA TANDA. SOLO LEE. Solo códigos y números (T11).
--   1. Revisiones vivas «bien» de noviembre por serie: cuántas · céntimos. Medido el 03/12 (21:50): 1: 203 · 2593181; 3: 10 · 48400.
--      Con la tanda: 1: 204 · 2599181; la 3, igual.
--   2. Vistos buenos vivos de noviembre (no cambian: 1: 203 · 24931.81).
--   3. Revisiones vivas del 1008 y del 1266. Medido: 1008: 0; 1266: 1 · 128400 (Julio, 21:13). Con la tanda: 1008: 1 · 6000; 1266, igual.
select clave, valor from (
  -- quieta: solo la escriben la tanda y «Revisar las facturas», que nadie pulsa durante el ensayo ni el real
  select 1 o, 'Revisiones vivas «bien» de noviembre · serie: cuántas · céntimos' clave,
    (select string_agg(serie || ': ' || n || ' · ' || c, '; ' order by serie)
       from (select serie, count(*) n, sum(round(total * 100))::bigint c from public.conta_factura_revision
              where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = date '2026-11-01' and sustituido_at is null and estado = 'bien' group by 1) x) valor
  union all
  -- quieta: solo los escriben «Todo correcto» y «Emitir», que nadie pulsa durante el ensayo ni el real
  select 2, 'Vistos buenos vivos de noviembre · serie: facturas · total',
    coalesce((select string_agg(serie || ': ' || facturas || ' · ' || total, '; ' order by serie) from public.conta_factura_visto_bueno
               where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = date '2026-11-01' and sustituido_at is null), 'ninguno')
  union all
  -- quieta: como la 1
  select 3, 'Revisiones vivas del 1008 y del 1266 · cliente: cuántas · céntimos',
    (select string_agg(x.c || ': ' || coalesce(n, 0) || ' · ' || coalesce(s, 0), '; ' order by x.c)
       from (values (1008), (1266)) x(c)
       left join lateral (select count(*) n, sum(round(total * 100))::bigint s from public.conta_factura_revision r
                           where r.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and r.mes = date '2026-11-01' and r.serie = '1' and r.cliente = x.c and r.sustituido_at is null) y on true)
) q order by o;
