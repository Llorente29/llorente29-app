-- supabase/migrations/20261216T1530_3y2zd4_c1_nota_de_cargo.sql
-- cambia: public.conta_cobro_guardar · prueba: supabase/staging/sql/20261216_3y2zd4_c1_nota_de_cargo_prueba.sql
-- cambia: public.conta_cobro_para_enviar · prueba: supabase/staging/sql/20261216_3y2zd4_c1_nota_de_cargo_prueba.sql
-- cambia: public.conta_pantalla_cobro · prueba: supabase/staging/sql/20261216_3y2zd4_c1_nota_de_cargo_prueba.sql
-- cambia: public.conta_recibo · prueba: supabase/staging/sql/20261216_3y2zd4_c1_nota_de_cargo_prueba.sql
--
-- C1 · LA NOTA DE CARGO NUMERADA (plan «Enero de Anny desde Sumied», NC1 del estudio de notas de cargo; Julio, 16/12 8:32:
-- «cada nota con número propio fijo, NC-AAAA-nnnnn, que lo enlace todo»). La nota es el recibo del cobro de un cliente en un
-- mes (conta_recibo, G05): ya lleva las líneas que salen de la tarifa (con la retención RET1 y el IVA del C0), el total, lo
-- que se cobra, el cargo de GoCardless y la factura. Le faltaba un número que no cambie. Ahora:
--
--   1. AÑADE conta_recibo.numero (NC-AAAA-nnnnn, único en la empresa; AAAA = el año del mes de la nota), emitida_at,
--      emitida_por_name y anulada_motivo, y el contador por empresa y año (conta_nota_cargo_contador).
--   2. AÑADE conta_notas_emitir(empresa, mes): da número, en orden de código de cliente, a las notas aprobadas y sin parar
--      del mes que aún no lo tienen. Emitir es el paso entre aprobar y avisar/cargar: el número no se da al preparar
--      (preparar rehace y borra recibos; así no quedan huecos).
--   3. AÑADE conta_nota_anular(nota, motivo): una nota emitida no se borra ni se cambia; si no se ha cargado aún, se anula
--      con su motivo y se queda con su número (estado «cancelado», «este mes no»).
--   4. AÑADE el disparador conta_recibo_nota_fija: con número, ni el número, ni las líneas, ni el total, ni lo que se cobra,
--      ni la empresa, ni el mes cambian, y la nota no se borra. «Este mes no» es anularla, con motivo; una anulada no vuelve.
--   5. CAMBIA en caliente, con la misma firma:
--      · conta_cobro_guardar: «preparar» no toca ni borra una nota emitida (como ya hacía con las enviadas).
--      · conta_cobro_para_enviar: solo sale a GoCardless lo que tiene número (y lo devuelve, para el concepto del cargo).
--      · conta_pantalla_cobro: devuelve el número, cuándo se emitió y el motivo de la anulación.
--
-- No cambia ninguna fila al aplicarse: ningún recibo tiene número hasta que alguien emite. Nada en el camino del pedido.
-- Respaldo de las tres funciones antes de cambiarlas (_respaldar_funcion); la vuelta atrás las restaura de ahí.
-- Vuelta atrás: supabase/vuelta-atras/20261216T1530_3y2zd4_c1_nota_de_cargo.down.sql

select public._respaldar_funcion('public.conta_cobro_guardar(uuid,text,jsonb,jsonb,text)', '20261216T1530_3y2zd4_c1_nota_de_cargo');
select public._respaldar_funcion('public.conta_cobro_para_enviar(uuid,text)', '20261216T1530_3y2zd4_c1_nota_de_cargo');
select public._respaldar_funcion('public.conta_pantalla_cobro(uuid,uuid,text)', '20261216T1530_3y2zd4_c1_nota_de_cargo');

-- 1 · El número ----------------------------------------------------------------------------------------------------------------
alter table public.conta_recibo add column if not exists numero text;
alter table public.conta_recibo add column if not exists emitida_at timestamptz;
alter table public.conta_recibo add column if not exists emitida_por_name text;
alter table public.conta_recibo add column if not exists anulada_motivo text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'conta_recibo_numero_forma') then
    alter table public.conta_recibo add constraint conta_recibo_numero_forma
      check (numero is null or (numero ~ '^NC-\d{4}-\d{5}$' and substr(numero, 4, 4) = substr(mes, 1, 4) and emitida_at is not null));
  end if;
end $$;
create unique index if not exists conta_recibo_numero on public.conta_recibo (company_id, numero) where numero is not null;
comment on column public.conta_recibo.numero is
  'C1 · El número de la nota de cargo (NC-AAAA-nnnnn), fijo: lo da conta_notas_emitir y no cambia nunca. Viaja en el concepto del cargo de GoCardless, el aviso, la factura, los avisos de recobro y el cierre. Null mientras el recibo está solo preparado.';
comment on column public.conta_recibo.anulada_motivo is 'C1 · Por qué se anuló una nota emitida (conta_nota_anular). La nota se queda con su número.';

create table if not exists public.conta_nota_cargo_contador (
  company_id uuid not null references public.company(id) on delete cascade,
  anio       int not null check (anio between 2000 and 2999),
  account_id uuid not null references public.accounts(id) on delete cascade,
  ultimo     int not null default 0 check (ultimo between 0 and 99999),
  primary key (company_id, anio)
);
comment on table public.conta_nota_cargo_contador is 'C1 · El último número de nota de cargo dado por empresa y año (el año del mes de la nota). Solo lo mueve conta_notas_emitir.';
alter table public.conta_nota_cargo_contador enable row level security;
drop policy if exists conta_nota_cargo_contador_leer on public.conta_nota_cargo_contador;
create policy conta_nota_cargo_contador_leer on public.conta_nota_cargo_contador for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_nota_cargo_contador from anon;
revoke insert, update, delete on public.conta_nota_cargo_contador from authenticated;
grant select on public.conta_nota_cargo_contador to authenticated;
grant all on public.conta_nota_cargo_contador to service_role;

-- 4 · La nota emitida no cambia --------------------------------------------------------------------------------------------------
create or replace function public._conta_recibo_nota_fija()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.numero is not null then
      raise exception 'La nota % ya está emitida: no se borra. Si no se ha cargado, se anula con su motivo.', old.numero using errcode = '23514';
    end if;
    return old;
  end if;
  if old.numero is null then
    -- Sin número aún: solo se comprueba que el número, si llega, llega con su emisión.
    return new;
  end if;
  if new.numero is distinct from old.numero then
    raise exception 'La nota % no cambia de número.', old.numero using errcode = '23514';
  end if;
  if new.lineas is distinct from old.lineas or new.total_cent is distinct from old.total_cent or new.cobrar_cent is distinct from old.cobrar_cent
     or new.company_id is distinct from old.company_id or new.mes is distinct from old.mes or new.emitida_at is distinct from old.emitida_at then
    raise exception 'La nota % ya está emitida: sus líneas y su importe no cambian. Si no se ha cargado, anúlala.', old.numero using errcode = '23514';
  end if;
  -- La decisión es un control, no el contenido: el cliente puede parar la nota desde el portal y la gestoría volver a
  -- aprobarla (sale igual, con su número). Lo que no cabe es dejarla fuera sin anularla, ni deshacer una anulación.
  if old.estado = 'cancelado' and old.anulada_motivo is not null and (new.estado is distinct from old.estado or new.decision is distinct from old.decision) then
    raise exception 'La nota % está anulada: se queda así.', old.numero using errcode = '23514';
  end if;
  if new.decision = 'este_mes_no' and old.decision <> 'este_mes_no' and not (new.estado = 'cancelado' and new.anulada_motivo is not null) then
    raise exception 'La nota % ya está emitida: para dejarla fuera de este cobro, anúlala con su motivo.', old.numero using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists conta_recibo_nota_fija on public.conta_recibo;
create trigger conta_recibo_nota_fija before update or delete on public.conta_recibo
  for each row execute function public._conta_recibo_nota_fija();

-- 2 · Emitir las notas del mes ---------------------------------------------------------------------------------------------------
-- Lo pueden lanzar un administrador o un encargado de la cuenta, o el servidor (conta-cobro, antes de enviar a GoCardless:
-- nada sale sin número). Devuelve cuántas y de qué número a qué número.
create or replace function public.conta_notas_emitir(p_company uuid, p_mes text, p_quien text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_anio int; v_quien text; v_x record; v_n int := 0; v_ultimo int; v_primero text; v_ult text; v_cent bigint := 0;
  v_servidor boolean := coalesce(auth.role(), '') = 'service_role';
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (v_servidor or public.belongs_to_account(v_cuenta)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not v_servidor and not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado emite las notas de cargo.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  v_anio := substr(p_mes, 1, 4)::int;
  -- El nombre lo pone el servidor (la persona que pulsó en conta-cobro); desde la pantalla, siempre quien está dentro.
  v_quien := case when v_servidor then coalesce(nullif(btrim(p_quien), ''), 'Sumied') else public.conta_nombre_actor() end;
  -- El contador de la empresa y el año, bloqueado mientras se numera (dos emisiones a la vez esperan una a otra).
  insert into public.conta_nota_cargo_contador (company_id, anio, account_id) values (p_company, v_anio, v_cuenta) on conflict do nothing;
  select ultimo into v_ultimo from public.conta_nota_cargo_contador where company_id = p_company and anio = v_anio for update;
  for v_x in
    select r.id, coalesce(r.cobrar_cent, r.total_cent) cent
      from public.conta_recibo r
      left join public.conta_cobro_cliente cc on cc.company_id = r.company_id and cc.party_id = r.party_id
      left join public.party p on p.id = r.party_id
     where r.company_id = p_company and r.mes = p_mes and r.numero is null and r.estado = 'preparado'
       and r.decision = 'aprobado' and cardinality(r.parado) = 0 and r.cobrar_cent is not null
     order by cc.codigo_cliente nulls last, lower(coalesce(p.name, '')), r.id
     for update of r
  loop
    if v_ultimo >= 99999 then raise exception 'El contador de notas de % de esta empresa ha llegado a 99999.', v_anio using errcode = '22003'; end if;
    v_ultimo := v_ultimo + 1;
    v_ult := 'NC-' || v_anio || '-' || lpad(v_ultimo::text, 5, '0');
    v_primero := coalesce(v_primero, v_ult);
    update public.conta_recibo set numero = v_ult, emitida_at = now(), emitida_por_name = v_quien, updated_at = now() where id = v_x.id;
    perform public._conta_cobro_evento(v_x.id, 'emitida', format('Nota de cargo %s emitida: %s.', v_ult, public._conta_gestoria_euros(v_x.cent / 100.0)), jsonb_build_object('numero', v_ult), v_quien);
    v_n := v_n + 1; v_cent := v_cent + v_x.cent;
  end loop;
  update public.conta_nota_cargo_contador set ultimo = v_ultimo where company_id = p_company and anio = v_anio;
  return jsonb_build_object('n', v_n, 'desde', v_primero, 'hasta', v_ult, 'cent', v_cent,
    'frase', case when v_n = 0 then format('No hay notas de %s por emitir: emitir pide el recibo aprobado y sin nada que lo pare.', p_mes)
                  when v_n = 1 then format('Emitida la nota %s por %s.', v_primero, public._conta_gestoria_euros(v_cent / 100.0))
                  else format('Emitidas %s notas, de la %s a la %s, por %s.', v_n, v_primero, v_ult, public._conta_gestoria_euros(v_cent / 100.0)) end);
end $$;

-- 3 · Anular una nota emitida que aún no se ha cargado ---------------------------------------------------------------------------
create or replace function public.conta_nota_anular(p_nota uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_r public.conta_recibo; v_quien text := public.conta_nombre_actor();
begin
  select * into v_r from public.conta_recibo where id = p_nota for update;
  if v_r.id is null or not public.belongs_to_account(v_r.account_id) then raise exception 'Esa nota no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_r.account_id) then raise exception 'Solo un administrador o un encargado anula una nota.' using errcode = '42501'; end if;
  if v_r.numero is null then raise exception 'Ese recibo aún no es una nota emitida: basta con «este mes no».' using errcode = '23514'; end if;
  if v_r.estado = 'cancelado' then raise exception 'La nota % ya está anulada.', v_r.numero using errcode = '23514'; end if;
  if v_r.estado <> 'preparado' or v_r.gc_cobro_id is not null then
    raise exception 'La nota % ya tiene su cargo en GoCardless: no se anula aquí (se cancela el cargo o se devuelve).', v_r.numero using errcode = '23514';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Di por qué se anula la nota.' using errcode = '22023'; end if;
  update public.conta_recibo set estado = 'cancelado', decision = 'este_mes_no', anulada_motivo = btrim(p_motivo),
         decidido_por_name = v_quien, decidido_at = now(), updated_at = now()
   where id = p_nota;
  perform public._conta_cobro_evento(p_nota, 'anulada', format('Nota %s anulada: %s', v_r.numero, btrim(p_motivo)), jsonb_build_object('numero', v_r.numero), v_quien);
  return jsonb_build_object('frase', format('Nota %s anulada. Se queda con su número y no se cargará.', v_r.numero));
end $$;

-- 5 · Preparar no toca lo emitido; a GoCardless solo va lo numerado; la pantalla enseña el número --------------------------------
create or replace function public.conta_cobro_guardar(p_company uuid, p_mes text, p_recibos jsonb, p_sin_recibo jsonb, p_quien text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_x jsonb; v_n int := 0; v_ya int := 0; v_quitados int := 0; v_claves text[] := '{}'; v_r public.conta_recibo; v_sin_codigo int;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  for v_x in select * from jsonb_array_elements(coalesce(p_recibos, '[]'::jsonb)) loop
    v_claves := v_claves || (v_x->>'clave');
    select * into v_r from public.conta_recibo where clave = v_x->>'clave' for update;
    -- C1 · Una nota emitida (con número) no se vuelve a preparar, como una enviada.
    if v_r.id is not null and (v_r.estado <> 'preparado' or v_r.numero is not null) then v_ya := v_ya + 1; continue; end if;
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, anterior_cent, anterior_de_gocardless,
      cambios, pide_clic, parado, factura, cobrar_cent)
    values (v_cuenta, p_company, (v_x->>'party_id')::uuid, p_mes, v_x->>'clave', coalesce(v_x->'lineas', '[]'), (v_x->>'total_cent')::int,
      nullif(v_x->>'anterior_cent', '')::int, coalesce((v_x->>'anterior_de_gocardless')::boolean, false), coalesce(v_x->'cambios', '[]'),
      nullif(v_x->>'pide_clic', ''), coalesce(array(select jsonb_array_elements_text(v_x->'parado')), '{}'), v_x->'factura', nullif(v_x->>'cobrar_cent', '')::int)
    on conflict (clave) do update set lineas = excluded.lineas, total_cent = excluded.total_cent, anterior_cent = excluded.anterior_cent,
      anterior_de_gocardless = excluded.anterior_de_gocardless, cambios = excluded.cambios, pide_clic = excluded.pide_clic, parado = excluded.parado,
      factura = excluded.factura, cobrar_cent = excluded.cobrar_cent, updated_at = now(),
      decision = case when public.conta_recibo.total_cent <> excluded.total_cent or cardinality(excluded.parado) > 0 then 'pendiente' else public.conta_recibo.decision end
    where public.conta_recibo.estado = 'preparado' and public.conta_recibo.numero is null;
    v_n := v_n + 1;
  end loop;
  with q as (delete from public.conta_recibo where company_id = p_company and mes = p_mes and estado = 'preparado' and numero is null and not (clave = any (v_claves)) returning 1)
  select count(*) into v_quitados from q;
  insert into public.conta_cobro_mes (company_id, mes, account_id, sin_recibo, aviso_el, cargo_el, preparado_at, preparado_por_name)
  values (p_company, p_mes, v_cuenta, coalesce(p_sin_recibo, '[]'),
    (p_mes || '-' || lpad((public._conta_cobro_ajustes(p_company)->>'dia_aviso'), 2, '0'))::date,
    (p_mes || '-' || lpad((public._conta_cobro_ajustes(p_company)->>'dia_cargo'), 2, '0'))::date, now(), p_quien)
  on conflict (company_id, mes) do update set sin_recibo = excluded.sin_recibo, preparado_at = now(), preparado_por_name = excluded.preparado_por_name;
  v_sin_codigo := public._conta_cobro_codigos(p_company);
  return jsonb_build_object('guardados', v_n, 'ya_enviados', v_ya, 'quitados', v_quitados, 'sin_codigo', v_sin_codigo,
    'frase', case when v_n = 1 then format('Preparado 1 recibo de %s.', p_mes) else format('Preparados %s recibos de %s.', v_n, p_mes) end || case when v_ya > 0 then format(' %s ya estaban emitidos o enviados y no se tocan.', v_ya) else '' end
      || case when v_sin_codigo = 1 then ' 1 cliente sin su código de cliente: no se cobra hasta tenerlo.'
              when v_sin_codigo > 1 then format(' %s clientes sin su código de cliente: no se cobran hasta tenerlo.', v_sin_codigo) else '' end);
end $$;

create or replace function public.conta_cobro_para_enviar(p_company uuid, p_mes text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'clave', r.clave, 'party_id', r.party_id, 'cobrar_cent', r.cobrar_cent, 'total_cent', r.total_cent,
           'mandato_gc_id', m.gc_id, 'mandato_estado', m.estado, 'cargo_el', cm.cargo_el, 'numero', r.numero) order by r.numero), '[]'::jsonb)
    from public.conta_recibo r
    join public.conta_cobro_mes cm on cm.company_id = r.company_id and cm.mes = r.mes
    left join public.conta_cobro_cliente cc on cc.company_id = r.company_id and cc.party_id = r.party_id
    left join lateral (select x.gc_id, x.estado from public.conta_gc_mandato x
                        where x.company_id = r.company_id and x.gc_cliente_id = cc.gc_cliente_id
                          and x.estado in ('pending_customer_approval', 'pending_submission', 'submitted', 'active')
                        order by x.creado desc nulls last limit 1) m on true
   where r.company_id = p_company and r.mes = p_mes and r.estado = 'preparado' and r.decision = 'aprobado' and cardinality(r.parado) = 0
     and r.cobrar_cent is not null and r.numero is not null
$$;

create or replace function public.conta_pantalla_cobro(p_cuenta uuid, p_company uuid, p_mes text)
returns jsonb language sql stable security definer set search_path = public as $$
  with permiso as (select p_cuenta as cuenta where public.belongs_to_account(p_cuenta))
  select jsonb_build_object(
    'mes', (select to_jsonb(m) - 'account_id' from public.conta_cobro_mes m where m.company_id = p_company and m.mes = p_mes and m.account_id = (select cuenta from permiso)),
    'ajustes', (select public._conta_cobro_ajustes(p_company) where exists (select 1 from public.company c where c.id = p_company and c.account_id = (select cuenta from permiso))),
    'conexion', (select jsonb_build_object('entorno', g.entorno) from public.conta_cobro_gocardless g where g.company_id = p_company and g.account_id = (select cuenta from permiso)),
    'recibos', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'cliente_id', r.party_id, 'cliente', p.name, 'clave', r.clave, 'lineas', r.lineas,
        'total_cent', r.total_cent, 'cobrar_cent', r.cobrar_cent, 'anterior_cent', r.anterior_cent, 'cambios', r.cambios, 'pide_clic', r.pide_clic,
        'parado', to_jsonb(r.parado), 'decision', r.decision, 'estado', r.estado, 'cargo_el', r.cargo_el, 'confirmado_el', r.confirmado_el,
        'factura', (select i.number_text from public.customer_invoice i where i.id = r.invoice_id), 'factura_id', r.invoice_id,
        'numero', r.numero, 'emitida_at', r.emitida_at, 'anulada_motivo', r.anulada_motivo) order by p.name)
      from public.conta_recibo r join public.party p on p.id = r.party_id
     where r.company_id = p_company and r.mes = p_mes and r.account_id = (select cuenta from permiso)), '[]'::jsonb))
$$;

-- Permisos: emitir y anular, desde la pantalla (con su comprobación dentro) y el servidor; el disparador, de nadie.
revoke all on function public._conta_recibo_nota_fija() from public, anon, authenticated;
revoke all on function public.conta_notas_emitir(uuid, text, text) from public, anon;
grant execute on function public.conta_notas_emitir(uuid, text, text) to authenticated, service_role;
revoke all on function public.conta_nota_anular(uuid, text) from public, anon;
grant execute on function public.conta_nota_anular(uuid, text) to authenticated, service_role;
