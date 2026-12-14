-- supabase/migrations/20261214T2135_crm25_relaciones.sql
--
-- CRM25 · Módulo 3 del mapa del CRM (Fichas), PR 4 de 5: las RELACIONES de cada cliente y la BANDEJA DE DUPLICADOS.
-- Sobre la identidad única del #1181 (CRM21): conta_crm_duplicado ya trae las propuestas del motor (confirmar, revisar y
-- relación); aquí una persona las decide.
--
-- Qué hace:
--   1. conta_crm_relacion: quién rodea a cada cliente y con qué papel (administrador, socio con su %, administrador y
--      socio, titular de la sociedad, cónyuge, familiar, representante, empleado, lo recomendó, otro). La otra parte es
--      otra ficha de cliente (con_party) o una persona sin ficha (con_nombre). Se ven desde las dos fichas. Estado:
--      propuesta (la propone Sumied), confirmada o descartada; origen: a mano, Bitrix24 (los campos «Administrador 1–4» y
--      «Socio 1–4» con su DNI y su %) o el motor (teléfono o correo compartido). Lo descartado no vuelve a proponerse.
--      El DNI de los socios NO se guarda aquí: solo sirve para encontrar su ficha.
--   2. UNIR dos fichas que son el mismo cliente, a mano: conta_crm_unir (y _ver, en seco, por el mismo camino). Usa la
--      junta de «Migrar Cegid» tal cual (_conta_cliente_juntar, R23m: queda la ficha con contabilidad o con código de
--      Cegid; mueve la gestoría y el cobro; la otra se archiva; se deshace exacta) y además mueve lo del CRM: sus fichas
--      de Bitrix24 (conta_crm_fuente, que quedan como = 'a_mano' y el motor no pisa), tareas, notas, fichas de embudo y
--      relaciones; quita su estado estimado y apunta una nota de sistema. El rastro, en conta_crm_union, para deshacerlo
--      (conta_crm_unir_deshacer). Nunca escribe en Bitrix24: allí siguen las dos fichas.
--   3. Decidir cada propuesta: descartar (no son el mismo), volver a abrir, o convertirla en relación con su papel.
--   4. Las propuestas de Bitrix24 (conta_crm_relaciones_proponer): de cada sociedad (NIF de sociedad), sus
--      administradores y socios, buscando su ficha por DNI válido o por el nombre (si solo hay una). La llama el motor de
--      identidad en cada pasada (la 2136) y un administrador del CRM.
--   5. La bandeja para la pantalla: conta_crm_bandeja (las propuestas abiertas, con las dos fichas lado a lado).
--
-- Permisos: unir y deshacer, quien puede juntar fichas de clientes (administrador o encargado de la cuenta, como el R23m)
-- o administra el CRM. Relaciones y descartes, quien tenga «Cambiar» en su rol del CRM (no «Solo lectura»).
--
-- Solo AÑADE: dos tablas y funciones nuevas. No cambia ninguna fila ni ninguna función que exista. Nada en el camino
-- del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261214T2135_crm25_relaciones.down.sql

-- ── 1 · Las tablas ───────────────────────────────────────────────────────────────────────────────────────────────

create table if not exists public.conta_crm_relacion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  con_party uuid references public.party(id) on delete set null,
  con_nombre text,
  papel text not null check (papel in ('administrador', 'socio', 'admin_socio', 'titular', 'conyuge', 'familiar',
                                       'representante', 'empleado', 'recomendo', 'otro')),
  porcentaje numeric(5, 2) check (porcentaje is null or (porcentaje > 0 and porcentaje <= 100)),
  detalle text check (detalle is null or length(detalle) <= 500),
  estado text not null default 'confirmada' check (estado in ('propuesta', 'confirmada', 'descartada')),
  origen text not null default 'a_mano' check (origen in ('a_mano', 'bitrix', 'motor')),
  origen_clave text,
  duplicado_id uuid references public.conta_crm_duplicado(id) on delete set null,
  creado_por uuid,
  creado_at timestamptz not null default now(),
  decidido_por uuid,
  decidido_at timestamptz,
  borrado_at timestamptz,
  check (con_party is not null or nullif(btrim(coalesce(con_nombre, '')), '') is not null),
  check (con_party is distinct from party_id)
);
create unique index if not exists conta_crm_relacion_origen_key on public.conta_crm_relacion (account_id, origen_clave) where origen_clave is not null;
create index if not exists conta_crm_relacion_party_idx on public.conta_crm_relacion (party_id) where borrado_at is null;
create index if not exists conta_crm_relacion_con_idx on public.conta_crm_relacion (con_party) where con_party is not null and borrado_at is null;
create index if not exists conta_crm_relacion_propuestas_idx on public.conta_crm_relacion (account_id) where estado = 'propuesta' and borrado_at is null;
comment on table public.conta_crm_relacion is
  'CRM25 · Relaciones de un cliente: la otra parte (con_party, otra ficha; o con_nombre, persona sin ficha) ES <papel> DE party_id (p. ej. administrador de la sociedad, con su % si es socio). Propuestas de Bitrix24 o del motor, confirmadas o descartadas por una persona; lo descartado no vuelve. Se escribe solo con las funciones conta_crm_relacion_*.';

create table if not exists public.conta_crm_union (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  cliente_union_id uuid not null references public.conta_cliente_union(id),
  duplicado_id uuid references public.conta_crm_duplicado(id) on delete set null,
  queda uuid not null references public.party(id),
  se_va uuid not null references public.party(id),
  antes jsonb not null,
  resumen text not null,
  hecho_por uuid,
  hecho_por_nombre text not null,
  hecho_at timestamptz not null default now(),
  deshecho_at timestamptz,
  deshecho_por_nombre text
);
create index if not exists conta_crm_union_cuenta_idx on public.conta_crm_union (account_id, hecho_at desc);
comment on table public.conta_crm_union is
  'CRM25 · Cada unión de dos fichas de cliente hecha desde el CRM: la junta de «Migrar Cegid» (conta_cliente_union) y, en antes, lo del CRM tal como estaba (fuentes de Bitrix24, tareas, notas, fichas de embudo, relaciones, estado estimado y propuesta), para deshacerla exacta.';

alter table public.conta_crm_relacion enable row level security;
drop policy if exists conta_crm_relacion_ver on public.conta_crm_relacion;
create policy conta_crm_relacion_ver on public.conta_crm_relacion for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
alter table public.conta_crm_union enable row level security;
drop policy if exists conta_crm_union_ver on public.conta_crm_union;
create policy conta_crm_union_ver on public.conta_crm_union for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_relacion, public.conta_crm_union from anon;
revoke insert, update, delete on public.conta_crm_relacion, public.conta_crm_union from authenticated;
grant select on public.conta_crm_relacion, public.conta_crm_union to authenticated;

-- ── 2 · Ayudas ───────────────────────────────────────────────────────────────────────────────────────────────────

-- Quien llama es de la cuenta y su rol del CRM puede cambiar cosas.
create or replace function public._conta_crm25_cambia(p_cuenta uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_cuenta is null then raise exception 'CRM25: falta la cuenta.' using errcode = '22023'; end if;
  if auth.uid() is null then return; end if;
  if not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'CRM25: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  if public._conta_crm_cambio() = 'nada' then
    raise exception 'Tu rol del CRM es de solo lectura: no puedes cambiar relaciones ni propuestas.' using errcode = '42501';
  end if;
end $$;
revoke all on function public._conta_crm25_cambia(uuid) from public, anon, authenticated;

-- Quien llama puede unir fichas de cliente en esta cuenta.
create or replace function public._conta_crm25_une(p_cuenta uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_cuenta is null then raise exception 'CRM25: falta la cuenta.' using errcode = '22023'; end if;
  if auth.uid() is null then return; end if;
  if not (coalesce(public.current_user_is_admin_or_manager_of(p_cuenta), false) or coalesce(public._conta_crm_admin_de(p_cuenta), false)) then
    raise exception 'Unir fichas de clientes es de un administrador o encargado de la cuenta.' using errcode = '42501';
  end if;
end $$;
revoke all on function public._conta_crm25_une(uuid) from public, anon, authenticated;

-- La empresa con la que se junta (la junta de «Migrar Cegid» va por empresa: código de cliente y recibos). La que ya
-- cobra a alguna de las dos; si ninguna, la primera de la cuenta.
create or replace function public._conta_crm25_empresa(p_cuenta uuid, p_a uuid, p_b uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select c.id from public.company c
   where c.account_id = p_cuenta
   order by exists (select 1 from public.conta_cobro_cliente x where x.company_id = c.id and x.party_id in (p_a, p_b) and x.codigo_cliente is not null) desc,
            exists (select 1 from public.conta_cobro_cliente x where x.company_id = c.id and x.party_id in (p_a, p_b)) desc,
            c.is_active desc nulls last, c.created_at, c.id
   limit 1
$$;
revoke all on function public._conta_crm25_empresa(uuid, uuid, uuid) from public, anon, authenticated;

-- ── 3 · Unir dos fichas (el mismo cliente) ───────────────────────────────────────────────────────────────────────

create or replace function public._conta_crm25_unir(p_cuenta uuid, p_a uuid, p_b uuid, p_duplicado uuid, p_quien text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_company uuid; v_res jsonb; v_q uuid; v_s uuid; v_antes jsonb; v_id uuid := gen_random_uuid(); v_nota uuid;
  v_n_fuentes int; v_n_tareas int; v_n_notas int; v_n_reg int; v_frase text; v_nq text; v_ns text;
begin
  if p_a is null or p_b is null then raise exception 'Faltan las dos fichas.' using errcode = '22023'; end if;
  if p_a = p_b then raise exception 'Es la misma ficha.' using errcode = '22023'; end if;
  if not exists (select 1 from public.party where id = p_a and account_id = p_cuenta)
     or not exists (select 1 from public.party where id = p_b and account_id = p_cuenta) then
    raise exception 'Las dos fichas tienen que ser de esta cuenta.' using errcode = 'P0001';
  end if;
  if p_duplicado is not null and not exists (select 1 from public.conta_crm_duplicado d where d.id = p_duplicado and d.account_id = p_cuenta
                                                and d.estado = 'abierta' and p_a in (d.a_party, d.b_party) and p_b in (d.a_party, d.b_party)) then
    raise exception 'Esa propuesta ya no está abierta o no es de estas dos fichas.' using errcode = 'P0001';
  end if;
  v_company := public._conta_crm25_empresa(p_cuenta, p_a, p_b);
  if v_company is null then raise exception 'Esta cuenta no tiene ninguna empresa con la que juntar fichas.' using errcode = 'P0001'; end if;

  -- La junta de «Migrar Cegid», tal cual (decide cuál queda, mueve la gestoría y el cobro, archiva la otra).
  v_res := public._conta_cliente_juntar(v_company, p_a, p_b, 'son el mismo cliente (lo confirmó ' || p_quien || ' desde el CRM)', p_quien, false);
  v_q := (v_res -> 'queda' ->> 'id')::uuid; v_s := (v_res -> 'seVa' ->> 'id')::uuid;
  v_nq := v_res -> 'queda' ->> 'nombre'; v_ns := v_res -> 'seVa' ->> 'nombre';
  if exists (select 1 from public.conta_cliente_suspension where party_id = v_s and levantada_at is null) then
    raise exception '% está suspendido: levanta antes la suspensión o júntalas al revés.', v_ns using errcode = 'P0001';
  end if;

  -- Lo del CRM, tal como estaba.
  v_antes := jsonb_build_object(
    'fuentes', (select coalesce(jsonb_agg(jsonb_build_object('crm', f.crm, 'tipo', f.tipo, 'externo_id', f.externo_id, 'party_id', f.party_id,
                                                             'como', f.como, 'unido_at', f.unido_at)), '[]'::jsonb)
                  from public.conta_crm_fuente f where f.account_id = p_cuenta and f.party_id = v_s),
    'tareas', (select coalesce(jsonb_agg(t.id), '[]'::jsonb) from public.conta_crm_tarea t where t.account_id = p_cuenta and t.party_id = v_s),
    'notas', (select coalesce(jsonb_agg(n.id), '[]'::jsonb) from public.conta_crm_cliente_nota n where n.account_id = p_cuenta and n.party_id = v_s),
    'registros', (select coalesce(jsonb_agg(r.id), '[]'::jsonb) from public.conta_crm_registro r where r.account_id = p_cuenta and r.party_id = v_s),
    'rel_party', (select coalesce(jsonb_agg(x.id), '[]'::jsonb) from public.conta_crm_relacion x where x.account_id = p_cuenta and x.party_id = v_s),
    'rel_con', (select coalesce(jsonb_agg(x.id), '[]'::jsonb) from public.conta_crm_relacion x where x.account_id = p_cuenta and x.con_party = v_s),
    'rel_borradas', (select coalesce(jsonb_agg(x.id), '[]'::jsonb) from public.conta_crm_relacion x where x.account_id = p_cuenta and x.borrado_at is null
                       and ((x.party_id = v_s and x.con_party = v_q) or (x.party_id = v_q and x.con_party = v_s))),
    'estado', (select to_jsonb(e) from public.conta_crm_cliente_estado e where e.party_id = v_s),
    'duplicado', case when p_duplicado is not null then (select jsonb_build_object('id', d.id, 'estado', d.estado, 'decidido_at', d.decidido_at, 'decidido_por', d.decidido_por)
                                                            from public.conta_crm_duplicado d where d.id = p_duplicado) end);

  -- Se mueve a la que queda. Las fichas de Bitrix24, unidas a mano: el motor de identidad no las pisa.
  update public.conta_crm_fuente set party_id = v_q, como = 'a_mano', unido_at = now(), actualizado_at = now()
   where account_id = p_cuenta and party_id = v_s;
  get diagnostics v_n_fuentes = row_count;
  update public.conta_crm_tarea set party_id = v_q where account_id = p_cuenta and party_id = v_s;
  get diagnostics v_n_tareas = row_count;
  update public.conta_crm_cliente_nota set party_id = v_q where account_id = p_cuenta and party_id = v_s;
  get diagnostics v_n_notas = row_count;
  update public.conta_crm_registro set party_id = v_q where account_id = p_cuenta and party_id = v_s;
  get diagnostics v_n_reg = row_count;
  -- Una relación entre las dos deja de tener sentido: se borra (sin perderse). El resto pasa a la que queda.
  update public.conta_crm_relacion set borrado_at = now()
   where account_id = p_cuenta and borrado_at is null and ((party_id = v_s and con_party = v_q) or (party_id = v_q and con_party = v_s));
  update public.conta_crm_relacion set party_id = v_q where account_id = p_cuenta and party_id = v_s and con_party is distinct from v_q;
  update public.conta_crm_relacion set con_party = v_q where account_id = p_cuenta and con_party = v_s and party_id <> v_q;
  delete from public.conta_crm_cliente_estado where party_id = v_s;
  if p_duplicado is not null then
    update public.conta_crm_duplicado set estado = 'aceptada', decidido_at = now(), decidido_por = auth.uid() where id = p_duplicado;
  end if;

  v_frase := format('Unidas: queda %s; %s se archiva.', v_nq, v_ns)
    || case when v_n_fuentes + v_n_tareas + v_n_notas + v_n_reg > 0
            then ' Del CRM pasa a la que queda: ' || concat_ws(', ',
                   case when v_n_fuentes > 0 then v_n_fuentes || ' ficha' || case when v_n_fuentes > 1 then 's' else '' end || ' de Bitrix24' end,
                   case when v_n_reg > 0 then v_n_reg || ' de embudo' end,
                   case when v_n_tareas > 0 then v_n_tareas || ' tarea' || case when v_n_tareas > 1 then 's' else '' end end,
                   case when v_n_notas > 0 then v_n_notas || ' nota' || case when v_n_notas > 1 then 's' else '' end end) || '.'
            else '' end;
  insert into public.conta_crm_cliente_nota (account_id, party_id, tipo, texto, autor_id)
  values (p_cuenta, v_q, 'sistema', format('%s unió esta ficha con «%s» (el mismo cliente). %s En Bitrix24 siguen las dos fichas.', p_quien, v_ns, v_res ->> 'frase'), auth.uid())
  returning id into v_nota;
  v_antes := v_antes || jsonb_build_object('nota_sistema', v_nota);

  insert into public.conta_crm_union (id, account_id, cliente_union_id, duplicado_id, queda, se_va, antes, resumen, hecho_por, hecho_por_nombre)
  values (v_id, p_cuenta, (v_res ->> 'union')::uuid, p_duplicado, v_q, v_s, v_antes, v_frase, auth.uid(), p_quien);

  return v_res || jsonb_build_object('crmUnion', v_id, 'crm', jsonb_build_object('fuentes', v_n_fuentes, 'registros', v_n_reg, 'tareas', v_n_tareas,
                                                                                 'notas', v_n_notas),
                                     'fraseCrm', v_frase);
end $$;
revoke all on function public._conta_crm25_unir(uuid, uuid, uuid, uuid, text) from public, anon, authenticated;

-- Lo que pasaría, sin que pase: el mismo camino y se deshace al acabar. Si no se puede, {puede:false, porque}.
create or replace function public.conta_crm_unir_ver(p_cuenta uuid, p_a uuid, p_b uuid, p_duplicado uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_res jsonb;
begin
  perform public._conta_crm25_une(p_cuenta);
  begin
    v_res := public._conta_crm25_unir(p_cuenta, p_a, p_b, p_duplicado, coalesce(public.conta_nombre_actor(), 'Sumied'));
    raise exception using errcode = 'CRM25', message = v_res::text;
  exception
    when sqlstate 'CRM25' then v_res := sqlerrm::jsonb;
    when sqlstate 'P0001' or sqlstate '22023' or sqlstate 'P0002' or sqlstate '23505' then return jsonb_build_object('puede', false, 'porque', sqlerrm);
  end;
  return (v_res - 'union' - 'crmUnion') || jsonb_build_object('puede', true);
end $$;
comment on function public.conta_crm_unir_ver(uuid, uuid, uuid, uuid) is 'CRM25 · Unir dos fichas del mismo cliente: lo que pasaría (cuál queda y por qué, lo que pasa a ella, lo del CRM y los avisos), sin que pase. Administrador o encargado.';
revoke all on function public.conta_crm_unir_ver(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.conta_crm_unir_ver(uuid, uuid, uuid, uuid) to authenticated;

create or replace function public.conta_crm_unir(p_cuenta uuid, p_a uuid, p_b uuid, p_duplicado uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_crm25_une(p_cuenta);
  return public._conta_crm25_unir(p_cuenta, p_a, p_b, p_duplicado, coalesce(public.conta_nombre_actor(), 'Sumied'));
end $$;
comment on function public.conta_crm_unir(uuid, uuid, uuid, uuid) is 'CRM25 · Une dos fichas del mismo cliente (la junta de «Migrar Cegid» y lo del CRM). Nunca escribe en Bitrix24. Administrador o encargado.';
revoke all on function public.conta_crm_unir(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.conta_crm_unir(uuid, uuid, uuid, uuid) to authenticated;

-- Deshacer: primero la junta de «Migrar Cegid» (que comprueba que nada ha cambiado), después lo del CRM, como estaba.
create or replace function public.conta_crm_unir_deshacer(p_cuenta uuid, p_union uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.conta_crm_union; v_quien text := coalesce(public.conta_nombre_actor(), 'Sumied'); v_res jsonb; f jsonb;
begin
  perform public._conta_crm25_une(p_cuenta);
  select * into u from public.conta_crm_union where id = p_union and account_id = p_cuenta for update;
  if u.id is null then raise exception 'Esa unión no está.' using errcode = 'P0002'; end if;
  if u.deshecho_at is not null then raise exception 'Esa unión ya está deshecha.' using errcode = '22023'; end if;
  v_res := public._conta_cliente_juntar_deshacer(u.cliente_union_id, v_quien);

  for f in select * from jsonb_array_elements(u.antes -> 'fuentes') loop
    update public.conta_crm_fuente set party_id = (f ->> 'party_id')::uuid, como = f ->> 'como', unido_at = (f ->> 'unido_at')::timestamptz, actualizado_at = now()
     where account_id = p_cuenta and crm = f ->> 'crm' and tipo = f ->> 'tipo' and externo_id = f ->> 'externo_id' and party_id = u.queda;
  end loop;
  update public.conta_crm_tarea set party_id = u.se_va where account_id = p_cuenta and party_id = u.queda
     and id in (select (x #>> '{}')::uuid from jsonb_array_elements(u.antes -> 'tareas') x);
  update public.conta_crm_cliente_nota set party_id = u.se_va where account_id = p_cuenta and party_id = u.queda
     and id in (select (x #>> '{}')::uuid from jsonb_array_elements(u.antes -> 'notas') x);
  update public.conta_crm_registro set party_id = u.se_va where account_id = p_cuenta and party_id = u.queda
     and id in (select (x #>> '{}')::uuid from jsonb_array_elements(u.antes -> 'registros') x);
  update public.conta_crm_relacion set party_id = u.se_va where account_id = p_cuenta and party_id = u.queda
     and id in (select (x #>> '{}')::uuid from jsonb_array_elements(u.antes -> 'rel_party') x);
  update public.conta_crm_relacion set con_party = u.se_va where account_id = p_cuenta and con_party = u.queda
     and id in (select (x #>> '{}')::uuid from jsonb_array_elements(u.antes -> 'rel_con') x);
  update public.conta_crm_relacion set borrado_at = null where account_id = p_cuenta
     and id in (select (x #>> '{}')::uuid from jsonb_array_elements(u.antes -> 'rel_borradas') x);
  if jsonb_typeof(u.antes -> 'estado') = 'object' then
    insert into public.conta_crm_cliente_estado select * from jsonb_populate_record(null::public.conta_crm_cliente_estado, u.antes -> 'estado')
    on conflict (party_id) do nothing;
  end if;
  if jsonb_typeof(u.antes -> 'duplicado') = 'object' then
    update public.conta_crm_duplicado set estado = u.antes -> 'duplicado' ->> 'estado', decidido_at = (u.antes -> 'duplicado' ->> 'decidido_at')::timestamptz,
           decidido_por = (u.antes -> 'duplicado' ->> 'decidido_por')::uuid
     where id = (u.antes -> 'duplicado' ->> 'id')::uuid;
  end if;
  update public.conta_crm_cliente_nota set borrado_at = now() where id = (u.antes ->> 'nota_sistema')::uuid;
  update public.conta_crm_union set deshecho_at = now(), deshecho_por_nombre = v_quien where id = u.id;
  return v_res || jsonb_build_object('crmUnion', u.id);
end $$;
comment on function public.conta_crm_unir_deshacer(uuid, uuid) is 'CRM25 · Deshace una unión hecha desde el CRM: las dos fichas como estaban, también lo del CRM. Administrador o encargado.';
revoke all on function public.conta_crm_unir_deshacer(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_unir_deshacer(uuid, uuid) to authenticated;

-- ── 4 · Decidir una propuesta ────────────────────────────────────────────────────────────────────────────────────

-- No son el mismo cliente (ni tienen relación): la propuesta se cierra y el motor no la vuelve a abrir.
create or replace function public.conta_crm_duplicado_descartar(p_cuenta uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_crm25_cambia(p_cuenta);
  update public.conta_crm_duplicado set estado = 'descartada', decidido_at = now(), decidido_por = auth.uid()
   where id = p_id and account_id = p_cuenta and estado = 'abierta';
  if not found then raise exception 'Esa propuesta ya no está abierta.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.conta_crm_duplicado_descartar(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_duplicado_descartar(uuid, uuid) to authenticated;

-- Deshacer un descarte (o una relación hecha desde la propuesta): vuelve a la bandeja.
create or replace function public.conta_crm_duplicado_reabrir(p_cuenta uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_crm25_cambia(p_cuenta);
  if exists (select 1 from public.conta_crm_union where duplicado_id = p_id and deshecho_at is null) then
    raise exception 'Esa propuesta acabó en una unión: deshaz la unión.' using errcode = 'P0001';
  end if;
  update public.conta_crm_relacion set borrado_at = now() where account_id = p_cuenta and duplicado_id = p_id and borrado_at is null;
  update public.conta_crm_duplicado set estado = 'abierta', decidido_at = null, decidido_por = null
   where id = p_id and account_id = p_cuenta and estado <> 'abierta';
  if not found then raise exception 'Esa propuesta ya está abierta.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.conta_crm_duplicado_reabrir(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_duplicado_reabrir(uuid, uuid) to authenticated;

-- ── 5 · Relaciones ───────────────────────────────────────────────────────────────────────────────────────────────

-- Crear (p_id null) o cambiar una relación. Cambiar una propuesta la confirma. Devuelve su id.
create or replace function public.conta_crm_relacion_guardar(p_cuenta uuid, p_id uuid, p_party uuid, p_con_party uuid, p_con_nombre text,
                                                            p_papel text, p_porcentaje numeric default null, p_detalle text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_nombre text := nullif(btrim(coalesce(p_con_nombre, '')), ''); v_det text := nullif(btrim(coalesce(p_detalle, '')), '');
begin
  perform public._conta_crm25_cambia(p_cuenta);
  if p_papel is null or p_papel not in ('administrador', 'socio', 'admin_socio', 'titular', 'conyuge', 'familiar', 'representante', 'empleado', 'recomendo', 'otro') then
    raise exception 'Elige qué papel tiene.' using errcode = '22023';
  end if;
  if p_porcentaje is not null and p_papel not in ('socio', 'admin_socio') then
    raise exception 'El porcentaje es solo de los socios.' using errcode = '22023';
  end if;
  if p_porcentaje is not null and (p_porcentaje <= 0 or p_porcentaje > 100) then raise exception 'El porcentaje va de 0 a 100.' using errcode = '22023'; end if;
  if p_con_party is null and v_nombre is null then raise exception 'Elige otra ficha de cliente o escribe el nombre de la persona.' using errcode = '22023'; end if;
  if p_con_party is not null and p_con_party = p_party then raise exception 'Una ficha no se relaciona consigo misma.' using errcode = '22023'; end if;
  if not exists (select 1 from public.party where id = p_party and account_id = p_cuenta) then raise exception 'Ese cliente no es de esta cuenta.' using errcode = 'P0002'; end if;
  if p_con_party is not null and not exists (select 1 from public.party where id = p_con_party and account_id = p_cuenta and archived_at is null) then
    raise exception 'La otra ficha no es de esta cuenta o está archivada.' using errcode = 'P0002';
  end if;
  if p_id is null then
    if exists (select 1 from public.conta_crm_relacion where account_id = p_cuenta and borrado_at is null and estado <> 'descartada' and papel = p_papel
                and ((party_id = p_party and con_party = p_con_party) or (party_id = p_con_party and con_party = p_party)
                     or (party_id = p_party and p_con_party is null and con_party is null and lower(con_nombre) = lower(v_nombre)))) then
      raise exception 'Esa relación ya está apuntada.' using errcode = '23505';
    end if;
    insert into public.conta_crm_relacion (account_id, party_id, con_party, con_nombre, papel, porcentaje, detalle, estado, origen, creado_por, decidido_por, decidido_at)
    values (p_cuenta, p_party, p_con_party, case when p_con_party is null then v_nombre end, p_papel, p_porcentaje, v_det, 'confirmada', 'a_mano', auth.uid(), auth.uid(), now())
    returning id into v_id;
  else
    update public.conta_crm_relacion
       set con_party = p_con_party, con_nombre = case when p_con_party is null then v_nombre else con_nombre end, papel = p_papel, porcentaje = p_porcentaje,
           detalle = v_det, estado = 'confirmada', decidido_por = auth.uid(), decidido_at = now()
     where id = p_id and account_id = p_cuenta and borrado_at is null and p_party in (party_id, con_party)
    returning id into v_id;
    if v_id is null then raise exception 'Esa relación ya no está.' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;
revoke all on function public.conta_crm_relacion_guardar(uuid, uuid, uuid, uuid, text, text, numeric, text) from public, anon;
grant execute on function public.conta_crm_relacion_guardar(uuid, uuid, uuid, uuid, text, text, numeric, text) to authenticated;

-- Confirmar o descartar una propuesta tal como está (lo descartado no vuelve a proponerse).
create or replace function public.conta_crm_relacion_decidir(p_cuenta uuid, p_id uuid, p_confirmar boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_crm25_cambia(p_cuenta);
  update public.conta_crm_relacion set estado = case when p_confirmar then 'confirmada' else 'descartada' end, decidido_por = auth.uid(), decidido_at = now()
   where id = p_id and account_id = p_cuenta and borrado_at is null and estado = 'propuesta';
  if not found then raise exception 'Esa propuesta ya está decidida.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.conta_crm_relacion_decidir(uuid, uuid, boolean) from public, anon;
grant execute on function public.conta_crm_relacion_decidir(uuid, uuid, boolean) to authenticated;

-- Quitar una relación (sin perderse). Una de Bitrix24 o del motor queda descartada: no vuelve a proponerse.
create or replace function public.conta_crm_relacion_borrar(p_cuenta uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_crm25_cambia(p_cuenta);
  update public.conta_crm_relacion
     set borrado_at = case when origen = 'a_mano' then now() end,
         estado = case when origen = 'a_mano' then estado else 'descartada' end, decidido_por = auth.uid(), decidido_at = now()
   where id = p_id and account_id = p_cuenta and borrado_at is null;
  if not found then raise exception 'Esa relación ya no está.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.conta_crm_relacion_borrar(uuid, uuid) from public, anon;
grant execute on function public.conta_crm_relacion_borrar(uuid, uuid) to authenticated;

-- Una propuesta del motor (teléfono o correo compartido) pasa a relación con su papel. Si una de las dos es sociedad,
-- la relación se apunta en la sociedad (la persona ES administradora, socia o titular DE la sociedad).
create or replace function public.conta_crm_duplicado_relacionar(p_cuenta uuid, p_id uuid, p_papel text, p_porcentaje numeric default null, p_detalle text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare d public.conta_crm_duplicado; v_party uuid; v_con uuid; v_id uuid;
begin
  perform public._conta_crm25_cambia(p_cuenta);
  select * into d from public.conta_crm_duplicado where id = p_id and account_id = p_cuenta for update;
  if d.id is null or d.estado <> 'abierta' then raise exception 'Esa propuesta ya no está abierta.' using errcode = 'P0002'; end if;
  if d.a_party is null or d.b_party is null or d.a_party = d.b_party then raise exception 'Una de las dos no tiene ficha de cliente: dala de alta antes.' using errcode = 'P0001'; end if;
  if public._conta_nif_clase((select tax_id from public.party where id = d.b_party)) in ('cif', 'klm')
     and public._conta_nif_clase((select tax_id from public.party where id = d.a_party)) not in ('cif', 'klm') then
    v_party := d.b_party; v_con := d.a_party;
  else
    v_party := d.a_party; v_con := d.b_party;
  end if;
  v_id := public.conta_crm_relacion_guardar(p_cuenta, null, v_party, v_con, null, p_papel, p_porcentaje, coalesce(nullif(btrim(coalesce(p_detalle, '')), ''), d.motivo));
  update public.conta_crm_relacion set origen = 'motor', origen_clave = 'duplicado:' || d.id, duplicado_id = d.id where id = v_id;
  update public.conta_crm_duplicado set estado = 'aceptada', decidido_at = now(), decidido_por = auth.uid() where id = d.id;
  return v_id;
end $$;
revoke all on function public.conta_crm_duplicado_relacionar(uuid, uuid, text, numeric, text) from public, anon;
grant execute on function public.conta_crm_duplicado_relacionar(uuid, uuid, text, numeric, text) to authenticated;

-- ── 6 · Las propuestas de Bitrix24: administradores y socios de cada sociedad ────────────────────────────────────

create or replace function public.conta_crm_relaciones_proponer(p_cuenta uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if p_cuenta is null then raise exception 'CRM25: falta la cuenta.' using errcode = '22023'; end if;
  if auth.uid() is not null and not coalesce(public._conta_crm_admin_de(p_cuenta), false) then
    raise exception 'CRM25: solo un administrador del CRM de esta cuenta puede recalcular las propuestas.' using errcode = '42501';
  end if;
  with soc as (
    -- Las sociedades de Bitrix24 unidas a un cliente (NIF de sociedad).
    select f.externo_id, f.party_id, c.datos
      from public.conta_crm_fuente f
      join public.conta_crm_bitrix_crudo c on c.account_id = f.account_id and c.tipo = 'company' and c.bitrix_id = f.externo_id
     where f.account_id = p_cuenta and f.crm = 'bitrix24' and f.tipo = 'company' and f.borrado_externo_at is null
       and f.party_id is not null and public._conta_nif_clase(f.nif) in ('cif', 'klm')
  ), k(n, admin, socio, dni, pct) as (
    values (1, 'UF_CRM_67DAAFF2AD289', 'UF_CRM_67BF42779196E', 'UF_CRM_67BF4277D3AAC', 'UF_CRM_6911DE1D878C7'),
           (2, 'UF_CRM_67DAAFF34645B', 'UF_CRM_67BF42781AAE7', 'UF_CRM_67BF42783265A', 'UF_CRM_6911DE1DF3137'),
           (3, 'UF_CRM_67DAAFF3BF362', 'UF_CRM_67BF427888CC0', 'UF_CRM_67BF4278AA817', 'UF_CRM_6911DE1E2748A'),
           (4, 'UF_CRM_67DAAFF41FBEB', 'UF_CRM_67BF4279EF354', 'UF_CRM_67BF427A184D9', 'UF_CRM_6911DE1E50F62')
  ), crudo as (
    select s.externo_id, s.party_id, k.n,
           nullif(btrim(s.datos ->> k.admin), '') as admin,
           nullif(btrim(s.datos ->> k.socio), '') as socio,
           case when public._conta_crm_nif_estado(s.datos ->> k.dni) = 'valido' then public.party_nif(s.datos ->> k.dni) end as dni,
           nullif(regexp_replace(replace(coalesce(s.datos ->> k.pct, ''), ',', '.'), '[^0-9.]', '', 'g'), '') as pct_txt
      from soc s cross join k
  ), personas as (
    -- Socio k con su DNI y su %; el administrador k es la misma persona si no hay nombre de socio o si se llaman igual.
    select externo_id, party_id, n, 'admin_socio' as papel, coalesce(socio, admin) as nombre, dni, pct_txt
      from crudo where admin is not null and (socio is null or public._conta_crm_clave_nombre(socio) = public._conta_crm_clave_nombre(admin))
                   and (socio is not null or dni is not null or pct_txt is not null)
    union all
    select externo_id, party_id, n, 'administrador', admin, null, null
      from crudo where admin is not null and not (socio is null or public._conta_crm_clave_nombre(socio) = public._conta_crm_clave_nombre(admin))
    union all
    select externo_id, party_id, n, 'administrador', admin, null, null
      from crudo where admin is not null and socio is null and dni is null and pct_txt is null
    union all
    select externo_id, party_id, n, 'socio', socio, dni, pct_txt
      from crudo where socio is not null and (admin is null or public._conta_crm_clave_nombre(socio) <> public._conta_crm_clave_nombre(admin))
  ), con as (
    select p.*,
           coalesce(
             (select x.id from public.party x where x.account_id = p_cuenta and x.archived_at is null and p.dni is not null and x.tax_id = p.dni and x.id <> p.party_id limit 1),
             (select min(f.party_id::text)::uuid from public.conta_crm_fuente f
               where f.account_id = p_cuenta and f.tipo in ('company', 'contact') and f.borrado_externo_at is null and f.party_id is not null
                 and f.party_id <> p.party_id and f.clave_nombre = public._conta_crm_clave_nombre(p.nombre)
              having count(distinct f.party_id) = 1)) as con_party,
           case when p.pct_txt ~ '^[0-9]+(\.[0-9]+)?$' and p.pct_txt::numeric > 0 and p.pct_txt::numeric <= 100 then round(p.pct_txt::numeric, 2) end as pct
      from personas p
     where public._conta_crm_clave_nombre(p.nombre) is not null
  ), ins as (
    insert into public.conta_crm_relacion as r (account_id, party_id, con_party, con_nombre, papel, porcentaje, detalle, estado, origen, origen_clave)
    select p_cuenta, c.party_id, c.con_party, initcap(lower(c.nombre)), c.papel, case when c.papel in ('socio', 'admin_socio') then c.pct end,
           case c.papel when 'admin_socio' then 'Bitrix24: administrador y socio ' when 'socio' then 'Bitrix24: socio ' else 'Bitrix24: administrador ' end || c.n,
           'propuesta', 'bitrix', 'bitrix:company:' || c.externo_id || ':' || c.papel || ':' || c.n
      from con c
    on conflict (account_id, origen_clave) where origen_clave is not null do update
       set party_id = excluded.party_id, con_party = excluded.con_party, con_nombre = excluded.con_nombre, porcentaje = excluded.porcentaje, detalle = excluded.detalle
     where r.estado = 'propuesta' and r.borrado_at is null
       and (r.party_id, r.con_party, r.con_nombre, r.porcentaje, r.detalle) is distinct from
           (excluded.party_id, excluded.con_party, excluded.con_nombre, excluded.porcentaje, excluded.detalle)
    returning 1
  )
  select count(*) into v_n from ins;
  return v_n;
end $$;
comment on function public.conta_crm_relaciones_proponer(uuid) is 'CRM25 · Propone las relaciones que dice Bitrix24 (administradores y socios de cada sociedad, con su %), buscando su ficha por DNI válido o por el nombre. Solo propone: lo decide una persona. Nunca escribe en Bitrix24.';
revoke all on function public.conta_crm_relaciones_proponer(uuid) from public, anon;
grant execute on function public.conta_crm_relaciones_proponer(uuid) to authenticated, service_role;

-- ── 7 · La bandeja: las propuestas abiertas, con las dos fichas lado a lado ──────────────────────────────────────

create or replace function public._conta_crm25_lado(p_cuenta uuid, p_party uuid, p_fuente text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'party', p.id, 'nombre', coalesce(p.name, f.nombre), 'nif', coalesce(p.tax_id, f.nif), 'archivada', p.archived_at is not null,
    'correo', f.correo, 'telefono', f.telefono, 'url', f.url, 'creado', f.creado_externo, 'externo', f.externo_id,
    'estado', e.estado, 'revisar', e.revisar, 'cobroAlMes', e.cobro_al_mes, 'soloRenta', e.solo_renta, 'fuentes', e.fuentes,
    'codigo', (select min(c.codigo_cliente) from public.conta_cobro_cliente c where c.party_id = p.id),
    'contabilidad', case when p.id is not null then public._conta_cliente_contabilidad(p.id) > 0 else false end)
  from (select 1) uno
  left join public.party p on p.id = p_party and p.account_id = p_cuenta
  left join public.conta_crm_fuente f on f.account_id = p_cuenta and f.crm = 'bitrix24' and p_fuente is not null
        and f.tipo = split_part(p_fuente, ':', 1) and f.externo_id = split_part(p_fuente, ':', 2)
  left join public.conta_crm_cliente_estado e on e.party_id = p.id
$$;
revoke all on function public._conta_crm25_lado(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.conta_crm_bandeja(p_cuenta uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if p_cuenta is null then raise exception 'CRM25: falta la cuenta.' using errcode = '22023'; end if;
  if auth.uid() is not null and not coalesce(p_cuenta = any (public.current_user_account_ids()::uuid[]), false) then
    raise exception 'CRM25: esta cuenta no es tuya.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'duplicados', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'clase', d.clase, 'motivo', d.motivo, 'papel', d.papel, 'detectado', d.detectado_at,
                                                                 'a', public._conta_crm25_lado(p_cuenta, d.a_party, d.a_fuente),
                                                                 'b', public._conta_crm25_lado(p_cuenta, d.b_party, d.b_fuente))
                                               order by case d.clase when 'confirmar' then 0 when 'revisar' then 1 else 2 end, d.detectado_at desc, d.id)
                              from public.conta_crm_duplicado d
                             where d.account_id = p_cuenta and d.estado = 'abierta' and d.ya_no_at is null), '[]'::jsonb),
    'relaciones', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'papel', r.papel, 'porcentaje', r.porcentaje, 'detalle', r.detalle, 'origen', r.origen,
                                                                 'party', r.party_id, 'nombre', p.name, 'nif', p.tax_id,
                                                                 'conParty', r.con_party, 'conNombre', coalesce(q.name, r.con_nombre), 'conNif', q.tax_id)
                                               order by p.name, r.origen_clave)
                              from public.conta_crm_relacion r
                              join public.party p on p.id = r.party_id and p.archived_at is null
                              left join public.party q on q.id = r.con_party
                             where r.account_id = p_cuenta and r.estado = 'propuesta' and r.borrado_at is null), '[]'::jsonb),
    'uniones', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'resumen', u.resumen, 'quien', u.hecho_por_nombre, 'at', u.hecho_at, 'queda', u.queda,
                                                              'deshecha', u.deshecho_at is not null) order by u.hecho_at desc)
                           from (select * from public.conta_crm_union where account_id = p_cuenta order by hecho_at desc limit 20) u), '[]'::jsonb),
    'decididas', jsonb_build_object(
      'unidas', (select count(*) from public.conta_crm_union where account_id = p_cuenta and deshecho_at is null),
      'descartadas', (select count(*) from public.conta_crm_duplicado where account_id = p_cuenta and estado = 'descartada'),
      'relaciones', (select count(*) from public.conta_crm_relacion where account_id = p_cuenta and estado = 'confirmada' and borrado_at is null)));
end $$;
comment on function public.conta_crm_bandeja(uuid) is 'CRM25 · La bandeja de duplicados y relaciones: propuestas abiertas (con las dos fichas lado a lado), relaciones propuestas por Bitrix24 y las últimas uniones. Gente de la cuenta.';
revoke all on function public.conta_crm_bandeja(uuid) from public, anon;
grant execute on function public.conta_crm_bandeja(uuid) to authenticated;
