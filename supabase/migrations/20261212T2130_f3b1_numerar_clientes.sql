-- supabase/migrations/20261212T2130_f3b1_numerar_clientes.sql
--
-- F3b-1 · 1 de 2 · EL NÚMERO DE CLIENTE LO DA SUMIED, Y COINCIDE CON EL DE CEGID (decisión de Julio, 12/12 21:19).
--   1. La ficha de Sumied (conta_cobro_cliente.codigo_cliente) es la que manda.
--   2. Si el cliente está en Cegid (la copia conta_cegid_cliente, por el NIF normalizado: compras_nif_norm), su número en Sumied
--      es EL MISMO. Una ficha que ya tiene número y en Cegid el mismo NIF tiene otro, no se cambia sola: sale como hallazgo.
--   3. Si no está en Cegid, el siguiente libre: por encima del más alto de Sumied y del más alto leído de Cegid de esa empresa,
--      sin pisar una subcuenta (430 + número) que ya exista ni un número que exista en Cegid. Los números de Cegid apuntados en
--      conta_cegid_numero_no_cuenta (una ficha de pruebas, un número suelto) no cuentan para el más alto (Julio, 12/12 22:16; los
--      dos de la autónoma, el 99999 y el 12300, van aquí con su motivo). Si no cabe en la subcuenta (8 cifras: 430 + 5), no se numera y se dice.
--   4. Un NIF a una letra o cifra de uno de Cegid (una cambiada, una de más o de menos, dos vecinas al revés) NO recibe número
--      nuevo: «posible el mismo», y decide una persona.
--   5. Numerar es una acción con su registro (conta_cliente_numeracion: quién, cuándo, qué número, por qué y en qué tanda). Lo que
--      ya tiene número no se toca (el update lleva «codigo_cliente is null»).
-- Sin NIF en la ficha no se puede saber si está en Cegid: no se numera («Le falta el NIF en la ficha»). Y una ficha cuyo cliente de
-- GoCardless ya está en otra ficha con número (el mismo cliente dos veces) tampoco: decide una persona.
-- AÑADE: dos tablas (la de números que no cuentan, con las dos filas de la autónoma) y siete funciones nuevas. No cambia ninguna
-- función que exista ni toca filas de lo que ya existe al aplicarse: numerar es una
-- acción que se lanza después (conta_clientes_numerar), con su deshacer (conta_clientes_numerar_deshacer). Nada en el camino
-- del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261212T2130_f3b1_numerar_clientes.down.sql

create table if not exists public.conta_cliente_numeracion (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.accounts(id) on delete cascade,
  company_id  uuid not null references public.company(id) on delete cascade,
  party_id    uuid not null references public.party(id) on delete cascade,
  codigo      integer not null check (codigo > 0),
  como        text not null check (como in ('cegid', 'nuevo')),
  lote        uuid not null,
  quien       text,
  quien_id    uuid,
  at          timestamptz not null default now(),
  deshecho_at timestamptz,
  deshecho_por text
);
create index if not exists conta_cliente_numeracion_lote on public.conta_cliente_numeracion (company_id, lote);
create index if not exists conta_cliente_numeracion_ficha on public.conta_cliente_numeracion (company_id, party_id);
comment on table public.conta_cliente_numeracion is
  'F3b-1 · Cada número de cliente que ha dado Sumied a una ficha (conta_cobro_cliente.codigo_cliente): el de Cegid (como = cegid) o el siguiente libre (como = nuevo), quién, cuándo y en qué tanda (lote). Nunca se borra: deshacer se apunta.';
alter table public.conta_cliente_numeracion enable row level security;
drop policy if exists conta_cliente_numeracion_leer on public.conta_cliente_numeracion;
create policy conta_cliente_numeracion_leer on public.conta_cliente_numeracion for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cliente_numeracion from anon;
grant select on public.conta_cliente_numeracion to authenticated;
grant all on public.conta_cliente_numeracion to service_role;

-- Los números de Cegid que NO cuentan para buscar el más alto (decisión de Julio, 12/12 22:16): una ficha de pruebas o un número
-- suelto muy por encima del resto que, contado, dejaría sin sitio en la subcuenta a los clientes nuevos. Por empresa, con su
-- motivo y quién lo puso. Siguen siendo de Cegid: el siguiente libre nunca cae en un número que exista en Cegid.
create table if not exists public.conta_cegid_numero_no_cuenta (
  company_id  uuid not null references public.company(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  codigo      integer not null check (codigo > 0),
  motivo      text not null check (length(btrim(motivo)) between 1 and 300),
  quien       text not null check (length(btrim(quien)) > 0),
  at          timestamptz not null default now(),
  primary key (company_id, codigo)
);
comment on table public.conta_cegid_numero_no_cuenta is
  'F3b-1 · Números de cliente de Cegid que no cuentan para buscar el más alto al numerar (_conta_cliente_siguiente): por empresa, con su motivo y quién lo puso. El siguiente libre tampoco cae en ellos.';
alter table public.conta_cegid_numero_no_cuenta enable row level security;
drop policy if exists conta_cegid_numero_no_cuenta_leer on public.conta_cegid_numero_no_cuenta;
create policy conta_cegid_numero_no_cuenta_leer on public.conta_cegid_numero_no_cuenta for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cegid_numero_no_cuenta from anon;
grant select on public.conta_cegid_numero_no_cuenta to authenticated;
grant all on public.conta_cegid_numero_no_cuenta to service_role;
-- Los dos de la autónoma (Julio, 12/12 22:16): con ellos, el más alto de su Cegid sería el 99999 y ningún cliente nuevo cabría.
-- Solo si la empresa existe (en staging no está); se puede pasar dos veces.
insert into public.conta_cegid_numero_no_cuenta (company_id, account_id, codigo, motivo, quien)
select c.id, c.account_id, x.codigo, x.motivo, 'Julio (12/12/2026 22:16)' from public.company c,
  (values (99999, 'Ficha de pruebas de Cegid («EMPRESA DE PRUEBAS»): no es un cliente.'),
          (12300, 'Número suelto muy por encima del resto: no marca la numeración.')) x(codigo, motivo)
 where c.id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
on conflict (company_id, codigo) do nothing;

-- Dos NIF a un paso: una letra o cifra cambiada, una de más o de menos, o dos vecinas al revés. Iguales o vacíos: no.
create or replace function public._conta_nif_a_un_paso(a text, b text)
returns boolean language plpgsql immutable set search_path to 'public' as $$
declare la int := length(coalesce(a, '')); lb int := length(coalesce(b, '')); i int; d int := 0; p int := 0;
begin
  if la = 0 or lb = 0 or a = b or abs(la - lb) > 1 then return false; end if;
  if la = lb then
    for i in 1 .. la loop
      if substr(a, i, 1) <> substr(b, i, 1) then d := d + 1; if p = 0 then p := i; end if; end if;
    end loop;
    if d = 1 then return true; end if;
    return d = 2 and p < la and substr(a, p, 1) = substr(b, p + 1, 1) and substr(a, p + 1, 1) = substr(b, p, 1)
           and substr(a, p + 2) = substr(b, p + 2);
  end if;
  if la < lb then return public._conta_nif_a_un_paso(b, a); end if;
  for i in 1 .. la loop
    if left(a, i - 1) || substr(a, i + 1) = b then return true; end if;
  end loop;
  return false;
end $$;

-- Cuántas cifras caben en el número de un cliente: las de su subcuenta menos las del prefijo (8 − 3 = 5 en QBO y en la autónoma).
create or replace function public._conta_cliente_cifras(p_company uuid)
returns integer language sql stable security definer set search_path to 'public' as $$
  select coalesce((select length(a.code) from public.company_account a where a.company_id = p_company limit 1), 8)
         - length(coalesce(public._conta_cobro_ajustes(p_company)->>'prefijo_cliente', '430'))
$$;

-- El siguiente número libre (punto 3): por encima del más alto de Sumied y del más alto leído de Cegid, sin una subcuenta que ya
-- exista con ese número. null si no cabe en la subcuenta.
create or replace function public._conta_cliente_siguiente(p_company uuid)
returns integer language plpgsql stable security definer set search_path to 'public' as $$
declare v_pre text := coalesce(public._conta_cobro_ajustes(p_company)->>'prefijo_cliente', '430'); v_d int := public._conta_cliente_cifras(p_company);
        v int; v_max int := (10 ^ v_d)::int - 1;
begin
  v := greatest(coalesce((select max(codigo_cliente) from public.conta_cobro_cliente where company_id = p_company), 0),
                coalesce((select max(g.codigo) from public.conta_cegid_cliente g where g.company_id = p_company
                           and not exists (select 1 from public.conta_cegid_numero_no_cuenta n where n.company_id = g.company_id and n.codigo = g.codigo)), 0)) + 1;
  -- Sin pisar una subcuenta que exista ni un número que exista en Cegid (también los que no cuentan para el más alto).
  while v <= v_max and (exists (select 1 from public.company_account where company_id = p_company and code = v_pre || lpad(v::text, v_d, '0'))
                        or exists (select 1 from public.conta_cegid_cliente where company_id = p_company and codigo = v)) loop
    v := v + 1;
  end loop;
  return case when v <= v_max then v end;
end $$;

-- Qué le toca a una ficha (sin escribir nada): su clase, el número que le daría Sumied y los clientes de Cegid que lo explican.
--   tiene_numero (con «distinto_de_cegid» si en Cegid su NIF tiene otro número), sin_nif, otra_ficha_gc (su cliente de GoCardless
--   ya está en otra ficha con número), varios_en_cegid, numero_de_otra_ficha, subcuenta_de_otro, coincide_cegid, posible_el_mismo,
--   nuevo, no_cabe. Con el motivo en palabras de oficina.
create or replace function public._conta_cliente_clase(p_company uuid, p_party uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare v_cod int; v_nif text; v_cods int[]; v_cerca int[]; v_otra uuid; v_sig int; v_pre text; v_d int;
begin
  select c.codigo_cliente, public.compras_nif_norm(p.tax_id) into v_cod, v_nif
    from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = c.account_id
   where c.company_id = p_company and c.party_id = p_party;
  if not found then return jsonb_build_object('clase', 'sin_ficha', 'motivo', 'No tiene ficha de cliente en esta empresa.'); end if;
  if v_nif is not null then
    select array_agg(g.codigo order by g.codigo) into v_cods from public.conta_cegid_cliente g where g.company_id = p_company and public.compras_nif_norm(g.nif) = v_nif;
  end if;
  if v_cod is not null then
    if v_cods is not null and not (v_cod = any (v_cods)) then
      return jsonb_build_object('clase', 'tiene_numero', 'codigo', v_cod, 'hallazgo', 'distinto_de_cegid', 'cegid', to_jsonb(v_cods),
        'motivo', format('Su número en Sumied es el %s y en Cegid el mismo NIF es el %s: revisa cuál está bien.', v_cod, array_to_string(v_cods, ', ')));
    end if;
    return jsonb_build_object('clase', 'tiene_numero', 'codigo', v_cod);
  end if;
  if v_nif is null then return jsonb_build_object('clase', 'sin_nif', 'motivo', 'Le falta el NIF en la ficha.'); end if;
  -- Su cliente de GoCardless ya está en otra ficha con número (dos fichas para el mismo cliente): no se le da otro a ciegas.
  select o.codigo_cliente into v_sig from public.conta_cobro_cliente c join public.conta_cobro_cliente o on o.company_id = c.company_id and o.gc_cliente_id = c.gc_cliente_id and o.party_id <> c.party_id
   where c.company_id = p_company and c.party_id = p_party and c.gc_cliente_id is not null and o.codigo_cliente is not null order by o.codigo_cliente limit 1;
  if v_sig is not null then
    return jsonb_build_object('clase', 'otra_ficha_gc', 'otro', v_sig,
      'motivo', format('Su cliente de GoCardless también está en la ficha del cliente %s: revisa cuál es la buena.', v_sig));
  end if;
  if array_length(v_cods, 1) > 1 then
    return jsonb_build_object('clase', 'varios_en_cegid', 'cegid', to_jsonb(v_cods),
      'motivo', format('Su NIF está en %s clientes de Cegid (%s): elige cuál es.', array_length(v_cods, 1), array_to_string(v_cods, ', ')));
  end if;
  v_pre := coalesce(public._conta_cobro_ajustes(p_company)->>'prefijo_cliente', '430'); v_d := public._conta_cliente_cifras(p_company);
  if v_cods is not null then
    select party_id into v_otra from public.conta_cobro_cliente where company_id = p_company and codigo_cliente = v_cods[1] and party_id <> p_party;
    if v_otra is not null then
      return jsonb_build_object('clase', 'numero_de_otra_ficha', 'cegid', to_jsonb(v_cods), 'otra', v_otra,
        'motivo', format('En Cegid es el %s, y ese número ya lo tiene otra ficha en Sumied: puede ser la misma persona dos veces.', v_cods[1]));
    end if;
    if exists (select 1 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
                where k.company_id = p_company and k.entity = 'customer' and k.role = 'principal' and k.entity_id <> p_party::text
                  and a.code = v_pre || lpad(v_cods[1]::text, v_d, '0')) then
      return jsonb_build_object('clase', 'subcuenta_de_otro', 'cegid', to_jsonb(v_cods),
        'motivo', format('En Cegid es el %s, y su subcuenta ya es de otro cliente en Sumied: revísalo.', v_cods[1]));
    end if;
    return jsonb_build_object('clase', 'coincide_cegid', 'codigo', v_cods[1], 'motivo', format('Es el cliente %s de Cegid.', v_cods[1]));
  end if;
  select array_agg(g.codigo order by g.codigo) into v_cerca from public.conta_cegid_cliente g
   where g.company_id = p_company and public._conta_nif_a_un_paso(public.compras_nif_norm(g.nif), v_nif);
  if v_cerca is not null then
    return jsonb_build_object('clase', 'posible_el_mismo', 'cegid', to_jsonb(v_cerca),
      'motivo', format('Puede ser el mismo cliente que %s de Cegid: revisa el NIF.', array_to_string(v_cerca, ', ')));
  end if;
  v_sig := public._conta_cliente_siguiente(p_company);
  if v_sig is null then
    return jsonb_build_object('clase', 'no_cabe',
      'motivo', format('No está en Cegid y el siguiente número libre ya no cabe en la subcuenta (%s cifras).', v_d));
  end if;
  return jsonb_build_object('clase', 'nuevo', 'codigo', v_sig, 'motivo', format('No está en Cegid: le toca el %s, el siguiente libre.', v_sig));
end $$;

-- Numera UNA ficha si le toca (coincide con Cegid o es nueva) y lo apunta. Interna: la usan conta_clientes_numerar y el apunte de
-- los cobros (20261212T2140). Devuelve su clase; «numerado» dice si se le ha dado número ahora.
create or replace function public._conta_cliente_numerar_uno(p_company uuid, p_party uuid, p_lote uuid, p_quien text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_cuenta uuid := (select account_id from public.company where id = p_company); v jsonb; n int;
begin
  perform pg_advisory_xact_lock(hashtext('conta_cobro_codigo:' || p_company::text));
  v := public._conta_cliente_clase(p_company, p_party);
  if v->>'clase' not in ('coincide_cegid', 'nuevo') then return v || jsonb_build_object('numerado', false); end if;
  update public.conta_cobro_cliente set codigo_cliente = (v->>'codigo')::int, updated_at = now(), updated_by_name = coalesce(p_quien, updated_by_name)
   where company_id = p_company and party_id = p_party and codigo_cliente is null;
  get diagnostics n = row_count;
  if n = 0 then return v || jsonb_build_object('numerado', false); end if;
  insert into public.conta_cliente_numeracion (account_id, company_id, party_id, codigo, como, lote, quien, quien_id)
  values (v_cuenta, p_company, p_party, (v->>'codigo')::int, case when v->>'clase' = 'coincide_cegid' then 'cegid' else 'nuevo' end, p_lote, p_quien, auth.uid());
  return v || jsonb_build_object('numerado', true);
end $$;
revoke all on function public._conta_cliente_numerar_uno(uuid, uuid, uuid, text) from public, anon, authenticated;

-- Lo que haría numerar, sin escribir nada: cuántas de cada clase, las fichas sin número una a una y los hallazgos.
create or replace function public.conta_clientes_numeracion(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); v_filas jsonb; v_hall jsonb; v_res jsonb; v_sig int;
begin
  with x as (select c.party_id, p.name, public._conta_cliente_clase(p_company, c.party_id) k
               from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = c.account_id
              where c.company_id = p_company and c.account_id = v_cuenta)
  select coalesce(jsonb_agg(jsonb_build_object('party_id', party_id, 'nombre', name) || k order by name) filter (where k->>'clase' <> 'tiene_numero'), '[]'::jsonb),
         coalesce(jsonb_agg(jsonb_build_object('party_id', party_id, 'nombre', name) || k order by name) filter (where k->>'hallazgo' is not null), '[]'::jsonb),
         jsonb_build_object('fichas', count(*), 'con_numero', count(*) filter (where k->>'clase' = 'tiene_numero'),
           'coincide_cegid', count(*) filter (where k->>'clase' = 'coincide_cegid'), 'nuevo', count(*) filter (where k->>'clase' = 'nuevo'),
           'posible_el_mismo', count(*) filter (where k->>'clase' = 'posible_el_mismo'), 'sin_nif', count(*) filter (where k->>'clase' = 'sin_nif'),
           'varios_en_cegid', count(*) filter (where k->>'clase' = 'varios_en_cegid'), 'numero_de_otra_ficha', count(*) filter (where k->>'clase' = 'numero_de_otra_ficha'),
           'subcuenta_de_otro', count(*) filter (where k->>'clase' = 'subcuenta_de_otro'), 'no_cabe', count(*) filter (where k->>'clase' = 'no_cabe'),
           'otra_ficha_gc', count(*) filter (where k->>'clase' = 'otra_ficha_gc'),
           'distinto_de_cegid', count(*) filter (where k->>'hallazgo' = 'distinto_de_cegid'))
    into v_filas, v_hall, v_res from x;
  v_sig := public._conta_cliente_siguiente(p_company);
  return jsonb_build_object('resumen', v_res || jsonb_build_object('siguiente', v_sig,
           'mas_alto_sumied', (select max(codigo_cliente) from public.conta_cobro_cliente where company_id = p_company),
           'mas_alto_cegid', (select max(g.codigo) from public.conta_cegid_cliente g where g.company_id = p_company
                               and not exists (select 1 from public.conta_cegid_numero_no_cuenta n where n.company_id = g.company_id and n.codigo = g.codigo)),
           'no_cuentan', (select coalesce(jsonb_agg(jsonb_build_object('codigo', codigo, 'motivo', motivo, 'quien', quien) order by codigo), '[]'::jsonb)
                            from public.conta_cegid_numero_no_cuenta where company_id = p_company)),
         'fichas', v_filas, 'hallazgos', v_hall);
end $$;
revoke all on function public.conta_clientes_numeracion(uuid) from public, anon;
grant execute on function public.conta_clientes_numeracion(uuid) to authenticated;

-- Numerar: a cada ficha sin número que coincide con Cegid, su número de Cegid; a cada nueva, el siguiente libre. Las demás, no.
-- Todo en una tanda (lote) con su registro.
create or replace function public.conta_clientes_numerar(p_company uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); v_lote uuid := gen_random_uuid(); v_quien text := public.conta_nombre_actor();
        r record; v jsonb; n_cegid int := 0; n_nuevo int := 0; n_no int := 0; v_no jsonb := '{}'::jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('conta_cobro_codigo:' || p_company::text));
  -- Primero las que coinciden con Cegid (su número es suyo); después las nuevas, en orden de nombre.
  for r in select c.party_id, p.name, public._conta_cliente_clase(p_company, c.party_id)->>'clase' clase
             from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = c.account_id
            where c.company_id = p_company and c.account_id = v_cuenta and c.codigo_cliente is null
            order by (public._conta_cliente_clase(p_company, c.party_id)->>'clase') <> 'coincide_cegid', p.name, c.party_id loop
    v := public._conta_cliente_numerar_uno(p_company, r.party_id, v_lote, v_quien);
    if (v->>'numerado')::boolean then
      if v->>'clase' = 'coincide_cegid' then n_cegid := n_cegid + 1; else n_nuevo := n_nuevo + 1; end if;
    else
      n_no := n_no + 1; v_no := jsonb_set(v_no, array[v->>'clase'], to_jsonb(coalesce((v_no->>(v->>'clase'))::int, 0) + 1));
    end if;
  end loop;
  return jsonb_build_object('lote', v_lote, 'con_cegid', n_cegid, 'nuevos', n_nuevo, 'sin_numerar', n_no, 'por_que', v_no,
    'frase', format('Numeradas %s fichas: %s con su número de Cegid y %s con el siguiente libre. %s se quedan sin número hasta que alguien las revise.',
                    n_cegid + n_nuevo, n_cegid, n_nuevo, n_no));
end $$;
revoke all on function public.conta_clientes_numerar(uuid) from public, anon;
grant execute on function public.conta_clientes_numerar(uuid) to authenticated;

-- Deshacer una tanda: quita el número a las fichas de esa tanda que lo siguen teniendo y que aún no lo han usado (sin subcuenta
-- abierta con él y sin líneas por facturar con él). Las que ya lo han usado se quedan y se dice cuántas.
create or replace function public.conta_clientes_numerar_deshacer(p_company uuid, p_lote uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); v_quien text := public.conta_nombre_actor(); r record; n_ok int := 0; n_usado int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('conta_cobro_codigo:' || p_company::text));
  if not exists (select 1 from public.conta_cliente_numeracion where company_id = p_company and lote = p_lote and deshecho_at is null) then
    raise exception 'Esa tanda de números no existe o ya está deshecha.' using errcode = 'P0002';
  end if;
  for r in select n.id, n.party_id, n.codigo from public.conta_cliente_numeracion n where n.company_id = p_company and n.account_id = v_cuenta and n.lote = p_lote and n.deshecho_at is null loop
    if exists (select 1 from public.company_account_link k where k.company_id = p_company and k.entity = 'customer' and k.entity_id = r.party_id::text and k.role = 'principal')
       or exists (select 1 from public.conta_cegid_incidencia i where i.company_id = p_company and i.cliente = r.codigo and i.estado in ('mandando', 'mandada', 'facturada')) then
      n_usado := n_usado + 1; continue;
    end if;
    update public.conta_cobro_cliente set codigo_cliente = null, updated_at = now(), updated_by_name = coalesce(v_quien, updated_by_name)
     where company_id = p_company and party_id = r.party_id and codigo_cliente = r.codigo;
    update public.conta_cliente_numeracion set deshecho_at = now(), deshecho_por = v_quien where id = r.id;
    n_ok := n_ok + 1;
  end loop;
  return jsonb_build_object('deshechos', n_ok, 'usados', n_usado,
    'frase', format('Quitado el número a %s fichas.%s', n_ok, case when n_usado > 0 then format(' %s ya lo están usando (subcuenta abierta o líneas por facturar) y se quedan con él.', n_usado) else '' end));
end $$;
revoke all on function public.conta_clientes_numerar_deshacer(uuid, uuid) from public, anon;
grant execute on function public.conta_clientes_numerar_deshacer(uuid, uuid) to authenticated;

revoke all on function public._conta_nif_a_un_paso(text, text) from public, anon;
revoke all on function public._conta_cliente_cifras(uuid) from public, anon, authenticated;
revoke all on function public._conta_cliente_siguiente(uuid) from public, anon, authenticated;
revoke all on function public._conta_cliente_clase(uuid, uuid) from public, anon, authenticated;
