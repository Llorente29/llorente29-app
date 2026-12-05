-- supabase/migrations/20261211T0200_a_permisos_anade.sql
--
-- Permisos como en ERP10, primer fichero: SOLO AÑADE. Nadie tiene todavía una fila en conta_acceso, así que nada cambia
-- para nadie hasta que un administrador le dé a alguien un perfil distinto de Administrador en «Control de accesos del
-- usuario». Hasta la 0220 nadie llama a la puerta, y hasta la 0210 ninguna política mira estas funciones.
--
-- Lo que es (Julio, 05/12, 20:26: plan_usuarios_y_entrada_erp10_05-12.md; generaliza el P01f, #909/#910):
--   · Un perfil de partida por persona y despacho: Administrador, Contable, Laboral, Solo consulta o Facturación
--     («personalizado» en cuanto se toca algo).
--   · Por módulo (administración, despacho, contabilidad, facturación, impuestos, laboral) un nivel:
--     0 sin acceso · 1 ver · 2 modificar · 3 borrar. Y por apartado (asientos, tesorería, emitir…), el suyo si se pone.
--   · Empresas: todas las del despacho, o solo estas.
--
-- Cómo se cierra en el servidor (es mejor negar de más, como el P01f):
--   1. La puerta de la API (conta_antes_de_cada_peticion, la engancha la 0220). A quien tiene fila:
--      · una función solo si está en conta_acceso_recurso y su nivel en ese módulo/apartado llega (leer 1, cambiar 2,
--        borrar 3). Las que no están clasificadas: no (403);
--      · una tabla: leer, si tiene RLS (decide la 0210); escribir o borrar, solo con nivel 2 o 3 en su módulo.
--   2. La RLS (0210): una política RESTRICTIVA en cada tabla: con fila, solo las tablas de los módulos que ve y, si tiene
--      «solo estas empresas», solo las filas de esas empresas. Sin fila, la política da sí sin leer nada más (memo por
--      transacción, como _cuenta_activa).
--   3. Las tres funciones que deciden si alguien puede con una empresa (_conta_gestoria_puede y las dos de impuestos)
--      miran también «solo estas empresas» (0210).
-- Las funciones de la base son del dueño (postgres, BYPASSRLS): dentro de una función permitida por la puerta se lee lo
-- que esa función enseña, como hoy.
--
-- Vuelta atrás: supabase/vuelta-atras/20261211T0200_a_permisos_anade.down.sql

-- ── Las tablas ─────────────────────────────────────────────────────────────────────────────────────────────────────────

-- Los permisos de una persona en un despacho. Sin fila = como hoy (sin límites más allá de su papel).
create table if not exists public.conta_acceso (
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null,
  perfil text not null check (perfil in ('administrador', 'contable', 'laboral', 'consulta', 'facturacion', 'personalizado')),
  -- {"contabilidad": 3, "facturacion": 2, …}: 0 sin acceso, 1 ver, 2 modificar, 3 borrar.
  modulos jsonb not null default '{}'::jsonb check (jsonb_typeof(modulos) = 'object'),
  -- {"contabilidad.asientos": 1, …}: el de un apartado, si no es el de su módulo.
  apartados jsonb not null default '{}'::jsonb check (jsonb_typeof(apartados) = 'object'),
  todas_empresas boolean not null default true,
  empresas uuid[] not null default '{}',
  cambiado_por uuid,
  cambiado_at timestamptz not null default now(),
  primary key (account_id, user_id)
);
alter table public.conta_acceso enable row level security;
-- Nadie la lee ni la escribe por la API: las funciones de abajo (y la puerta).
revoke all on public.conta_acceso from anon, authenticated;

-- Las reglas: a qué módulo y apartado va cada función o tabla, por su nombre. La primera que casa (orden) manda.
create table if not exists public.conta_acceso_regla (
  orden int not null,
  tipo text not null check (tipo in ('rpc', 'tabla', 'ambos')),
  patron text not null,
  modulo text not null check (modulo in ('comun', 'administracion', 'despacho', 'contabilidad', 'facturacion', 'impuestos', 'personal')),
  apartado text,
  por_que text not null,
  primary key (orden, tipo)
);
alter table public.conta_acceso_regla enable row level security;
revoke all on public.conta_acceso_regla from anon, authenticated;

-- La lista que mira la puerta: una fila por función o tabla clasificada. Sin fila, a quien tiene permisos: no.
create table if not exists public.conta_acceso_recurso (
  tipo text not null check (tipo in ('rpc', 'tabla')),
  recurso text not null check (recurso ~ '^[a-z_][a-z0-9_]*$'),
  modulo text not null,
  apartado text,
  -- Lo que pide: 1 ver (función que no cambia nada), 2 modificar, 3 borrar. En las tablas lo decide el método.
  nivel smallint not null default 1 check (nivel between 1 and 3),
  -- 'regla' (la pone _acc_clasificar) o 'mano' (no la pisa _acc_clasificar).
  origen text not null default 'regla' check (origen in ('regla', 'mano')),
  primary key (tipo, recurso)
);
alter table public.conta_acceso_recurso enable row level security;
revoke all on public.conta_acceso_recurso from anon, authenticated;

-- El informe de accesos: lo que cambia en los permisos y en los usuarios (las entradas ya van a security_audit_log).
create table if not exists public.conta_acceso_evento (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.accounts(id) on delete cascade,
  actor_user_id uuid,
  sujeto_user_id uuid,
  operacion text not null check (operacion ~ '^[a-z_]{2,40}$'),
  detalle jsonb not null default '{}'::jsonb,
  creado_at timestamptz not null default now()
);
create index if not exists conta_acceso_evento_cuenta_idx on public.conta_acceso_evento (account_id, creado_at desc);
alter table public.conta_acceso_evento enable row level security;
revoke all on public.conta_acceso_evento from anon, authenticated;

-- ── Las reglas de hoy ──────────────────────────────────────────────────────────────────────────────────────────────────
insert into public.conta_acceso_regla (orden, tipo, patron, modulo, apartado, por_que) values
  -- Lo de arrancar y lo que no es de ningún módulo (el P01f, «arranque»).
  (10, 'rpc', '^(mis_empresas|cambiar_empresa|get_effective_permissions|has_permission|current_user_[a-z_]+|conta_despacho_soy|conta_acceso_mio|conta_usuario_clave_cambiada|conta_despacho_por_direccion|conta_hoy|conta_nombre_[a-z_]+|conta_numero_texto|conta_pais_nombre|conta_paises_ue|conta_interruptores_de_cuenta|conta_json_seguro|conta_euros_exactos|conta_codigos_cortos|conta_novedades[a-z_]*|is_feature_enabled)$', 'comun', null, 'arranque y utilidades sin datos de un módulo'),
  (10, 'tabla', '^(accounts|user_profiles|user_active_account|user_saved_view|user_item_unit_pref|feature_flags|account_gestoria_config|company|conta_user_pref|conta_usuario|tax_rate|withholding_rate|payment_method|payment_term|fiscal_year|fiscal_period_lock|conta_cp_municipio|conta_provincia_cp|conta_clave_regimen|conta_tipo_factura|tax_holiday|tax_holiday_year|conta_codigo_corto|security_audit_log)$', 'comun', null, 'arranque y tablas generales'),
  -- A · Administración.
  (20, 'ambos', '^(conta_usuario[a-z_]*|conta_usuarios[a-z_]*|conta_acceso[a-z_]*|conta_despacho_direccion[a-z_]*|conta_entrada_[a-z_]+|invitar[a-z_]*|invite[a-z_]*|account_email_log|conta_contrasena_intento)$', 'administracion', 'usuarios', 'usuarios y permisos'),
  -- L · Laboral.
  (30, 'ambos', '^(lab_|laboral|empleado|employee|nomina|payroll|turno|shift|fichaje|fichar|clock_|vacacion|ausencia|absence|horario|schedule|rota_|timesheet|hr_|staff|trabajador|convenio|labor_model|conta_propuesta_nomina)', 'personal', 'laboral', 'Laboral'),
  -- O · Obligaciones (impuestos).
  (40, 'ambos', '^(conta_cert|tax_certificate|conta_certificado)', 'impuestos', 'certificados', 'certificados'),
  (41, 'ambos', '^(conta_impuesto|aeat|modelo_|sii_|conta_sii|tax_|company_tax|conta_iva|conta_sociedades|conta_obligacion|conta_presenta|conta_modelo|conta_apunte_pago_modelo|conta_303|conta_390|conta_347|conta_349|conta_dl1_303|conta_s01p4_303|conta_s01p6_303|conta_s01q7_303)', 'impuestos', 'impuestos', 'impuestos'),
  -- D · Despacho.
  (50, 'ambos', '^conta_portal', 'despacho', 'portal', 'el portal de los clientes'),
  (51, 'ambos', '^(conta_gestoria|conta_despacho|conta_asesoria|conta_pantalla_(clientes|ficha|asignar)|conta_ficha_|conta_cartera|conta_crm|conta_cliente_juntar|conta_clientes_datos|conta_bitrix|conta_cliente_(dato|datos|cp|union|direccion)|conta_lista_clientes|conta_direccion_en_bitrix)', 'despacho', 'clientes', 'clientes del despacho'),
  -- F · Facturación (el P01f «Facturación y cobros»).
  (60, 'ambos', '^(conta_qbo_emision|conta_erp10|conta_x36|conta_numeracion_sumied|conta_numero_previsto)', 'facturacion', 'emitir', 'emitir y salida a ERP10'),
  (61, 'ambos', '^(conta_envio|conta_factura_envio|conta_correo_facturas|conta_canal_de_factura|conta_recordatorio)', 'facturacion', 'envio', 'enviar las facturas'),
  (62, 'ambos', '^(conta_linea|conta_servicio|conta_paquete|conta_tarifa|conta_cuota|conta_recibo|conta_qbo|conta_cegid|conta_gc_|conta_mandato|conta_cobro_cliente|conta_precio|conta_cambio_precios|conta_cliente|conta_lista_del_mes|conta_dia_cobro|conta_enlace_pago|conta_stripe|conta_redsys|conta_remesa|conta_cobro_remesa|conta_pantalla_(cobro|factura_recibo)|conta_cifras_del_cobro)', 'facturacion', 'cuotas', 'clientes y cuotas'),
  (63, 'ambos', '^(customer_invoice|customer_fiscal|conta_factura|conta_cobro|conta_venta|conta_emitida|conta_tpv|conta_liquidacion|conta_resumen_ventas|conta_unidad_ventas|conta_devoluciones|conta_comision|party)', 'facturacion', 'ventas', 'ventas y cobros'),
  (64, 'ambos', '^(supplier|conta_recibida|conta_proveedor|conta_pago|conta_compra|conta_gasto|conta_justificante|conta_repartidor|conta_esperadas|conta_esperan|conta_llegada|conta_reclamacion|conta_recibe_mercancia|conta_recepcion|invoice)', 'facturacion', 'compras', 'compras y pagos'),
  -- C · Contabilidad.
  (70, 'ambos', '^(conta_cierre|conta_cerrar|conta_reabrir|conta_cerrado|conta_ultimo_dia_cerrado|conta_mes_|conta_por_cerrar|conta_vence_de_cierre|conta_ejercicio|conta_apertura|fiscal_year_closing)', 'contabilidad', 'cierre', 'cierre y apertura'),
  (71, 'ambos', '^(bank|conta_banco|conta_tesoreria|conta_revolut|conta_gocardless|conta_conciliar|conta_regla|conta_abono|conta_catcher|conta_pasarela|conta_traspaso)', 'contabilidad', 'tesoreria', 'bancos y tesorería'),
  (72, 'ambos', '^(conta_libro|conta_balance|conta_sumas|conta_mayor|conta_diario|conta_anuales|conta_estado|conta_cifras|conta_saldo|conta_resultado)', 'contabilidad', 'listados', 'listados'),
  (73, 'ambos', '^(conta_import|conta_traer|conta_documento|conta_digitaliz|conta_puerta|conta_diez|conta_lote|conta_lectura|conta_subida|conta_programa_anterior)', 'contabilidad', 'importaciones', 'importaciones'),
  (74, 'ambos', '^(company_chart|company_plan|conta_plan|conta_cuenta|account_chart|company_account|conta_mapeo|conta_empresa_|conta_eje_analitico)', 'contabilidad', 'definiciones', 'definiciones'),
  (75, 'ambos', '^(journal|conta_asiento|conta_proponer|conta_propuesta|conta_borrador|conta_mirar|conta_no_propuesta|conta_hoja|conta_enlace|conta_apuntad|conta_pasada)', 'contabilidad', 'asientos', 'asientos'),
  -- Lo demás de contabilidad (company_* y conta_*): el módulo, sin apartado.
  (90, 'ambos', '^(conta_|company_)', 'contabilidad', null, 'el resto de contabilidad')
on conflict do nothing;

-- Clasifica lo que hay: cada función que puede llamar una persona con sesión y cada tabla con RLS. Lo nuevo de mañana se
-- clasifica volviendo a llamarla (la llama la prueba de staging y avisa de lo que queda fuera). No pisa lo puesto a mano.
create or replace function public._acc_clasificar()
returns int language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  with f as (
    select p.proname as recurso,
           -- Lo que pide: borrar si lo dice el nombre, modificar si cambia algo (volatile), si no, ver.
           max(case when p.proname ~ '(borrar|eliminar|quitar|anular|delete|remove|purge|retirar)' then 3
                    when p.provolatile = 'v' then 2 else 1 end) as nivel
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname !~ '^_'
       and p.prorettype <> 'trigger'::regtype and has_function_privilege('authenticated', p.oid, 'execute')
     group by p.proname),
  t as (
    select c.relname as recurso from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v') and not c.relispartition),
  todo as (
    select 'rpc'::text as tipo, f.recurso, f.nivel from f
    union all select 'tabla', t.recurso, 1 from t),
  casa as (
    select distinct on (todo.tipo, todo.recurso) todo.tipo, todo.recurso, todo.nivel, r.modulo, r.apartado
      from todo join public.conta_acceso_regla r on (r.tipo = todo.tipo or r.tipo = 'ambos') and todo.recurso ~ r.patron
     where todo.recurso ~ '^[a-z_][a-z0-9_]*$'
     order by todo.tipo, todo.recurso, r.orden)
  insert into public.conta_acceso_recurso (tipo, recurso, modulo, apartado, nivel, origen)
  select tipo, recurso, modulo, apartado, nivel, 'regla' from casa
  on conflict (tipo, recurso) do update set modulo = excluded.modulo, apartado = excluded.apartado, nivel = excluded.nivel
   where public.conta_acceso_recurso.origen = 'regla';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public._acc_clasificar() from public, anon, authenticated;

select public._acc_clasificar();

-- A mano, como decidió el P01f: emitir pide modificar en «emitir»; los interruptores de Ajustes, administración.
insert into public.conta_acceso_recurso (tipo, recurso, modulo, apartado, nivel, origen) values
  ('rpc', 'conta_qbo_emision_pedir', 'facturacion', 'emitir', 2, 'mano'),
  ('rpc', 'conta_qbo_emision_seguir', 'facturacion', 'emitir', 2, 'mano'),
  ('rpc', 'conta_qbo_emision_avance', 'facturacion', 'emitir', 1, 'mano'),
  ('rpc', 'conta_interruptor_cambiar', 'administracion', 'usuarios', 2, 'mano')
on conflict (tipo, recurso) do update set modulo = excluded.modulo, apartado = excluded.apartado, nivel = excluded.nivel, origen = 'mano';

-- ── Lo que se mira en cada petición ────────────────────────────────────────────────────────────────────────────────────

-- Los permisos de la persona en el despacho abierto, o null si no tiene límites (sin fila, Administrador, o
-- superadministrador de la plataforma). Una vez por transacción, usuario y despacho (memo local, como _cuenta_activa).
create or replace function public._acc_estado()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_cuenta uuid;
  v_clave text;
  v_memo text := current_setting('sumied.acceso', true);
  v jsonb;
begin
  if v_uid is null then return null; end if;
  v_cuenta := public._cuenta_activa();
  if v_cuenta is null then return null; end if;
  v_clave := v_uid::text || ':' || v_cuenta::text || '|';
  if v_memo like v_clave || '%' then
    return nullif(substr(v_memo, length(v_clave) + 1), '')::jsonb;
  end if;
  select jsonb_build_object('perfil', a.perfil, 'modulos', a.modulos, 'apartados', a.apartados,
                            'todas', a.todas_empresas, 'empresas', to_jsonb(a.empresas))
    into v
    from public.conta_acceso a
   where a.account_id = v_cuenta and a.user_id = v_uid and a.perfil <> 'administrador';
  if v is not null and public.current_user_is_admin() then v := null; end if;
  perform set_config('sumied.acceso', v_clave || coalesce(v::text, ''), true);
  return v;
end $$;

-- ¿Sin límites? (lo primero que mira la política restrictiva: para casi todos, sí, y no lee nada más).
create or replace function public._acc_libre()
returns boolean language sql stable security definer set search_path = public as $$
  select public._acc_estado() is null
$$;

-- Su nivel en un módulo y apartado: 3 sin límites o en lo común; el del apartado si lo tiene; si no, el del módulo.
create or replace function public._acc_nivel(p_modulo text, p_apartado text default null)
returns int language plpgsql stable security definer set search_path = public as $$
declare v jsonb := public._acc_estado();
begin
  if v is null or p_modulo = 'comun' then return 3; end if;
  if p_apartado is not null and (v->'apartados') ? (p_modulo || '.' || p_apartado) then
    return coalesce((v->'apartados'->>(p_modulo || '.' || p_apartado))::int, 0);
  end if;
  return coalesce((v->'modulos'->>p_modulo)::int, 0);
end $$;

-- ¿Puede leer esta tabla? Sin límites, sí; con límites, si está clasificada y llega a ver.
create or replace function public._acc_lee_tabla(p_tabla text)
returns boolean language sql stable security definer set search_path = public as $$
  select public._acc_libre() or coalesce((
    select public._acc_nivel(r.modulo, r.apartado) >= 1
      from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.recurso = p_tabla), false)
$$;

-- ¿Todas las empresas del despacho? Y, si no, cuáles.
create or replace function public._acc_todas()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((public._acc_estado()->>'todas')::boolean, true)
$$;
create or replace function public._acc_empresas()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(public._acc_estado()->'empresas') x), '{}'::uuid[])
$$;
-- ¿Puede con esta empresa? (las tres funciones que deciden por empresa, 0210).
create or replace function public._acc_empresa_ok(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public._acc_todas() or p_company = any (public._acc_empresas())
$$;

grant execute on function public._acc_libre(), public._acc_nivel(text, text), public._acc_lee_tabla(text),
  public._acc_todas(), public._acc_empresas(), public._acc_empresa_ok(uuid) to authenticated;
revoke all on function public._acc_estado() from public, anon;
grant execute on function public._acc_estado() to authenticated;

-- La puerta de la API (pgrst.db_pre_request, la engancha la 0220). Corre antes de CADA petición de todos: lo primero es
-- salir sin coste para quien no tiene límites (sin sesión, la clave de servicio, y casi todas las personas).
create or replace function public.conta_antes_de_cada_peticion()
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_ruta text;
  v_metodo text;
  v_recurso text;
  v_r public.conta_acceso_recurso;
  v_pide int;
  v_ok boolean;
begin
  if auth.uid() is null then return; end if;
  if public._acc_libre() then return; end if;
  v_ruta := btrim(coalesce(current_setting('request.path', true), ''), '/');
  v_metodo := upper(coalesce(current_setting('request.method', true), ''));
  if v_ruta like 'rpc/%' then
    v_recurso := lower(substr(v_ruta, 5));
    select * into v_r from public.conta_acceso_recurso r where r.tipo = 'rpc' and r.recurso = v_recurso;
    if found and public._acc_nivel(v_r.modulo, v_r.apartado) >= v_r.nivel then return; end if;
  else
    v_recurso := lower(regexp_replace(v_ruta, '^.*/', ''));
    -- Nunca una tabla sin RLS (ni una vista que no sea security_invoker).
    select true into v_ok from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relname = v_recurso
       and (c.relrowsecurity or (c.relkind = 'v' and coalesce(array_to_string(c.reloptions, ','), '') ~ 'security_invoker=(true|on)'));
    if coalesce(v_ok, false) then
      -- Leer: decide la RLS (0210). Cambiar: modificar; borrar: borrar, en su módulo.
      if v_metodo in ('GET', 'HEAD') then return; end if;
      v_pide := case when v_metodo = 'DELETE' then 3 else 2 end;
      select * into v_r from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.recurso = v_recurso;
      if found and public._acc_nivel(v_r.modulo, v_r.apartado) >= v_pide then return; end if;
    end if;
  end if;
  raise exception 'No tienes permiso para esto. Pídeselo al administrador de tu despacho.'
    using errcode = '42501', hint = 'acceso: ' || coalesce(nullif(v_ruta, ''), '(sin ruta)');
end $$;
grant execute on function public.conta_antes_de_cada_peticion() to anon, authenticated, service_role;

-- ── Los perfiles ───────────────────────────────────────────────────────────────────────────────────────────────────────
-- Igual que src/modules/conta/administracion/permisos.ts (PERFILES): lo comprueba la prueba unitaria con este texto.
create or replace function public.conta_acceso_perfil(p_perfil text)
returns jsonb language sql immutable set search_path = public as $$
  select case p_perfil
    when 'administrador' then '{"modulos": {"administracion": 3, "despacho": 3, "contabilidad": 3, "facturacion": 3, "impuestos": 3, "personal": 3}, "apartados": {}}'
    when 'contable' then '{"modulos": {"administracion": 0, "despacho": 3, "contabilidad": 3, "facturacion": 3, "impuestos": 3, "personal": 0}, "apartados": {}}'
    when 'laboral' then '{"modulos": {"administracion": 0, "despacho": 1, "contabilidad": 0, "facturacion": 0, "impuestos": 0, "personal": 3}, "apartados": {}}'
    when 'consulta' then '{"modulos": {"administracion": 0, "despacho": 1, "contabilidad": 1, "facturacion": 1, "impuestos": 1, "personal": 1}, "apartados": {}}'
    when 'facturacion' then '{"modulos": {"administracion": 0, "despacho": 1, "contabilidad": 0, "facturacion": 2, "impuestos": 0, "personal": 0}, "apartados": {"facturacion.emitir": 1}}'
  end::jsonb
$$;
grant execute on function public.conta_acceso_perfil(text) to authenticated;

-- ── Lo que usan las pantallas ──────────────────────────────────────────────────────────────────────────────────────────

-- Los míos, en el despacho abierto (la cinta apaga lo que no puedo). Sin fila: Administrador si lo es, si no «sin límites».
create or replace function public.conta_acceso_mio()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb := public._acc_estado();
begin
  if auth.uid() is null then return null; end if;
  if v is null then return jsonb_build_object('libre', true); end if;
  return v || jsonb_build_object('libre', false);
end $$;
grant execute on function public.conta_acceso_mio() to authenticated;

-- Los de una persona (solo el administrador del despacho).
create or replace function public.conta_acceso_de(p_account_id uuid, p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb; v_rol text;
begin
  if not public.current_user_es_admin_de(p_account_id) then
    raise exception 'Solo un administrador del despacho ve los permisos.' using errcode = '42501';
  end if;
  select role into v_rol from public.user_profiles where account_id = p_account_id and user_id = p_user_id;
  if v_rol is null then raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002'; end if;
  select jsonb_build_object('perfil', a.perfil, 'modulos', a.modulos, 'apartados', a.apartados, 'todas', a.todas_empresas,
                            'empresas', to_jsonb(a.empresas), 'cambiado_at', a.cambiado_at)
    into v from public.conta_acceso a where a.account_id = p_account_id and a.user_id = p_user_id;
  if v is null then
    -- Sin fila: lo de hoy. Administrador, o el perfil que más se parece (Contable) sin guardar.
    v := jsonb_build_object('perfil', case when v_rol = 'admin' then 'administrador' else 'contable' end, 'todas', true,
                            'empresas', '[]'::jsonb, 'sin_guardar', true)
         || public.conta_acceso_perfil(case when v_rol = 'admin' then 'administrador' else 'contable' end);
  end if;
  return v || jsonb_build_object('rol', v_rol);
end $$;
grant execute on function public.conta_acceso_de(uuid, uuid) to authenticated;

-- Las empresas que puede tener un despacho en «Solo estas»: las de su cuenta y las de sus clientes que le han dado los
-- impuestos (company_tax_presenter, modo asesor, en vigor). Con quién las lleva (tax_client_assignee): «Marcar las de su cartera».
create or replace function public._acc_empresas_del_despacho(p_account_id uuid)
returns table (id uuid, nombre text, nif text, lleva uuid)
language sql stable security definer set search_path = public as $$
  select c.id, coalesce(nullif(c.trade_name, ''), nullif(c.legal_name, ''), '—')::text, c.tax_id::text, a.user_id
    from public.company c
    left join public.tax_client_assignee a on a.account_id = p_account_id and a.company_id = c.id
   where c.account_id = p_account_id
      or exists (select 1 from public.company_tax_presenter t
                  where t.company_id = c.id and t.mode = 'advisor' and t.consented_at is not null and t.revoked_at is null
                    and t.advisor_account_id = p_account_id)
$$;
revoke all on function public._acc_empresas_del_despacho(uuid) from public, anon, authenticated;

create or replace function public.conta_acceso_empresas(p_account_id uuid)
returns table (id uuid, nombre text, nif text, lleva uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.current_user_es_admin_de(p_account_id) then
    raise exception 'Solo un administrador del despacho ve los permisos.' using errcode = '42501';
  end if;
  return query select e.id, e.nombre, e.nif, e.lleva from public._acc_empresas_del_despacho(p_account_id) e order by e.nombre;
end $$;
grant execute on function public.conta_acceso_empresas(uuid) to authenticated;

-- Guardar los de una persona. Solo el administrador; nadie los suyos; siempre queda un administrador.
create or replace function public.conta_acceso_guardar(
  p_account_id uuid, p_user_id uuid, p_perfil text, p_modulos jsonb, p_apartados jsonb, p_todas boolean, p_empresas uuid[])
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_mod text;
  v_n jsonb;
  v_antes jsonb;
  v_rol text;
  v_admin boolean := p_perfil = 'administrador';
  v_modulos jsonb := '{}'::jsonb;
  v_apartados jsonb := '{}'::jsonb;
  v_empresas uuid[];
begin
  if not public.current_user_es_admin_de(p_account_id) then
    raise exception 'Solo un administrador del despacho cambia los permisos.' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Tus propios permisos los cambia otro administrador.' using errcode = '42501';
  end if;
  select role into v_rol from public.user_profiles where account_id = p_account_id and user_id = p_user_id;
  if v_rol is null then raise exception 'Esa persona no es de este despacho.' using errcode = 'P0002'; end if;
  if p_perfil not in ('administrador', 'contable', 'laboral', 'consulta', 'facturacion', 'personalizado') then
    raise exception 'Ese perfil no existe.' using errcode = '22023';
  end if;
  -- Solo los módulos y niveles que existen.
  for v_mod, v_n in select * from jsonb_each(coalesce(p_modulos, '{}'::jsonb)) loop
    if v_mod not in ('administracion', 'despacho', 'contabilidad', 'facturacion', 'impuestos', 'personal')
       or jsonb_typeof(v_n) <> 'number' or (v_n::text)::int not between 0 and 3 then
      raise exception 'Módulo o nivel no válido: %', v_mod using errcode = '22023';
    end if;
    v_modulos := v_modulos || jsonb_build_object(v_mod, (v_n::text)::int);
  end loop;
  for v_mod, v_n in select * from jsonb_each(coalesce(p_apartados, '{}'::jsonb)) loop
    if v_mod !~ '^(administracion|despacho|contabilidad|facturacion|impuestos|personal)\.[a-z]{3,20}$'
       or jsonb_typeof(v_n) <> 'number' or (v_n::text)::int not between 0 and 3 then
      raise exception 'Apartado o nivel no válido: %', v_mod using errcode = '22023';
    end if;
    v_apartados := v_apartados || jsonb_build_object(v_mod, (v_n::text)::int);
  end loop;
  -- Solo empresas de este despacho: las suyas y las de sus clientes que le han dado los impuestos (conta_acceso_empresas).
  select coalesce(array_agg(e.id order by e.id), '{}') into v_empresas
    from public._acc_empresas_del_despacho(p_account_id) e where e.id = any (coalesce(p_empresas, '{}'));
  if not coalesce(p_todas, true) and cardinality(v_empresas) = 0 then
    raise exception 'Con «Solo estas», marca al menos una empresa.' using errcode = '22023';
  end if;
  -- Siempre queda un administrador activo.
  if v_rol = 'admin' and not v_admin and not exists (
       select 1 from public.user_profiles up
        where up.account_id = p_account_id and up.role = 'admin' and up.active and up.user_id <> p_user_id) then
    raise exception 'Es el único administrador del despacho: antes, haz administrador a otra persona.' using errcode = '42501';
  end if;

  select to_jsonb(a) - 'cambiado_por' - 'cambiado_at' into v_antes
    from public.conta_acceso a where a.account_id = p_account_id and a.user_id = p_user_id;

  insert into public.conta_acceso (account_id, user_id, perfil, modulos, apartados, todas_empresas, empresas, cambiado_por, cambiado_at)
  values (p_account_id, p_user_id, p_perfil, v_modulos, v_apartados, coalesce(p_todas, true),
          case when coalesce(p_todas, true) then '{}' else v_empresas end, auth.uid(), now())
  on conflict (account_id, user_id) do update set perfil = excluded.perfil, modulos = excluded.modulos,
    apartados = excluded.apartados, todas_empresas = excluded.todas_empresas, empresas = excluded.empresas,
    cambiado_por = excluded.cambiado_por, cambiado_at = excluded.cambiado_at;

  -- Su papel de siempre: administrador o encargado (los límites los pone esta fila, no el papel).
  update public.user_profiles set role = case when v_admin then 'admin' else 'manager' end
   where account_id = p_account_id and user_id = p_user_id
     and role is distinct from (case when v_admin then 'admin' else 'manager' end);
  -- Laboral: el permiso de ver lo laboral (lab_permiso) va con el módulo.
  if v_admin or coalesce((v_modulos->>'personal')::int, 0) >= 1 then
    insert into public.lab_permiso (account_id, user_id, dado_por, dado_at)
    select p_account_id, p_user_id, auth.uid(), now()
     where not exists (select 1 from public.lab_permiso where account_id = p_account_id and user_id = p_user_id);
  else
    delete from public.lab_permiso where account_id = p_account_id and user_id = p_user_id;
  end if;

  insert into public.conta_acceso_evento (account_id, actor_user_id, sujeto_user_id, operacion, detalle)
  values (p_account_id, auth.uid(), p_user_id, 'permisos_cambiados',
          jsonb_build_object('antes', v_antes, 'perfil', p_perfil, 'modulos', v_modulos, 'apartados', v_apartados,
                             'todas', coalesce(p_todas, true), 'empresas', cardinality(v_empresas)));
  return public.conta_acceso_de(p_account_id, p_user_id);
end $$;
grant execute on function public.conta_acceso_guardar(uuid, uuid, text, jsonb, jsonb, boolean, uuid[]) to authenticated;

-- «Permisos por módulo»: la misma tabla vista desde el módulo (quién entra y con qué). Solo el administrador.
create or replace function public.conta_acceso_por_modulo(p_account_id uuid)
returns table (user_id uuid, nombre text, rol text, activo boolean, perfil text, modulos jsonb, apartados jsonb,
               todas boolean, empresas int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.current_user_es_admin_de(p_account_id) then
    raise exception 'Solo un administrador del despacho ve los permisos.' using errcode = '42501';
  end if;
  return query
  select up.user_id, coalesce(nullif(up.display_name, ''), '—')::text, up.role::text, up.active,
         coalesce(a.perfil, case when up.role = 'admin' then 'administrador' else 'sin_limites' end),
         coalesce(a.modulos, public.conta_acceso_perfil(case when up.role = 'admin' then 'administrador' else 'contable' end)->'modulos'),
         coalesce(a.apartados, '{}'::jsonb), coalesce(a.todas_empresas, true), coalesce(cardinality(a.empresas), 0)
    from public.user_profiles up
    left join public.conta_acceso a on a.account_id = up.account_id and a.user_id = up.user_id
   where up.account_id = p_account_id
   order by up.active desc, up.display_name;
end $$;
grant execute on function public.conta_acceso_por_modulo(uuid) to authenticated;

-- El informe de accesos: entradas (security_audit_log de las personas del despacho) y cambios (conta_acceso_evento).
create or replace function public.conta_acceso_informe(
  p_account_id uuid, p_desde date default null, p_hasta date default null, p_user_id uuid default null, p_operacion text default null)
returns table (cuando timestamptz, user_id uuid, quien text, sujeto text, operacion text, detalle jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.current_user_es_admin_de(p_account_id) then
    raise exception 'Solo un administrador del despacho ve el informe de accesos.' using errcode = '42501';
  end if;
  return query
  with gente as (
    select up.user_id, coalesce(nullif(up.display_name, ''), '—') as nombre from public.user_profiles up where up.account_id = p_account_id),
  todo as (
    select l.created_at as cuando, l.actor_user_id as uid, l.target_user_id as sujeto_uid, l.action as op,
           coalesce(l.details, '{}'::jsonb) - 'email' - 'password' as det
      from public.security_audit_log l
     where (l.actor_user_id in (select g.user_id from gente g) or l.target_user_id in (select g.user_id from gente g))
       and l.action in ('login_success', 'login_failed', 'logout', 'welcome_completed', 'password_reset_completed',
                        'password_reset_requested', 'entrada_usuario', 'entrada_usuario_fallida')
       and coalesce(l.details->>'account_id', p_account_id::text) = p_account_id::text
    union all
    select e.creado_at, e.actor_user_id, e.sujeto_user_id, e.operacion, e.detalle
      from public.conta_acceso_evento e where e.account_id = p_account_id)
  select t.cuando, t.uid, (select g.nombre from gente g where g.user_id = t.uid)::text,
         (select g.nombre from gente g where g.user_id = t.sujeto_uid)::text, t.op::text, t.det
    from todo t
   where (p_desde is null or t.cuando >= (p_desde::timestamp at time zone 'Europe/Madrid'))
     and (p_hasta is null or t.cuando < ((p_hasta + 1)::timestamp at time zone 'Europe/Madrid'))
     and (p_user_id is null or t.uid = p_user_id or t.sujeto_uid = p_user_id)
     and (p_operacion is null or t.op = p_operacion)
   order by t.cuando desc
   limit 2000;
end $$;
grant execute on function public.conta_acceso_informe(uuid, date, date, uuid, text) to authenticated;

-- Las funciones de borde (conta-usuarios, conta-entrar) apuntan sus operaciones aquí, con la clave de servicio.
create or replace function public.conta_acceso_apuntar(p_account_id uuid, p_actor uuid, p_sujeto uuid, p_operacion text, p_detalle jsonb)
returns void language sql volatile security definer set search_path = public as $$
  insert into public.conta_acceso_evento (account_id, actor_user_id, sujeto_user_id, operacion, detalle)
  values (p_account_id, p_actor, p_sujeto, p_operacion, coalesce(p_detalle, '{}'::jsonb))
$$;
revoke all on function public.conta_acceso_apuntar(uuid, uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.conta_acceso_apuntar(uuid, uuid, uuid, text, jsonb) to service_role;
