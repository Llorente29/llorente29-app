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
--      quedan en Pendientes: no se tocan.
--
-- destruye: update sobre conta_cobro_cliente (rellena un código que estaba vacío) e insert en conta_banco_decision. Por eso
-- pide autorizo. Con su respaldo (conta_respaldo_a04_codigos) para la vuelta atrás. Para si las cifras no son las medidas.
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
