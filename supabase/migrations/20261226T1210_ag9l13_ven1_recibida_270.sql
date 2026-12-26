-- supabase/migrations/20261226T1210_ag9l13_ven1_recibida_270.sql
--
-- VEN1 · LA RECIBIDA N.º 270 DE 2026 DEL 1437, COMO ESTÁ EN ERP10. Va detrás de la 1200, que arregla la traída; esto corrige la que ya había entrado.
-- La factura es del 15/10/2026 (4T, sin presentar): base 84,85, cuota −2,72 (14,00 + 1,21 − 17,93) y total 82,13. Sus tramos están bien; la cuota
-- de la factura y la de su línea del libro se guardaron en +2,72. Se les pone su signo. La base, el total, el grupo y el número no cambian.
-- El efecto, solo en el 303 del 4T de ese cliente: la 29 baja 5,44 € y queda como en ERP10. El 130 no cambia (cuenta la base).
--
-- PARA si la factura no es la medida (importes, tramos, fecha u origen), si su trimestre consta presentado, o si hay otra del 4T con lo mismo. La otra
-- que hay en Sumied (una de 2019, de un trimestre presentado) no se toca: Julio, 23/12 6:17, «lo presentado en impuestos no se toca».
--
-- autorizo: 20261226T1210_ag9l13_ven1_recibida_270.sql (Julio, 26/12 7:58: «no se pueden quedar pendientes»; 19/12 17:58: los hilos aplican solos).
-- destruye: update de una factura (tax_total) y de su línea del libro (iva). Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1210_ag9l13_ven1_recibida_270.down.sql

do $$
declare
  k_id constant uuid := '4f389611-c851-4a9c-8138-9fc640ad135d'; k_emp constant uuid := '5a7b6df8-799f-4e6f-a87d-be643129548a';
  si public.supplier_invoice; v_tramos text; v_n int;
begin
  if not exists (select 1 from public.company where id = k_emp) then raise notice 'VEN1: aquí no está la empresa: nada que corregir.'; return; end if;
  select * into si from public.supplier_invoice where id = k_id and company_id = k_emp for update;
  if si.id is null then raise exception 'VEN1: no está la recibida medida. No se toca nada.'; end if;
  if si.tax_total = -2.72 then raise notice 'VEN1: ya estaba corregida.'; return; end if;
  select string_agg(format('%s|%s|%s', t.vat_pct::numeric(5,2), t.base::numeric(14,2), t.vat_amount::numeric(14,2)), ';' order by t.vat_pct) into v_tramos
    from public.supplier_invoice_tax t where t.supplier_invoice_id = k_id;
  if si.source is distinct from 'traida' or si.doc_kind is distinct from 'invoice' or si.invoice_date is distinct from date '2026-10-15' or si.discarded_at is not null
     or si.tax_base_total is distinct from 84.85 or si.tax_total is distinct from 2.72 or si.grand_total is distinct from 82.13 then
    raise exception 'VEN1: la recibida n.º 270 no es la medida el 26/12 (tramos: %). No se toca nada.', v_tramos;
  end if;
  if (select round(sum(t.vat_amount), 2) from public.supplier_invoice_tax t where t.supplier_invoice_id = k_id) is distinct from -2.72 then
    raise exception 'VEN1: los tramos de la recibida n.º 270 no suman −2,72 (%). No se toca nada.', v_tramos;
  end if;
  if public.conta_iva_presentado(k_emp, si.invoice_date) is not null or public._conta_traida_libros_presentado(k_emp, si.invoice_date) is not null then
    raise exception 'VEN1: el trimestre de la recibida n.º 270 consta presentado. No se toca nada.';
  end if;
  select count(*) into v_n from public.supplier_invoice s
    join lateral (select round(sum(t.vat_amount), 2) c from public.supplier_invoice_tax t where t.supplier_invoice_id = s.id) x on true
   where s.source = 'traida' and s.id <> k_id and s.invoice_date >= date '2026-10-01' and x.c <> 0 and x.c = -s.tax_total;
  if v_n <> 0 then raise exception 'VEN1: hay % recibidas más del 4T con la cuota al revés: antes hay que mirarlas.', v_n; end if;

  update public.supplier_invoice set tax_total = -2.72 where id = k_id;
  update public.conta_estimacion_linea l set iva = -2.72 from public.conta_estimacion_grupo g
   where g.id = l.grupo_id and g.documento = 'recibida' and g.documento_id = k_id and l.iva = 2.72;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'VEN1: la línea del libro de la n.º 270 no era la medida (% filas).', v_n; end if;
end $$;
