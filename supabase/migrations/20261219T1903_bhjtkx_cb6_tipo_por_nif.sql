-- supabase/migrations/20261219T1903_bhjtkx_cb6_tipo_por_nif.sql
--
-- CB6 · tanda de datos 4 de 4 del cobro de Anny (Julio, «OK» 19/12/2026 18:07; plan CB1–CB5, «tipo por NIF»).
-- Las fichas de Anny con cuotas en enero de 2027 y NIF de sociedad (letra A B C D E F G H J N P Q R S U V W) no tienen dicho el «tipo de cliente»
-- (la comprobación 10 de CB1 avisa en las 54). Solo estas NUEVE, que son sociedades por su NIF —8 más la de BubbleDetail SL, que llega con la
-- tanda 1—, se marcan «sociedad» (conta_cobro_tipo_cliente sin tipo: el que dice el NIF; ya fusionada). Las otras 45 tienen NIF/NIE de persona y un
-- NIF no dice si es autónomo o particular: se quedan sin tipo, a elegir a mano en su ficha. Medido 19/12: ninguna de las 9 cambia de retención
-- (CB1 ya las trataba como sociedad por su NIF; la comprobación 6 sigue en verde).
-- Nada va a clientes. No crea ni cambia ningún objeto.
--
-- LA GUARDA: tienen que ser exactamente estas nueve, con NIF de sociedad y sin tipo dicho, o no se cambia nada.
--
-- cambia: public.customer_fiscal · prueba: supabase/staging/sql/20261219_cb6_datos_cobro_prueba.sql
do $$
declare
  v_emp constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';  -- Anny
  v_p uuid; v_n int := 0;
begin
  if not exists (select 1 from public.company where id = v_emp) then raise notice 'CB6: esta base no tiene a Anny; no se cambia nada.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  foreach v_p in array array[
    '063eaa18-299a-4c29-838b-87adb3ea1e89', '1e6a3ead-2c36-4b91-ba89-e818162746fc', '4f38c8eb-113c-4093-aacf-ca24e4a45870', '513d75dd-6155-4c92-b480-170f45e6153b',
    '57a6d000-01c5-48bf-814b-1793d15dbb66', '59b3766b-c3fb-4c35-b434-ae9dd6903603', '6ec6a03e-593c-45e6-9feb-0d1ab34b6a22', '954e9328-b6d7-4a28-ba10-4e06d6b20e82',
    '61a5152c-224c-41e5-931e-b6583a734dcf']::uuid[] loop
    perform public.conta_cobro_tipo_cliente(v_emp, v_p, null);   -- se niega si ya tiene tipo o si el NIF no es de sociedad
    v_n := v_n + 1;
  end loop;
  if v_n <> 9 then raise exception 'CB6/4: tenían que ser 9 y son %.', v_n; end if;
  if (select count(*) from public.customer_fiscal cf where cf.entity_kind = 'company' and cf.party_id = any (array[
        '063eaa18-299a-4c29-838b-87adb3ea1e89', '1e6a3ead-2c36-4b91-ba89-e818162746fc', '4f38c8eb-113c-4093-aacf-ca24e4a45870', '513d75dd-6155-4c92-b480-170f45e6153b',
        '57a6d000-01c5-48bf-814b-1793d15dbb66', '59b3766b-c3fb-4c35-b434-ae9dd6903603', '6ec6a03e-593c-45e6-9feb-0d1ab34b6a22', '954e9328-b6d7-4a28-ba10-4e06d6b20e82',
        '61a5152c-224c-41e5-931e-b6583a734dcf']::uuid[])) <> 9 then
    raise exception 'CB6/4: no han quedado las 9 como sociedad.';
  end if;
end $$;
