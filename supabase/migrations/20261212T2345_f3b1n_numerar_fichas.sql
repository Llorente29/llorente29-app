-- supabase/migrations/20261212T2345_f3b1n_numerar_fichas.sql
--
-- F3b-1n · NUMERAR DE VERDAD LAS FICHAS DE CLIENTE SIN NÚMERO DE QBO Y DE LA AUTÓNOMA (Julio, 12/12 23:40: «lánzalo»).
-- Con la regla del F3b-1 (20261212T2130), sin tocarla: cada ficha pasa por _conta_cliente_numerar_uno, que decide su clase con
-- _conta_cliente_clase. Coincide con Cegid por el NIF → su número de Cegid; si no está en Cegid, el siguiente libre por encima del
-- más alto de Sumied y de Cegid (sin los de conta_cegid_numero_no_cuenta). «Posible el mismo», sin NIF, varios en Cegid, número o
-- subcuenta de otra ficha, su cliente de GoCardless en otra ficha → no se numeran (decide una persona).
-- conta_clientes_numerar no se puede llamar desde el workflow (pide un usuario conectado de la gestoría): por eso va como tanda,
-- con ensayo y real, y con un LOTE FIJO por empresa (escrito aquí) para poder deshacerla.
--
-- AÑADE tres funciones internas (sin permiso para nadie más que el servicio):
--   _conta_clientes_numerar_lote(empresa, lote, quién) · recorre las fichas sin número en el mismo orden que conta_clientes_numerar
--       (primero las que coinciden con Cegid, después por nombre) y llama a _conta_cliente_numerar_uno. Devuelve cuántas y cuáles.
--   _conta_clientes_numeros_sanos(empresa) · PARA si un número de cliente está repetido en la empresa o si su subcuenta (430 + número)
--       es de otro cliente.
--   _conta_clientes_lote_quitar(empresa, lote, quién) · la vuelta atrás: quita el número a las fichas del lote que aún lo tienen y no
--       lo han usado DESDE QUE SE NUMERARON (sin subcuenta abierta ni líneas por facturar con él después de su fila del registro)
--       y borra sus filas del registro. Las que ya lo usan se quedan con él (y con su fila) y se dice cuántas.
-- Y ESCRIBE sobre filas que existen: conta_cobro_cliente.codigo_cliente de las fichas sin número que toca numerar (solo las que lo
-- tienen a null) y sus filas en conta_cliente_numeracion. Nada en el camino del pedido.
-- En una base sin esas dos empresas (staging) no numera nada: lo prueba supabase/staging/sql/20261212_f3b1n_numerar_fichas_prueba.sql.
-- Vuelta atrás: supabase/vuelta-atras/20261212T2345_f3b1n_numerar_fichas.down.sql

create or replace function public._conta_clientes_numerar_lote(p_company uuid, p_lote uuid, p_quien text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_cuenta uuid := (select account_id from public.company where id = p_company); r record; v jsonb;
        v_cegid int[] := '{}'; v_nuevo int[] := '{}'; v_no jsonb := '{}'::jsonb;
begin
  if p_lote is null then raise exception 'Falta el lote de la tanda.'; end if;
  perform pg_advisory_xact_lock(hashtext('conta_cobro_codigo:' || p_company::text));
  -- El mismo orden que conta_clientes_numerar: primero las que coinciden con Cegid (su número es suyo); después, por nombre.
  for r in select c.party_id
             from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = c.account_id
            where c.company_id = p_company and c.account_id = v_cuenta and c.codigo_cliente is null
            order by (public._conta_cliente_clase(p_company, c.party_id)->>'clase') <> 'coincide_cegid', p.name, c.party_id loop
    v := public._conta_cliente_numerar_uno(p_company, r.party_id, p_lote, p_quien);
    if (v->>'numerado')::boolean then
      if v->>'clase' = 'coincide_cegid' then v_cegid := v_cegid || (v->>'codigo')::int; else v_nuevo := v_nuevo || (v->>'codigo')::int; end if;
    else
      v_no := jsonb_set(v_no, array[v->>'clase'], to_jsonb(coalesce((v_no->>(v->>'clase'))::int, 0) + 1));
    end if;
  end loop;
  return jsonb_build_object('lote', p_lote, 'con_cegid', coalesce(array_length(v_cegid, 1), 0), 'nuevos', coalesce(array_length(v_nuevo, 1), 0),
    'codigos_cegid', to_jsonb(v_cegid), 'codigos_nuevos', to_jsonb(v_nuevo), 'sin_numerar', v_no);
end $$;
revoke all on function public._conta_clientes_numerar_lote(uuid, uuid, text) from public, anon, authenticated;

create or replace function public._conta_clientes_numeros_sanos(p_company uuid)
returns void language plpgsql stable security definer set search_path to 'public' as $$
declare v_pre text := coalesce(public._conta_cobro_ajustes(p_company)->>'prefijo_cliente', '430'); v_d int := public._conta_cliente_cifras(p_company); v text;
begin
  select string_agg(codigo_cliente::text, ', ' order by codigo_cliente) into v from (
    select codigo_cliente from public.conta_cobro_cliente where company_id = p_company and codigo_cliente is not null
     group by codigo_cliente having count(*) > 1) x;
  if v is not null then raise exception 'Empresa %: números de cliente repetidos (%).', p_company, v; end if;
  select string_agg(c.codigo_cliente::text, ', ' order by c.codigo_cliente) into v
    from public.conta_cobro_cliente c
    join public.company_account a on a.company_id = c.company_id and a.code = v_pre || lpad(c.codigo_cliente::text, v_d, '0')
    join public.company_account_link k on k.company_account_id = a.id and k.company_id = c.company_id
     and k.entity = 'customer' and k.role = 'principal' and k.entity_id <> c.party_id::text
   where c.company_id = p_company and c.codigo_cliente is not null;
  if v is not null then raise exception 'Empresa %: la subcuenta de estos números es de otro cliente (%).', p_company, v; end if;
end $$;
revoke all on function public._conta_clientes_numeros_sanos(uuid) from public, anon, authenticated;

create or replace function public._conta_clientes_lote_quitar(p_company uuid, p_lote uuid, p_quien text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r record; n_ok int := 0; n_usado int := 0; n_ya int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('conta_cobro_codigo:' || p_company::text));
  for r in select n.id, n.party_id, n.codigo, n.deshecho_at, n.at from public.conta_cliente_numeracion n where n.company_id = p_company and n.lote = p_lote loop
    if r.deshecho_at is not null then
      -- Ya deshecha a mano (conta_clientes_numerar_deshacer): la ficha ya no tiene ese número; se borra su fila.
      delete from public.conta_cliente_numeracion where id = r.id; n_ya := n_ya + 1; continue;
    end if;
    -- Ya lo usa DESDE QUE SE NUMERÓ: una subcuenta suya abierta, o una línea por facturar con ese número, desde el momento de su fila
    -- (n.at) en adelante. Lo que ya existía antes de numerar no es usarlo: una ficha de Cegid con su 430 ya abierta (el 999 de QBO,
    -- abierta el 25/11) volvería a quedarse con el número, y la vuelta atrás no dejaría la ficha como estaba (ensayo 49072270321).
    -- Una línea sin fecha de envío cuenta como usada (por si acaso: no se quita un número que puede estar en una factura).
    if exists (select 1 from public.company_account_link k where k.company_id = p_company and k.entity = 'customer' and k.entity_id = r.party_id::text
                  and k.role = 'principal' and k.created_at >= r.at)
       or exists (select 1 from public.conta_cegid_incidencia i where i.company_id = p_company and i.cliente = r.codigo and i.estado in ('mandando', 'mandada', 'facturada')
                  and coalesce(i.mandada_at, 'infinity'::timestamptz) >= r.at) then
      n_usado := n_usado + 1; continue;
    end if;
    update public.conta_cobro_cliente set codigo_cliente = null, updated_at = now(), updated_by_name = coalesce(p_quien, updated_by_name)
     where company_id = p_company and party_id = r.party_id and codigo_cliente = r.codigo;
    delete from public.conta_cliente_numeracion where id = r.id;
    n_ok := n_ok + 1;
  end loop;
  return jsonb_build_object('quitados', n_ok, 'usados', n_usado, 'ya_deshechos', n_ya);
end $$;
revoke all on function public._conta_clientes_lote_quitar(uuid, uuid, text) from public, anon, authenticated;

-- La tanda: QBO y la autónoma, cada una con su lote fijo. Al final, cuántas por clase y la comprobación que para.
do $$
declare e record; v jsonb;
begin
  for e in select x.empresa, x.nombre, x.lote from (values
             ('58e574ec-012a-4483-9f5b-3501cc023ba4'::uuid, 'QBO', '7dc63e91-4ef6-44c0-bdb0-c3b01a89b286'::uuid),
             ('dc43e21d-2992-4eb3-a378-c867f86d6644'::uuid, 'autónoma', '2772921a-2743-43cf-b611-a4b26f2b3681'::uuid)) x(empresa, nombre, lote)
            join public.company c on c.id = x.empresa loop
    v := public._conta_clientes_numerar_lote(e.empresa, e.lote, 'Julio (12/12/2026 23:40) · tanda f3b1n');
    raise notice 'F3b-1n · % (lote %): % con su número de Cegid %, % nuevas %, sin numerar por clase %',
      e.nombre, e.lote, v->>'con_cegid', v->'codigos_cegid', v->>'nuevos', v->'codigos_nuevos', v->'sin_numerar';
    perform public._conta_clientes_numeros_sanos(e.empresa);
  end loop;
end $$;
