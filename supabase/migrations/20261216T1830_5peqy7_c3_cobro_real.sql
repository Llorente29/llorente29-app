-- supabase/migrations/20261216T1830_5peqy7_c3_cobro_real.sql
-- cambia: public.conta_cobro_para_enviar · prueba: supabase/staging/sql/20261216_5peqy7_c3_cobro_real_prueba.sql
-- cambia: public.conta_pantalla_cobro · prueba: supabase/staging/sql/20261216_5peqy7_c3_cobro_real_prueba.sql
-- cambia: public.conta_cobro_gocardless · prueba: supabase/staging/sql/20261216_5peqy7_c3_cobro_real_prueba.sql
--
-- C3 · EL COBRO REAL POR EMPRESA, CON SUS FRENOS (plan «Enero de Anny desde Sumied», GC2 del estudio de notas de cargo).
-- Hasta hoy el cobro de G05 (conta-cobro) solo creaba cargos con una conexión de pruebas: ENVIAR_A_REAL = false, fijo en el
-- código, para todas las empresas. Ahora cada empresa tiene su propio interruptor y su propia clave de escritura:
--
--   1. AÑADE a conta_cobro_gocardless la clave de cobro (cobro_token_ref: un secreto de Vault «conta_gocardless_cobro:<empresa>»,
--      APARTE del token de solo lectura, que sigue leyendo como siempre) y el interruptor cobro_real (apagado de serie), con
--      quién y cuándo. Encender, solo un administrador de la plataforma (Julio) y con la clave guardada; apagar, también la
--      administradora o la encargada de la cuenta. Además del interruptor, la empresa tiene que estar en el secreto de las
--      funciones COBRO_GC_REAL (lo pone Julio en Supabase) y una persona confirma el número de cargos y el total.
--   2. AÑADE conta_cobro_real_registro: cada clave guardada o quitada y cada encendido o apagado, con quién y cuándo.
--   3. AÑADE conta_cobro_dia_cargo: el día de cargo de siempre de cada cliente, para que cada uno se cargue el día que le
--      cargaba GoCardless (Anny: del 4 al 11). Se rellena aquí, solo insertando, con el día del próximo cargo de sus
--      suscripciones activas (el más temprano si tiene varias), ANTES de que C4 las pause y dejen de tener próximo cargo.
--   4. AÑADE conta_cobro_unido: une a una nota un cargo que ya estaba en GoCardless (freno de doble cargo) sin crear otro.
--   5. CAMBIA en caliente, con la misma firma y su respaldo:
--      · conta_cobro_para_enviar: el día de cargo de cada nota es el de su cliente (si lo tiene) y devuelve su cliente de
--        GoCardless, para leer en vivo sus suscripciones y cargos antes de crear nada.
--      · conta_pantalla_cobro: la conexión dice si el cobro real está encendido y si hay clave de cobro.
--
-- No cambia ninguna fila que exista: columnas que admiten nulos o con valor por defecto (cobro_real = false), tablas nuevas
-- y una inserción en una tabla nueva. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T1830_5peqy7_c3_cobro_real.down.sql

select public._respaldar_funcion('public.conta_cobro_para_enviar(uuid,text)', '20261216T1830_5peqy7_c3_cobro_real');
select public._respaldar_funcion('public.conta_pantalla_cobro(uuid,uuid,text)', '20261216T1830_5peqy7_c3_cobro_real');

-- 1 · La clave de cobro y el interruptor ---------------------------------------------------------------------------------------
alter table public.conta_cobro_gocardless add column if not exists cobro_token_ref uuid;
alter table public.conta_cobro_gocardless add column if not exists cobro_token_at timestamptz;
alter table public.conta_cobro_gocardless add column if not exists cobro_token_por_name text;
alter table public.conta_cobro_gocardless add column if not exists cobro_real boolean not null default false;
alter table public.conta_cobro_gocardless add column if not exists cobro_real_at timestamptz;
alter table public.conta_cobro_gocardless add column if not exists cobro_real_por_name text;
comment on column public.conta_cobro_gocardless.cobro_token_ref is
  'C3 · La clave de LECTURA Y ESCRITURA de GoCardless de la empresa, en Vault («conta_gocardless_cobro:<empresa>»), aparte del token de solo lectura (token_ref). Solo la usa conta-cobro para crear cargos, y solo con cobro_real encendido.';
comment on column public.conta_cobro_gocardless.cobro_real is
  'C3 · El cobro real de esta empresa: Sumied crea cargos en su GoCardless de verdad. Apagado de serie. Lo enciende un administrador de la plataforma, con la clave de cobro guardada; además la empresa tiene que estar en el secreto COBRO_GC_REAL.';

-- 2 · El registro ----------------------------------------------------------------------------------------------------------
create table if not exists public.conta_cobro_real_registro (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.company(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  que         text not null check (que in ('clave_guardada', 'clave_quitada', 'encendido', 'apagado')),
  quien_name  text,
  cuando      timestamptz not null default now()
);
create index if not exists conta_cobro_real_registro_empresa on public.conta_cobro_real_registro (company_id, cuando desc);
comment on table public.conta_cobro_real_registro is 'C3 · Cada clave de cobro guardada o quitada y cada encendido o apagado del cobro real, con quién y cuándo.';
alter table public.conta_cobro_real_registro enable row level security;
drop policy if exists conta_cobro_real_registro_leer on public.conta_cobro_real_registro;
create policy conta_cobro_real_registro_leer on public.conta_cobro_real_registro for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cobro_real_registro from anon;
grant select on public.conta_cobro_real_registro to authenticated;

-- 3 · El día de cargo de siempre de cada cliente ----------------------------------------------------------------------------
create table if not exists public.conta_cobro_dia_cargo (
  company_id  uuid not null references public.company(id) on delete cascade,
  party_id    uuid not null references public.party(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  dia         smallint not null check (dia between 1 and 31),
  origen      text not null,
  fijado_at   timestamptz not null default now(),
  primary key (company_id, party_id)
);
comment on table public.conta_cobro_dia_cargo is
  'C3 · El día del mes en que se carga a cada cliente (su día de siempre en GoCardless). conta_cobro_para_enviar lo usa para la fecha de cargo de su nota; sin fila, la fecha del mes (conta_cobro_mes.cargo_el).';
alter table public.conta_cobro_dia_cargo enable row level security;
drop policy if exists conta_cobro_dia_cargo_leer on public.conta_cobro_dia_cargo;
create policy conta_cobro_dia_cargo_leer on public.conta_cobro_dia_cargo for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cobro_dia_cargo from anon;
grant select on public.conta_cobro_dia_cargo to authenticated;

-- El día del próximo cargo de sus suscripciones activas (de las mensuales, el más temprano; sin mensual, el de la anual), leído
-- de la copia de GoCardless. Solo inserta.
insert into public.conta_cobro_dia_cargo (company_id, party_id, account_id, dia, origen)
select distinct on (cc.company_id, cc.party_id) cc.company_id, cc.party_id, cc.account_id, extract(day from s.proximo_cobro_fecha)::smallint,
       'El próximo cargo de su suscripción de GoCardless (' || to_char(s.proximo_cobro_fecha, 'DD/MM/YYYY') || ')'
  from public.conta_cobro_cliente cc
  join public.conta_gc_suscripcion s on s.company_id = cc.company_id and s.gc_cliente_id = cc.gc_cliente_id
 where cc.gc_cliente_id is not null and s.estado = 'active' and s.proximo_cobro_fecha is not null
 order by cc.company_id, cc.party_id, (s.intervalo is distinct from 'monthly'), extract(day from s.proximo_cobro_fecha), s.gc_id
on conflict (company_id, party_id) do nothing;

-- 4 · Funciones -----------------------------------------------------------------------------------------------------------
create or replace function public._conta_cobro_real_apuntar(p_company uuid, p_que text, p_quien text)
returns void language sql security definer set search_path = public as $$
  insert into public.conta_cobro_real_registro (company_id, account_id, que, quien_name)
  select c.id, c.account_id, p_que, coalesce(nullif(trim(p_quien), ''), 'una persona de la cuenta') from public.company c where c.id = p_company
$$;

/** Guarda la clave de cobro (la llama conta-cobro con la clave de servicio, después de comprobarla en GoCardless). */
create or replace function public.conta_gocardless_guardar_clave_cobro(p_company uuid, p_token text, p_quien text)
returns jsonb language plpgsql security definer set search_path = public, vault as $$
declare v_g public.conta_cobro_gocardless; v_ref uuid; v_nombre text := 'conta_gocardless_cobro:' || p_company::text;
begin
  select * into v_g from public.conta_cobro_gocardless where company_id = p_company for update;
  if v_g.company_id is null then raise exception 'Primero conecta la cuenta de GoCardless de la empresa (la de solo lectura).' using errcode = 'P0002'; end if;
  if coalesce(trim(p_token), '') = '' then raise exception 'Falta la clave.' using errcode = '22023'; end if;
  v_ref := v_g.cobro_token_ref;
  if v_ref is null or not exists (select 1 from vault.secrets where id = v_ref) then select id into v_ref from vault.secrets where name = v_nombre; end if;
  if v_ref is not null then perform vault.update_secret(v_ref, trim(p_token), v_nombre, 'Clave de cobro (lectura y escritura) de GoCardless de una empresa de Sumied');
  else v_ref := vault.create_secret(trim(p_token), v_nombre, 'Clave de cobro (lectura y escritura) de GoCardless de una empresa de Sumied'); end if;
  update public.conta_cobro_gocardless set cobro_token_ref = v_ref, cobro_token_at = now(),
    cobro_token_por_name = coalesce(nullif(trim(p_quien), ''), 'una persona de la cuenta'), updated_at = now()
   where company_id = p_company;
  perform public._conta_cobro_real_apuntar(p_company, 'clave_guardada', p_quien);
  return jsonb_build_object('frase', case when v_g.cobro_real then 'Clave de cobro cambiada. El cobro real sigue encendido.'
    else 'Clave de cobro guardada. Sumied sigue sin crear cargos de verdad hasta que Julio encienda el cobro real.' end);
end $$;

/** Quita la clave de cobro (y, con ella, apaga el cobro real). La administradora o la encargada, o Julio. */
create or replace function public.conta_gocardless_quitar_clave_cobro(p_company uuid, p_quien text default null)
returns jsonb language plpgsql security definer set search_path = public, vault as $$
declare v_g public.conta_cobro_gocardless;
begin
  select * into v_g from public.conta_cobro_gocardless where company_id = p_company for update;
  if v_g.company_id is null then raise exception 'Esta empresa no tiene conectado GoCardless.' using errcode = 'P0002'; end if;
  if not (public._conta_es_admin_plataforma() or public.current_user_is_admin_or_manager_of(v_g.account_id) or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'Solo la administradora o la encargada de la cuenta.' using errcode = '42501';
  end if;
  if v_g.cobro_token_ref is not null then delete from vault.secrets where id = v_g.cobro_token_ref; end if;
  update public.conta_cobro_gocardless set cobro_token_ref = null, cobro_token_at = null, cobro_token_por_name = null,
    cobro_real = false, cobro_real_at = case when cobro_real then now() else cobro_real_at end,
    cobro_real_por_name = case when cobro_real then coalesce(nullif(trim(p_quien), ''), 'una persona de la cuenta') else cobro_real_por_name end, updated_at = now()
   where company_id = p_company;
  perform public._conta_cobro_real_apuntar(p_company, 'clave_quitada', p_quien);
  if v_g.cobro_real then perform public._conta_cobro_real_apuntar(p_company, 'apagado', p_quien); end if;
  return jsonb_build_object('frase', 'Clave de cobro quitada y cobro real apagado: Sumied no crea cargos de verdad en esta empresa.');
end $$;

/** Enciende o apaga el cobro real de una empresa. Encender: solo Julio, con la clave guardada. Apagar: también la cuenta. */
create or replace function public.conta_cobro_real_poner(p_company uuid, p_on boolean, p_quien text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_g public.conta_cobro_gocardless;
begin
  select * into v_g from public.conta_cobro_gocardless where company_id = p_company for update;
  if v_g.company_id is null then raise exception 'Esta empresa no tiene conectado GoCardless.' using errcode = 'P0002'; end if;
  if p_on is true and not public._conta_es_admin_plataforma() then
    raise exception 'Solo Julio enciende el cobro real.' using errcode = '42501';
  end if;
  if p_on is not true and not (public._conta_es_admin_plataforma() or public.current_user_is_admin_or_manager_of(v_g.account_id)) then
    raise exception 'Solo la administradora o la encargada de la cuenta lo apaga.' using errcode = '42501';
  end if;
  if p_on is true and v_g.entorno <> 'real' then
    raise exception 'La conexión de esta empresa es la de pruebas: allí Sumied ya cobra sin encender nada.' using errcode = '22023';
  end if;
  if p_on is true and v_g.cobro_token_ref is null then
    raise exception 'Antes de encenderlo, pega la clave de cobro (lectura y escritura) de GoCardless.' using errcode = '22023';
  end if;
  if coalesce(v_g.cobro_real, false) = coalesce(p_on, false) then
    return jsonb_build_object('cobro_real', v_g.cobro_real, 'frase', case when v_g.cobro_real then 'El cobro real ya estaba encendido.' else 'El cobro real ya estaba apagado.' end);
  end if;
  update public.conta_cobro_gocardless set cobro_real = coalesce(p_on, false), cobro_real_at = now(),
    cobro_real_por_name = coalesce(nullif(trim(p_quien), ''), 'una persona de la cuenta'), updated_at = now()
   where company_id = p_company;
  perform public._conta_cobro_real_apuntar(p_company, case when p_on then 'encendido' else 'apagado' end, p_quien);
  return jsonb_build_object('cobro_real', coalesce(p_on, false), 'frase', case when p_on
    then 'Cobro real encendido: Sumied puede crear los cargos de esta empresa en GoCardless, siempre con la confirmación de una persona.'
    else 'Cobro real apagado: Sumied no crea cargos de verdad en esta empresa.' end);
end $$;

create or replace function public.conta_cobro_real_estado(p_company uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when not (public.belongs_to_account(g.account_id) or public._conta_es_admin_plataforma()) then null else
    jsonb_build_object('entorno', g.entorno, 'cobro_real', coalesce(g.cobro_real, false), 'quien', g.cobro_real_por_name, 'cuando', g.cobro_real_at,
      'clave', g.cobro_token_ref is not null, 'clave_quien', g.cobro_token_por_name, 'clave_cuando', g.cobro_token_at,
      'puede_encender', public._conta_es_admin_plataforma(),
      'dias', (select count(*) from public.conta_cobro_dia_cargo d where d.company_id = g.company_id)) end
    from public.conta_cobro_gocardless g where g.company_id = p_company
$$;

/** La clave de cobro, SOLO si el cobro real está encendido (para conta-cobro, con la clave de servicio). */
create or replace function public.conta_gocardless_secreto_cobro(p_company uuid)
returns table (entorno text, cobro_real boolean, token text)
language sql stable security definer set search_path = public as $$
  select g.entorno, g.cobro_real, case when g.cobro_real then s.decrypted_secret end
    from public.conta_cobro_gocardless g left join vault.decrypted_secrets s on s.id = g.cobro_token_ref
   where g.company_id = p_company
$$;

/** Freno de doble cargo: une a la nota un cargo que ya estaba en GoCardless, sin crear otro, y lo dice en su historia. */
create or replace function public.conta_cobro_unido(p_recibo uuid, p_gc_cobro text, p_gc_estado text, p_cargo_el date, p_mandato text,
  p_entorno text, p_por uuid, p_por_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_res jsonb;
begin
  v_res := public.conta_cobro_enviado(p_recibo, p_gc_cobro, p_gc_estado, p_cargo_el, p_mandato, p_entorno, p_por, p_por_name);
  perform public._conta_cobro_evento(p_recibo, 'cargo_unido',
    format('No se ha creado otro cargo: ya había uno del mismo importe en GoCardless (%s) y se une a esta nota.', p_gc_cobro),
    jsonb_build_object('cobro', p_gc_cobro, 'entorno', p_entorno), p_por_name);
  return v_res;
end $$;

-- 5 · Lo que sale a GoCardless: el día de cada cliente y su cliente de GoCardless -----------------------------------------------
create or replace function public.conta_cobro_para_enviar(p_company uuid, p_mes text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'clave', r.clave, 'party_id', r.party_id, 'cobrar_cent', r.cobrar_cent, 'total_cent', r.total_cent,
           'mandato_gc_id', m.gc_id, 'mandato_estado', m.estado, 'gc_cliente_id', cc.gc_cliente_id, 'cliente', p.name,
           -- Ojo: least() no devuelve null si uno lo es; sin día propio, el del mes.
           'cargo_el', case when d.dia is null then cm.cargo_el
                            else make_date(substr(r.mes, 1, 4)::int, substr(r.mes, 6, 2)::int,
                                   least(d.dia::int, extract(day from (date_trunc('month', to_date(r.mes, 'YYYY-MM')) + interval '1 month - 1 day'))::int)) end,
           'numero', r.numero) order by r.numero), '[]'::jsonb)
    from public.conta_recibo r
    join public.conta_cobro_mes cm on cm.company_id = r.company_id and cm.mes = r.mes
    join public.party p on p.id = r.party_id
    left join public.conta_cobro_cliente cc on cc.company_id = r.company_id and cc.party_id = r.party_id
    left join public.conta_cobro_dia_cargo d on d.company_id = r.company_id and d.party_id = r.party_id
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
    'conexion', (select jsonb_build_object('entorno', g.entorno, 'cobro_real', coalesce(g.cobro_real, false), 'clave_cobro', g.cobro_token_ref is not null)
                   from public.conta_cobro_gocardless g where g.company_id = p_company and g.account_id = (select cuenta from permiso)),
    'recibos', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'cliente_id', r.party_id, 'cliente', p.name, 'clave', r.clave, 'lineas', r.lineas,
        'total_cent', r.total_cent, 'cobrar_cent', r.cobrar_cent, 'anterior_cent', r.anterior_cent, 'cambios', r.cambios, 'pide_clic', r.pide_clic,
        'parado', to_jsonb(r.parado), 'decision', r.decision, 'estado', r.estado, 'cargo_el', r.cargo_el, 'confirmado_el', r.confirmado_el,
        'factura', (select i.number_text from public.customer_invoice i where i.id = r.invoice_id), 'factura_id', r.invoice_id,
        'numero', r.numero, 'emitida_at', r.emitida_at, 'anulada_motivo', r.anulada_motivo) order by p.name)
      from public.conta_recibo r join public.party p on p.id = r.party_id
     where r.company_id = p_company and r.mes = p_mes and r.account_id = (select cuenta from permiso)), '[]'::jsonb))
$$;

-- Permisos ------------------------------------------------------------------------------------------------------------------
revoke all on function public._conta_cobro_real_apuntar(uuid, text, text) from public, anon, authenticated;
revoke all on function public.conta_gocardless_guardar_clave_cobro(uuid, text, text) from public, anon, authenticated;
grant execute on function public.conta_gocardless_guardar_clave_cobro(uuid, text, text) to service_role;
revoke all on function public.conta_gocardless_quitar_clave_cobro(uuid, text) from public, anon;
grant execute on function public.conta_gocardless_quitar_clave_cobro(uuid, text) to authenticated, service_role;
revoke all on function public.conta_cobro_real_poner(uuid, boolean, text) from public, anon;
grant execute on function public.conta_cobro_real_poner(uuid, boolean, text) to authenticated, service_role;
revoke all on function public.conta_cobro_real_estado(uuid) from public, anon;
grant execute on function public.conta_cobro_real_estado(uuid) to authenticated, service_role;
revoke all on function public.conta_gocardless_secreto_cobro(uuid) from public, anon, authenticated;
grant execute on function public.conta_gocardless_secreto_cobro(uuid) to service_role;
revoke all on function public.conta_cobro_unido(uuid, text, text, date, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.conta_cobro_unido(uuid, text, text, date, text, text, uuid, text) to service_role;
