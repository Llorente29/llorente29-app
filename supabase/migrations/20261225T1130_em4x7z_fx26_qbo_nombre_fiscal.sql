-- supabase/migrations/20261225T1130_em4x7z_fx26_qbo_nombre_fiscal.sql
--
-- FX26 · QBO: el nombre fiscal de una sociedad, sin la persona que lleva detrás entre paréntesis (Julio, 25/12). Es el nombre que sale en su factura.
-- Lo que se quita es lo mismo que quita la lectura del CRM en una ficha nueva (conta_nombre_fiscal_partir). Queda en el historial de
-- la ficha, con lo que había antes. Ningún importe cambia. No toca GoCardless, Cegid ni facturas.
--
-- El repositorio es público: aquí no hay nombres. La ficha se busca por el md5 de su id, y del nombre se comprueba la forma: una S.L. y un solo paréntesis al final.
-- LA GUARDA: si la ficha o su nombre no están como se midieron el 25/12, para sin cambiar nada. Repetida, no hace nada.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1130_em4x7z_fx26_qbo_nombre_fiscal.down.sql (del historial de la ficha).
--
-- cambia: public.customer_fiscal · prueba: supabase/staging/sql/20261225_em4x7z_fx26_qbo_prueba.sql
do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Julio (25/12, FX26)';
  v_lote constant uuid := gen_random_uuid();
  v_cuenta uuid; v_ficha uuid; v_nombre text; v_nuevo text; v_n int;
begin
  select account_id into v_cuenta from public.company where id = v_qbo;
  if v_cuenta is null then raise notice 'fx26: esta base no tiene a QBO; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_cliente_dato_cambio where company_id = v_qbo and campo = 'nombre' and hecho_por_nombre = v_quien) then
    raise notice 'fx26: ya aplicada; no se repite.'; return;
  end if;

  select f.party_id, f.legal_name into v_ficha, v_nombre
    from public.customer_fiscal f join public.party p on p.id = f.party_id
   where p.account_id = v_cuenta and p.archived_at is null and md5(p.id::text) = '12a0529a8d8329b790f17e2454feb8f9' for update of f;
  v_nuevo := public.conta_nombre_fiscal_partir(v_nombre) ->> 'nombre';
  if v_ficha is null or v_nombre !~ '^[^()]+ SL \([^()]+\)$' or v_nuevo is distinct from regexp_replace(v_nombre, ' \([^()]+\)$', '') then
    raise exception 'fx26: la ficha no está como se midió; no se cambia nada.';
  end if;

  -- El historial y el nombre, lo mismo que escribe la ficha (_conta_cliente_dato_escribir pide un usuario, y una tanda no lo tiene).
  insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por_nombre)
    values (v_cuenta, v_qbo, v_ficha, 'nombre', v_nombre, v_nuevo, 'Julio', 'La factura sale solo a nombre de la sociedad (Julio, 25/12).', 'elegido', v_lote, v_quien);
  update public.customer_fiscal set legal_name = v_nuevo, updated_at = now() where party_id = v_ficha;
  get diagnostics v_n = row_count;
  if v_n <> 1 or not exists (select 1 from public.customer_fiscal where party_id = v_ficha and legal_name = v_nuevo) then
    raise exception 'fx26: el nombre no ha quedado como tenía que quedar; no se cambia nada.';
  end if;
  raise notice 'fx26: 1 nombre fiscal corregido.';
end $$;
