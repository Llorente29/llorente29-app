-- supabase/migrations/20261215T0200_qbo_enlaza_clientes_con_cuenta.sql
--
-- QBO · Cuatro clientes de «Asesoría QBO» que ya tienen su propia cuenta en Sumied, enlazados a ella. Lo dice Julio,
-- 08/12: el despacho lleva a los clientes que tienen cuenta propia (las tres sociedades de la cuenta «Piri Piri» y la
-- de la cuenta «Foodint»). DATOS: pone conta_gestoria_cliente.cuenta_propia_account_id en esas cuatro filas y en
-- nada más. Necesita «autorizo».
--
-- Ids medidos en producción, en solo lectura, el 08/12 a las 08:17 UTC (los NIF y los nombres no van al repositorio,
-- regla T11: se casa por id y se comprueba el NIF dentro de la base):
--   despacho  f4e8032d-510a-4e57-914c-4b67732d8655 («Asesoría QBO»)
--   cliente   07cc7a86-a84e-4f7e-b7fc-144388ee3bda → cuenta a175c0b8-2eaf-4285-9688-53042910a86e («Piri Piri»)
--   cliente   9b4521be-0bfa-4145-8d45-0b6d9310aac2 → cuenta a175c0b8-2eaf-4285-9688-53042910a86e («Piri Piri»)
--   cliente   4ed0dea6-46bc-44f7-b0cc-a9bc384b8b9e → cuenta a175c0b8-2eaf-4285-9688-53042910a86e («Piri Piri»)
--   cliente   e4b4dbcf-576d-449e-bee1-a2dac2835435 → cuenta 51ad1792-6629-4ef7-833a-b57b09a86710 («Foodint»)
--
-- Para, sin cambiar nada, si: falta una de las cuatro filas del despacho (o hay más de una); una ya está enlazada a
-- OTRA cuenta; la cuenta propia es la del despacho o una demo; o la cuenta propia no tiene una empresa activa con el
-- mismo NIF que el cliente. Si ya está enlazada a la misma cuenta, la deja (se puede repetir).
-- En staging no hace nada (el despacho no está).
--
-- Vuelta atrás: supabase/vuelta-atras/20261215T0200_qbo_enlaza_clientes_con_cuenta.down.sql

do $$
declare
  v_qbo constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_cli constant uuid[] := array['07cc7a86-a84e-4f7e-b7fc-144388ee3bda', '9b4521be-0bfa-4145-8d45-0b6d9310aac2',
                                 '4ed0dea6-46bc-44f7-b0cc-a9bc384b8b9e', 'e4b4dbcf-576d-449e-bee1-a2dac2835435']::uuid[];
  v_pro constant uuid[] := array['a175c0b8-2eaf-4285-9688-53042910a86e', 'a175c0b8-2eaf-4285-9688-53042910a86e',
                                 'a175c0b8-2eaf-4285-9688-53042910a86e', '51ad1792-6629-4ef7-833a-b57b09a86710']::uuid[];
  i int; v_hay int; v_ya uuid; v_n int;
begin
  if not exists (select 1 from public.accounts where id = v_qbo) then
    raise notice 'QBO enlaza · el despacho no está en esta base: no se hace nada.'; return;
  end if;

  for i in 1 .. array_length(v_cli, 1) loop
    select count(*), max(cuenta_propia_account_id::text)::uuid into v_hay, v_ya
      from public.conta_gestoria_cliente where account_id = v_qbo and party_id = v_cli[i];
    if v_hay <> 1 then
      raise exception 'QBO enlaza · el cliente % tiene % filas en el despacho (tiene que ser 1): no se cambia nada.', v_cli[i], v_hay;
    end if;
    if v_ya is not null and v_ya <> v_pro[i] then
      raise exception 'QBO enlaza · el cliente % ya está enlazado a otra cuenta (%): no se cambia nada.', v_cli[i], v_ya;
    end if;
    if v_pro[i] = v_qbo or not exists (select 1 from public.accounts a where a.id = v_pro[i] and a.is_demo is not true) then
      raise exception 'QBO enlaza · la cuenta % no vale (no está, es una demo o es el propio despacho): no se cambia nada.', v_pro[i];
    end if;
    if not exists (select 1 from public.company c join public.party p on p.id = v_cli[i]
                    where c.account_id = v_pro[i] and c.is_active
                      and nullif(upper(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g')), '')
                        = upper(regexp_replace(c.tax_id, '[^A-Za-z0-9]', '', 'g'))) then
      raise exception 'QBO enlaza · la cuenta % no tiene una empresa activa con el NIF del cliente %: no se cambia nada.', v_pro[i], v_cli[i];
    end if;
  end loop;

  update public.conta_gestoria_cliente g set cuenta_propia_account_id = x.pro
    from unnest(v_cli, v_pro) x(cli, pro)
   where g.account_id = v_qbo and g.party_id = x.cli and g.cuenta_propia_account_id is null;
  get diagnostics v_n = row_count;
  raise notice 'QBO enlaza · % clientes enlazados a su cuenta en Sumied (los demás ya lo estaban).', v_n;
end $$;
