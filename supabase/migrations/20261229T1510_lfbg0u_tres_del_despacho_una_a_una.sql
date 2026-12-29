-- supabase/migrations/20261229T1510_lfbg0u_tres_del_despacho_una_a_una.sql
--
-- TRES FACTURAS DEL DESPACHO QUE NO ENTRABAN SOLAS EN LOS LIBROS DE SU CLIENTE (145,20 €), miradas una a una el 29/12: no están en Sumied ni en Cegid.
-- Aquí no se apunta ninguna: se quita lo que las frenaba, y las apuntan los procesos de siempre, con sus comprobaciones de siempre.
--   1. 2026/1/2565 (72,60 €, código 1057). Se emitió a la ficha vieja del cliente (el mismo, con el NIE de antes; Julio, 23/12: «Sí, son los mismos»), que no
--      lleva empresa. conta_emitidas_a_clientes_pendientes mira ahora también conta_union_codigo_mano: la ficha que Julio dijo que es de ese código. El código NO
--      cambia de ficha: de la nueva cuelgan sus recibos.
--   2. 2026/3/128 (36,30 €, código 1418). La frenaba el asiento de una remesa DEVUELTA (banco contra proveedor), por llevar su importe. Un asiento que solo toca
--      proveedores y banco es un pago o una devolución, nunca la factura: _conta_del_despacho_segura ya no lo toma por ella.
--   3. 2026/3/150 (36,30 €, código 1197). Es la de noviembre y se parece a la de octubre, que entró de Cegid con el número mal escrito (2026/1/140, y es la
--      2026/3/140). Queda dicho que no es repetida.
-- Nada anterior al 01/10/2026. Nada se envía a nadie. Nada en el camino del pedido.
--
-- cambia: conta_emitidas_a_clientes_pendientes, _conta_del_despacho_segura y una fila de supplier_invoice · prueba: supabase/staging/sql/20261229_lfbg0u_tres_del_despacho_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261229T1510_lfbg0u_tres_del_despacho_una_a_una.down.sql (lo ya apuntado se queda).

select public._respaldar_funcion('public.conta_emitidas_a_clientes_pendientes(integer)', '20261229T1510_lfbg0u_tres_del_despacho_una_a_una');
select public._respaldar_funcion('public._conta_del_despacho_segura(uuid)', '20261229T1510_lfbg0u_tres_del_despacho_una_a_una');

do $$
declare d text; n text;
begin
  -- 1 · La empresa del cliente: la de su ficha; si no, la del código que Julio dijo que es suyo; si no, la de su N.I.F.
  d := pg_get_functiondef('public.conta_emitidas_a_clientes_pendientes(integer)'::regprocedure);
  n := replace(d, 'd.party_id = e.party_id and d.company_id is not null limit 1),',
    'd.party_id = e.party_id and d.company_id is not null limit 1),
        -- La ficha vieja de un cliente (otro N.I.F.) que Julio dijo que es el de ese código: su empresa.
        (select case when count(distinct d.company_id) = 1 then (array_agg(d.company_id))[1] end from public.conta_union_codigo_mano u join public.conta_despacho_empresa d on d.id = u.fila_id and d.account_id = u.account_id
          where u.account_id = e.account_id and u.party_ahora = e.party_id and u.deshecho_en is null and d.company_id is not null),');
  if (length(d) - length(replace(d, 'd.party_id = e.party_id and d.company_id is not null limit 1),', ''))) <> length('d.party_id = e.party_id and d.company_id is not null limit 1),') then
    raise exception 'conta_emitidas_a_clientes_pendientes no es la que se midió.' using errcode = 'P0001'; end if;
  execute n;

  -- 2 · La factura toca un gasto o su IVA: un asiento solo de proveedores y banco no es ella.
  d := pg_get_functiondef('public._conta_del_despacho_segura(uuid)'::regprocedure);
  n := replace(d, 'and (x.numero or x.importe and not (k.dias > 20 and e.concept ~ ''[0-9]{4}/[0-9]+/[0-9]+''))',
    'and (x.numero or x.importe and not (k.dias > 20 and e.concept ~ ''[0-9]{4}/[0-9]+/[0-9]+''))
       -- Solo proveedores y banco: es un pago o su devolución, no la factura.
       and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e.id and a.code !~ ''^(4[01]|57)'')');
  if n = d then raise exception '_conta_del_despacho_segura no es la que se midió.' using errcode = 'P0001'; end if;
  execute n;
end $$;

do $$
declare
  a constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_fila public.conta_despacho_empresa; v public.supplier_invoice; n int;
begin
  -- En una base sin estas facturas (staging) no hay nada que hacer.
  if not exists (select 1 from public.customer_invoice where id = 'f30d6844-dbcb-43b6-81af-48659474586c') then return; end if;

  -- 1 · La ficha vieja del 1057.
  select * into v_fila from public.conta_despacho_empresa where id = '0ec21108-3345-43d9-91d6-6e5f29a6c554' and account_id = a;
  if v_fila.codigo is distinct from '1057' or v_fila.company_id is distinct from '2feb4fba-6660-4dd8-b334-f0ad59969da7' then raise exception 'El código 1057 no está como se midió.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.conta_despacho_empresa where party_id = '8f7726d2-5675-4e23-8f1c-7bc50faeb6ea' and company_id is not null) then raise exception 'La ficha vieja del 1057 ya lleva empresa.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.customer_invoice i where i.id = 'f30d6844-dbcb-43b6-81af-48659474586c' and i.party_id = '8f7726d2-5675-4e23-8f1c-7bc50faeb6ea' and i.total = 72.60 and i.status = 'emitida') then raise exception 'La 2565 no está como se midió.' using errcode = 'P0001'; end if;
  insert into public.conta_union_codigo_mano (account_id, codigo, fila_id, party_antes, party_ahora)
  select a, '1057', v_fila.id, v_fila.party_id, '8f7726d2-5675-4e23-8f1c-7bc50faeb6ea'
   where not exists (select 1 from public.conta_union_codigo_mano u where u.account_id = a and u.party_ahora = '8f7726d2-5675-4e23-8f1c-7bc50faeb6ea' and u.deshecho_en is null);
  -- De esa ficha, desde el 01/10, solo esa factura.
  select count(*) into n from public.customer_invoice i where i.party_id = '8f7726d2-5675-4e23-8f1c-7bc50faeb6ea' and i.status = 'emitida' and i.issue_date >= '2026-10-01';
  if n <> 1 then raise exception 'La ficha vieja del 1057 tiene % facturas desde octubre, no una.', n using errcode = 'P0001'; end if;

  -- 3 · La 2026/3/150 no es la de octubre.
  select * into v from public.supplier_invoice where id = '87f9d101-64a8-4d5c-bc31-b261382e647b' for update;
  if v.invoice_number is distinct from '2026/3/150' or v.grand_total <> 36.30 then raise exception 'La 2026/3/150 no está como se midió.' using errcode = 'P0001'; end if;
  -- «No es repetida» vale para todas: solo si no hay otra de ese importe que las dos que se miraron (la de septiembre y la de octubre).
  if exists (select 1 from public.supplier_invoice o where o.company_id = v.company_id and o.id <> v.id and round(o.grand_total, 2) = 36.30 and o.invoice_date >= '2026-10-01'
               and o.status not in ('anulada', 'descartada') and o.discarded_at is null and o.invoice_number not in ('2026/3/130', '2026/1/140')) then
    raise exception 'El 1197 tiene otra factura de 36,30 € que no se miró: puede ser la 2026/3/150.' using errcode = 'P0001'; end if;
  if v.status = 'en_revision' and v.not_duplicate_confirmed_at is null then
    update public.supplier_invoice set not_duplicate_confirmed_at = now(), not_duplicate_confirmed_by_name = 'Sumied (mirada el 29/12: la parecida es la 2026/3/140, de octubre)' where id = v.id;
  end if;
end $$;
