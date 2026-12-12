-- supabase/migrations/20261212T2140_f3b1_lineas_al_decidir.sql
--
-- F3b-1 · 2 de 2 · LO DECIDIDO ENTRA SOLO EN LO QUE SE EMITE, SIN «AÑADIR» (Julio, 12/12: «no quiero ya el sistema de antes»).
-- Desde diciembre de 2026 (_conta_qbo_sin_cegid). Noviembre y antes, exactamente como estaban.
--
-- DÓNDE VIVE LA REGLA (un solo sitio, en el servidor): lo que comprobaban planMandar y planCobro (el concepto, la base y la
-- retención, el texto, los recibos de meses ya facturados) sigue en _shared/cegidMandar.ts y _shared/cegidBanco.ts, sin copiar;
-- lo llama SOLO la función conta-f3-apuntar (_shared/f3/apuntar.ts), que calcula el apunte de cada cobro y lo guarda con las
-- funciones de aquí, en UNA transacción:
--   · conta_f3_decidir: decidir un cobro del banco o con tarjeta (la decisión de siempre, conta_banco_decidir) Y su línea de
--     factura, juntas. Si la decisión cambia, las líneas de antes que aún no están emitidas se quitan; si alguna ya está
--     emitida, no se cambia y se dice en qué factura está.
--   · conta_f3_apuntar: lo de un mes entero (lo listo de GoCardless y cada cobro decidido del banco y la tarjeta): guarda lo que
--     falta y deja lo que ya está (lo mandado antes con «Añadir», «Cambiar el cliente» y «Repartir» no se tocan).
-- Las líneas son las de siempre (conta_cegid_incidencia, «mandada», solo_sumied): la revisión, «Cambiar el cliente», «Repartir»
-- y la emisión (conta_qbo_emision_pedir, conta_qbo_emitir, _conta_qbo_cobrado_de) las leen igual, con el cliente = el número de
-- la ficha de Sumied (conta_cobro_cliente.codigo_cliente), que es lo que el emisor ya busca.
-- LA FICHA, SIN CEGID: antes de guardar una línea, la base comprueba la ficha de Sumied del cliente con la misma regla que el
-- emisor (NIF y dirección: calle, código postal y población). Si falta algo, la línea no entra y el motivo queda guardado.
-- POR CADA COBRO, si entra o no y por qué (conta_cobro_emision): lo que pintará el paso 2 del F3b-2, en palabras de oficina.
-- Las fichas sin número se numeran con la regla de la 2130 (conta_f3_numerar_fichas), con su registro.
--
-- cambia: public.conta_banco_decision_deshacer · prueba: supabase/staging/sql/20261212_f3b1_lineas_al_decidir_prueba.sql
--   La misma firma. Además de lo de antes, desde diciembre quita las líneas de factura del cobro que aún no están emitidas; si
--   alguna ya lo está, se niega diciendo en qué factura (antes solo miraba la clave del cobro; ahora también sus recibos).
-- AÑADE: la tabla conta_cobro_emision y siete funciones. No toca filas al aplicarse (solo el respaldo de la que cambia, en
-- funcion_respaldo). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261212T2140_f3b1_lineas_al_decidir.down.sql

create table if not exists public.conta_cobro_emision (
  company_id     uuid not null references public.company(id) on delete cascade,
  account_id     uuid not null references public.accounts(id) on delete cascade,
  clave          text not null check (length(clave) between 1 and 200),
  mes            text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  tipo           text not null check (tipo in ('gc', 'banco', 'tarjeta')),
  party_id       uuid,
  cliente        integer,
  entra          boolean not null,
  motivo         text check (motivo is null or length(motivo) <= 600),
  lineas         integer not null default 0,
  total          numeric(14,2),
  actualizado_at timestamptz not null default now(),
  actualizado_por text,
  primary key (company_id, clave),
  check (entra or motivo is not null)
);
create index if not exists conta_cobro_emision_mes on public.conta_cobro_emision (company_id, mes);
comment on table public.conta_cobro_emision is
  'F3b-1 · Por cada cobro del mes (GoCardless, banco o tarjeta), desde diciembre de 2026: si entra en lo que se emite (con sus líneas en conta_cegid_incidencia) o no, y por qué, en palabras de oficina. La escribe conta-f3-apuntar (conta_f3_apuntar, conta_f3_decidir) y conta_banco_decision_deshacer.';
alter table public.conta_cobro_emision enable row level security;
drop policy if exists conta_cobro_emision_leer on public.conta_cobro_emision;
create policy conta_cobro_emision_leer on public.conta_cobro_emision for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cobro_emision from anon;
grant select on public.conta_cobro_emision to authenticated;
grant all on public.conta_cobro_emision to service_role;

-- La ficha de un número de cliente, sin Cegid: null si se puede facturar; si no, por qué (la regla de conta_qbo_emitir).
create or replace function public._conta_f3_ficha(p_company uuid, p_cliente integer)
returns text language plpgsql stable security definer set search_path to 'public' as $$
declare v_party uuid; v record;
begin
  if p_cliente is null then return 'La ficha aún no tiene número de cliente.'; end if;
  select c.party_id into v_party from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = c.account_id
   where c.company_id = p_company and c.codigo_cliente = p_cliente;
  if v_party is null then return format('El cliente %s no tiene ficha en Sumied.', p_cliente); end if;
  select p.tax_id, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city into v from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = v_party;
  if coalesce(btrim(v.tax_id), '') = '' then return 'Le falta el NIF en la ficha.'; end if;
  if coalesce(btrim(v.fiscal_street), '') = '' or coalesce(btrim(v.fiscal_postal_code), '') = '' or coalesce(btrim(v.fiscal_city), '') = '' then
    return 'Le falta la dirección en la ficha.';
  end if;
  return null;
end $$;
revoke all on function public._conta_f3_ficha(uuid, integer) from public, anon, authenticated;

-- Las líneas vivas de un cobro: las suyas (GoCardless: su id y su «:reparto»; banco y tarjeta: las de su clave, sus recibos,
-- su recargo y sus «:l<n>»).
create or replace function public._conta_f3_vivas(p_company uuid, p_clave text)
returns setof public.conta_cegid_incidencia language sql stable security definer set search_path to 'public' as $$
  select i.* from public.conta_cegid_incidencia i
   where i.company_id = p_company and i.estado in ('mandando', 'mandada', 'facturada')
     and (i.gc_cobro_id = p_clave or i.gc_cobro_id like p_clave || ':%' or i.origen_clave = p_clave)
$$;
revoke all on function public._conta_f3_vivas(uuid, text) from public, anon, authenticated;

-- La factura emitida de una línea (su número), o null.
create or replace function public._conta_f3_emitida(p_company uuid, p_gc text)
returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce(i.number_text, 'sin número') from public.conta_gc_cobro_factura g join public.customer_invoice i on i.id = g.invoice_id
   where g.company_id = p_company and g.gc_id = p_gc limit 1
$$;
revoke all on function public._conta_f3_emitida(uuid, text) from public, anon, authenticated;

-- Guarda el apunte de UN cobro (lo calcula conta-f3-apuntar con la regla de _shared): sus líneas que faltan, y su motivo.
--   p_modo 'decidir' (al cambiar la decisión): antes quita TODAS las líneas de ese cobro solo en Sumied y sin emitir que no son las
--     del apunte (también las cambiadas de cliente o repartidas: la decisión es otra). Lo emitido, no: para (lo dice quien llama).
--   p_modo 'al_dia' (el mes entero): si el cobro ya tiene algo emitido, no se toca. Del banco y la tarjeta, quita lo que ya no es
--     del apunte (otro importe o concepto, como al repartir; o la decisión deshecha), salvo lo cambiado de cliente a mano y lo
--     repartido («:reparto»). De GoCardless no quita nada.
-- Comprueba lo que la regla no puede saber o se podría haber tocado por el camino: el cobro es de la empresa, la ficha del cliente
-- (NIF y dirección), cada línea con concepto, serie, texto, base y total (base + IVA al 21 % − retención = total, salvo las
-- partidas como Cegid, que cuadra el emisor) y lo que suman, no más que lo cobrado.
create or replace function public._conta_f3_guardar(p_company uuid, p_mes text, p_a jsonb, p_modo text, p_quien text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_cuenta uuid := (select account_id from public.company where id = p_company);
  v_clave text := p_a->>'clave'; v_tipo text := p_a->>'tipo'; v_cli int := nullif(p_a->>'cliente', '')::int;
  v_entra boolean := coalesce((p_a->>'entra')::boolean, false); v_motivo text := nullif(btrim(coalesce(p_a->>'motivo', '')), '');
  v_importe numeric; v_l jsonb; v_suma bigint := 0; v_nuevas int := 0; v_quitadas int := 0; v_ficha text; v_em text; r record;
  v_mov uuid; v_party uuid := nullif(p_a->>'party_id', '')::uuid; v_lineas jsonb;
begin
  if v_clave is null or v_tipo not in ('gc', 'banco', 'tarjeta') or p_modo not in ('decidir', 'al_dia') then raise exception 'Un apunte sin clave o sin tipo.' using errcode = '22023'; end if;
  -- El cobro, de la empresa (y su importe).
  if v_tipo = 'gc' then
    select importe into v_importe from public.conta_gc_cobro where company_id = p_company and gc_id = v_clave;
  elsif v_tipo = 'banco' then
    if v_clave !~ '^mov:[0-9a-f-]{36}$' then raise exception 'La clave de un cobro del banco es mov:<movimiento>.' using errcode = '22023'; end if;
    v_mov := substr(v_clave, 5)::uuid;
    select importe into v_importe from public.conta_banco_cobro where company_id = p_company and movement_id = v_mov;
  else
    select importe into v_importe from public.conta_banco_cobro_tarjeta where company_id = p_company
       and pagado_en = split_part(substr(v_clave, 5), '|', 1)::timestamptz and importe = split_part(v_clave, '|', 2)::numeric limit 1;
  end if;
  if v_importe is null then raise exception 'El cobro % no es de esta empresa.', v_clave using errcode = 'P0002'; end if;
  -- Lo ya emitido: decidir para; el mes entero lo deja como está.
  select public._conta_f3_emitida(p_company, x.gc_cobro_id) into v_em from public._conta_f3_vivas(p_company, v_clave) x
   where public._conta_f3_emitida(p_company, x.gc_cobro_id) is not null limit 1;
  if v_em is not null then
    if p_modo = 'decidir' then raise exception 'Este cobro ya está en la factura %: no se puede cambiar.', v_em using errcode = '55000'; end if;
    insert into public.conta_cobro_emision (company_id, account_id, clave, mes, tipo, party_id, cliente, entra, motivo, lineas, total, actualizado_por)
    values (p_company, v_cuenta, v_clave, p_mes, v_tipo, v_party, (select max(cliente) from public._conta_f3_vivas(p_company, v_clave)), true, format('Ya está en la factura %s.', v_em),
            (select count(*) from public._conta_f3_vivas(p_company, v_clave)), round(v_importe, 2), p_quien)
    on conflict (company_id, clave) do update set mes = excluded.mes, tipo = excluded.tipo, party_id = excluded.party_id, cliente = excluded.cliente, entra = true,
      motivo = excluded.motivo, lineas = excluded.lineas, total = excluded.total, actualizado_at = now(), actualizado_por = excluded.actualizado_por;
    return jsonb_build_object('clave', v_clave, 'entra', true, 'motivo', format('Ya está en la factura %s.', v_em), 'nuevas', 0, 'quitadas', 0);
  end if;
  if v_entra then
    v_ficha := public._conta_f3_ficha(p_company, v_cli);
    if v_ficha is not null then v_entra := false; v_motivo := v_ficha; end if;
  end if;
  v_lineas := case when v_entra then coalesce(p_a->'lineas', '[]'::jsonb) else '[]'::jsonb end;
  if v_entra then
    if jsonb_typeof(v_lineas) <> 'array' or jsonb_array_length(v_lineas) = 0 then raise exception 'El cobro % entra sin líneas.', v_clave using errcode = '22023'; end if;
    for v_l in select * from jsonb_array_elements(v_lineas) loop
      if coalesce(v_l->>'clave', '') = '' or coalesce(v_l->>'concepto', '') !~ '^[0-9A-Z]{1,5}$' or coalesce(v_l->>'serie', '') !~ '^[0-9A-Z]{1,5}$' or nullif(btrim(coalesce(v_l->>'texto', '')), '') is null
         or coalesce((v_l->>'baseCent')::bigint, 0) <= 0 or coalesce((v_l->>'totalCent')::bigint, 0) <= 0 or coalesce((v_l->>'retencionCent')::bigint, 0) < 0 then
        raise exception 'Una línea del cobro % no tiene clave, concepto, serie, texto, base o total.', v_clave using errcode = '22023';
      end if;
      if nullif(v_l->>'precio', '') is null and (v_l->>'baseCent')::bigint + round((v_l->>'baseCent')::numeric * 0.21) - coalesce((v_l->>'retencionCent')::bigint, 0) <> (v_l->>'totalCent')::bigint then
        raise exception 'Una línea del cobro % no da su total con su base, el IVA al 21 %% y su retención.', v_clave using errcode = '23514';
      end if;
      v_suma := v_suma + (v_l->>'totalCent')::bigint;
    end loop;
    if v_suma > round(v_importe * 100) then
      raise exception 'Las líneas del cobro % suman % € y se cobraron % €.', v_clave, public._conta_qbo_eur(v_suma), public._conta_qbo_eur(round(v_importe * 100)::bigint) using errcode = '23514';
    end if;
  end if;
  -- Lo que ya no es del apunte, fuera (ver arriba qué se respeta en cada modo).
  if p_modo = 'decidir' or v_tipo <> 'gc' then
    for r in select * from public._conta_f3_vivas(p_company, v_clave) loop
      if exists (select 1 from jsonb_array_elements(v_lineas) x where x->>'clave' = r.gc_cobro_id and r.cliente = v_cli and x->>'concepto' = r.concepto
                   and round(r.total * 100) = (x->>'totalCent')::bigint) then continue; end if;
      if not r.solo_sumied then
        if p_modo = 'decidir' then raise exception 'Este cobro ya está mandado a Cegid: no se puede cambiar aquí.' using errcode = '55000'; end if;
        continue;
      end if;
      if p_modo = 'al_dia' and (r.gc_cobro_id like '%:reparto' or (v_cli is not null and r.cliente <> v_cli)) then continue; end if;
      update public.conta_cegid_incidencia set estado = 'deshecha', deshecha_at = now(), deshecha_por = p_quien where id = r.id;
      v_quitadas := v_quitadas + 1;
    end loop;
  end if;
  if v_entra then
    for v_l in select * from jsonb_array_elements(v_lineas) loop
      -- Lo que ya está (de «Añadir», de antes o cambiado de cliente o repartido a mano) se queda como está: nada sale dos veces.
      if exists (select 1 from public.conta_cegid_incidencia where company_id = p_company and gc_cobro_id = v_l->>'clave' and estado in ('mandando', 'mandada', 'facturada')) then continue; end if;
      if public._conta_f3_emitida(p_company, v_l->>'clave') is not null then continue; end if;
      insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, texto_factura, base, total, estado, solo_sumied,
        mandada_por, movement_id, origen_clave, parte, cantidad, precio, retencion_cent)
      values (p_company, v_cuenta, v_l->>'clave', p_mes, v_cli, v_l->>'concepto', v_l->>'serie', btrim(v_l->>'texto'), nullif(btrim(coalesce(v_l->>'textoFactura', '')), ''),
        (v_l->>'baseCent')::numeric / 100, (v_l->>'totalCent')::numeric / 100, 'mandada', true, p_quien,
        v_mov, case when v_tipo <> 'gc' then v_clave end, nullif(v_l->>'parte', ''),
        -- Como conta-cegid-mandar: la cantidad, el precio y la retención solo en una línea partida como Cegid.
        case when nullif(v_l->>'precio', '') is not null then coalesce(nullif(v_l->>'cantidad', '')::numeric, 1) end, nullif(v_l->>'precio', '')::numeric,
        case when nullif(v_l->>'precio', '') is not null then coalesce((v_l->>'retencionCent')::bigint, 0) end);
      v_nuevas := v_nuevas + 1;
    end loop;
  end if;
  insert into public.conta_cobro_emision (company_id, account_id, clave, mes, tipo, party_id, cliente, entra, motivo, lineas, total, actualizado_por)
  values (p_company, v_cuenta, v_clave, p_mes, v_tipo, v_party, case when v_entra then v_cli end, v_entra, case when v_entra then v_motivo else coalesce(v_motivo, 'Falta decidir qué es.') end,
          (select count(*) from public._conta_f3_vivas(p_company, v_clave)), round(v_importe, 2), p_quien)
  on conflict (company_id, clave) do update set mes = excluded.mes, tipo = excluded.tipo, party_id = excluded.party_id, cliente = excluded.cliente, entra = excluded.entra,
    motivo = excluded.motivo, lineas = excluded.lineas, total = excluded.total, actualizado_at = now(), actualizado_por = excluded.actualizado_por;
  return jsonb_build_object('clave', v_clave, 'entra', v_entra, 'motivo', v_motivo, 'nuevas', v_nuevas, 'quitadas', v_quitadas);
end $$;
revoke all on function public._conta_f3_guardar(uuid, text, jsonb, text, text) from public, anon, authenticated;

-- Las fichas de los cobros que aún no tienen número: se numeran con la regla de la 2130, con su registro. Devuelve, de cada ficha
-- que se queda sin número, por qué (para el motivo de sus cobros).
create or replace function public.conta_f3_numerar_fichas(p_company uuid, p_parties uuid[])
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); v_lote uuid := gen_random_uuid(); v_quien text := public.conta_nombre_actor();
        p uuid; v jsonb; r jsonb := '{}'::jsonb; n int := 0;
begin
  if coalesce(array_length(p_parties, 1), 0) > 2000 then raise exception 'Demasiadas fichas de una vez.' using errcode = '22023'; end if;
  for p in select distinct x from unnest(p_parties) x
            where exists (select 1 from public.conta_cobro_cliente c where c.company_id = p_company and c.account_id = v_cuenta and c.party_id = x and c.codigo_cliente is null) loop
    v := public._conta_cliente_numerar_uno(p_company, p, v_lote, v_quien);
    if (v->>'numerado')::boolean then n := n + 1; else r := r || jsonb_build_object(p::text, v->>'motivo'); end if;
  end loop;
  return jsonb_build_object('numeradas', n, 'lote', case when n > 0 then v_lote end, 'sin_numero', r);
end $$;
revoke all on function public.conta_f3_numerar_fichas(uuid, uuid[]) from public, anon;
grant execute on function public.conta_f3_numerar_fichas(uuid, uuid[]) to authenticated;

-- Lo de un mes (desde diciembre): cada apunte, guardado (_conta_f3_guardar, modo 'al_dia'). Un cobro que falla no para a los demás.
create or replace function public.conta_f3_apuntar(p_company uuid, p_mes text, p_apuntes jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); v_quien text := public.conta_nombre_actor(); v_a jsonb; v jsonb; v_err text;
        n_entra int := 0; n_no int := 0; n_nuevas int := 0; n_fallos int := 0;
begin
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if not public._conta_qbo_sin_cegid(p_mes) then raise exception 'Hasta noviembre de 2026 los cobros se añaden a las facturas como siempre («Añadir»).' using errcode = '23514'; end if;
  if jsonb_typeof(p_apuntes) <> 'array' then raise exception 'Faltan los apuntes.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_f3_apuntar:' || p_company::text || ':' || p_mes, 0));
  for v_a in select * from jsonb_array_elements(p_apuntes) loop
    -- Un cobro que no se puede guardar no para los demás: se queda fuera, con su porqué (y lo suyo, sin tocar).
    begin
      v := public._conta_f3_guardar(p_company, p_mes, v_a, 'al_dia', v_quien);
    exception when others then
      get stacked diagnostics v_err = message_text;
      if v_a->>'clave' is null or v_a->>'tipo' not in ('gc', 'banco', 'tarjeta') then raise; end if;
      insert into public.conta_cobro_emision (company_id, account_id, clave, mes, tipo, party_id, entra, motivo, actualizado_por)
      values (p_company, v_cuenta, v_a->>'clave', p_mes, v_a->>'tipo', nullif(v_a->>'party_id', '')::uuid, false, left('No se ha podido apuntar: ' || v_err, 600), v_quien)
      on conflict (company_id, clave) do update set entra = false, motivo = excluded.motivo, actualizado_at = now(), actualizado_por = excluded.actualizado_por;
      v := jsonb_build_object('entra', false, 'nuevas', 0); n_fallos := n_fallos + 1;
    end;
    if (v->>'entra')::boolean then n_entra := n_entra + 1; else n_no := n_no + 1; end if;
    n_nuevas := n_nuevas + (v->>'nuevas')::int;
  end loop;
  return jsonb_build_object('entran', n_entra, 'no_entran', n_no, 'lineas_nuevas', n_nuevas, 'fallos', n_fallos,
    'frase', format('%s %s en lo que se emite (%s %s ahora); %s no %s, cada uno con su motivo.', n_entra, case when n_entra = 1 then 'cobro entra' else 'cobros entran' end,
                    n_nuevas, case when n_nuevas = 1 then 'línea nueva' else 'líneas nuevas' end, n_no, case when n_no = 1 then 'entra' else 'entran' end)
      || case when n_fallos > 0 then format(' %s no se %s podido apuntar: míralo en su motivo.', n_fallos, case when n_fallos = 1 then 'ha' else 'han' end) else '' end);
end $$;
revoke all on function public.conta_f3_apuntar(uuid, text, jsonb) from public, anon;
grant execute on function public.conta_f3_apuntar(uuid, text, jsonb) to authenticated;

-- Decidir un cobro del banco o con tarjeta Y, desde diciembre, su línea de factura: en la misma transacción. Hasta noviembre, solo
-- la decisión (conta_banco_decidir, como siempre: después, «Añadir»).
create or replace function public.conta_f3_decidir(p_company uuid, p_clave text, p_decision text, p_concepto text, p_cliente integer, p_texto text,
  p_factura text, p_mes text, p_apunte jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_cuenta uuid := public._conta_gestoria_puede(p_company); v_quien text := public.conta_nombre_actor(); v_d jsonb; v jsonb; r record; v_em text;
begin
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if not public._conta_qbo_sin_cegid(p_mes) then
    return public.conta_banco_decidir(p_company, p_clave, p_decision, p_concepto, p_cliente, p_texto, p_factura);
  end if;
  if p_apunte is null or p_apunte->>'clave' is distinct from p_clave then raise exception 'El apunte no es de este cobro.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_f3_apuntar:' || p_company::text || ':' || p_mes, 0));
  -- Lo ya emitido no se vuelve a decidir; lo apuntado solo en Sumied y sin emitir se quita para decidir de nuevo (la guarda de
  -- conta_banco_decidir para lo mandado a Cegid sigue igual).
  for r in select * from public._conta_f3_vivas(p_company, p_clave) loop
    v_em := public._conta_f3_emitida(p_company, r.gc_cobro_id);
    if v_em is not null then raise exception 'Este cobro ya está en la factura %: no se vuelve a decidir.', v_em using errcode = '55000'; end if;
    if r.solo_sumied then
      update public.conta_cegid_incidencia set estado = 'deshecha', deshecha_at = now(), deshecha_por = v_quien where id = r.id;
    end if;
  end loop;
  v_d := public.conta_banco_decidir(p_company, p_clave, p_decision, p_concepto, p_cliente, p_texto, p_factura);
  v := public._conta_f3_guardar(p_company, p_mes, p_apunte, 'decidir', v_quien);
  return v_d || jsonb_build_object('entra', v->'entra', 'motivo', v->'motivo', 'lineas', v->'nuevas',
    'frase', case when p_decision <> 'facturar' then replace(v_d->>'frase', ' No se manda a Cegid.', '')
                  when (v->>'entra')::boolean then format('Apuntado: se factura al cliente %s con el concepto %s. Entra en lo que se emite.', p_cliente, upper(btrim(p_concepto)))
                  else format('Apuntado: se factura al cliente %s con el concepto %s. No entra en lo que se emite: %s', p_cliente, upper(btrim(p_concepto)), coalesce(v->>'motivo', '')) end);
end $$;
revoke all on function public.conta_f3_decidir(uuid, text, text, text, integer, text, text, text, jsonb) from public, anon;
grant execute on function public.conta_f3_decidir(uuid, text, text, text, integer, text, text, text, jsonb) to authenticated;

select public._respaldar_funcion('public.conta_banco_decision_deshacer(uuid,text)', '20261212T2140_f3b1_lineas_al_decidir');
-- «Deshacer» (F3c-1), con las líneas: desde diciembre quita las del cobro que aún no están emitidas; si alguna ya lo está, se
-- niega diciendo en qué factura. Lo de antes (la decisión, su historial y sus frases), igual.
create or replace function public.conta_banco_decision_deshacer(p_company uuid, p_clave text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  d public.conta_banco_decision%rowtype;
  r record; v_em text; v_quien text := public.conta_nombre_actor();
begin
  select * into d from public.conta_banco_decision where company_id = p_company and account_id = v_cuenta and clave = p_clave;
  if not found then raise exception 'Este cobro no tiene ninguna decisión que deshacer.' using errcode = 'P0002'; end if;
  if d.decision not in ('facturar', 'paga_factura', 'no_es_cobro') then
    raise exception 'Esta decisión se deshace desde su sitio (suplido recibido o factura simplificada).' using errcode = '22023';
  end if;
  -- F3b-1 · Ya emitida: por la clave del cobro o por cualquiera de sus líneas (sus recibos, su recargo, sus «:l<n>»), con su número.
  select coalesce(i.number_text, 'sin número') into v_em from public.conta_gc_cobro_factura g join public.customer_invoice i on i.id = g.invoice_id
   where g.company_id = p_company and (g.gc_id = p_clave or g.gc_id like p_clave || ':%'
         or g.gc_id in (select x.gc_cobro_id from public.conta_cegid_incidencia x where x.company_id = p_company and x.origen_clave = p_clave and x.estado in ('mandando', 'mandada', 'facturada')))
   limit 1;
  if v_em is not null then raise exception 'Este cobro ya está en la factura %: no se puede deshacer.', v_em using errcode = '55000'; end if;
  if exists (select 1 from public.conta_cegid_incidencia where company_id = p_company and origen_clave = p_clave and estado in ('mandando', 'mandada', 'facturada') and not solo_sumied) then
    raise exception 'Este cobro ya está mandado a Cegid: no se puede deshacer aquí.' using errcode = '55000';
  end if;
  -- F3b-1 · Sus líneas apuntadas solo en Sumied (aún sin emitir), fuera de lo que se emite.
  for r in select * from public._conta_f3_vivas(p_company, p_clave) where solo_sumied loop
    update public.conta_cegid_incidencia set estado = 'deshecha', deshecha_at = now(), deshecha_por = v_quien where id = r.id;
  end loop;
  update public.conta_cobro_emision set entra = false, cliente = null, lineas = 0, actualizado_at = now(), actualizado_por = v_quien,
         motivo = case when d.antes is not null and d.antes ? 'decision' and d.antes->>'decision' in ('facturar', 'paga_factura', 'no_es_cobro')
                       then 'Vuelve a la decisión de antes: entra al volver a abrir el mes.' else 'Falta decidir qué es.' end
   where company_id = p_company and clave = p_clave;
  if d.antes is not null and d.antes ? 'decision' and d.antes->>'decision' in ('facturar', 'paga_factura', 'no_es_cobro') then
    update public.conta_banco_decision set decision = d.antes->>'decision', concepto = d.antes->>'concepto', cliente = (d.antes->>'cliente')::integer,
      texto = d.antes->>'texto', factura = d.antes->>'factura', quien = v_quien, at = now(), antes = null
     where company_id = p_company and clave = p_clave;
    return jsonb_build_object('frase', 'Deshecho: vuelve a la decisión de antes.');
  end if;
  delete from public.conta_banco_decision where company_id = p_company and clave = p_clave;
  return jsonb_build_object('frase', 'Deshecho: vuelve a «Lo que falta decidir».');
end $$;
revoke all on function public.conta_banco_decision_deshacer(uuid, text) from public, anon;
grant execute on function public.conta_banco_decision_deshacer(uuid, text) to authenticated;
