-- supabase/migrations/20261130T1700_r23h2_aplicar_en_segundo_plano.sql
-- cambia: public.conta_clientes_datos_aplicar · prueba: supabase/staging/sql/20261130_r23h2_aplicar_en_segundo_plano_prueba.sql
--
-- R23h2 · «Aplicar los que se arreglan solos» de «Datos de los clientes», en segundo plano (Julio, 30/11).
--
-- Lo que pasó: el 30/11, en QBO Integrity, el botón quiso escribir 2.734 datos en 473 fichas en UNA llamada y se cortó a
-- los 8 s (el statement_timeout de PostgREST): «No se ha aplicado nada: Está tardando más de lo normal». No se escribió
-- nada (conta_cliente_dato_cambio con 0 filas): era todo o nada. Medido en producción, en solo lectura: la comparación de
-- las cuatro fuentes (_conta_clientes_datos) tarda 1,7 s con 473 clientes, y conta_clientes_datos_aplicar la hacía DOS
-- veces (para contar y para recorrer) antes de escribir uno a uno los 2.734 datos.
--
-- Ahora, como el X14m y el R23g:
--   · la pantalla PIDE aplicar (conta_clientes_datos_aplicar_pedir): mira que siguen siendo los datos que vio la persona
--     (la confirmación, igual que antes) haciendo la comparación UNA vez, y la GUARDA en el pedido (el plan: por ficha,
--     cada dato con su propuesta, su fuente, su porqué y lo que tenía la ficha). Tarda lo que la comparación (1,7 s).
--   · un trabajo de la base (conta_clientes_datos_aplicar_trabajar, cada 5 segundos con pg_cron, fuera de PostgREST)
--     escribe por tandas de 50 fichas, cada tanda en su transacción (todo o nada), sin volver a comparar: antes de escribir
--     cada dato mira que la ficha sigue diciendo lo que decía al pedirlo; si alguien lo ha cambiado mientras, no lo toca y lo
--     dice. Cada dato que no se puede escribir sale con su porqué, en palabras (como antes).
--   · la pantalla lo sigue con conta_clientes_datos_aplicar_avance (barra de avance) y al acabar dice cuántos datos y fichas
--     ha escrito y lo que no. Si el servidor corta dos tandas seguidas, para y lo dice; «Seguir aplicando»
--     (conta_clientes_datos_aplicar_seguir) lo retoma donde iba. Lo ya escrito se queda (con su apunte).
--   · conta_clientes_datos_aplicar (misma firma, con su respaldo) ya no escribe: pide, como la pantalla. Así no queda ningún
--     camino que se corte a los 8 s.
--
-- Solo añade una tabla, funciones nuevas y un cron, y cambia conta_clientes_datos_aplicar. No cambia ninguna fila al
-- aplicarse. Nada se escribe solo: el cron solo trabaja lo que una persona ha pedido y confirmado. Nada en el camino del
-- pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261130T1700_r23h2_aplicar_en_segundo_plano.down.sql

-- 1 · El pedido -------------------------------------------------------------------------------------------------------------
create table if not exists public.conta_cliente_datos_aplicacion (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references public.accounts(id),
  company_id      uuid not null references public.company(id),
  pedido_por      uuid not null,
  quien_nombre    text,
  pedido_en       timestamptz not null default now(),
  estado          text not null default 'pedido' check (estado in ('pedido', 'hecho', 'fallo')),
  plan            jsonb not null,
  fichas          int not null,
  datos           int not null,
  hechas          int not null default 0,
  escritos        int not null default 0,
  fichas_escritas int not null default 0,
  fallos          jsonb not null default '[]'::jsonb,
  tandas          int not null default 0,
  ultima_tanda_at timestamptz,
  empezado_en     timestamptz,
  terminado_en    timestamptz,
  segundos        numeric,
  mensaje         text,
  motivo          text,
  tecnico         text
);
comment on table public.conta_cliente_datos_aplicacion is
  'R23h2 · «Aplicar los que se arreglan solos» de «Datos de los clientes», en segundo plano: quién y cuándo lo pidió, el plan (la comparación hecha UNA vez al pedirlo: por ficha, cada dato con su propuesta, fuente, porqué y lo que tenía la ficha), por dónde va (hechas: fichas recorridas; escritos: datos escritos), lo que no se pudo escribir (fallos, en palabras) y cómo acabó. El id es el lote de conta_cliente_dato_cambio. Lo escriben solo las funciones conta_clientes_datos_aplicar_*.';
alter table public.conta_cliente_datos_aplicacion enable row level security;
revoke all on public.conta_cliente_datos_aplicacion from public, anon, authenticated;
create unique index if not exists conta_cliente_datos_aplicacion_viva on public.conta_cliente_datos_aplicacion (company_id) where estado = 'pedido';
create index if not exists conta_cliente_datos_aplicacion_empresa on public.conta_cliente_datos_aplicacion (company_id, pedido_en desc);

-- 2 · Lo que dice ahora la ficha de un dato (como lo ve la comparación: sin espacios a los lados, vacío = nulo) ------------------
create or replace function public._conta_cliente_dato_en_ficha(p_company uuid, p_party uuid, p_campo text)
returns text language sql stable security definer set search_path = public as $f$
  select nullif(btrim(case p_campo
    when 'nombre' then (select legal_name from public.customer_fiscal where party_id = p_party)
    when 'nif' then (select tax_id from public.party where id = p_party)
    when 'tipo' then (select entity_kind from public.customer_fiscal where party_id = p_party)
    when 'calle' then (select fiscal_street from public.customer_fiscal where party_id = p_party)
    when 'cp' then (select fiscal_postal_code from public.customer_fiscal where party_id = p_party)
    when 'ciudad' then (select fiscal_city from public.customer_fiscal where party_id = p_party)
    when 'provincia' then (select fiscal_province from public.customer_fiscal where party_id = p_party)
    when 'correo' then (select email from public.customer_fiscal where party_id = p_party)
    when 'telefono' then (select phone from public.customer_fiscal where party_id = p_party)
    when 'codigo_cegid' then (select codigo_cliente::text from public.conta_cobro_cliente where company_id = p_company and party_id = p_party)
  end), '')
$f$;
comment on function public._conta_cliente_dato_en_ficha(uuid, uuid, text) is 'R23h2 · Lo que dice ahora la ficha de un cliente en un dato, como lo ve la comparación de «Datos de los clientes».';
revoke all on function public._conta_cliente_dato_en_ficha(uuid, uuid, text) from public, anon, authenticated;

-- Un número a la española, como lo pinta la pantalla (toLocaleString('es-ES')): 2734, 12.345.
create or replace function public._conta_n_es(p bigint) returns text language sql immutable as $f$
  select case when abs(coalesce(p, 0)) < 10000 then coalesce(p, 0)::text else replace(to_char(p, 'FM999,999,999,990'), ',', '.') end
$f$;
revoke all on function public._conta_n_es(bigint) from public, anon, authenticated;

-- 3 · Por dónde va (para la pantalla, los de la cuenta) -------------------------------------------------------------------------
-- nada (nunca se ha pedido), en_cola (pedido y sin empezar), aplicando (hechas de fichas), hecho o fallo (con su frase).
create or replace function public.conta_clientes_datos_aplicar_avance(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare v_cuenta uuid; a public.conta_cliente_datos_aplicacion;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (auth.uid() is null or public.belongs_to_account(v_cuenta)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_cliente_datos_aplicacion where company_id = p_company order by (estado = 'pedido') desc, pedido_en desc limit 1;
  if a.id is null then return jsonb_build_object('estado', 'nada'); end if;
  return jsonb_build_object('id', a.id,
    'estado', case when a.estado = 'pedido' and a.tandas = 0 then 'en_cola' when a.estado = 'pedido' then 'aplicando' else a.estado end,
    'fichas', a.fichas, 'datos', a.datos, 'hechas', a.hechas, 'escritos', a.escritos, 'fichasEscritas', a.fichas_escritas,
    'fallos', (select coalesce(jsonb_agg(jsonb_build_object('nombre', f->>'nombre', 'campo', f->>'campo', 'porque', f->>'porque')), '[]'::jsonb) from jsonb_array_elements(a.fallos) f),
    'texto', a.mensaje, 'motivo', a.motivo, 'por', a.quien_nombre, 'pedido_en', a.pedido_en, 'terminado_en', a.terminado_en, 'segundos', a.segundos);
end $f$;
comment on function public.conta_clientes_datos_aplicar_avance(uuid) is
  'R23h2 · Cómo va «Aplicar los que se arreglan solos» de una empresa: nada, en_cola, aplicando (hechas de fichas; escritos de datos), hecho o fallo (texto: la frase; fallos: lo que no se pudo escribir, con su porqué). Solo lee.';
revoke all on function public.conta_clientes_datos_aplicar_avance(uuid) from public, anon;
grant execute on function public.conta_clientes_datos_aplicar_avance(uuid) to authenticated, service_role;

-- 4 · Pedirlo (un administrador o un encargado) ------------------------------------------------------------------------------
-- p_esperados: cuántos datos vio la persona en la confirmación. Si ya no son esos, no se pide nada y se dice (como antes).
-- La comparación se hace aquí UNA vez y se guarda: las tandas no la repiten. Pedirlo dos veces no hace nada dos veces.
create or replace function public.conta_clientes_datos_aplicar_pedir(p_company uuid, p_esperados int, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare v_cuenta uuid; v_plan jsonb; v_fichas int; v_datos int;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia los datos de los clientes.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_cliente_datos_aplicacion:' || p_company::text, 0));
  if exists (select 1 from public.conta_cliente_datos_aplicacion where company_id = p_company and estado = 'pedido') then
    return public.conta_clientes_datos_aplicar_avance(p_company);
  end if;
  -- El plan: las fichas con algún dato que se arregla solo, cada una con esos datos (y lo de entre paréntesis del nombre,
  -- que va a Observaciones con el nombre). Cuenta igual que el resumen de la pantalla (datosSolos).
  with x as (select * from public._conta_clientes_datos(p_company)),
  f as (
    select x.party_id, x.nombre, x.nota_nombre,
           jsonb_agg(jsonb_build_object('campo', e->>'campo', 'propuesta', e->>'propuesta', 'fuente', e->>'fuente', 'porque', e->>'porque', 'ficha', e->>'ficha') order by i) datos
      from x, jsonb_array_elements(x.datos) with ordinality t(e, i)
     where e->>'estado' = 'solo'
     group by x.party_id, x.nombre, x.nota_nombre
  )
  select coalesce(jsonb_agg(jsonb_build_object('party', party_id, 'nombre', nombre,
                    'nota', case when exists (select 1 from jsonb_array_elements(datos) d where d->>'campo' = 'nombre') then nota_nombre end, 'datos', datos)
                  order by nombre, party_id), '[]'::jsonb),
         count(*)::int,
         coalesce(sum(jsonb_array_length(datos) + case when nota_nombre is not null and exists (select 1 from jsonb_array_elements(datos) d where d->>'campo' = 'nombre') then 1 else 0 end), 0)::int
    into v_plan, v_fichas, v_datos from f;
  if v_datos is distinct from p_esperados then
    raise exception 'Mientras mirabas han cambiado los datos: ahora se arreglan solos %, no %. Vuelve a abrir la confirmación.', v_datos, p_esperados using errcode = '40001';
  end if;
  if v_datos = 0 then raise exception 'Ahora no hay nada que se arregle solo.' using errcode = '22023'; end if;
  insert into public.conta_cliente_datos_aplicacion (account_id, company_id, pedido_por, quien_nombre, plan, fichas, datos)
  values (v_cuenta, p_company, auth.uid(), coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor()), v_plan, v_fichas, v_datos);
  return public.conta_clientes_datos_aplicar_avance(p_company);
end $f$;
comment on function public.conta_clientes_datos_aplicar_pedir(uuid, int, text) is
  'R23h2 · «Aplicar los que se arreglan solos», pedido: si siguen siendo los datos que vio la persona (p_esperados), guarda la comparación (el plan) y la base los escribe en segundo plano, por tandas de 50 fichas (conta_clientes_datos_aplicar_trabajar). Devuelve lo mismo que conta_clientes_datos_aplicar_avance. Administrador o encargado.';
revoke all on function public.conta_clientes_datos_aplicar_pedir(uuid, int, text) from public, anon;
grant execute on function public.conta_clientes_datos_aplicar_pedir(uuid, int, text) to authenticated;

-- 5 · Seguir lo que se paró (fallo): con el mismo plan, desde donde iba ----------------------------------------------------------
create or replace function public.conta_clientes_datos_aplicar_seguir(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare v_cuenta uuid; a public.conta_cliente_datos_aplicacion;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia los datos de los clientes.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_cliente_datos_aplicacion:' || p_company::text, 0));
  select * into a from public.conta_cliente_datos_aplicacion where company_id = p_company order by (estado = 'pedido') desc, pedido_en desc limit 1 for update;
  if a.id is null then raise exception 'No hay nada pedido que seguir.' using errcode = 'P0002'; end if;
  if a.estado = 'fallo' and a.hechas < a.fichas then
    update public.conta_cliente_datos_aplicacion set estado = 'pedido', pedido_por = auth.uid(), quien_nombre = coalesce(public.conta_nombre_actor(), quien_nombre),
      ultima_tanda_at = now(), terminado_en = null, mensaje = null, motivo = null, tecnico = null where id = a.id;
  end if;
  return public.conta_clientes_datos_aplicar_avance(p_company);
end $f$;
comment on function public.conta_clientes_datos_aplicar_seguir(uuid) is
  'R23h2 · «Seguir aplicando»: retoma un «Aplicar los que se arreglan solos» que se paró, con el mismo plan y desde la ficha donde iba. Administrador o encargado.';
revoke all on function public.conta_clientes_datos_aplicar_seguir(uuid) from public, anon;
grant execute on function public.conta_clientes_datos_aplicar_seguir(uuid) to authenticated;

-- 6 · El trabajo ----------------------------------------------------------------------------------------------------------------
-- Uno cada vez en toda la base. Cada vuelta (cada 5 segundos) escribe UNA tanda de 50 fichas del pedido más antiguo, en su
-- transacción: todo o nada. Como la persona que lo pidió (su nombre en cada apunte), si sigue siendo administradora o
-- encargada. Cada dato: si la ficha ya no dice lo que decía al pedirlo, no se toca y se dice; si no se puede escribir, se dice
-- por qué; lo demás se escribe y se apunta (lote = el id del pedido).
create or replace function public.conta_clientes_datos_aplicar_trabajar(p_id uuid default null)
returns text language plpgsql security definer set search_path = public as $f$
declare
  a public.conta_cliente_datos_aplicacion; c jsonb; e jsonb; v_ahora text; v_ok boolean; v_n int := 0; v_fichas int := 0; v_fallos jsonb := '[]'::jsonb;
  v_tanda int := 0; v_msg text; v_hint text; v_estado text; v_t0 timestamptz := clock_timestamp(); v_claims text; v_activa text; v_corte text;
  v_mensaje text; v_hecho text; v_err text; v_errst text; v_total_fallos int;
  c_tanda constant int := 50;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('conta_cliente_datos_aplicacion:trabajo', 0)) then return 'Ya hay otro trabajando.'; end if;
  select * into a from public.conta_cliente_datos_aplicacion where estado = 'pedido' and (p_id is null or id = p_id) order by pedido_en limit 1 for update skip locked;
  if a.id is null then return 'Nada pedido.'; end if;

  -- Dos cortes seguidos en el servidor desde la última tanda: no se insiste a ciegas.
  if to_regclass('cron.job_run_details') is not null then
    execute $q$select count(*)::text from cron.job_run_details d join cron.job j on j.jobid = d.jobid
                where j.jobname = 'conta-clientes-datos-aplicar' and d.status = 'failed' and d.start_time >= $1$q$
      into v_corte using coalesce(a.ultima_tanda_at, a.pedido_en);
  end if;
  if coalesce(v_corte, '0')::int >= 2 then
    update public.conta_cliente_datos_aplicacion set estado = 'fallo', terminado_en = now(), motivo = 'cortado',
      mensaje = format('Se ha parado: el servidor ha cortado la tanda dos veces. Lo aplicado hasta aquí se queda (%s datos en %s fichas). Pulsa «Seguir aplicando».',
                       public._conta_n_es(a.escritos), public._conta_n_es(a.fichas_escritas))
     where id = a.id;
    return 'Cortado.';
  end if;

  update public.conta_cliente_datos_aplicacion set empezado_en = coalesce(empezado_en, now()) where id = a.id;
  v_claims := current_setting('request.jwt.claims', true); v_activa := current_setting('folvy.cuenta_activa', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a.pedido_por, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', a.pedido_por::text || ':' || a.account_id::text, true);
  begin
    if not public.current_user_is_admin_or_manager_of(a.account_id) then
      raise exception 'Se ha parado: quien lo pidió ya no es administrador ni encargado de la cuenta.' using errcode = '42501';
    end if;
    for c in select x from jsonb_array_elements(a.plan) with ordinality t(x, o) where o > a.hechas and o <= a.hechas + c_tanda order by o loop
      v_tanda := v_tanda + 1; v_ok := false;
      for e in select * from jsonb_array_elements(c->'datos') loop
        begin
          v_ahora := public._conta_cliente_dato_en_ficha(a.company_id, (c->>'party')::uuid, e->>'campo');
          if v_ahora is distinct from nullif(btrim(e->>'ficha'), '') then
            v_fallos := v_fallos || jsonb_build_object('partyId', c->>'party', 'nombre', c->>'nombre', 'campo', e->>'campo',
              'porque', format('Alguien lo ha cambiado mientras se aplicaba (ahora dice «%s»): no se ha tocado.', coalesce(v_ahora, 'nada')));
            continue;
          end if;
          perform public._conta_cliente_dato_escribir(a.company_id, (c->>'party')::uuid, e->>'campo', e->>'propuesta', e->>'fuente', e->>'porque', 'solo', a.id);
          v_n := v_n + 1; v_ok := true;
          if e->>'campo' = 'nombre' and nullif(c->>'nota', '') is not null then
            perform public._conta_cliente_dato_escribir(a.company_id, (c->>'party')::uuid, 'notas',
              concat_ws(' · ', nullif(btrim((select notes from public.customer_fiscal where party_id = (c->>'party')::uuid)), ''), c->>'nota'), 'Bitrix24',
              'Lo de entre paréntesis o «SOLO LABORAL» del nombre de Bitrix24.', 'solo', a.id);
            v_n := v_n + 1;
          end if;
        exception when others then
          get stacked diagnostics v_err = message_text, v_errst = returned_sqlstate;
          v_fallos := v_fallos || jsonb_build_object('partyId', c->>'party', 'nombre', c->>'nombre', 'campo', e->>'campo',
            'porque', case when v_errst in ('22023', '23505', 'P0002', '42501', '23514') then v_err else 'Ha fallado en el servidor al escribirlo.' end,
            'tecnico', left(v_errst || ' ' || coalesce(v_err, ''), 500));
        end;
      end loop;
      if v_ok then v_fichas := v_fichas + 1; end if;
    end loop;
    update public.conta_cliente_datos_aplicacion set hechas = hechas + v_tanda, escritos = escritos + v_n, fichas_escritas = fichas_escritas + v_fichas,
      fallos = fallos || v_fallos, tandas = tandas + 1, ultima_tanda_at = now() where id = a.id
      returning * into a;
    if a.hechas >= a.fichas then
      v_total_fallos := jsonb_array_length(a.fallos);
      v_hecho := format('Aplicados %s %s en %s %s.', public._conta_n_es(a.escritos), case when a.escritos = 1 then 'dato' else 'datos' end,
                        public._conta_n_es(a.fichas_escritas), case when a.fichas_escritas = 1 then 'ficha' else 'fichas' end)
                 || case when v_total_fallos = 1 then ' 1 no se ha podido escribir: sale abajo, con el porqué.'
                         when v_total_fallos > 1 then format(' %s no se han podido escribir: salen abajo, con el porqué.', public._conta_n_es(v_total_fallos)) else '' end;
      update public.conta_cliente_datos_aplicacion set estado = 'hecho', terminado_en = now(), mensaje = v_hecho,
        segundos = round(extract(epoch from now() - coalesce(empezado_en, pedido_en))::numeric, 1) where id = a.id;
    else
      v_hecho := format('Tanda %s: %s de %s fichas.', a.tandas, a.hechas, a.fichas);
    end if;
  exception
    when query_canceled then
      get stacked diagnostics v_msg = message_text, v_estado = returned_sqlstate;
      v_mensaje := 'Se ha parado: la tanda ha tardado demasiado y no se ha escrito nada de ella. Pulsa «Seguir aplicando».';
    when others then
      get stacked diagnostics v_msg = message_text, v_hint = pg_exception_hint, v_estado = returned_sqlstate;
      v_mensaje := case when v_estado in ('23514', '42501', 'P0002', '23505', '22023') then v_msg
                        else 'Se ha parado: ha fallado en el servidor y no se ha escrito nada de esta tanda. Pulsa «Seguir aplicando».' end;
  end;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('folvy.cuenta_activa', coalesce(v_activa, ''), true);
  if v_mensaje is not null then
    select * into a from public.conta_cliente_datos_aplicacion where id = a.id;
    update public.conta_cliente_datos_aplicacion set estado = 'fallo', terminado_en = now(),
      mensaje = v_mensaje || case when a.escritos > 0 then format(' Lo aplicado hasta aquí se queda: %s datos en %s fichas.', public._conta_n_es(a.escritos), public._conta_n_es(a.fichas_escritas)) else '' end,
      motivo = coalesce(v_hint, v_estado), tecnico = left(v_estado || ' ' || coalesce(v_msg, ''), 2000),
      segundos = round(extract(epoch from clock_timestamp() - v_t0)::numeric, 1) where id = a.id;
    return v_mensaje;
  end if;
  return v_hecho;
end $f$;
comment on function public.conta_clientes_datos_aplicar_trabajar(uuid) is
  'R23h2 · El trabajo de «Aplicar los que se arreglan solos» en segundo plano: una tanda de 50 fichas por vuelta, del plan guardado al pedirlo (sin volver a comparar), en su transacción, como quien lo pidió. Solo el cron conta-clientes-datos-aplicar (y las pruebas, con su id).';
revoke all on function public.conta_clientes_datos_aplicar_trabajar(uuid) from public, anon, authenticated;

-- 7 · conta_clientes_datos_aplicar (misma firma, con su respaldo): ya no escribe, pide -----------------------------------------
-- Antes escribía los 2.734 datos en la llamada y se cortaba a los 8 s. Ahora hace lo mismo que la pantalla: pedirlo.
select public._respaldar_funcion('public.conta_clientes_datos_aplicar(uuid,integer)', '20261130T1700_r23h2_aplicar_en_segundo_plano');
create or replace function public.conta_clientes_datos_aplicar(p_company uuid, p_esperados integer)
returns jsonb language plpgsql security definer set search_path = public as $f$
begin
  return public.conta_clientes_datos_aplicar_pedir(p_company, p_esperados, null);
end $f$;
comment on function public.conta_clientes_datos_aplicar(uuid, integer) is
  'R23h · R23h2 · «Aplicar los que se arreglan solos»: lo pide (conta_clientes_datos_aplicar_pedir) y la base lo escribe en segundo plano, por tandas. Devuelve el avance. Administrador o encargado.';

-- 8 · El cron, donde está pg_cron (staging y producción; una base local no lo tiene) -------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-clientes-datos-aplicar') then perform cron.unschedule('conta-clientes-datos-aplicar'); end if;
    perform cron.schedule('conta-clientes-datos-aplicar', '5 seconds',
      $cron$set statement_timeout = '2min'; set lock_timeout = '30s'; select public.conta_clientes_datos_aplicar_trabajar()$cron$);
  end if;
end $$;
