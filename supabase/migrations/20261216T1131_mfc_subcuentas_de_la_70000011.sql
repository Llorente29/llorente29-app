-- supabase/migrations/20261216T1131_mfc_subcuentas_de_la_70000011.sql
--
-- MFC · Los datos: en la empresa medida, la 70000012 (ventas) y la 70800012 (devoluciones) de un nombre comercial pasan
-- a ser subcuentas de la marca de la 70000011 (decisión de Julio, 07–08/12). Solo INSERTA dos filas en la tabla nueva
-- de la 1130 (conta_marca_subcuenta); no toca ningún apunte, ni conta_ventas_marca, ni ninguna tabla de Folvy.
--
-- Casa por ids y códigos medidos en producción (solo lectura, 08/12), nunca por nombre (regla 9 y T11). El nombre
-- comercial sale del nombre de la propia 70000012 (sin «VENTAS»), no se escribe aquí:
--   empresa   658728c0-fcd7-46ef-a860-d4e5e6eb21d9 · cuenta 51ad1792-6629-4ef7-833a-b57b09a86710
--   marca     99dff23e-98a8-46ab-af54-0cc19d036b72 (su principal: 70000011 / 70800011 en conta_ventas_marca)
--   70000012  c3647eab-d414-4aaa-98eb-8fa9962a3b27 (octubre: 5.594,59 en 5 apuntes manuales, sin marca)
--   70800012  22dcfe9e-eb5b-4af3-bf96-4795c64869e6 (octubre: −79,87 en 3 apuntes manuales, sin marca)
-- Si cualquiera de esas piezas no es la medida (otra empresa, otro código, otra principal), no hace nada y lo dice. En
-- staging no existe: no hace nada.
--
-- Efecto (lectura, no datos): en octubre de 2026, la marca pasa de 12.231,10 a 17.745,82 en la analítica por marca del
-- informe, y «Sin marca» baja lo mismo, 5.514,72 (scripts/conta/produccion/cuentas/mfc-marca-varias-subcuentas.sql).
-- Vuelta atrás: supabase/vuelta-atras/20261216T1131_mfc_subcuentas_de_la_70000011.down.sql

do $$
declare
  v_empresa constant uuid := '658728c0-fcd7-46ef-a860-d4e5e6eb21d9';
  v_cuenta  constant uuid := '51ad1792-6629-4ef7-833a-b57b09a86710';
  v_marca   constant uuid := '99dff23e-98a8-46ab-af54-0cc19d036b72';
  v_700     constant uuid := 'c3647eab-d414-4aaa-98eb-8fa9962a3b27';
  v_708     constant uuid := '22dcfe9e-eb5b-4af3-bf96-4795c64869e6';
  v_n int;
  v_nombre text;
begin
  if not exists (select 1 from public.company where id = v_empresa and account_id = v_cuenta) then
    raise notice 'MFC 1131: la empresa no está (staging): no se hace nada.';
    return;
  end if;
  if not exists (select 1 from public.brand where id = v_marca and account_id = v_cuenta)
     or (select code from public.company_account where id = v_700 and company_id = v_empresa) is distinct from '70000012'
     or (select code from public.company_account where id = v_708 and company_id = v_empresa) is distinct from '70800012'
     or not exists (select 1 from public.conta_ventas_marca m join public.company_account a on a.id = m.company_account_id
                     where m.company_id = v_empresa and m.brand_id = v_marca and m.papel = 'ventas' and a.code = '70000011') then
    raise exception 'MFC 1131: lo medido el 08/12 no está como se midió (marca, 70000012, 70800012 o la principal 70000011). No se hace nada.';
  end if;
  select initcap(btrim(regexp_replace(name, '^\s*ventas\s+', '', 'i'))) into v_nombre from public.company_account where id = v_700;
  insert into public.conta_marca_subcuenta (account_id, company_id, brand_id, papel, company_account_id, nombre_comercial, created_by_name)
  values (v_cuenta, v_empresa, v_marca, 'ventas',       v_700, v_nombre, 'Tanda MFC (decisión de Julio, 08/12)'),
         (v_cuenta, v_empresa, v_marca, 'devoluciones', v_708, v_nombre, 'Tanda MFC (decisión de Julio, 08/12)')
  on conflict (company_id, company_account_id) do nothing;
  get diagnostics v_n = row_count;
  raise notice 'MFC 1131: % subcuentas nuevas de la marca de la 70000011 (nombre comercial «%»).', v_n, v_nombre;
end $$;
