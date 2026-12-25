-- supabase/migrations/20261224T2030_x0jylo_fx23_qbo_dos_clientes_a_su_ficha.sql
-- cambia: public.conta_gc_cliente · prueba: supabase/staging/sql/20261224_fx23_qbo_dos_clientes_prueba.sql
-- cambia: public.conta_cobro_cliente · prueba: supabase/staging/sql/20261224_fx23_qbo_dos_clientes_prueba.sql
-- cambia: public.conta_gestoria_diferencia · prueba: supabase/staging/sql/20261224_fx23_qbo_dos_clientes_prueba.sql
--
-- FX23 · QBO: los dos últimos clientes de GoCardless sin ficha que cobran en enero de 2027, atados a la suya (Julio, 24/12: confirmó de quién es
-- cada uno). Es lo mismo que «Es esta» en «Cobros de GoCardless sin cliente» (conta_gc_enlace_confirmar), hecho por servicio como en la FX22.
-- Sus cuotas NO se escriben aquí: las pone la lectura de GoCardless de esa noche, con lo que cobre GoCardless (planLectura, la importación de lo
-- activo de los clientes atados). Escribir aquí otro importe no serviría: la misma lectura lo iguala a GoCardless.
-- No crea fichas ni toca GoCardless, cobros, recibos o facturas; nada va a clientes. Sin nombres: el repositorio es público (T11).
--
-- LA GUARDA: los dos, sin ficha y sin enlace; la ficha, viva y sin otro cliente de GoCardless; y sus suscripciones, sin cuota. Si algo no está como
-- se midió, para sin cambiar nada. Aplicada ya, no se repite.
-- Vuelta atrás: supabase/vuelta-atras/20261224T2030_x0jylo_fx23_qbo_dos_clientes_a_su_ficha.down.sql
do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Julio (24/12, FX23)';
  v_n int; v_ok int := 0; r record; v_cc jsonb; v_difs uuid[]; v_dec uuid;
begin
  if not exists (select 1 from public.company where id = v_qbo) then raise notice 'fx23: esta base no tiene a QBO; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_gc_enlace where company_id = v_qbo and quien_name = v_quien) then raise notice 'fx23: ya aplicada; no se repite.'; return; end if;

  for r in
    select x.gc_id, g.casado_por, p.id party_id, p.name, p.account_id
      from (values ('CU01MJV5M6RXHHBZX9B3DM95RHM6', '21bc2411-ce14-4fbb-8089-9c0181084958'::uuid),
                   ('CU01MK4N0VA6YV1ZXAQBR112MB4J', '97fa9b56-f2d3-43f0-9ecb-a9ed9fb365d9'::uuid)) x (gc_id, party_id)
      join public.conta_gc_cliente g on g.company_id = v_qbo and g.gc_id = x.gc_id and g.party_id is null
      join public.party p on p.id = x.party_id and p.archived_at is null and p.account_id = g.account_id
     order by x.gc_id for update of g
  loop
    if exists (select 1 from public.conta_gc_enlace e where e.company_id = v_qbo and e.gc_cliente_id = r.gc_id) then
      raise exception 'fx23: % ya tiene un enlace; no se cambia nada.', r.gc_id; end if;
    if exists (select 1 from public.conta_gc_cliente o where o.company_id = v_qbo and o.party_id = r.party_id)
       or exists (select 1 from public.conta_cobro_cliente k where k.company_id = v_qbo
                    and ((k.party_id = r.party_id and k.gc_cliente_id is not null) or k.gc_cliente_id = r.gc_id)) then
      raise exception 'fx23: la ficha de % ya está atada a otro cliente, o al revés; no se cambia nada.', r.gc_id; end if;
    if not exists (select 1 from public.conta_gc_suscripcion s where s.company_id = v_qbo and s.gc_cliente_id = r.gc_id and s.estado = 'active')
       or exists (select 1 from public.conta_linea l where l.company_id = v_qbo and l.party_id = r.party_id)
       or exists (select 1 from public.conta_gc_importacion i where i.company_id = v_qbo and i.gc_cliente_id = r.gc_id) then
      raise exception 'fx23: las suscripciones o las cuotas de % no están como se midieron; no se cambia nada.', r.gc_id; end if;

    select to_jsonb(k) into v_cc from public.conta_cobro_cliente k where k.company_id = v_qbo and k.party_id = r.party_id;
    v_difs := array(select d.id from public.conta_gestoria_diferencia d
                     where d.company_id = v_qbo and d.vigente and d.tipo = 'gocardless_sin_ficha' and d.gc_cliente_id = r.gc_id);

    update public.conta_gc_cliente set party_id = r.party_id, casado_por = 'persona' where company_id = v_qbo and gc_id = r.gc_id;
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, gc_cliente_id, gc_casado_por, updated_by_name)
    values (v_qbo, r.party_id, r.account_id, 'gocardless', r.gc_id, 'persona', v_quien)
    on conflict (company_id, party_id) do update set gc_cliente_id = excluded.gc_cliente_id, gc_casado_por = 'persona',
      forma_cobro = coalesce(public.conta_cobro_cliente.forma_cobro, 'gocardless'), updated_at = now(), updated_by_name = excluded.updated_by_name;
    insert into public.conta_gestoria_decision (account_id, company_id, tipo, party_id, gc_cliente_id, frase, quien_name)
    values (r.account_id, v_qbo, 'enlace', r.party_id, r.gc_id, format('Enlazado: el cliente de GoCardless es «%s». Desde ahora sus cobros salen en su ficha.', r.name), v_quien)
    returning id into v_dec;
    update public.conta_gestoria_diferencia set vigente = false where id = any (v_difs);
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado, candidatas, porque, quien_name, decidido_at, updated_at, antes)
    values (v_qbo, r.gc_id, r.account_id, r.party_id, 'persona', 'atado', '{}', format('Julio dijo (24/12) que es «%s».', r.name), v_quien, now(), now(),
      jsonb_build_object('enlace', null, 'gc_cliente', jsonb_build_object('party_id', null, 'casado_por', r.casado_por), 'cobro_cliente', v_cc,
                         'cobro_cliente_era', v_cc is not null, 'decision', v_dec, 'diferencias', to_jsonb(v_difs)));
    v_ok := v_ok + 1;
  end loop;
  if v_ok <> 2 then raise exception 'fx23: solo % de los 2 clientes están como se midieron; no se cambia nada.', v_ok; end if;

  select count(*) into v_n from public.conta_gc_enlace e
    join public.conta_gc_cliente g on g.company_id = e.company_id and g.gc_id = e.gc_cliente_id and g.party_id = e.party_id
    join public.conta_cobro_cliente k on k.company_id = e.company_id and k.party_id = e.party_id and k.gc_cliente_id = e.gc_cliente_id
   where e.company_id = v_qbo and e.quien_name = v_quien and e.estado = 'atado';
  if v_n <> 2 then raise exception 'fx23: después del cambio, % de 2 están atados en los tres sitios; no se cambia nada.', v_n; end if;
  raise notice 'fx23: 2 clientes atados a su ficha.';
end $$;
