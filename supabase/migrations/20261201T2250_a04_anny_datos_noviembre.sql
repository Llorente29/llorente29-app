-- supabase/migrations/20261201T2250_a04_anny_datos_noviembre.sql
--
-- A04 · DATOS de la autónoma para facturar noviembre (Julio, 01/12). Solo su empresa (dc43e21d-…): QBO no se toca.
--
--   1. El código de cliente de Cegid de cada ficha suya que aún no lo tiene, por su NIF, contra sus clientes de Cegid
--      (conta_cegid_cliente): solo cuando el NIF da EXACTAMENTE un cliente y ese código no lo tiene ya otra ficha. Lo que no
--      casa (sin NIF, un NIF que no está en su Cegid o que da dos clientes) no se toca: sus cobros siguen en Pendientes con
--      su porqué («Su ficha no tiene código de cliente de Cegid»), nunca adivinado. Medido el 01/12 (solo SELECT): 509
--      fichas, ninguna con código; 268 casan con un solo cliente (268 códigos distintos), 1 con dos, 21 con un NIF que no
--      está en su Cegid y 219 sin NIF. De las 45 fichas con cobros de GoCardless en noviembre, casan 43.
--   2. Los dos traspasos del 05/11 (2.600,00 € y 1.000,00 €): «No es un cobro de un cliente» (conta_banco_decision
--      no_es_cobro): son anticipos de QBO a la autónoma (decisión de Julio). Los 468,62 € y los tres Bizum (95,60 €) se
--      quedan en Pendientes: no se tocan, como la transferencia de 69,10 € del 17/11.
--   3. Los enlaces de 16 clientes de GoCardless a su ficha y a su código de cliente de su Cegid (Julio, 01/12, 21:56),
--      comprobados contra conta_cegid_cliente: ver el paso 3.
--
-- destruye: update sobre conta_cobro_cliente (rellena un código que estaba vacío; enlaza su cliente de GoCardless), sobre
-- conta_gc_cliente y conta_gc_enlace, e insert en conta_banco_decision y conta_cegid_atado. Por eso pide autorizo. Con sus
-- respaldos (conta_respaldo_a04_codigos y conta_respaldo_a04_enlaces) para la vuelta atrás. Para si las cifras no son las medidas.
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261201T2250_a04_anny_datos_noviembre.down.sql

create table if not exists public.conta_respaldo_a04_codigos (
  company_id uuid not null,
  party_id   uuid not null,
  codigo     integer not null,
  at         timestamptz not null default now(),
  primary key (company_id, party_id)
);
comment on table public.conta_respaldo_a04_codigos is
  'A04 · Las fichas de la autónoma a las que la 2250 puso su código de cliente de Cegid por su NIF (antes vacío): para la vuelta atrás.';
alter table public.conta_respaldo_a04_codigos enable row level security;
revoke all on public.conta_respaldo_a04_codigos from public, anon, authenticated;

do $$
declare
  v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_n int; v_dec int;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'A04 · 2250: la empresa de la autónoma no está en esta base (staging): no hace nada.'; return;
  end if;
  -- 1 · Los códigos por NIF.
  with k as (
    select codigo, upper(regexp_replace(coalesce(nif, ''), '[^A-Za-z0-9]', '', 'g')) nif from public.conta_cegid_cliente where company_id = v_e
  ), cc as (
    select c.party_id, upper(regexp_replace(coalesce(p.tax_id, ''), '[^A-Za-z0-9]', '', 'g')) nif
      from public.conta_cobro_cliente c join public.party p on p.id = c.party_id
     where c.company_id = v_e and c.codigo_cliente is null
  ), casa as (
    select cc.party_id, min(k.codigo) codigo from cc join k on k.nif = cc.nif where cc.nif <> '' group by cc.party_id having count(*) = 1
  ), libre as (
    select c.* from casa c
     where not exists (select 1 from public.conta_cobro_cliente o where o.company_id = v_e and o.codigo_cliente = c.codigo)
       and (select count(*) from casa d where d.codigo = c.codigo) = 1
  )
  insert into public.conta_respaldo_a04_codigos (company_id, party_id, codigo) select v_e, party_id, codigo from libre;
  get diagnostics v_n = row_count;
  if v_n <> 268 then
    raise exception 'A04 · 2250: casan % fichas por NIF, y el 01/12 eran 268: algo ha cambiado. No se toca nada; se mide otra vez.', v_n;
  end if;
  update public.conta_cobro_cliente c set codigo_cliente = r.codigo
    from public.conta_respaldo_a04_codigos r
   where r.company_id = v_e and c.company_id = v_e and c.party_id = r.party_id and c.codigo_cliente is null;
  get diagnostics v_n = row_count;
  if v_n <> 268 then raise exception 'A04 · 2250: se iban a rellenar 268 códigos y salen %: no se toca nada.', v_n; end if;

  -- 2 · Los dos traspasos del 05/11: no son un cobro de un cliente.
  if (select count(*) from public.conta_banco_cobro b
       where b.company_id = v_e and b.fecha = date '2026-11-05' and b.via = 'traspaso'
         and ((b.movement_id = '8f48d931-36dd-4c2f-a889-38c598a687ce' and b.importe = 2600.00) or (b.movement_id = 'a742195e-f585-40c6-b049-1d0fb37b9334' and b.importe = 1000.00))) <> 2 then
    raise exception 'A04 · 2250: los dos traspasos del 05/11 (2.600,00 y 1.000,00) no están como el 01/12. No se toca nada.';
  end if;
  if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave in ('mov:8f48d931-36dd-4c2f-a889-38c598a687ce', 'mov:a742195e-f585-40c6-b049-1d0fb37b9334')) then
    raise exception 'A04 · 2250: alguno de los dos traspasos ya tiene una decisión: no se pisa.';
  end if;
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, quien, nota)
  select v_e, c.account_id, x.clave, 'no_es_cobro', 'Julio (01/12, A04)', 'Anticipo de QBO a la autónoma: no es un cobro de un cliente.'
    from (values ('mov:8f48d931-36dd-4c2f-a889-38c598a687ce'), ('mov:a742195e-f585-40c6-b049-1d0fb37b9334')) x(clave), public.company c where c.id = v_e;
  get diagnostics v_dec = row_count;
  if v_dec <> 2 then raise exception 'A04 · 2250: se iban a apuntar 2 decisiones y salen %.', v_dec; end if;
  raise notice 'A04 · 2250: % códigos de cliente por NIF y 2 traspasos como «No es un cobro de un cliente».', v_n;
end $$;

-- 3 · Los ENLACES de sus clientes de GoCardless a su ficha y a su código de cliente de Cegid (Julio, 01/12, 21:56), cada
-- uno comprobado hoy contra conta_cegid_cliente de la autónoma (el NIF de la ficha es el del cliente de su Cegid). Se
-- escribe lo mismo que «Enlazar» de la pantalla (conta_gestoria_enlazar + conta_gc_enlace_confirmar) y que «Atar a
-- Cegid» (_conta_cegid_atar): el cliente de GoCardless con su ficha, la ficha con ese cliente y su código, y el enlace
-- «atado» por una persona. Si otra ficha de la autónoma tenía ese cliente de GoCardless (BUBBLEDETAIL estaba en la ficha
-- de una persona), deja de tenerlo. Todo con su respaldo (conta_respaldo_a04_enlaces) para la vuelta atrás.
-- Para si una ficha no tiene el NIF de su cliente de Cegid, si el código ya es de otra ficha o si alguno ya no está como hoy.
create table if not exists public.conta_respaldo_a04_enlaces (
  company_id   uuid not null,
  gc_cliente_id text not null,
  party_id     uuid not null,
  codigo       integer not null,
  gc_cliente   jsonb,
  enlace       jsonb,
  cobro_cliente jsonb,
  otras        jsonb not null default '[]'::jsonb,
  at           timestamptz not null default now(),
  primary key (company_id, gc_cliente_id)
);
comment on table public.conta_respaldo_a04_enlaces is
  'A04 · Cómo estaban, antes de la 2250, los clientes de GoCardless de la autónoma que enlazó a su ficha y código (Julio, 01/12): para la vuelta atrás.';
alter table public.conta_respaldo_a04_enlaces enable row level security;
revoke all on public.conta_respaldo_a04_enlaces from public, anon, authenticated;

do $$
declare
  v_e constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_quien constant text := 'Julio (01/12, A04)';
  v_cuenta uuid; v_r record; v_nif_ficha text; v_nif_cegid text; v_nombre text; v_otra text; v_cod_antes int; v_n int := 0;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'A04 · 2250: la empresa de la autónoma no está en esta base (staging): no hace nada.'; return;
  end if;
  select account_id into v_cuenta from public.company where id = v_e;
  for v_r in
    select * from (values
      ('CU001FMV0GDDYS',               '59b3766b-c3fb-4c35-b434-ae9dd6903603'::uuid,  779),
      ('CU01M4DJ2E15JSW25MGKK589JYXX', '1e6a3ead-2c36-4b91-ba89-e818162746fc'::uuid, 1476),
      ('CU000KEN8Y06DA',               '89d807d1-47ce-4563-89f3-87639e8508cc'::uuid,  196),
      ('CU000K9PESGBCH',               'e7d360df-da20-43d5-81c0-c5acd5b38de0'::uuid,   14),
      ('CU0019SDF203Y4',               'e9abf765-0618-412d-95f6-eb255495c731'::uuid,  735),
      ('CU01MAPHSWB9D0BZXGKR0K8WQWEW', 'f8938378-aad9-4ba8-8806-583ab50fb640'::uuid, 1516),
      ('CU001Q6S7ZNNEG',               '95839b75-b8b4-4e22-b4b3-1e066d626872'::uuid,  847),
      ('CU0018Q2RC9NCA',               '164e07ad-2c82-4553-92f9-7f09dac9f925'::uuid,  335),
      ('CU01MB5JFYQ6A5E5DQV8S447BSYS', '3abb2fce-c523-4df5-85ea-b696b0ead0d6'::uuid, 1523),
      ('CU01MB6XN13PE7FR946APKCXHPAH', '97dd2b66-265c-4151-bf52-dd95a0ef39de'::uuid, 1492),
      ('CU00135BNCCHP3',               'b77262ec-c913-4046-8f23-0827b75179c3'::uuid,  644),
      ('CU01MAPESQ3HRVWCFY72FYPHKJDX', '4f38c8eb-113c-4093-aacf-ca24e4a45870'::uuid, 1510),
      ('CU002N2QJC1PDW',               '903df475-78f2-4cc5-b7b0-407064886546'::uuid,  108),
      ('CU001NMAFSPWN6',               '61a5152c-224c-41e5-931e-b6583a734dcf'::uuid,  739),
      ('CU005A81WVPZQ4',               '57a6d000-01c5-48bf-814b-1793d15dbb66'::uuid, 1299),
      ('CU01KXMW565V04',               '2d67aea8-50d1-49e4-a3e2-6ef4790314f5'::uuid, 1460)
    ) x(gc, party, codigo)
  loop
    if not exists (select 1 from public.conta_gc_cliente where company_id = v_e and gc_id = v_r.gc) then
      raise exception 'A04 · 2250: el cliente de GoCardless % no está en lo leído de la autónoma. No se toca nada.', v_r.gc;
    end if;
    select upper(regexp_replace(coalesce(tax_id, ''), '[^A-Za-z0-9]', '', 'g')), name into v_nif_ficha, v_nombre from public.party where id = v_r.party and account_id = v_cuenta;
    select upper(regexp_replace(coalesce(nif, ''), '[^A-Za-z0-9]', '', 'g')) into v_nif_cegid from public.conta_cegid_cliente where company_id = v_e and codigo = v_r.codigo;
    if v_nombre is null or v_nif_cegid is null or v_nif_ficha = '' or v_nif_ficha <> v_nif_cegid then
      raise exception 'A04 · 2250: la ficha % no tiene el NIF del cliente % de su Cegid (% / %). No se toca nada.', v_r.party, v_r.codigo, v_nif_ficha, v_nif_cegid;
    end if;
    select p.name into v_otra from public.conta_cobro_cliente c join public.party p on p.id = c.party_id
     where c.company_id = v_e and c.codigo_cliente = v_r.codigo and c.party_id <> v_r.party limit 1;
    if v_otra is not null then
      raise exception 'A04 · 2250: el código % ya es de «%»: no se ata a dos fichas. No se toca nada.', v_r.codigo, v_otra;
    end if;
    select codigo_cliente into v_cod_antes from public.conta_cobro_cliente where company_id = v_e and party_id = v_r.party;
    if v_cod_antes is not null and v_cod_antes <> v_r.codigo then
      raise exception 'A04 · 2250: la ficha «%» ya tiene el código %, no el %. No se toca nada.', v_nombre, v_cod_antes, v_r.codigo;
    end if;

    -- El respaldo: cómo estaban el cliente de GoCardless, su enlace, la ficha y las otras fichas con ese cliente.
    insert into public.conta_respaldo_a04_enlaces (company_id, gc_cliente_id, party_id, codigo, gc_cliente, enlace, cobro_cliente, otras)
    select v_e, v_r.gc, v_r.party, v_r.codigo,
           (select jsonb_build_object('party_id', g.party_id, 'casado_por', g.casado_por) from public.conta_gc_cliente g where g.company_id = v_e and g.gc_id = v_r.gc),
           (select to_jsonb(en) from public.conta_gc_enlace en where en.company_id = v_e and en.gc_cliente_id = v_r.gc),
           (select to_jsonb(c) from public.conta_cobro_cliente c where c.company_id = v_e and c.party_id = v_r.party),
           coalesce((select jsonb_agg(to_jsonb(c)) from public.conta_cobro_cliente c where c.company_id = v_e and c.gc_cliente_id = v_r.gc and c.party_id <> v_r.party), '[]'::jsonb);

    -- Otra ficha con ese cliente de GoCardless deja de tenerlo (el enlace era a otra persona o empresa).
    update public.conta_cobro_cliente set gc_cliente_id = null, gc_casado_por = null, updated_at = now(), updated_by_name = v_quien
     where company_id = v_e and gc_cliente_id = v_r.gc and party_id <> v_r.party;
    -- Lo de «Enlazar»: el cliente de GoCardless con su ficha, y la ficha con ese cliente.
    update public.conta_gc_cliente set party_id = v_r.party, casado_por = 'persona' where company_id = v_e and gc_id = v_r.gc;
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, gc_cliente_id, gc_casado_por, codigo_cliente, updated_at, updated_by_name)
    values (v_e, v_r.party, v_cuenta, 'gocardless', v_r.gc, 'persona', v_r.codigo, now(), v_quien)
    on conflict (company_id, party_id) do update set gc_cliente_id = excluded.gc_cliente_id, gc_casado_por = 'persona',
      forma_cobro = coalesce(public.conta_cobro_cliente.forma_cobro, 'gocardless'), codigo_cliente = excluded.codigo_cliente,
      updated_at = now(), updated_by_name = v_quien;
    -- El enlace, atado por una persona.
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado, candidatas, porque, quien, quien_name, decidido_at, updated_at)
    values (v_e, v_r.gc, v_cuenta, v_r.party, 'persona', 'atado', '{}', format('Julio (01/12): es «%s», cliente %s de su Cegid.', v_nombre, v_r.codigo), null, v_quien, now(), now())
    on conflict (company_id, gc_cliente_id) do update set party_id = excluded.party_id, por = 'persona', estado = 'atado', porque = excluded.porque,
      quien = null, quien_name = v_quien, decidido_at = now(), updated_at = now();
    -- Lo de «Atar a Cegid», en su historial.
    if v_cod_antes is distinct from v_r.codigo then
      insert into public.conta_cegid_atado (company_id, account_id, party_id, codigo, codigo_antes, como, quien)
      values (v_e, v_cuenta, v_r.party, v_r.codigo, v_cod_antes, 'a_mano', v_quien);
    end if;
    v_n := v_n + 1;
  end loop;
  if v_n <> 16 then raise exception 'A04 · 2250: se iban a enlazar 16 clientes de GoCardless y salen %.', v_n; end if;
  raise notice 'A04 · 2250: % clientes de GoCardless enlazados a su ficha y su código de cliente.', v_n;
end $$;
