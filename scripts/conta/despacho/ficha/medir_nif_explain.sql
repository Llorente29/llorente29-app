-- scripts/conta/despacho/ficha/medir_nif_explain.sql
--
-- Revisión 2 (20/12) · EXPLAIN ANALYZE de casar un NIF con DiezREC, antes y después de la 0745 (índice de expresión
-- (account_id, conta_nif_normal(nif))). SOLO EN LOCAL (base-local.sh): usa la cuenta A de las semillas y una población
-- INVENTADA de 200 000 facturas y 20 000 fichas (la siembra, arriba, en una transacción que se revierte al final).
--   psql -d staging_local -f scripts/conta/despacho/ficha/medir_nif_explain.sql
-- Las cifras de una pasada, en el LEEME.
begin;
set local session_replication_role = replica;
insert into conta_cegid_cliente (company_id, account_id, codigo, nif)
select '00000000-0000-4000-8000-0000000000c1', 'c01a0000-0000-4000-8000-00000000000a', 900000 + g,
       case when g % 3 = 0 then 'B-9' || lpad(g::text, 7, '0') when g % 3 = 1 then '9' || lpad(g::text, 7, '0') || 'Z' else 'b 9' || lpad(g::text, 7, '0') end
  from generate_series(1, 20000) g;
insert into conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, nif, cliente)
select '00000000-0000-4000-8000-0000000000c1', 'c01a0000-0000-4000-8000-00000000000a', 2020 + g % 7, 'MEDIR', g,
       case when g % 3 = 0 then 'B-9' || lpad((g % 20000 + 1)::text, 7, '0') else '9' || lpad((g % 20000 + 1)::text, 7, '0') || 'Z' end, g % 20000 + 1
  from generate_series(1, 200000) g;
set local session_replication_role = origin;
analyze conta_cegid_cliente; analyze conta_cegid_factura;
-- 1 · La app: las facturas y las fichas de DiezREC de un NIF (conta_cegid_*_por_nif, 2330): la llamada y su cuerpo.
explain (analyze, costs off, summary on) select * from public.conta_cegid_facturas_por_nif('c01a0000-0000-4000-8000-00000000000a', 'B-9.000.0123');
explain (analyze, costs off, summary on) select f.* from public.conta_cegid_factura f
 where f.account_id = 'c01a0000-0000-4000-8000-00000000000a' and length(public.conta_nif_normal('B-9.000.0123')) >= 8
   and public.conta_nif_normal(f.nif) = public.conta_nif_normal('B-9.000.0123');
explain (analyze, costs off, summary on) select * from public.conta_cegid_clientes_por_nif('c01a0000-0000-4000-8000-00000000000a', '90000124z');
-- 2 · medir_ficha.sql (medida 5): 500 NIF casados contra todas las facturas, con su misma expresión.
explain (analyze, costs off, summary on)
with a as (select 'B9' || lpad(g::text, 7, '0') nif from generate_series(1, 500) g)
select count(*) from a join public.conta_cegid_factura f
  on f.account_id = 'c01a0000-0000-4000-8000-00000000000a' and length(a.nif) >= 8
 and public.conta_nif_normal(f.nif) = a.nif;

rollback;
