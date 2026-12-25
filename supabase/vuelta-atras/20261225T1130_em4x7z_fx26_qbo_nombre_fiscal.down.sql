-- supabase/vuelta-atras/20261225T1130_em4x7z_fx26_qbo_nombre_fiscal.down.sql
--
-- Vuelta atrás de la 1130 (FX26): el nombre fiscal vuelve a ser el que guarda el historial de la ficha, y se quita su línea del historial. Si alguien lo
-- ha cambiado después, o si la ficha ya tiene una factura desde entonces, para y no deshace nada.
-- sin prueba con datos: staging no tiene a QBO y la vuelta atrás sale sin hacer nada; se ensayó en local con filas inventadas.
set local lock_timeout = '20s';
do $$
declare v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; h record;
begin
  select * into h from public.conta_cliente_dato_cambio where company_id = v_qbo and campo = 'nombre' and hecho_por_nombre = 'Julio (25/12, FX26)';
  if not found then return; end if;
  perform 1 from public.customer_fiscal where party_id = h.party_id for update;
  if not exists (select 1 from public.customer_fiscal where party_id = h.party_id and legal_name = h.valor_nuevo) then
    raise exception 'fx26 · vuelta atrás: alguien ha cambiado después el nombre; no se deshace nada.';
  end if;
  if exists (select 1 from public.customer_invoice where company_id = v_qbo and party_id = h.party_id and created_at >= h.hecho_at)
     or exists (select 1 from public.conta_cegid_incidencia i join public.conta_cobro_cliente k on k.company_id = v_qbo and k.party_id = h.party_id and k.codigo_cliente = i.cliente
                 where i.company_id = v_qbo and i.estado in ('mandando', 'mandada', 'facturada') and coalesce(i.mandada_at, 'infinity'::timestamptz) >= h.hecho_at) then
    raise exception 'fx26 · vuelta atrás: la ficha ya está en una factura; no se deshace nada.';
  end if;
  update public.customer_fiscal set legal_name = h.valor_antes, updated_at = now() where party_id = h.party_id;
  delete from public.conta_cliente_dato_cambio where id = h.id;
end $$;
