-- supabase/migrations/20261211T1850_e8d_suplidos_borrador.sql
--
-- E8d · conta_venta_suplidos_poner: los suplidos de un BORRADOR (la factura nueva de la ficha del E8: añadir, cambiar,
-- quitar), que conta_venta_guardar no escribe. Solo en borrador; la emitida los cambia con «Modificar». Solo AÑADE una
-- función. Nada en el camino del pedido. Prueba: supabase/staging/sql/20261211_e8c_copiar_prueba.sql.
-- Vuelta atrás: supabase/vuelta-atras/20261211T1850_e8d_suplidos_borrador.down.sql

create or replace function public.conta_venta_suplidos_poner(p_id uuid, p_suplidos jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_f public.customer_invoice; v_l jsonb; v_pos int := 0;
begin
  select * into v_f from public.customer_invoice where id = p_id for update;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then raise exception 'Esa factura no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_f.account_id) then
    raise exception 'Solo un administrador o un encargado de la cuenta hace facturas.' using errcode = '42501';
  end if;
  if v_f.status <> 'borrador' then raise exception 'La factura % ya está emitida: sus suplidos se cambian con «Modificar».', v_f.number_text using errcode = '23514'; end if;
  if v_f.doc_type = 'rectificativa' and jsonb_array_length(coalesce(p_suplidos, '[]')) > 0 then
    raise exception 'Una rectificativa aún no lleva suplidos.' using errcode = '23514';
  end if;
  if jsonb_typeof(coalesce(p_suplidos, '[]')) <> 'array' then raise exception 'Los suplidos van en una lista: concepto, importe y cuenta.' using errcode = '22023'; end if;
  delete from public.customer_invoice_suplido where invoice_id = p_id;
  for v_l in select * from jsonb_array_elements(coalesce(p_suplidos, '[]')) loop
    v_pos := v_pos + 1;
    if coalesce(btrim(v_l->>'concepto'), '') = '' or coalesce(nullif(v_l->>'importe', '')::numeric, 0) <= 0 then
      raise exception 'El suplido %: lleva su concepto y su importe, en positivo.', v_pos using errcode = '22023';
    end if;
    if not exists (select 1 from public.company_account a where a.id = nullif(v_l->>'cuenta_id', '')::uuid and a.company_id = v_f.company_id) then
      raise exception 'El suplido %: su cuenta no es de esta empresa.', v_pos using errcode = '22023';
    end if;
    insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
    values (v_f.account_id, v_f.company_id, p_id, v_pos, btrim(v_l->>'concepto'), round((v_l->>'importe')::numeric, 2), (v_l->>'cuenta_id')::uuid);
  end loop;
  return jsonb_build_object('suplidos', v_pos);
end $function$;
revoke all on function public.conta_venta_suplidos_poner(uuid, jsonb) from public, anon;
grant execute on function public.conta_venta_suplidos_poner(uuid, jsonb) to authenticated;
