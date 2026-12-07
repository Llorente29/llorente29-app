-- supabase/migrations/20261213T0201_f01_frango_subcuentas_erp10.sql
--
-- F01 · FRANGO TAKEAWAY (B88472030): las subcuentas de Sumied que chocan con las de ERP10 pasan al número de ERP10
-- (empresa 1557). Julio, 07/12: «ok a tu propuesta, prepara y ejecuta en sumied»; y a las tres preguntas: un cliente por
-- plataforma (como ERP10 en 2025), el banco de los cobros es Sabadell 6556 (57200003) y el TPV, como hoy en Sumied.
-- Plan: claude/plan_frango_erp10_a_sumied_07-12.md. Cambia FILAS: con «autorizo».
--
--   · Proveedores y acreedores: al número que tienen en ERP10, buscados por nombre (y NIF en ERP10). Los tres que ERP10
--     no tiene (Glovo como acreedor, HVAC y VISALIA) van a los siguientes libres de la 410 de ERP10 (41000033–35), para
--     no pisar a FIELD MARKETING, IBERDROLA ni GRUPO SUPECO.
--   · Clientes: Glovo 43000002, Uber 43000003, Just Eat 43000004, Cheerfy 43000011, Too Good To Go 43000014 y la venta
--     de contado a la 43000001 (TPV), como en ERP10.
--   · Banco: la 57200001 «Banco» es Sabadell 6556, la 57200003 de ERP10 (en ERP10 la 57200001 es CaixaBank).
--
-- Para si la empresa no está como se midió el 07/12 (los 30 números de «de» con esos nombres y nada salido a ERP10).
-- Vuelta atrás: supabase/vuelta-atras/20261213T0201_f01_frango_subcuentas_erp10.down.sql (los números de antes, con la
-- misma función, y la cadena otra vez encadenada).

do $$
declare
  v_company uuid;
  v_cambios jsonb := '[
    {"de":"40000001","a":"40000167","nombre":"Proveedores · FRUTAS ELOY RUANO, S.L."},
    {"de":"40000002","a":"40000188","nombre":"Proveedores · HEINEKEN ESPAÑA, S.A."},
    {"de":"40000003","a":"40000163","nombre":"Proveedores · VÍCTOR LÁZARO, S.A."},
    {"de":"40000004","a":"40000143","nombre":"Proveedores · Too Good To Go España"},
    {"de":"40000005","a":"40000183","nombre":"Proveedores · DISCARLUX S.L."},
    {"de":"41000001","a":"40000187","nombre":"Proveedores · EXCLUSIVAS DIXDAL S.L."},
    {"de":"41000002","a":"40000174","nombre":"Proveedores · TECNIGRAS EXTRACCIONES, S.L."},
    {"de":"41000003","a":"41000010","nombre":"Acreedores · PORTIER EATS SPAIN, S.L."},
    {"de":"41000004","a":"40000066","nombre":"Proveedores · Restaurant Booking & Distribution Services S.L."},
    {"de":"41000005","a":"41000033","nombre":"Acreedores · Glovoapp Spain Platform S.L."},
    {"de":"41000006","a":"40000074","nombre":"Proveedores · MAPAL SOFTWARE S.L."},
    {"de":"41000007","a":"40000159","nombre":"Proveedores · La Fourchette España S.L."},
    {"de":"41000008","a":"40000100","nombre":"Proveedores · Soluciones de Renting y Movilidad, S.L.U."},
    {"de":"41000009","a":"40000092","nombre":"Proveedores · GSTOCK WEB APP, S.L."},
    {"de":"41000010","a":"40000071","nombre":"Proveedores · EDENRED ESPAÑA, S.A."},
    {"de":"41000011","a":"40000119","nombre":"Proveedores · GRUPO EMPRESARIAL MAGOASE S.L."},
    {"de":"41000012","a":"40000197","nombre":"Proveedores · SILVA GUERRERO, FRANCISCO ALBERTO"},
    {"de":"41000013","a":"40000120","nombre":"Proveedores · Vodafone Servicios, S.L.U."},
    {"de":"41000014","a":"41000034","nombre":"Acreedores · HVAC, S.L."},
    {"de":"41000015","a":"41000035","nombre":"Acreedores · VISALIA ENERGIA SL"},
    {"de":"41000016","a":"40000052","nombre":"Proveedores · AUTOMATION DEVELOPMENT GALICIA S.L."},
    {"de":"41000017","a":"41000013","nombre":"Acreedores · Securitas Direct España S.A.U."},
    {"de":"43000001","a":"43000002","nombre":"Glovoapp Spain Platform S.L."},
    {"de":"43000002","a":"43000003","nombre":"PORTIER EATS SPAIN, S.L."},
    {"de":"43000003","a":"43000004","nombre":"Just Eat"},
    {"de":"43000004","a":"43000011","nombre":"Cheerfy"},
    {"de":"43000005","a":"43000014","nombre":"TooGodToGo"},
    {"de":"43000006","a":"43000001","nombre":"TPV · Clientes de contado"},
    {"de":"57200001","a":"57200003","nombre":"SABADELL 6556"}
  ]';
  v_esperado jsonb := '{
    "40000001":"FRUTAS ELOY","40000002":"HEINEKEN","40000003":"VÍCTOR LÁZARO","40000004":"Too Good To Go","40000005":"DISCARLUX",
    "41000001":"DIXDAL","41000002":"TECNIGRAS","41000003":"PORTIER","41000004":"Restaurant Booking","41000005":"Glovoapp",
    "41000006":"MAPAL","41000007":"Fourchette","41000008":"Renting","41000009":"GSTOCK","41000010":"EDENRED",
    "41000011":"MAGOASE","41000012":"SILVA GUERRERO","41000013":"Vodafone","41000014":"HVAC","41000015":"VISALIA",
    "41000016":"AUTOMATION","41000017":"Securitas","43000001":"Glovoapp","43000002":"PORTIER","43000003":"Just Eat",
    "43000004":"Cheerfy","43000005":"TooGoodToGo","43000006":"contado","57200001":"Banco"}';
  k text; v text; v_nombre text; v_res jsonb;
begin
  select id into v_company from public.company where tax_id = 'B88472030' and id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  if v_company is null then
    raise notice 'F01: FRANGO no está en esta base (staging): no se cambia nada.';
    return;
  end if;
  for k, v in select * from jsonb_each_text(v_esperado) loop
    select name into v_nombre from public.company_account where company_id = v_company and code = k;
    if v_nombre is null or position(lower(replace(v, 'TooGoodToGo', 'TooGodToGo')) in lower(v_nombre)) = 0 then
      raise exception 'F01: la % de FRANGO no es la que se midió (se esperaba «%», hay «%»). No se cambia nada.', k, v, coalesce(v_nombre, 'nada');
    end if;
  end loop;
  v_res := public._conta_subcuentas_renumerar(v_company, v_cambios,
    'Como en ERP10 (empresa 1557): mandan sus subcuentas (Julio, 07/12).', 'Julio Colon (tanda F01)');
  raise notice 'F01: %', v_res;
end $$;
