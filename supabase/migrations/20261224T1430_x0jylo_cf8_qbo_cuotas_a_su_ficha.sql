-- supabase/migrations/20261224T1430_x0jylo_cf8_qbo_cuotas_a_su_ficha.sql
--
-- QBO · CF8: las cuotas de ocho clientes pasan a la ficha con la que se les cobra y factura (Julio 24/12: «1 si pasa la cuota a esos 8»).
-- Son clientes con dos fichas. Entre el 25/11 y el 3/12 el cobro de GoCardless (conta_cobro_cliente) se ató a la ficha buena, y sus cuotas se
-- quedaron en la otra. Por eso la noche del cobro (cobro_vigilar) da 8 diferencias que no lo son: GoCardless no ha cambiado.
--
-- Pasan, por su id: 25 cuotas (conta_linea), los 14 precios propios de esos clientes con los que se calculan (conta_tarifa: sin ellos, la
-- cuota tomaría la tarifa general y cambiaría de importe) y las 25 anotaciones de qué cuota salió de qué suscripción (conta_gc_importacion).
-- Dos ajustes para que cada ficha cobre en enero lo de GoCardless al céntimo:
--   1. La ficha buena del par 2 ya tenía su precio de «Gestión laboral» desde 12/2026 (24,20 €). El que llega (24,20 €, desde 09/2026)
--      acaba en 11/2026: mismo importe todos los meses, sin dos precios a la vez.
--   2. La cuota d9b02555… tiene su suscripción CANCELADA en GoCardless y se cobró por última vez el 4/12, pero acababa en 01/2027: acaba en
--      12/2026 (misma regla que QF3: el último mes que cuenta es el último que cobró GoCardless).
-- Nada más cambia: ni importes, ni fechas, ni GoCardless, ni recibos, ni facturas, ni las fichas (no se juntan). Nada va a clientes.
-- Sin nombres aquí: el repositorio es público (T11). Lo de antes, entero, en conta_cf8_respaldo para la vuelta atrás.
--
-- LA GUARDA: cada fila se busca por su id Y su empresa, su ficha y su suscripción tal como se midieron el 24/12; si alguna no está así, para
-- sin cambiar nada. Al final comprueba que cada ficha buena cobra en enero, cuota a cuota y en total, lo de GoCardless, que diciembre no
-- cambia, que cada suscripción activa tiene su cuota en la ficha buena y que en las otras no queda ninguna de estas cuotas.
--
-- cambia: public.conta_linea, public.conta_tarifa, public.conta_gc_importacion · prueba: supabase/staging/sql/20261224_cf8_qbo_prueba.sql
create table if not exists public.conta_cf8_respaldo (tabla text not null, clave text not null, fila jsonb not null, guardado_at timestamptz not null default now(), primary key (tabla, clave));
alter table public.conta_cf8_respaldo enable row level security;
revoke all on table public.conta_cf8_respaldo from public, anon, authenticated;

do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Cuotas a su ficha (CF8, Julio 24/12)';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_qbo) then raise notice 'cf8: esta base no tiene a QBO; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_cf8_respaldo) then raise notice 'cf8: ya aplicada; no se repite.'; return; end if;
  perform set_config('conta.cuota_tanda', 'CF8 · cuotas a su ficha (Julio 24/12)', true);

  -- Los ocho pares: la ficha que tiene las cuotas, la buena, su cliente de GoCardless y lo que GoCardless le cobra en enero de 2027.
  create temporary table cf8_par (n int primary key, vieja uuid not null unique, buena uuid not null unique, gc text not null unique, enero numeric not null) on commit drop;
  insert into cf8_par values
    (1, '89f7a51b-c23e-4a64-9edb-b304b7b2c6a6', '3ec86880-e7a1-4855-a1c0-8eaf65110f11', 'CU01KFR8E5Y8G7', 60.50),
    (2, '66b5622b-21b1-42f4-bcec-6576dc061253', '3a603a26-8a7e-4996-81c6-295ad2079012', 'CU01KVQ6HBY1T8', 314.60),
    (3, '8fabc2f5-b670-4849-927a-be597ba1b20f', '140158a0-946a-4c07-9f10-f4dea1fe9ab2', 'CU01KGFJ1NFFHT', 121.00),
    (4, '30f60cca-8cf4-4c0e-a279-c698978d5acc', '31f7458e-2143-4a82-85b0-ffb9f0d3570a', 'CU0044R2PV5TFQ', 127.05),
    (5, 'b9fdeedc-2f59-4ae6-b645-d4d02fb5dd79', '67551484-bac4-4c61-8daa-a40b075cadd2', 'CU01KK31D04CM3', 217.80),
    (6, '1e19ccb2-549b-40b2-9660-77f1eb9973ea', 'af64d64b-5380-4af6-91b4-a3bab0b6fcdc', 'CU01KJX7F3K6Z3', 205.70),
    (7, 'b9bd9b9c-2682-4486-84f0-de1561f0a512', '74602ca5-4e01-4013-b736-b4ca0a6ce012', 'CU01M47QWWDSM1JK2S0BM7MQRJWC', 217.80),
    (8, 'e89f74ef-98ff-4b1d-a4e1-783048fb7a37', '8a87f966-11d3-433c-a46c-a3b6ff00851b', 'CU01MCZ5FB6ASW1DWA9H4XAETW3J', 96.80);
  select count(*) into v_n from cf8_par p
    join public.conta_cobro_cliente cc on cc.company_id = v_qbo and cc.gc_cliente_id = p.gc and cc.party_id = p.buena and cc.forma_cobro = 'gocardless';
  if v_n <> 8 then raise exception 'cf8: solo % de las 8 fichas buenas tienen el cobro de GoCardless como se midió; no se cambia nada.', v_n; end if;

  -- Las 25 cuotas, tal como se midieron.
  create temporary table cf8_linea (id uuid primary key, n int not null, sub text not null, estado text not null, hasta date, dic numeric) on commit drop;
  insert into cf8_linea (id, n, sub, estado, hasta) values
    ('352ed8fc-b9be-4916-80d6-f6314dcae6b7', 1, 'SB01K6CFDV2H5C', 'active', null),
    ('0ff20d47-e287-42d4-804f-ba4c737b14c3', 2, 'SB01K91VNK4CJH', 'active', null),
    ('7ceca95c-f41b-4c37-88d7-02e5e301da5c', 2, 'SB01M50N0PVQDSERB6MWAS26XE1H', 'active', null),
    ('fd7f2cf5-e209-4f0f-9735-0fe46828292f', 2, 'SB01M358N91NR4XFGJD4T5B8FQ7N', 'active', null),
    ('f0c9153d-5589-4639-81c0-18959699aa0e', 2, 'SB01M153TFE3E971KXZRC3WF5AE6', 'active', null),
    ('9423c361-dd7b-478c-a151-298a72419e32', 2, 'SB01M153RF6FBWCC40819942JG27', 'cancelled', '2026-11-01'),
    ('1c5e5f18-60ec-48c3-9e50-100a9e22c13d', 3, 'SB01K85RGD52M2', 'active', null),
    ('fff0d32c-fee3-461c-a5ed-bad36513a2cf', 4, 'SB0017QGNCCXSK', 'active', null),
    ('41f94850-8ef9-4ac3-9d11-43e9cfea42cd', 4, 'SB001AGM98PYJD', 'active', null),
    ('77b4218b-91ef-4b82-944b-01f40034ae3f', 4, 'SB01M0GAYBYVAEJPFEYMFN7WBSQM', 'active', null),
    ('f558b2a9-9d3e-42fe-82e0-f01a89d4a734', 5, 'SB01K73R4DP1DJ', 'active', null),
    ('95078788-c06d-477c-845a-be6adefb38bb', 5, 'SB01K7X7HD7QYS', 'active', null),
    ('6fb39978-7447-43f6-8fdd-48a45f597b72', 5, 'SB01KR2EPFRYY97QPGW8WY7BAB2G', 'active', null),
    ('0fb766bf-fd21-461e-90f3-27bc45c5d476', 5, 'SB01M357C98GY1FZ8B0ACWXY5CT3', 'active', null),
    ('29004e81-43a3-485c-b446-c67beef42a70', 6, 'SB01K73R9G2ZAA', 'active', null),
    ('ea78e2a7-7ed8-480e-bbd2-536aab9c58f0', 6, 'SB01K86R8JGEKH', 'active', null),
    ('d9b02555-a933-4480-84fe-0993c3f663be', 6, 'SB01K8YSS5QZSP', 'cancelled', '2027-01-01'),
    ('c12bae81-5555-47e1-811e-b412f7da578a', 7, 'SB01KTW7HN9ZW08QR8YA2S27Q249', 'active', null),
    ('e2cf31d9-c171-43c1-a3f0-a523082262e0', 7, 'SB01KTW7DKEMMHT0AG3DNWJW4RW0', 'active', null),
    ('9e39e553-ff90-46fa-84f3-aad78d253629', 7, 'SB01M50P2HTY1E7ZAH4HPQWCWFXY', 'active', null),
    ('4e036c7b-86be-4590-88ab-2baff118b7c5', 7, 'SB01M61W36WJWW77EN46EXNA7Y90', 'active', null),
    ('66f81940-3f46-4c2b-94d0-7d19c19ca2a0', 7, 'SB01M61W6MYNSZAVNGAFX69ZZ2JK', 'active', null),
    ('43e2b1a2-33a4-4f36-ab5f-be27a1c892fc', 7, 'SB01M7X4EBCD1XTHJ19T9K2TRWWS', 'active', null),
    ('6a4db9ce-0932-425d-84c3-097ecdd32df0', 7, 'SB01M50MQTKTA5K4XW34J7V871EY', 'cancelled', '2026-11-01'),
    ('9204460f-d989-42c8-8bff-de13d3f17a6d', 8, 'SB01M2GMFP0VXC5J7RB3457W0M0A', 'active', null);
  update cf8_linea set dic = public.conta_linea_al_mes(id, date '2026-12-01') where true;
  select count(*) into v_n
    from cf8_linea c
    join cf8_par p on p.n = c.n
    join public.conta_linea x on x.id = c.id and x.company_id = v_qbo and x.party_id = p.vieja and x.suscripcion_gc_id = c.sub
                              and x.hasta is not distinct from c.hasta and x.baja_el is null and x.tipo = 'cuota' and x.periodo = 'mes'
    join public.conta_gc_suscripcion su on su.company_id = v_qbo and su.gc_id = c.sub and su.gc_cliente_id = p.gc and su.estado = c.estado
    join public.conta_gc_importacion i on i.company_id = v_qbo and i.suscripcion_gc_id = c.sub and i.party_id = p.vieja and i.linea_id = c.id;
  if v_n <> 25 then raise exception 'cf8: solo % de las 25 cuotas están como se midieron; no se cambia nada.', v_n; end if;
  select count(*) into v_n from public.conta_linea x join cf8_par p on p.vieja = x.party_id where x.company_id = v_qbo;
  if v_n <> 25 then raise exception 'cf8: las fichas de origen tienen % cuotas y se midieron 25; no se cambia nada.', v_n; end if;

  -- Los 14 precios propios de esas fichas, tal como se midieron.
  create temporary table cf8_tarifa (id uuid primary key, n int not null, importe numeric not null, desde date not null) on commit drop;
  insert into cf8_tarifa values
    ('ff4ff7e2-4c22-48cc-9854-91b5571c6c4c', 1, 60.50, '2026-01-01'),
    ('99c05329-cac3-40b7-b102-39da526925d0', 2, 217.80, '2026-04-01'),
    ('6bfa74de-c6ab-4406-973a-76ce01dda5a3', 2, 24.20, '2026-09-01'),
    ('8e0e8155-5877-4c88-b715-1862f66e18dd', 3, 121.00, '2026-02-01'),
    ('8232b9a7-dcb8-4f4f-88a4-a7217ed1ae76', 4, 60.50, '2024-10-01'),
    ('27b6524d-1c57-4205-8e3b-b1d74284535d', 4, 30.25, '2026-09-01'),
    ('c588f39d-6dbf-4f55-a8f8-742a167052a6', 4, 36.30, '2025-02-01'),
    ('21733396-279d-481a-9e2c-fd0ee491d26d', 5, 145.20, '2026-02-01'),
    ('9ca3a77a-6a62-47c9-9756-d6781595439f', 5, 24.20, '2026-02-01'),
    ('7252f3a7-3194-47a2-b59d-28fa7fdfa5ec', 6, 181.50, '2026-02-01'),
    ('7ef5514b-90aa-48c5-9d28-4864e3e1b81a', 6, 24.20, '2026-03-01'),
    ('f436915a-d1b6-4e01-aa18-4a3102d2cfb7', 7, 96.80, '2026-07-01'),
    ('2b0431b7-edbb-4cdf-ab77-07721f5e8029', 7, 24.20, '2026-07-01'),
    ('49836097-e98a-4cd7-aed1-2572c68fc4d3', 8, 96.80, '2026-10-01');
  select count(*) into v_n from cf8_tarifa c join cf8_par p on p.n = c.n
    join public.conta_tarifa t on t.id = c.id and t.company_id = v_qbo and t.party_id = p.vieja and t.importe = c.importe and t.desde = c.desde and t.hasta is null;
  if v_n <> 14 then raise exception 'cf8: solo % de los 14 precios están como se midieron; no se cambia nada.', v_n; end if;
  select count(*) into v_n from public.conta_tarifa t join cf8_par p on t.party_id in (p.vieja, p.buena) where t.company_id = v_qbo;
  if v_n <> 15 then raise exception 'cf8: esos clientes tienen % precios propios y se midieron 15; no se cambia nada.', v_n; end if;
  if not exists (select 1 from public.conta_tarifa t join public.conta_tarifa v on v.id = '6bfa74de-c6ab-4406-973a-76ce01dda5a3' and v.servicio_id = t.servicio_id
                  where t.id = '74e643a9-a1e6-4fc4-9b53-0408900dbb80' and t.party_id = '3a603a26-8a7e-4996-81c6-295ad2079012'
                    and t.importe = 24.20 and t.desde = date '2026-12-01' and t.hasta is null) then
    raise exception 'cf8: el precio que ya tenía la ficha buena del par 2 no está como se midió; no se cambia nada.';
  end if;

  -- Lo de antes, entero.
  insert into public.conta_cf8_respaldo (tabla, clave, fila)
    select 'conta_linea', x.id::text, to_jsonb(x) from public.conta_linea x join cf8_linea c on c.id = x.id
    union all select 'conta_tarifa', t.id::text, to_jsonb(t) from public.conta_tarifa t join cf8_tarifa c on c.id = t.id
    union all select 'conta_gc_importacion', i.suscripcion_gc_id, to_jsonb(i) from public.conta_gc_importacion i join cf8_linea c on c.sub = i.suscripcion_gc_id where i.company_id = v_qbo;

  -- El cambio: los precios, las cuotas y sus anotaciones, a la ficha buena.
  update public.conta_tarifa t set party_id = p.buena, hasta = case when t.id = '6bfa74de-c6ab-4406-973a-76ce01dda5a3' then date '2026-11-01' else t.hasta end
    from cf8_tarifa c join cf8_par p on p.n = c.n where c.id = t.id;
  update public.conta_linea x set party_id = p.buena, hasta = case when x.id = 'd9b02555-a933-4480-84fe-0993c3f663be' then date '2026-12-01' else x.hasta end,
         updated_at = now(), updated_by_name = v_quien
    from cf8_linea c join cf8_par p on p.n = c.n where c.id = x.id;
  update public.conta_gc_importacion i set party_id = p.buena
    from cf8_linea c join cf8_par p on p.n = c.n where i.company_id = v_qbo and i.suscripcion_gc_id = c.sub;

  -- La comprobación, con el precio que lee el cobro (conta_linea_al_mes).
  select count(*) into v_n from cf8_linea c where public.conta_linea_al_mes(c.id, date '2026-12-01') is distinct from c.dic;
  if v_n > 0 then raise exception 'cf8: % cuotas cambiarían de importe en diciembre; no se cambia nada.', v_n; end if;
  select count(*) into v_n
    from cf8_par p join public.conta_linea x on x.company_id = v_qbo and x.party_id = p.buena
    left join public.conta_gc_suscripcion su on su.company_id = v_qbo and su.gc_id = x.suscripcion_gc_id and su.estado = 'active' and su.gc_cliente_id = p.gc
   where public.conta_linea_al_mes(x.id, date '2027-01-01') is distinct from coalesce(su.importe, 0);
  if v_n > 0 then raise exception 'cf8: % cuotas no cobrarían en enero lo de GoCardless; no se cambia nada.', v_n; end if;
  select count(*) into v_n from cf8_par p
   where p.enero is distinct from (select sum(public.conta_linea_al_mes(x.id, date '2027-01-01')) from public.conta_linea x where x.company_id = v_qbo and x.party_id = p.buena)
      or p.enero is distinct from (select sum(su.importe) from public.conta_gc_suscripcion su where su.company_id = v_qbo and su.gc_cliente_id = p.gc and su.estado = 'active' and su.intervalo = 'monthly');
  if v_n > 0 then raise exception 'cf8: % fichas no suman en enero lo de GoCardless; no se cambia nada.', v_n; end if;
  select count(*) into v_n from public.conta_gc_suscripcion su join cf8_par p on p.gc = su.gc_cliente_id
   where su.company_id = v_qbo and su.estado = 'active'
     and not exists (select 1 from public.conta_linea x where x.company_id = v_qbo and x.suscripcion_gc_id = su.gc_id and x.party_id = p.buena);
  if v_n > 0 then raise exception 'cf8: % suscripciones activas siguen sin cuota en la ficha buena; no se cambia nada.', v_n; end if;
  select count(*) into v_n from public.conta_linea x join cf8_par p on p.vieja = x.party_id where x.company_id = v_qbo;
  if v_n > 0 then raise exception 'cf8: quedan % cuotas en las fichas de origen; no se cambia nada.', v_n; end if;
end $$;
