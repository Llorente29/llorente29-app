-- supabase/migrations/20261213T0745_f3b2_deshacer_numero_y_concepto.sql
--
-- F3b-2 · Facturar el mes, las pantallas sin «Añadir»: lo que la base necesita para dos «Deshacer».
--
-- 1. DESHACER LA NUMERACIÓN CON LA REGLA BUENA (el fallo que el #1150 corrigió en su vuelta atrás y seguía en el #1145).
--    conta_clientes_numerar_deshacer tomaba como «ya usado» una subcuenta 430 enlazada ANTES de numerar: una ficha de Cegid con su
--    430 ya abierta (el 999 de QBO, abierta el 25/11) se quedaba con el número y deshacer no la dejaba como estaba. «Usar» el número
--    es solo lo que pasa DESDE la fila del registro: una subcuenta enlazada con fecha igual o posterior a la numeración, o una línea por
--    facturar con ese número enviada desde entonces (sin fecha, cuenta como usada, por prudencia).
--    La regla vive ahora en UN sitio, _conta_cliente_numero_usado (nueva), y la usan las dos: _conta_clientes_lote_quitar (la vuelta
--    atrás de la tanda del #1150, misma lógica, ahora llamándola) y conta_clientes_numerar_deshacer (la de la pantalla, con el arreglo).
--
-- 2. DESHACER EL CONCEPTO ELEGIDO DE UN COBRO DE GOCARDLESS (el paso 2: «Deshacer» también para las decisiones de GoCardless).
--    conta_gc_concepto_deshacer (nueva): desde diciembre de 2026, quita la elección (conta_cegid_concepto_elegido) y las líneas de
--    ese cobro (o de los cobros del mes de esa suscripción) que aún no están emitidas, y deja su motivo en conta_cobro_emision. Si
--    alguna ya está en una factura, se niega diciendo en cuál; si se mandó a Cegid, también.
--
-- cambia: public.conta_clientes_numerar_deshacer · prueba: supabase/staging/sql/20261213_f3b2_deshacer_numero_y_concepto_prueba.sql
--   La misma firma. Antes: usada = cualquier subcuenta enlazada o cualquier línea viva con su número. Ahora: solo lo de después de
--   numerar (_conta_cliente_numero_usado). Lo demás (registro, frase), igual.
-- cambia: public._conta_clientes_lote_quitar · prueba: supabase/staging/sql/20261213_f3b2_deshacer_numero_y_concepto_prueba.sql
--   La misma firma y el mismo resultado: la condición que tenía escrita dentro pasa a _conta_cliente_numero_usado.
-- AÑADE: _conta_cliente_numero_usado y conta_gc_concepto_deshacer. No toca filas al aplicarse (solo el respaldo de las dos que
-- cambian, en funcion_respaldo). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261213T0745_f3b2_deshacer_numero_y_concepto.down.sql

-- ¿Ha usado esta ficha su número DESDE que se numeró (p_desde: la fila del registro)? Una subcuenta suya enlazada desde entonces, o
-- una línea por facturar con ese número enviada desde entonces. Sin fecha de numeración: usada (no se quita un número que puede
-- estar en una factura).
create or replace function public._conta_cliente_numero_usado(p_company uuid, p_party uuid, p_codigo integer, p_desde timestamptz)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select p_desde is null
      or exists (select 1 from public.company_account_link k where k.company_id = p_company and k.entity = 'customer' and k.entity_id = p_party::text
                    and k.role = 'principal' and coalesce(k.created_at, 'infinity'::timestamptz) >= p_desde)
      or exists (select 1 from public.conta_cegid_incidencia i where i.company_id = p_company and i.cliente = p_codigo and i.estado in ('mandando', 'mandada', 'facturada')
                    and coalesce(i.mandada_at, 'infinity'::timestamptz) >= p_desde)
$$;
revoke all on function public._conta_cliente_numero_usado(uuid, uuid, integer, timestamptz) from public, anon, authenticated;

select public._respaldar_funcion('public._conta_clientes_lote_quitar(uuid,uuid,text)', '20261213T0745_f3b2_deshacer_numero_y_concepto');
-- La vuelta atrás de la tanda f3b1n: lo mismo que antes, con la regla en _conta_cliente_numero_usado.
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
    if public._conta_cliente_numero_usado(p_company, r.party_id, r.codigo, r.at) then n_usado := n_usado + 1; continue; end if;
    update public.conta_cobro_cliente set codigo_cliente = null, updated_at = now(), updated_by_name = coalesce(p_quien, updated_by_name)
     where company_id = p_company and party_id = r.party_id and codigo_cliente = r.codigo;
    delete from public.conta_cliente_numeracion where id = r.id;
    n_ok := n_ok + 1;
  end loop;
  return jsonb_build_object('quitados', n_ok, 'usados', n_usado, 'ya_deshechos', n_ya);
end $$;
revoke all on function public._conta_clientes_lote_quitar(uuid, uuid, text) from public, anon, authenticated;

select public._respaldar_funcion('public.conta_clientes_numerar_deshacer(uuid,uuid)', '20261213T0745_f3b2_deshacer_numero_y_concepto');
-- Deshacer una tanda desde la pantalla: quita el número a las fichas de esa tanda que lo siguen teniendo y que no lo han usado desde
-- que se numeraron (_conta_cliente_numero_usado). Las que ya lo usan se quedan con él y se dice cuántas.
create or replace function public.conta_clientes_numerar_deshacer(p_company uuid, p_lote uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); v_quien text := public.conta_nombre_actor(); r record; n_ok int := 0; n_usado int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('conta_cobro_codigo:' || p_company::text));
  if not exists (select 1 from public.conta_cliente_numeracion where company_id = p_company and lote = p_lote and deshecho_at is null) then
    raise exception 'Esa tanda de números no existe o ya está deshecha.' using errcode = 'P0002';
  end if;
  for r in select n.id, n.party_id, n.codigo, n.at from public.conta_cliente_numeracion n where n.company_id = p_company and n.account_id = v_cuenta and n.lote = p_lote and n.deshecho_at is null loop
    if public._conta_cliente_numero_usado(p_company, r.party_id, r.codigo, r.at) then n_usado := n_usado + 1; continue; end if;
    update public.conta_cobro_cliente set codigo_cliente = null, updated_at = now(), updated_by_name = coalesce(v_quien, updated_by_name)
     where company_id = p_company and party_id = r.party_id and codigo_cliente = r.codigo;
    update public.conta_cliente_numeracion set deshecho_at = now(), deshecho_por = v_quien where id = r.id;
    n_ok := n_ok + 1;
  end loop;
  return jsonb_build_object('deshechos', n_ok, 'usados', n_usado,
    'frase', format('Quitado el número a %s fichas.%s', n_ok, case when n_usado > 0 then format(' %s ya lo están usando desde que se numeraron (subcuenta abierta o líneas por facturar) y se quedan con él.', n_usado) else '' end));
end $$;
revoke all on function public.conta_clientes_numerar_deshacer(uuid, uuid) from public, anon;
grant execute on function public.conta_clientes_numerar_deshacer(uuid, uuid) to authenticated;

-- «Deshacer» el concepto elegido de un cobro de GoCardless (p_que = 'cobro') o de una suscripción (p_que = 'suscripcion') en un mes
-- desde diciembre de 2026: fuera la elección y las líneas sin emitir de esos cobros del mes; el cobro vuelve a «Lo que falta decidir».
create or replace function public.conta_gc_concepto_deshacer(p_company uuid, p_que text, p_gc_id text, p_mes text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); v_quien text := public.conta_nombre_actor();
        v_cobros text[]; v_em text; r record; n int := 0;
begin
  if p_que not in ('cobro', 'suscripcion') then raise exception 'Qué se deshace: cobro o suscripcion.' using errcode = '22023'; end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if not public._conta_qbo_sin_cegid(p_mes) then
    raise exception 'Hasta noviembre de 2026 el concepto elegido se cambia eligiendo otro, no se deshace aquí.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.conta_cegid_concepto_elegido where company_id = p_company and account_id = v_cuenta and que = p_que and gc_id = p_gc_id) then
    raise exception 'Este cobro no tiene ningún concepto elegido que deshacer.' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_f3_apuntar:' || p_company::text || ':' || p_mes, 0));
  -- Los cobros afectados en este mes: el cobro, o los de la suscripción que están en el mes (con su fila del mes en conta_cobro_emision).
  if p_que = 'cobro' then v_cobros := array[p_gc_id];
  else
    select coalesce(array_agg(e.clave), '{}') into v_cobros from public.conta_cobro_emision e
      join public.conta_gc_cobro c on c.company_id = e.company_id and c.gc_id = e.clave
     where e.company_id = p_company and e.mes = p_mes and e.tipo = 'gc' and c.suscripcion_gc_id = p_gc_id;
  end if;
  -- Ya emitida, o mandada a Cegid: no se deshace (se dice cuál).
  select public._conta_f3_emitida(p_company, x.gc_cobro_id) into v_em
    from unnest(v_cobros) k cross join lateral public._conta_f3_vivas(p_company, k) x
   where public._conta_f3_emitida(p_company, x.gc_cobro_id) is not null limit 1;
  if v_em is not null then raise exception 'Este cobro ya está en la factura %: no se puede deshacer.', v_em using errcode = '55000'; end if;
  if exists (select 1 from unnest(v_cobros) k cross join lateral public._conta_f3_vivas(p_company, k) x where not x.solo_sumied) then
    raise exception 'Este cobro ya está mandado a Cegid: no se puede deshacer aquí.' using errcode = '55000';
  end if;
  for r in select x.id from unnest(v_cobros) k cross join lateral public._conta_f3_vivas(p_company, k) x where x.solo_sumied loop
    update public.conta_cegid_incidencia set estado = 'deshecha', deshecha_at = now(), deshecha_por = v_quien where id = r.id;
    n := n + 1;
  end loop;
  update public.conta_cobro_emision set entra = false, cliente = null, lineas = 0, actualizado_at = now(), actualizado_por = v_quien,
         motivo = 'Falta elegir con qué concepto se factura: confirma el que se propone o elige otro.'
   where company_id = p_company and clave = any (v_cobros);
  delete from public.conta_cegid_concepto_elegido where company_id = p_company and account_id = v_cuenta and que = p_que and gc_id = p_gc_id;
  return jsonb_build_object('cobros', coalesce(array_length(v_cobros, 1), 0), 'lineas', n,
    'frase', case when n = 0 then 'Deshecho: vuelve a «Lo que falta decidir».'
                  else format('Deshecho: vuelve a «Lo que falta decidir». %s de lo que se emite.', case when n = 1 then 'Quitada 1 línea' else format('Quitadas %s líneas', n) end) end);
end $$;
revoke all on function public.conta_gc_concepto_deshacer(uuid, text, text, text) from public, anon;
grant execute on function public.conta_gc_concepto_deshacer(uuid, text, text, text) to authenticated;
