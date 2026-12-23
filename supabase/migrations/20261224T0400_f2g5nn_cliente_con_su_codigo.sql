-- supabase/migrations/20261224T0400_f2g5nn_cliente_con_su_codigo.sql
-- cambia: public.conta_despacho_empresa · prueba: supabase/staging/sql/20261224_f2g5nn_cliente_con_su_codigo_prueba.sql
--
-- EMC3 · Ocho clientes a los que factura el despacho están en ERP10 con otro N.I.F., y por eso su código cuelga de otra ficha o de ninguna.
-- Julio, el 23/12: «Sí, son los mismos». Aquí el código de ERP10 pasa a la ficha a la que se factura, y la fila sin código que tenía esa ficha
-- se queda con la otra (o se quita, guardada entera, si no hay otra). NO cambia ningún N.I.F., ni nombres, ni empresas, ni facturas, ni archiva fichas.
-- Y otros cuatro, que tienen dos códigos con el mismo N.I.F. y por eso no se unieron solos, al que está vivo.
-- Solo ids y códigos: ni nombres ni N.I.F. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0400_f2g5nn_cliente_con_su_codigo.down.sql
create table if not exists public.conta_union_codigo_mano (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  codigo text not null,
  fila_id uuid not null,
  party_antes uuid,
  party_ahora uuid not null,
  -- La fila sin código que tenía el cliente, entera, como estaba.
  fila_suelta jsonb,
  creado_en timestamptz not null default now(),
  deshecho_en timestamptz
);
create index if not exists conta_union_codigo_mano_cuenta on public.conta_union_codigo_mano (account_id);
alter table public.conta_union_codigo_mano enable row level security;
revoke all on table public.conta_union_codigo_mano from public, anon, authenticated;
grant select, insert, update on table public.conta_union_codigo_mano to service_role;
comment on table public.conta_union_codigo_mano is
  'EMC3 · Códigos de ERP10 pasados a mano a la ficha a la que se factura, con lo de antes para deshacerlo. Solo servicio.';

do $$
declare
  v_cuenta constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  r record; n int := 0; h text; h2 text; f public.conta_despacho_empresa; s public.conta_despacho_empresa;
begin
  perform set_config('conta_crm.sin_avisos', '1', true);
  select md5(string_agg(p.id::text || coalesce(p.tax_id, '') || p.name || coalesce(p.archived_at::text, ''), ',' order by p.id)) into h from public.party p where p.account_id = v_cuenta;
  for r in
    select * from (values
      ('392', '88b0db26-418d-4efe-8af4-4ee27af75276'::uuid, 'addfb165-ca7d-4897-b1d9-6f4f5a3b217d'::uuid),
      ('530', '46707570-7e9b-4110-8740-49f9affdd686', '941915a8-1ba4-4fdb-841b-580aa7fbd881'),
      ('711', '3f1d2c1e-ce96-4140-9a82-58ed0e93089e', 'ee0c59fc-01a8-45c2-b1b8-b84a522fe548'),
      ('840', '8d24fe09-df4d-4283-bcdb-ec495de5b035', '61dc191c-d96d-48ad-884d-57bc2cb69560'),
      ('948', '1e2c7b2f-9d85-4d7e-8e6b-497cda048aab', '37d9165d-0117-4791-9531-662e5ef5e03f'),
      ('985', 'e479e16c-bc5c-4a69-818e-08e51202f85f', null),
      ('1244', '6bec7adc-6d7b-4698-be24-b5aa73e31756', 'bcbb8879-5dad-49fb-9799-b53ba0fe453a'),
      ('1353', 'f95892da-1718-47a0-88fb-dfa29986f6b4', '8d696168-fcb6-4286-9061-02e189fe5ea7'),
      -- Los cuatro que tienen dos códigos con el mismo N.I.F.: el que está vivo (los otros, 1020, 1013, 1261 y 96, están de baja o sin nada contratado).
      ('1006', '23eaa0a1-ac88-41c4-a53f-e040580936cf', null),
      ('522', '318872ba-33da-4393-b1de-b3971a7a5c48', null),
      ('1254', '67db4929-3d59-4b62-b3e3-9b6ecd3d4119', null),
      ('1096', 'd037c07e-4c9c-4feb-95b1-b11fccc0eb23', null)
    ) x(codigo, cliente, otra)
  loop
    -- En una base sin estos clientes (staging) no hay nada que hacer.
    continue when not exists (select 1 from public.party p where p.id = r.cliente and p.account_id = v_cuenta);
    select * into f from public.conta_despacho_empresa where account_id = v_cuenta and codigo = r.codigo for update;
    if f.id is null then raise exception 'EMC3: no está el código % de ERP10', r.codigo; end if;
    continue when f.party_id = r.cliente;
    if f.party_id is distinct from r.otra then raise exception 'EMC3: el código % ya no cuelga de la ficha que se midió', r.codigo; end if;
    select * into s from public.conta_despacho_empresa where account_id = v_cuenta and party_id = r.cliente for update;
    if s.id is not null and (s.codigo is not null or s.company_id is not null) then
      raise exception 'EMC3: el cliente del código % ya tiene otro código o empresa', r.codigo;
    end if;
    insert into public.conta_union_codigo_mano (account_id, codigo, fila_id, party_antes, party_ahora, fila_suelta)
    values (v_cuenta, r.codigo, f.id, r.otra, r.cliente, case when s.id is not null then to_jsonb(s) end);
    -- Una ficha, una fila: primero se suelta la del cliente.
    if s.id is not null and r.otra is null then
      delete from public.conta_despacho_empresa where id = s.id;
    elsif s.id is not null then
      update public.conta_despacho_empresa set party_id = null where id = s.id;
    end if;
    update public.conta_despacho_empresa set party_id = r.cliente, cambiado_en = now() where id = f.id;
    if s.id is not null and r.otra is not null then
      update public.conta_despacho_empresa set party_id = r.otra, cambiado_en = now() where id = s.id;
    end if;
    if not exists (select 1 from public.conta_despacho_empresa d where d.id = f.id and d.party_id = r.cliente and d.codigo = r.codigo and d.company_id is not distinct from f.company_id) then
      raise exception 'EMC3: el código % no ha quedado en su cliente', r.codigo;
    end if;
    n := n + 1;
  end loop;
  -- Ni un N.I.F., ni un nombre, ni una ficha archivada de más.
  select md5(string_agg(p.id::text || coalesce(p.tax_id, '') || p.name || coalesce(p.archived_at::text, ''), ',' order by p.id)) into h2 from public.party p where p.account_id = v_cuenta;
  if h2 is distinct from h then raise exception 'EMC3: ha cambiado alguna ficha'; end if;
  raise notice 'EMC3: % códigos en su cliente', n;
  perform set_config('conta_crm.sin_avisos', '', true);
end $$;
