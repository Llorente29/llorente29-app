-- supabase/migrations/20261215T0100_a_configuracion_despacho.sql
--
-- Configuración con el menú a la izquierda (maqueta E6, estado 1; decisión de Julio del 07/12, 23:50) · primera parte:
-- «Datos e imagen del despacho». SOLO AÑADE: diez columnas en accounts (nulas o con valor por defecto;
-- cinco, con su restricción escrita junto a la columna) y dos funciones nuevas. No cambia ninguna fila ni ninguna función que exista. Nada en el
-- camino del pedido.
--
--   1. accounts.despacho_empresa_id: la «Empresa del despacho en Sumied» (la contabilidad del propio despacho), una de
--      las empresas de la cuenta. Nula en todas: la elige su administrador. Si el despacho no tiene logotipo propio
--      (accounts.logo_url), se usa el de esta empresa (company.logo_path): así no se sube dos veces.
--   2. El contacto del despacho (Julio, 08/12): contacto_email y contacto_telefono, APARTE del correo y el teléfono de
--      cobro (billing_email y billing_phone, de Folvy y de Stripe, que esta pantalla no toca). Vacías en todas: la
--      pantalla propone la primera vez los de cobro, y al guardar van a estas.
--   3. La imagen del despacho en lo que sale (listados, facturas, correos, lo que ve el cliente):
--      · despacho_color_principal y despacho_color_acento: dos colores #rrggbb (nulos: los de Sumied);
--      · despacho_pie: el texto al pie (hasta 200);
--      · despacho_listado_fecha, _hora, _usuario y _filas_alternas: lo de «Parametrización de informes» de ERP10
--        (fecha, hora, usuario y «papel pijama»). De fábrica, fecha y hora sí; usuario y filas alternas no.
--      El logotipo es el accounts.logo_url que ya existe, en el bucket público account-logos que ya existe (con sus
--      políticas de 2026-06-14: lee quien es de la cuenta; sube, cambia y borra su administrador o gestor). No se crea
--      ningún bucket.
--   4. Funciones (solo el administrador del despacho, current_user_es_admin_de):
--      · conta_despacho_datos_poner(cuenta, datos): nombre comercial, razón social y NIF de la cuenta (name, legal_name,
--        cif), el correo y el teléfono de contacto (contacto_email, contacto_telefono), la empresa del despacho y la
--        imagen. Comprueba cada dato y dice por qué no vale. No toca billing_email ni billing_phone.
--      · conta_despacho_logo_poner(cuenta, url): apunta (o quita, con null) el logotipo del despacho. Solo una URL
--        pública del bucket account-logos y de la carpeta de esa cuenta.
--
-- Vuelta atrás: supabase/vuelta-atras/20261215T0100_a_configuracion_despacho.down.sql
-- Prueba (rollback): supabase/staging/sql/20261215_a_configuracion_despacho_prueba.sql

-- 1 · La empresa del despacho ──────────────────────────────────────────────────────────────────────────────────────────
alter table public.accounts add column if not exists despacho_empresa_id uuid references public.company(id) on delete set null;
comment on column public.accounts.despacho_empresa_id is
  'Configuración › Datos e imagen (E6): la empresa del despacho en Sumied (su propia contabilidad), una de las de la cuenta. Nula: sin elegir. Su logotipo es el del despacho si accounts.logo_url está vacío.';

-- 2 · El contacto del despacho (aparte del de cobro) ──────────────────────────────────────────────────────────────────────
alter table public.accounts add column if not exists contacto_email text
  constraint accounts_contacto_email_check check (contacto_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');
alter table public.accounts add column if not exists contacto_telefono text
  constraint accounts_contacto_telefono_check check (contacto_telefono ~ '^[0-9 +().\-]{1,30}$');
comment on column public.accounts.contacto_email is 'Configuración › Datos e imagen (E6, Julio 08/12): el correo de contacto del despacho. Aparte de billing_email, que es el del cobro (Folvy, Stripe).';
comment on column public.accounts.contacto_telefono is 'Configuración › Datos e imagen (E6, Julio 08/12): el teléfono de contacto del despacho. Aparte de billing_phone, que es el del cobro.';

-- 3 · La imagen ────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.accounts add column if not exists despacho_color_principal text
  constraint accounts_despacho_color_principal_check check (despacho_color_principal ~ '^#[0-9a-f]{6}$');
alter table public.accounts add column if not exists despacho_color_acento text
  constraint accounts_despacho_color_acento_check check (despacho_color_acento ~ '^#[0-9a-f]{6}$');
alter table public.accounts add column if not exists despacho_pie text
  constraint accounts_despacho_pie_check check (char_length(despacho_pie) <= 200);
alter table public.accounts add column if not exists despacho_listado_fecha boolean not null default true;
alter table public.accounts add column if not exists despacho_listado_hora boolean not null default true;
alter table public.accounts add column if not exists despacho_listado_usuario boolean not null default false;
alter table public.accounts add column if not exists despacho_listado_filas_alternas boolean not null default false;

comment on column public.accounts.despacho_color_principal is 'Configuración › Datos e imagen (E6): el color principal del despacho en lo que sale (#rrggbb). Nulo: el azul de Sumied.';
comment on column public.accounts.despacho_color_acento is 'Configuración › Datos e imagen (E6): el segundo color del despacho (#rrggbb). Nulo: el turquesa de Sumied.';
comment on column public.accounts.despacho_pie is 'Configuración › Datos e imagen (E6): el texto al pie de listados y documentos del despacho (hasta 200).';
comment on column public.accounts.despacho_listado_fecha is 'Configuración › Datos e imagen (E6): los listados llevan la fecha (ERP10: «Visualizar fecha»).';
comment on column public.accounts.despacho_listado_hora is 'Configuración › Datos e imagen (E6): los listados llevan la hora (ERP10: «Visualizar hora»).';
comment on column public.accounts.despacho_listado_usuario is 'Configuración › Datos e imagen (E6): los listados llevan quién los sacó (ERP10: «Visualizar usuario»).';
comment on column public.accounts.despacho_listado_filas_alternas is 'Configuración › Datos e imagen (E6): filas alternas en los listados (ERP10: «Efecto papel pijama»).';

-- 4 · Las funciones ────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_despacho_datos_poner(p_account uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  d jsonb := coalesce(p_datos, '{}'::jsonb);
  v_nombre text := nullif(btrim(coalesce(d->>'nombre', '')), '');
  v_razon text := nullif(btrim(coalesce(d->>'razon_social', '')), '');
  v_nif text := nullif(upper(regexp_replace(coalesce(d->>'nif', ''), '[\s.\-]', '', 'g')), '');
  v_correo text := nullif(lower(btrim(coalesce(d->>'correo', ''))), '');
  v_tel text := nullif(btrim(coalesce(d->>'telefono', '')), '');
  v_empresa uuid := nullif(btrim(coalesce(d->>'empresa', '')), '')::uuid;
  v_c1 text := nullif(lower(btrim(coalesce(d->>'color_principal', ''))), '');
  v_c2 text := nullif(lower(btrim(coalesce(d->>'color_acento', ''))), '');
  v_pie text := nullif(btrim(coalesce(d->>'pie', '')), '');
begin
  if not public.current_user_es_admin_de(p_account) then
    raise exception 'Los datos del despacho los cambia su administrador.' using errcode = '42501';
  end if;
  if v_nombre is null then raise exception 'Falta el nombre comercial del despacho.' using errcode = '22023'; end if;
  if char_length(v_nombre) > 120 then raise exception 'El nombre comercial no puede pasar de 120 letras.' using errcode = '22023'; end if;
  if v_razon is not null and char_length(v_razon) > 200 then raise exception 'La razón social no puede pasar de 200 letras.' using errcode = '22023'; end if;
  if v_nif is not null and v_nif !~ '^[A-Z0-9]{9}$' then
    raise exception 'El NIF tiene 9 letras o cifras (por ejemplo B00000000).' using errcode = '22023';
  end if;
  if v_correo is not null and v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'El correo de contacto no está bien escrito.' using errcode = '22023';
  end if;
  if v_tel is not null and (v_tel !~ '^[0-9 +().\-]+$' or char_length(v_tel) > 30) then
    raise exception 'El teléfono solo lleva cifras, espacios y + ( ) - (hasta 30).' using errcode = '22023';
  end if;
  if v_empresa is not null and not exists (select 1 from public.company c where c.id = v_empresa and c.account_id = p_account) then
    raise exception 'La empresa del despacho tiene que ser una de las empresas del despacho.' using errcode = '22023';
  end if;
  if (v_c1 is not null and v_c1 !~ '^#[0-9a-f]{6}$') or (v_c2 is not null and v_c2 !~ '^#[0-9a-f]{6}$') then
    raise exception 'Los colores van como #0b4f7c.' using errcode = '22023';
  end if;
  if v_pie is not null and char_length(v_pie) > 200 then raise exception 'El texto al pie no puede pasar de 200 letras.' using errcode = '22023'; end if;

  update public.accounts set
    name = v_nombre, legal_name = v_razon, cif = v_nif, contacto_email = v_correo, contacto_telefono = v_tel,
    despacho_empresa_id = v_empresa, despacho_color_principal = v_c1, despacho_color_acento = v_c2, despacho_pie = v_pie,
    despacho_listado_fecha = coalesce((d->>'listado_fecha')::boolean, despacho_listado_fecha),
    despacho_listado_hora = coalesce((d->>'listado_hora')::boolean, despacho_listado_hora),
    despacho_listado_usuario = coalesce((d->>'listado_usuario')::boolean, despacho_listado_usuario),
    despacho_listado_filas_alternas = coalesce((d->>'listado_filas_alternas')::boolean, despacho_listado_filas_alternas),
    updated_at = now()
  where id = p_account;
  if not found then raise exception 'No existe ese despacho.' using errcode = 'P0002'; end if;
  return jsonb_build_object('texto', 'Guardados los datos y la imagen del despacho.');
end $$;
comment on function public.conta_despacho_datos_poner(uuid, jsonb) is
  'Configuración › Datos e imagen (E6): nombre comercial, razón social y NIF de la cuenta, el correo y el teléfono de contacto (no los de cobro), la empresa del despacho, sus colores, el pie y las casillas de los listados. Solo su administrador. Dice por qué no vale cada dato.';
revoke all on function public.conta_despacho_datos_poner(uuid, jsonb) from public, anon;
grant execute on function public.conta_despacho_datos_poner(uuid, jsonb) to authenticated;

create or replace function public.conta_despacho_logo_poner(p_account uuid, p_url text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_url text := nullif(btrim(coalesce(p_url, '')), '');
begin
  if not public.current_user_es_admin_de(p_account) then
    raise exception 'El logotipo del despacho lo cambia su administrador.' using errcode = '42501';
  end if;
  if v_url is not null and (v_url !~ '^https://' or strpos(v_url, '/storage/v1/object/public/account-logos/' || p_account::text || '/') = 0) then
    raise exception 'El logotipo tiene que estar subido en la carpeta del despacho.' using errcode = '22023';
  end if;
  update public.accounts set logo_url = v_url, updated_at = now() where id = p_account;
  if not found then raise exception 'No existe ese despacho.' using errcode = 'P0002'; end if;
  return jsonb_build_object('logo', v_url,
    'texto', case when v_url is null then 'Quitado el logotipo del despacho.' else 'Puesto el logotipo del despacho.' end);
end $$;
comment on function public.conta_despacho_logo_poner(uuid, text) is
  'Configuración › Datos e imagen (E6): apunta (o quita) el logotipo del despacho en accounts.logo_url. Solo su administrador y solo una URL pública de account-logos de la carpeta de esa cuenta.';
revoke all on function public.conta_despacho_logo_poner(uuid, text) from public, anon;
grant execute on function public.conta_despacho_logo_poner(uuid, text) to authenticated;
