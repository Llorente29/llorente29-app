-- supabase/migrations/20261231T0730_vvtwk1_ven4_modulos_apagar.sql
--
-- VEN4 · SE VUELVE A APAGAR LA SALIDA A ERP10 de las dos empresas de módulos (Julio, 31/12: «solo esas 9 ventas»). La encendió la 20261231T0100 solo para sus 7 ventas en papel.
-- PARA, sin tocar nada, si alguna de las 7 no está dentro de ERP10. Las deja como estaban: apagadas y «de prueba», que es lo que hace que sus libros se sigan trayendo.
-- Si la revisión de las 07:10 las sacó de prueba al verlas encendidas, vuelven a prueba.
--
-- autorizo: 20261231T0730_vvtwk1_ven4_modulos_apagar.sql (Julio, 31/12 00:02 UTC).
-- destruye: update en conta_erp10_salida_empresa y en conta_alta_bloque_item, dos filas de cada una como mucho. Por eso pide autorizo.
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261231T0730_vvtwk1_ven4_modulos_apagar.down.sql
do $$
declare
  v_dos constant uuid[] := array['87d01dbe-d394-4c23-8361-6db0db3829f1', '0b652c95-8884-43aa-90ce-362d1287bad8']::uuid[];
  v_items constant uuid[] := array['28450cdc-877a-4d18-b2b8-932f1e968013', '54ce60c4-4a07-4621-81b0-216339082a13']::uuid[];
  v_n int; v_t numeric;
begin
  if not exists (select 1 from public.company where id = any (v_dos)) then raise notice 'VEN4: aquí no están esas empresas: nada que hacer.'; return; end if;
  select count(*), sum((v.venta ->> 'total')::numeric) into v_n, v_t from public.conta_venta_papel v where v.company_id = any (v_dos) and v.estado = 'entrada' and v.numero_erp10 is not null;
  if v_n <> 7 or v_t <> 2999.42 or exists (select 1 from public.conta_venta_papel v where v.company_id = any (v_dos) and v.estado <> 'entrada') then
    raise exception 'VEN4: no están las 7 dentro (% por %). No se apaga.', v_n, v_t;
  end if;
  update public.conta_erp10_salida_empresa set encendida = false, cambiado_en = now(), cambiado_por_nombre = 'Sumied (Julio, 31/12: ya están sus ventas en papel)' where company_id = any (v_dos) and encendida;
  get diagnostics v_n = row_count;
  if v_n <> 2 then raise exception 'VEN4: no estaban las dos encendidas. No se toca nada.'; end if;
  update public.conta_alta_bloque_item set estado = 'en_prueba', en_salida_en = null, causa_texto = null, actualizado_en = now()
   where id = any (v_items) and estado = 'en_salida' and causa_texto = 'Encendida a mano en Ajustes › Salida a ERP10.';
  update public.conta_erp10_salida_empresa z set en_prueba_item = i.id from public.conta_alta_bloque_item i
   where z.company_id = i.company_id and z.en_prueba_item is null and i.estado = 'en_prueba' and i.id = any (v_items);
  if (select count(*) from public._conta_traida_libros_vivas() t where t.company_id = any (v_dos)) <> 2 then raise exception 'VEN4: apagadas, dejarían de traer sus libros. No se toca nada.'; end if;
  raise notice 'VEN4: las dos apagadas, y sus libros se siguen trayendo.';
end $$;
