-- supabase/migrations/20261201T0700_p01f_permiso_facturacion_anade.sql
--
-- P01f · El permiso «Facturación y cobros» (Julio, 01/12), primer fichero:
-- SOLO AÑADE. No cambia nada de lo que existe: nadie tiene todavía ese
-- permiso (lo admite el CHECK de la 0710) y nada llama a la puerta hasta la 0720.
--
-- Qué es el permiso: una persona de una gestoría (QBO) que entra en UNA empresa
-- y solo ve y hace lo de «Clientes y cuotas» (el mes de un vistazo, los clientes
-- y sus cuotas, facturar el mes, las facturas del mes, la tarifa y los
-- impagados). No ve contabilidad, impuestos, nóminas ni bancos.
--
-- Cómo se cierra en el servidor (fase 1: es mejor negar de más):
--   1. Las funciones con las que deciden las políticas (0710) le dicen que NO a
--      quien tiene este permiso en la empresa abierta: current_user_account_ids
--      devuelve vacío, y con ella belongs_to_account y las ~530 políticas que
--      las usan. Lo de administrador o encargado ya le decía que no.
--   2. La puerta de la API (0720, pgrst.db_pre_request): a quien tiene este
--      permiso solo le deja llamar a las funciones de la lista
--      (conta_permiso_recurso). Todas las demás, 403 con la frase. Las tablas
--      solo las puede LEER (decide la RLS: fuera de su lista, cero filas),
--      nunca escribir por la API, y nunca una sin RLS.
--   3. Dentro de una función de la lista (y solo ahí), la puerta marca la
--      transacción (folvy.zona = 'facturacion') y las funciones del punto 1 le
--      dejan ver su empresa: así lee lo que esa función enseña, y nada más.
--   4. Las tablas de la zona se leen con su política propia (p01f_…), que solo
--      mira este permiso: las demás políticas no cambian para nadie.
-- Storage y Realtime no pasan por la puerta: ahí no hay marca y el punto 1 les
-- dice que no (niega de más: los PDF de las facturas, en la fase 2).
--
-- Vuelta atrás: supabase/vuelta-atras/20261201T0700_p01f_permiso_facturacion_anade.down.sql

-- La lista: qué funciones y tablas abre cada permiso. Una fila, un recurso.
create table if not exists public.conta_permiso_recurso (
  permiso text not null check (permiso in ('facturacion')),
  tipo text not null check (tipo in ('rpc', 'tabla')),
  recurso text not null check (recurso ~ '^[a-z_][a-z0-9_]*$'),
  -- Una función que escribe (revisar, resolver, enviar) o una tabla que se lee.
  escribe boolean not null default false,
  por_que text not null,
  primary key (permiso, tipo, recurso)
);
alter table public.conta_permiso_recurso enable row level security;
-- Nadie la lee por la API: la leen la puerta y las pruebas, con su dueño.
revoke all on public.conta_permiso_recurso from anon, authenticated;

insert into public.conta_permiso_recurso (permiso, tipo, recurso, escribe, por_que) values
  -- Lo de arrancar la aplicación: quién soy y en qué empresa estoy.
  ('facturacion', 'rpc', 'mis_empresas', false, 'arranque: mis empresas'),
  ('facturacion', 'rpc', 'cambiar_empresa', true, 'arranque: abrir otra de mis empresas'),
  ('facturacion', 'rpc', '_cuenta_activa', false, 'arranque: la empresa abierta'),
  ('facturacion', 'rpc', 'get_effective_permissions', false, 'arranque: mis permisos (vacío)'),
  ('facturacion', 'rpc', 'has_permission', false, 'arranque: un permiso (no)'),
  ('facturacion', 'rpc', 'current_user_is_admin', false, 'arranque: superadministrador (no)'),
  ('facturacion', 'rpc', 'current_user_rol_en_activa', false, 'arranque: mi permiso en la abierta'),
  ('facturacion', 'rpc', 'conta_despacho_soy', false, 'arranque: si la empresa es una asesoría (el menú)'),
  -- El mes de un vistazo, Clientes y cuotas, la ficha, Datos de los clientes.
  ('facturacion', 'rpc', 'conta_pantalla_clientes', false, 'Clientes y cuotas'),
  ('facturacion', 'rpc', 'conta_pantalla_ficha', false, 'la ficha del cliente'),
  ('facturacion', 'rpc', 'conta_pantalla_cobro', false, 'el cobro del mes'),
  ('facturacion', 'rpc', 'conta_pantalla_factura_recibo', false, 'la factura de un recibo'),
  ('facturacion', 'rpc', 'conta_ficha_facturas', false, 'las facturas de la ficha'),
  ('facturacion', 'rpc', 'conta_cifras_del_cobro', false, 'las cifras de lo cobrado'),
  ('facturacion', 'rpc', 'conta_clientes_datos', false, 'Datos de los clientes'),
  ('facturacion', 'rpc', 'conta_cliente_juntar_ver', false, 'Datos de los clientes: fichas repetidas'),
  ('facturacion', 'rpc', 'conta_cliente_juntar_buscar', false, 'Datos de los clientes: buscar con quién juntar'),
  ('facturacion', 'rpc', 'conta_cliente_direccion', false, 'la dirección de un cliente'),
  ('facturacion', 'rpc', 'conta_gc_copias', false, 'lo que trajo GoCardless'),
  -- Facturar el mes y Facturas del mes: leer.
  ('facturacion', 'rpc', 'conta_qbo_relacion_del_mes', false, 'Facturar el mes: la relación'),
  ('facturacion', 'rpc', 'conta_qbo_simplificadas_del_mes', false, 'Facturar el mes: las simplificadas'),
  ('facturacion', 'rpc', 'conta_qbo_contasimple_del_mes', false, 'Facturar el mes: lo de Contasimple'),
  ('facturacion', 'rpc', 'conta_qbo_pdf_de_emitidas', false, 'Facturar el mes: los PDF de las emitidas'),
  ('facturacion', 'rpc', 'conta_qbo_emision_avance', false, 'Facturar el mes: cómo va la emisión'),
  ('facturacion', 'rpc', 'conta_envio_facturas_del_mes', false, 'Enviar las facturas: cuáles'),
  ('facturacion', 'rpc', 'conta_erp10_atascados', false, 'los que no salieron a ERP10'),
  -- Revisar («Está bien», «Corregir») y resolver pendientes.
  ('facturacion', 'rpc', 'conta_factura_revisar', true, 'revisar una factura'),
  ('facturacion', 'rpc', 'conta_factura_revision_todo_correcto', true, 'todas están bien'),
  ('facturacion', 'rpc', 'conta_factura_visto_bueno_dar', true, 'dar el visto bueno'),
  ('facturacion', 'rpc', 'conta_factura_correccion_guardar', true, 'corregir una factura'),
  ('facturacion', 'rpc', 'conta_factura_correccion_deshacer', true, 'deshacer una corrección'),
  ('facturacion', 'rpc', 'conta_factura_suplido_marcar', true, 'marcar un suplido al corregir'),
  ('facturacion', 'rpc', 'conta_factura_suplido_deshacer', true, 'deshacer el suplido'),
  ('facturacion', 'rpc', 'conta_factura_resolver_pendiente', true, 'resolver un pendiente'),
  ('facturacion', 'rpc', 'conta_factura_deshacer_pendiente', true, 'deshacer un pendiente'),
  ('facturacion', 'rpc', 'conta_factura_dejar', true, 'dejar una factura para luego'),
  -- Enviar las facturas (propuesta, con su confirmación en pantalla): la empieza la función conta-factura-enviar con su sesión.
  ('facturacion', 'rpc', 'conta_envio_factura_empezar', true, 'Enviar las facturas (propuesta)'),
  -- Las tablas de la zona: solo leer, cada una con su política p01f_lee.
  ('facturacion', 'tabla', 'accounts', false, 'su empresa'),
  ('facturacion', 'tabla', 'user_profiles', false, 'su perfil'),
  ('facturacion', 'tabla', 'feature_flags', false, 'los interruptores de su empresa (el menú)'),
  ('facturacion', 'tabla', 'account_gestoria_config', false, 'la gestoría'),
  ('facturacion', 'tabla', 'company', false, 'las sociedades que facturan'),
  ('facturacion', 'tabla', 'party', false, 'los clientes'),
  ('facturacion', 'tabla', 'party_role', false, 'los clientes'),
  ('facturacion', 'tabla', 'customer_fiscal', false, 'los datos fiscales del cliente'),
  ('facturacion', 'tabla', 'customer_invoice', false, 'las facturas'),
  ('facturacion', 'tabla', 'customer_invoice_line', false, 'las facturas'),
  ('facturacion', 'tabla', 'customer_invoice_event', false, 'las facturas'),
  ('facturacion', 'tabla', 'customer_invoice_payment', false, 'los cobros de las facturas'),
  ('facturacion', 'tabla', 'conta_cobro_cliente', false, 'cómo cobra a cada cliente'),
  ('facturacion', 'tabla', 'conta_factura_correccion', false, 'revisar'),
  ('facturacion', 'tabla', 'conta_factura_pendiente', false, 'revisar'),
  ('facturacion', 'tabla', 'conta_factura_revision', false, 'revisar'),
  ('facturacion', 'tabla', 'conta_factura_suplido', false, 'revisar'),
  ('facturacion', 'tabla', 'conta_factura_visto_bueno', false, 'revisar'),
  ('facturacion', 'tabla', 'conta_factura_sumied_emitida', false, 'las emitidas'),
  ('facturacion', 'tabla', 'conta_factura_sumied_mes', false, 'las del mes'),
  ('facturacion', 'tabla', 'conta_factura_envio', false, 'los envíos'),
  ('facturacion', 'tabla', 'conta_gc_cliente', false, 'GoCardless'),
  ('facturacion', 'tabla', 'conta_gc_cobro', false, 'GoCardless'),
  ('facturacion', 'tabla', 'conta_gc_enlace', false, 'GoCardless'),
  ('facturacion', 'tabla', 'conta_gc_mandato', false, 'GoCardless'),
  ('facturacion', 'tabla', 'conta_gc_suscripcion', false, 'GoCardless'),
  ('facturacion', 'tabla', 'conta_gc_copia_fila', false, 'GoCardless'),
  ('facturacion', 'tabla', 'conta_gestoria_cliente', false, 'los clientes de la gestoría'),
  ('facturacion', 'tabla', 'conta_gestoria_ficha', false, 'la ficha'),
  ('facturacion', 'tabla', 'conta_linea', false, 'las cuotas'),
  ('facturacion', 'tabla', 'conta_paquete', false, 'Tarifa y paquetes'),
  ('facturacion', 'tabla', 'conta_recibo', false, 'los recibos del mes'),
  ('facturacion', 'tabla', 'conta_servicio', false, 'Tarifa y paquetes'),
  ('facturacion', 'tabla', 'conta_servicio_nivel', false, 'Tarifa y paquetes'),
  ('facturacion', 'tabla', 'conta_cegid_factura', false, 'las facturas de Cegid'),
  ('facturacion', 'tabla', 'conta_cegid_incidencia', false, 'las facturas de Cegid'),
  ('facturacion', 'tabla', 'conta_cegid_concepto_elegido', false, 'los conceptos de Cegid'),
  ('facturacion', 'tabla', 'conta_qbo_relacion_guardada', false, 'Facturar el mes'),
  ('facturacion', 'tabla', 'conta_erp10_salida_empresa', false, 'si sale a ERP10 (el menú)'),
  ('facturacion', 'tabla', 'payment_method', false, 'las formas de cobro'),
  ('facturacion', 'tabla', 'tax_rate', false, 'el IVA de las facturas'),
  ('facturacion', 'tabla', 'withholding_rate', false, 'la retención de las facturas')
on conflict do nothing;

-- Su permiso en la empresa abierta ('admin', 'manager', 'worker', 'facturacion'), o nada.
-- La llaman las políticas fila a fila (por current_user_account_ids, 0710): se
-- calcula una vez por transacción, usuario y empresa, y se guarda en un ajuste
-- local, como _cuenta_activa (DM1, 30/10).
create or replace function public.current_user_rol_en_activa()
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_cuenta uuid;
  v_clave text;
  v_memo text := current_setting('folvy.rol_activa', true);
  v_rol text;
begin
  if v_uid is null then return null; end if;
  v_cuenta := public._cuenta_activa();
  if v_cuenta is null then return null; end if;
  v_clave := v_uid::text || ':' || v_cuenta::text || ':';
  if v_memo like v_clave || '%' then
    return nullif(substr(v_memo, length(v_clave) + 1), '');
  end if;
  select up.role into v_rol from public.user_profiles up
   where up.user_id = v_uid and up.active and up.account_id = v_cuenta
   limit 1;
  perform set_config('folvy.rol_activa', v_clave || coalesce(v_rol, ''), true);
  return v_rol;
end $$;

-- ¿Tiene «Facturación y cobros» en la empresa abierta?
create or replace function public.current_user_es_facturacion()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and coalesce(public.current_user_rol_en_activa() = 'facturacion', false)
$$;

-- ¿Tiene «Facturación y cobros» en ESTA empresa, y es la abierta? (las políticas p01f_lee)
create or replace function public.current_user_es_facturacion_de(p_account_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_account_id is not null and p_account_id = public._cuenta_activa() and public.current_user_es_facturacion()
$$;

-- ¿Está dentro de una función de la lista? Lo marca la puerta, solo para la transacción de esa llamada.
create or replace function public._p01f_dentro_de_la_zona()
returns boolean language sql stable set search_path = public as $$
  select coalesce(current_setting('folvy.zona', true), '') = 'facturacion'
$$;

-- ¿Se le niega? Quien tiene este permiso, fuera de una función de la lista.
create or replace function public._p01f_se_niega()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_user_es_facturacion() and not public._p01f_dentro_de_la_zona()
$$;

-- La puerta de la API (pgrst.db_pre_request, la pone la 0720). Corre antes de
-- CADA petición a la API de datos, de todos: lo primero es salir sin coste para
-- quien no tiene este permiso (sin sesión, la clave de servicio, y las personas
-- de siempre, que salen en la segunda línea).
create or replace function public.conta_antes_de_cada_peticion()
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_ruta text;
  v_rpc boolean;
  v_recurso text;
  v_metodo text;
  v_ok boolean;
begin
  if auth.uid() is null then return; end if;
  if not public.current_user_es_facturacion() then return; end if;
  v_ruta := btrim(coalesce(current_setting('request.path', true), ''), '/');
  v_metodo := upper(coalesce(current_setting('request.method', true), ''));
  v_rpc := v_ruta like 'rpc/%';
  v_recurso := lower(case when v_rpc then substr(v_ruta, 5) else regexp_replace(v_ruta, '^.*/', '') end);
  if v_rpc then
    select true into v_ok from public.conta_permiso_recurso r
     where r.permiso = 'facturacion' and r.tipo = 'rpc' and r.recurso = v_recurso;
    if coalesce(v_ok, false) then
      perform set_config('folvy.zona', 'facturacion', true);
      return;
    end if;
  elsif v_metodo in ('GET', 'HEAD') then
    -- Una tabla o una vista: solo leer, y nunca una tabla sin RLS. Decide la
    -- RLS, sin marca: fuera de su lista, cero filas (current_user_account_ids
    -- vacío); las de su lista, por su política p01f_lee. Lo que se embebe
    -- (select=…,otra(*)) igual. Así arranca la aplicación sin un 403 en cada
    -- lectura de las pantallas comunes (locales, marcas…): le llegan vacías.
    select true into v_ok from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relname = v_recurso
       and (c.relrowsecurity or (c.relkind = 'v' and coalesce(array_to_string(c.reloptions, ','), '') ~ 'security_invoker=(true|on)'));
    if coalesce(v_ok, false) then return; end if;
  end if;
  raise exception 'No tienes acceso a esta parte de Sumied. Pídeselo a quien te invitó.'
    using errcode = '42501', hint = 'facturacion: ' || coalesce(nullif(v_ruta, ''), '(sin ruta)');
end $$;
grant execute on function public.conta_antes_de_cada_peticion() to anon, authenticated, service_role;

-- Las tablas de la lista: su política para leer, solo para este permiso (las dos
-- funciones, una vez por consulta: «(select …)»). Las demás políticas no cambian
-- para nadie (con el permiso, la 0710 les dice que no). user_profiles no lleva:
-- su propia fila ya la lee con user_profiles_read (user_id = auth.uid()).
-- Se puede pasar dos veces (staging la aplica de verdad desde la rama y main otra vez al fusionar).
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'accounts' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.accounts for select to authenticated using ((select public.current_user_es_facturacion()) and id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'feature_flags' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.feature_flags for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'account_gestoria_config' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.account_gestoria_config for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'company' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.company for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'party' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.party for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'party_role' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.party_role for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'customer_fiscal' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.customer_fiscal for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'customer_invoice' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.customer_invoice for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'customer_invoice_line' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.customer_invoice_line for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'customer_invoice_event' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.customer_invoice_event for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'customer_invoice_payment' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.customer_invoice_payment for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_cobro_cliente' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_cobro_cliente for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_factura_correccion' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_factura_correccion for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_factura_pendiente' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_factura_pendiente for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_factura_revision' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_factura_revision for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_factura_suplido' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_factura_suplido for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_factura_visto_bueno' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_factura_visto_bueno for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_factura_sumied_emitida' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_factura_sumied_emitida for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_factura_sumied_mes' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_factura_sumied_mes for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_factura_envio' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_factura_envio for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_gc_cliente' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_gc_cliente for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_gc_cobro' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_gc_cobro for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_gc_enlace' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_gc_enlace for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_gc_mandato' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_gc_mandato for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_gc_suscripcion' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_gc_suscripcion for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_gc_copia_fila' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_gc_copia_fila for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_gestoria_cliente' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_gestoria_cliente for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_gestoria_ficha' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_gestoria_ficha for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_linea' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_linea for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_paquete' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_paquete for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_recibo' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_recibo for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_servicio' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_servicio for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_servicio_nivel' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_servicio_nivel for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_cegid_factura' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_cegid_factura for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_cegid_incidencia' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_cegid_incidencia for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_cegid_concepto_elegido' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_cegid_concepto_elegido for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_qbo_relacion_guardada' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_qbo_relacion_guardada for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_erp10_salida_empresa' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.conta_erp10_salida_empresa for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'payment_method' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.payment_method for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tax_rate' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.tax_rate for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'withholding_rate' and policyname = 'p01f_lee') then
    create policy p01f_lee on public.withholding_rate for select to authenticated using ((select public.current_user_es_facturacion()) and account_id = (select public._cuenta_activa()));
  end if;
end $$;
