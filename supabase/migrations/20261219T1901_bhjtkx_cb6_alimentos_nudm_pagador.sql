-- supabase/migrations/20261219T1901_bhjtkx_cb6_alimentos_nudm_pagador.sql
--
-- CB6 · tanda de datos 2 de 4 del cobro de Anny (Julio, «OK» 19/12/2026 18:07; plan CB1–CB5, «aceptar Alimentos NUDM»).
-- El cliente de GoCardless «Alimentos NUDM 24 SL» (CU00195TPXMSTX) está «propuesto» con tres fichas candidatas y sin atar: la comprobación 2 de CB1
-- frena la ficha de la sociedad (la que lleva la cuota de enero). Se ata a la ficha de la sociedad (B88120902), la única candidata con ese NIF;
-- las otras dos candidatas son la persona (otros NIF) y no llevan cuotas. Es lo mismo que hace «Aceptar el pagador» con una persona delante:
-- conta_gc_enlace_confirmar (conta_gestoria_enlazar + el enlace «atado» con su «antes» para poder deshacer), pero sin sesión de persona, y con
-- quien_name = «Sumied · CB6 (OK de Julio 19/12)». Y a esa ficha, sin correo, se le pone el de GoCardless (conta_cobro_usar_correo_gc, ya fusionada).
-- Nada va a clientes. No crea ni cambia ningún objeto.
--
-- LA GUARDA: el enlace tiene que estar «propuesto», sin ficha, con esas tres candidatas, y la ficha tiene que ser la de NIF B88120902, sin correo,
-- o no se cambia nada.
--
-- cambia: public.conta_gc_cliente · prueba: supabase/staging/sql/20261219_cb6_datos_cobro_prueba.sql
-- cambia: public.conta_gestoria_diferencia · prueba: supabase/staging/sql/20261219_cb6_datos_cobro_prueba.sql
-- cambia: public.conta_gc_enlace · prueba: supabase/staging/sql/20261219_cb6_datos_cobro_prueba.sql
do $$
declare
  v_emp    constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';  -- Anny
  v_cuenta constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_gc     constant text := 'CU00195TPXMSTX';
  v_ficha  constant uuid := '6ec6a03e-593c-45e6-9feb-0d1ab34b6a22';  -- la sociedad
  v_antes jsonb; v_gcc jsonb; v_cc jsonb; v_difs uuid[]; v_dec uuid; v_frase text; v_nombre text; v_r jsonb; v_ok int;
begin
  if not exists (select 1 from public.company where id = v_emp) then raise notice 'CB6: esta base no tiene a Anny; no se cambia nada.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  select to_jsonb(e) - 'antes' into v_antes from public.conta_gc_enlace e
   where e.company_id = v_emp and e.gc_cliente_id = v_gc and e.estado = 'propuesto' and e.party_id is null
     and e.candidatas @> array[v_ficha, 'c7b2a1d6-0873-463e-b9af-9dc19e3ec70e'::uuid, 'ed8fb3cb-a9d7-4ec9-9f88-10012cd3e0cb'::uuid] and cardinality(e.candidatas) = 3 for update;
  if v_antes is null then raise exception 'CB6/2: el enlace de % ya no está «propuesto» con esas tres candidatas. No se cambia nada.', v_gc; end if;
  select count(*) into v_ok from public.party p
   where p.id = v_ficha and p.account_id = v_cuenta and upper(btrim(p.tax_id)) = 'B88120902'
     and not exists (select 1 from public.customer_fiscal cf where cf.party_id = p.id and nullif(btrim(coalesce(cf.email, '')), '') is not null);
  if v_ok <> 1 then raise exception 'CB6/2: la ficha de Alimentos NUDM no es la esperada (NIF B88120902, sin correo). No se cambia nada.'; end if;

  select jsonb_build_object('party_id', g.party_id, 'casado_por', g.casado_por), coalesce(g.nombre, g.gc_id) into v_gcc, v_nombre
    from public.conta_gc_cliente g where g.company_id = v_emp and g.gc_id = v_gc;
  if v_nombre is null then raise exception 'CB6/2: el cliente % no está en lo leído de GoCardless.', v_gc; end if;
  select to_jsonb(c) into v_cc from public.conta_cobro_cliente c where c.company_id = v_emp and c.party_id = v_ficha;
  v_difs := array(select d.id from public.conta_gestoria_diferencia d where d.company_id = v_emp and d.vigente and d.tipo = 'gocardless_sin_ficha' and d.gc_cliente_id = v_gc);

  -- Lo que hace conta_gestoria_enlazar
  update public.conta_gc_cliente set party_id = v_ficha, casado_por = 'persona' where company_id = v_emp and gc_id = v_gc;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, gc_cliente_id, gc_casado_por, updated_by_name)
  values (v_emp, v_ficha, v_cuenta, 'gocardless', v_gc, 'persona', 'Sumied · CB6 (OK de Julio 19/12)')
  on conflict (company_id, party_id) do update set gc_cliente_id = excluded.gc_cliente_id, gc_casado_por = 'persona',
    forma_cobro = coalesce(public.conta_cobro_cliente.forma_cobro, 'gocardless'), updated_at = now(), updated_by_name = excluded.updated_by_name;
  v_frase := format('Enlazado: %s de GoCardless es %s. Desde ahora sus cobros salen en su ficha.', v_nombre, (select name from public.party where id = v_ficha));
  insert into public.conta_gestoria_decision (account_id, company_id, tipo, party_id, gc_cliente_id, frase, quien, quien_name)
  values (v_cuenta, v_emp, 'enlace', v_ficha, v_gc, v_frase, null, 'Sumied · CB6 (OK de Julio 19/12)')
  returning id into v_dec;
  update public.conta_gestoria_diferencia set vigente = false where company_id = v_emp and vigente and tipo = 'gocardless_sin_ficha' and gc_cliente_id = v_gc;

  -- Lo que hace conta_gc_enlace_confirmar
  insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado, candidatas, porque, quien, quien_name, decidido_at, updated_at, antes)
  values (v_emp, v_gc, v_cuenta, v_ficha, 'persona', 'atado', coalesce(array(select jsonb_array_elements_text(v_antes->'candidatas')::uuid), '{}'),
          'Sumied · CB6 dijo, con el OK de Julio del 19/12, que es «ALIMENTOS NUDM 24 SL».', null, 'Sumied · CB6 (OK de Julio 19/12)', now(), now(),
          jsonb_build_object('enlace', v_antes, 'gc_cliente', v_gcc, 'cobro_cliente', v_cc, 'cobro_cliente_era', v_cc is not null, 'decision', v_dec, 'diferencias', to_jsonb(v_difs)))
  on conflict (company_id, gc_cliente_id) do update set
    party_id = excluded.party_id, por = 'persona', estado = 'atado', candidatas = excluded.candidatas, porque = excluded.porque,
    quien = excluded.quien, quien_name = excluded.quien_name, decidido_at = excluded.decidido_at, updated_at = excluded.updated_at, antes = excluded.antes;

  -- Y su correo de factura, el de GoCardless (no pisa uno puesto: la función se niega si ya tiene)
  v_r := public.conta_cobro_usar_correo_gc(v_emp, v_ficha, '2027-01');

  if (select estado from public.conta_gc_enlace where company_id = v_emp and gc_cliente_id = v_gc) <> 'atado'
     or (select party_id from public.conta_gc_cliente where company_id = v_emp and gc_id = v_gc) is distinct from v_ficha then
    raise exception 'CB6/2: el pagador no ha quedado atado a la ficha de Alimentos NUDM.';
  end if;
  raise notice 'CB6/2: % %', v_frase, v_r->>'frase';
end $$;
