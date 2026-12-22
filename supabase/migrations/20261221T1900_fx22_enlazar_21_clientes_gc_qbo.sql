-- supabase/migrations/20261221T1900_fx22_enlazar_21_clientes_gc_qbo.sql
-- cambia: public.conta_gc_cliente · prueba: transacción revertida en producción (21/12)
-- cambia: public.conta_gc_enlace · prueba: transacción revertida en producción (21/12)
-- cambia: public.conta_gestoria_diferencia · prueba: transacción revertida en producción (21/12)
-- cambia: public.conta_gestoria_decision · prueba: transacción revertida en producción (21/12)
--
-- FX22 · Enlaza 21 clientes de GoCardless de QBO con la ficha que YA tienen sus líneas (Julio, 21/12: «ok»).
-- Ninguno carecía de ficha: la lectura dejó el enlace «propuesto» porque el correo está en varias fichas duplicadas de
-- Bitrix. Aquí se confirma el que ya usan las líneas de sus suscripciones (una sola ficha por cliente, comprobado) y
-- conta_cobro_cliente (ya atada por correo). Es lo mismo que «Es esta» de Clientes y cuotas, hecho por servicio.
-- No crea fichas, no toca facturas, cobros ni importes. Los 8 dudosos, Motivex y Figueira NO entran (QBO decide).
-- Vuelta atrás: supabase/vuelta-atras/20261221T1900_fx22_enlazar_21_clientes_gc_qbo.down.sql

do $$
declare
  v_company constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_n int; v_ok int := 0; r record; v_difs uuid[];
begin

  for r in select x.gc_id, x.party_id::uuid as party_id, g.party_id as gc_party, p.account_id, p.name,
                  (select count(distinct l.party_id) from public.conta_gc_suscripcion s join public.conta_linea l on l.suscripcion_gc_id = s.gc_id and l.company_id = s.company_id
                    where s.company_id = v_company and s.gc_cliente_id = x.gc_id and s.estado = 'active') np,
                  (select count(*) from public.conta_gc_suscripcion s join public.conta_linea l on l.suscripcion_gc_id = s.gc_id and l.company_id = s.company_id
                    where s.company_id = v_company and s.gc_cliente_id = x.gc_id and s.estado = 'active' and l.party_id = x.party_id::uuid) n_ok
             from (values
    ('CU0033K88H6B3P','318872ba-33da-4393-b1de-b3971a7a5c48'),('CU003FQ6NJK2XV','1b4d3809-6d33-49e8-998e-7a7d9f860a6d'),
    ('CU0041N61M49FK','d82715a3-49de-40bb-bebf-52bb91ede0a2'),('CU0041NFJKY20D','8d24fe09-df4d-4283-bcdb-ec495de5b035'),
    ('CU0041NMHAKD8B','0af12604-c18f-4c89-a076-71f4e231d2a1'),('CU0041RV9ME0TZ','a12f466f-929a-4cfa-a779-54d76014fe54'),
    ('CU0041VD5RN02X','dcb22a74-a8cd-487a-a5ee-ced5f0ed7542'),('CU0041Y64910ZG','b693d406-63f2-4917-afcf-be7e3ee81f58'),
    ('CU00422VBFGKKT','3f1d2c1e-ce96-4140-9a82-58ed0e93089e'),('CU0042812A35Y1','a3b32617-c213-4499-a236-7e99ec465095'),
    ('CU0042P2WKWPM6','46707570-7e9b-4110-8740-49f9affdd686'),('CU0047AYEKW0Z8','cae77ff0-bd80-43ef-83f8-e0622887a747'),
    ('CU004CQ5GPNB8P','497fc7d2-12ec-4b52-9ef1-6f02e0e731ff'),('CU004DBVT2TAXB','d8981c17-d6fa-4158-87ca-f19add53beb3'),
    ('CU01K9B8XK79X9','d6355b16-7409-425c-8df9-b745d3da80ea'),('CU01KNNHE7AYCC','59ce9d72-384c-4d4d-b68c-3dc9dc68232c'),
    ('CU01KVZ1M3ZKV4','06511f3d-55f1-4594-975f-a30f2b5d4ae0'),('CU01M3PC3582HKZ8TDND7K53NZ9H','1c7ab2fa-269b-44bf-8d15-054b7ff9f359'),
    ('CU01MD5TS7AFRX3P8RV4HF09ANKD','3049734c-8384-4fb9-9bb0-acfef5681550'),('CU01ME4S9DBGEG95ZCTCFTMFTQHA','df52ac9d-e6ca-455a-b440-19c6a8b25bfc'),
    ('CU01MFBDDB2M73B3NNK29W3X3QES','1c282423-f951-4c84-8e5d-54f34e727dfd')
             ) as x(gc_id, party_id)
             join public.conta_gc_cliente g on g.company_id = v_company and g.gc_id = x.gc_id
             join public.party p on p.id = x.party_id::uuid and p.archived_at is null and p.account_id = (select c.account_id from public.company c where c.id = v_company)
             for update of g
  loop
    -- Guardas: sigue sin ficha, las líneas apuntan a UNA sola ficha y es esta, y la ficha no está atada a otro cliente de GC.
    if r.gc_party is not null then continue; end if;
    if r.np <> 1 or r.n_ok = 0 then raise exception 'FX22: % ya no apunta a una sola ficha (%).', r.gc_id, r.np; end if;
    if exists (select 1 from public.conta_gc_cliente o where o.company_id = v_company and o.party_id = r.party_id) then
      raise exception 'FX22: la ficha de % ya está atada a otro cliente de GC.', r.gc_id; end if;
    if not exists (select 1 from public.conta_cobro_cliente cc where cc.company_id = v_company and cc.party_id = r.party_id and cc.gc_cliente_id = r.gc_id) then
      raise exception 'FX22: la ficha de % no está atada en conta_cobro_cliente a su cliente de GC.', r.gc_id; end if;
    v_difs := array(select d.id from public.conta_gestoria_diferencia d where d.company_id = v_company and d.vigente and d.tipo = 'gocardless_sin_ficha' and d.gc_cliente_id = r.gc_id);
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado, candidatas, porque, quien_name, decidido_at, updated_at, antes)
    select v_company, r.gc_id, r.account_id, r.party_id, 'persona', 'atado', coalesce(e.candidatas, '{}'),
           format('Julio dijo «ok» (21/12): es «%s», la ficha que ya usan las líneas de sus suscripciones.', r.name),
           'Julio (OK 21/12)', now(), now(),
           jsonb_build_object('enlace', to_jsonb(e) - 'antes', 'gc_cliente', jsonb_build_object('party_id', null, 'casado_por', g.casado_por), 'diferencias', to_jsonb(v_difs))
      from public.conta_gc_cliente g left join public.conta_gc_enlace e on e.company_id = v_company and e.gc_cliente_id = r.gc_id
     where g.company_id = v_company and g.gc_id = r.gc_id
    on conflict (company_id, gc_cliente_id) do update set
      party_id = excluded.party_id, por = 'persona', estado = 'atado', porque = excluded.porque, quien_name = excluded.quien_name,
      decidido_at = excluded.decidido_at, updated_at = excluded.updated_at, antes = excluded.antes;
    update public.conta_gc_cliente set party_id = r.party_id, casado_por = 'persona' where company_id = v_company and gc_id = r.gc_id and party_id is null;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'FX22: % no se pudo atar (otra lectura a la vez).', r.gc_id; end if;
    insert into public.conta_gestoria_decision (account_id, company_id, tipo, party_id, gc_cliente_id, frase, quien_name)
    values (r.account_id, v_company, 'enlace', r.party_id, r.gc_id, format('Enlazado: el cliente de GoCardless es «%s» (OK de Julio 21/12).', r.name), 'Julio (OK 21/12)');
    update public.conta_gestoria_diferencia set vigente = false
     where company_id = v_company and vigente and tipo = 'gocardless_sin_ficha' and gc_cliente_id = r.gc_id;
    v_ok := v_ok + 1;
  end loop;
  if exists (select 1 from public.conta_gc_cliente where company_id = v_company) and v_ok <> 21 then raise exception 'FX22: enlazados % y se esperaban 21.', v_ok; end if;
  raise notice 'FX22: % clientes enlazados', v_ok;
end $$;
