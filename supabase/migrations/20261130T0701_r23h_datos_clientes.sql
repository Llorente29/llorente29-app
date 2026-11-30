-- supabase/migrations/20261130T0701_r23h_datos_clientes.sql
--
-- R23h · «Datos de los clientes»: la ficha de cliente de Sumied es la ÚNICA dueña de los datos fiscales (Julio, 30/11).
-- Para rellenarla la primera vez se comparan cuatro fuentes, y cuando no coinciden manda este orden:
--   1) lo que confirme QBO (una persona, desde la pantalla: queda apuntado),
--   2) Bitrix24 (la copia de cada noche, conta_gestoria_cliente.ficha),
--   3) Cegid (conta_cegid_cliente y sus facturas, conta_cegid_factura),
--   4) GoCardless (conta_gc_cliente), NUNCA para el NIF ni el nombre fiscal.
-- Criterios aprobados por Julio: el nombre más completo aunque sea el de Cegid; lo de entre paréntesis y «SOLO LABORAL» de
-- Bitrix24 va a Observaciones (customer_fiscal.notes), no al nombre; de NIE a DNI se propone pero lo confirma QBO; una
-- sociedad con DNI en Bitrix24 y CIF en Cegid lleva el CIF de Cegid. Para la DIRECCIÓN, Cegid va antes que Bitrix24
-- cuando Bitrix24 está vacío o incompleto (es la dirección con la que QBO ha facturado siempre); la dirección se coge
-- entera de una fuente, nunca mezclando dos.
--
-- Solo añade (nada se cambia ni se borra; no cambia ninguna fila al aplicarse):
--   1. conta_cegid_cliente: dirección, código postal, población, provincia y teléfonos (columnas que admiten nulos). La
--      lectura de Cegid (conta-cegid-leer) ya recibe estos campos de /api/Customers y no los guardaba.
--   2. conta_cliente_dato_cambio: cada dato que se escribe en la ficha desde esta pantalla (quién, cuándo, de qué
--      fuente, el valor de antes y el nuevo). Nadie lo edita ni lo borra.
--   3. conta_cliente_cp_buscado: lo que contestó el callejero de CartoCiudad (IGN) a la calle de un cliente sin código
--      postal (lo escribe la función conta-cp-buscar). Es una propuesta: no se escribe sola en la ficha.
--   4. Las piezas puras (comparar nombres, NIF, correo, teléfono) y la ciudad por el código postal (conta_cp_municipio,
--      la 0700).
--   5. conta_clientes_datos(empresa): por cliente, cada dato en las cuatro fuentes, si coinciden, la propuesta, de dónde
--      sale y por qué, y si está bien, se arregla solo o necesita que alguien lo mire. Solo lee.
--   6. conta_clientes_datos_aplicar(empresa, esperados): escribe en la ficha los datos que se arreglan solos (si siguen
--      siendo los que vio la persona) y lo apunta todo.
--   7. conta_cliente_dato_guardar(empresa, cliente, campo, valor, fuente): un dato elegido o escrito por QBO.
--   8. _conta_crm_choques_apuntar y _conta_crm_choques_cerrar: si la lectura de cada noche (la 0702) trae un nombre fiscal o
--      un NIF cambiado en Bitrix24 y la ficha dice otra cosa, sale un aviso de choque (tipo bitrix_cambiado, como los de la
--      pestaña, con origen «lectura»); se cierra solo cuando la ficha ya dice lo mismo que Bitrix24 (al guardar desde
--      aquí y en cada lectura) o con «Ya lo he revisado».
--   9. conta_clientes_datos_para_bitrix(empresa): lo que habría que copiar de la ficha a Bitrix24. Solo lee y está
--      APAGADO: nada se copia a Bitrix24 sin el sí de Julio (no hay ninguna función que escriba allí).
-- Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261130T0701_r23h_datos_clientes.down.sql

-- 1 · Lo que Cegid sabe de la dirección y el teléfono ------------------------------------------------------------------------
alter table public.conta_cegid_cliente add column if not exists direccion text;
alter table public.conta_cegid_cliente add column if not exists codigo_postal text;
alter table public.conta_cegid_cliente add column if not exists poblacion text;
alter table public.conta_cegid_cliente add column if not exists provincia text;
alter table public.conta_cegid_cliente add column if not exists telefonos text;
comment on column public.conta_cegid_cliente.direccion is 'R23h · «direccion» de /api/Customers de Cegid (DiezREC), tal cual.';
comment on column public.conta_cegid_cliente.codigo_postal is 'R23h · «codigoPostal» de /api/Customers, con sus cinco cifras (Cegid lo da como número: 8907 → 08907; 0 → nulo).';
comment on column public.conta_cegid_cliente.poblacion is 'R23h · «pob» de /api/Customers, tal cual.';
comment on column public.conta_cegid_cliente.provincia is 'R23h · «pro» de /api/Customers, tal cual.';
comment on column public.conta_cegid_cliente.telefonos is 'R23h · «telefonos» de /api/Customers, tal cual (puede llevar varios).';

-- 2 · Lo que se escribe en la ficha, apuntado --------------------------------------------------------------------------------
create table if not exists public.conta_cliente_dato_cambio (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id),
  company_id uuid not null references public.company(id),
  party_id uuid not null references public.party(id),
  campo text not null check (campo in ('nombre', 'nif', 'tipo', 'calle', 'cp', 'ciudad', 'provincia', 'correo', 'telefono', 'codigo_cegid', 'notas')),
  valor_antes text,
  valor_nuevo text,
  fuente text not null,
  porque text,
  como text not null check (como in ('solo', 'elegido', 'escrito')),
  lote uuid,
  hecho_por uuid,
  hecho_por_nombre text not null,
  hecho_at timestamptz not null default now()
);
create index if not exists conta_cliente_dato_cambio_party on public.conta_cliente_dato_cambio (party_id, campo, hecho_at desc);
create index if not exists conta_cliente_dato_cambio_empresa on public.conta_cliente_dato_cambio (company_id, hecho_at desc);
comment on table public.conta_cliente_dato_cambio is 'R23h · Cada dato escrito en la ficha de un cliente desde «Datos de los clientes»: quién, cuándo, de qué fuente, el valor de antes y el nuevo. «solo» = con «Aplicar los que se arreglan solos»; «elegido»/«escrito» = lo confirmó una persona (manda sobre las fuentes). Nadie lo cambia ni lo borra.';
alter table public.conta_cliente_dato_cambio enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_cliente_dato_cambio' and policyname = 'conta_cliente_dato_cambio_leer') then
    create policy conta_cliente_dato_cambio_leer on public.conta_cliente_dato_cambio for select to authenticated using (public.belongs_to_account(account_id));
  end if;
end $$;
revoke all on public.conta_cliente_dato_cambio from anon, authenticated;
grant select on public.conta_cliente_dato_cambio to authenticated;

-- 3 · Lo que contestó CartoCiudad ----------------------------------------------------------------------------------------------
create table if not exists public.conta_cliente_cp_buscado (
  party_id uuid primary key references public.party(id),
  account_id uuid not null references public.accounts(id),
  consulta text not null,
  cp text check (cp is null or cp ~ '^\d{5}$'),
  municipio text,
  provincia text,
  tipo text,
  respuesta jsonb not null default '{}'::jsonb,
  buscado_at timestamptz not null default now()
);
comment on table public.conta_cliente_cp_buscado is 'R23h · La última respuesta del callejero de CartoCiudad (IGN, www.cartociudad.es/geocoder/api/geocoder/find) a la calle de un cliente sin código postal. Es una propuesta: la confirma una persona. Lo escribe conta-cp-buscar.';
alter table public.conta_cliente_cp_buscado enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_cliente_cp_buscado' and policyname = 'conta_cliente_cp_buscado_leer') then
    create policy conta_cliente_cp_buscado_leer on public.conta_cliente_cp_buscado for select to authenticated using (public.belongs_to_account(account_id));
  end if;
end $$;
revoke all on public.conta_cliente_cp_buscado from anon, authenticated;
grant select on public.conta_cliente_cp_buscado to authenticated;

-- 4 · Las piezas puras -----------------------------------------------------------------------------------------------------
-- El NIF: 'dni', 'nie', 'klm', 'cif' (con la letra bien) o '' (no vale).
create or replace function public._conta_nif_clase(p text) returns text language sql immutable parallel safe set search_path = public as $f$
  select case when not public._verifactu_nif_es_valido(n) then ''
              when n ~ '^\d{8}[A-Z]$' then 'dni' when n ~ '^[XYZ]' then 'nie' when n ~ '^[KLM]' then 'klm' else 'cif' end
    from (select coalesce(public.party_nif(p), '') n) x
$f$;
comment on function public._conta_nif_clase(text) is 'R23h · La clase de un NIF español con su letra bien: dni, nie, klm (personas), cif (sociedad o entidad) o vacío si no vale.';

-- Las palabras de un nombre, para comparar: sin tildes ni puntuación, sin lo de entre paréntesis ni «SOLO LABORAL», con
-- «S.L.», «SOCIEDAD LIMITADA»… como SL, y ordenadas («APELLIDOS, NOMBRE» y «NOMBRE APELLIDOS» dan lo mismo).
create or replace function public._conta_nombre_palabras(p text) returns text[] language sql immutable parallel safe set search_path = public as $f$
  with t as (
    select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
             ' ' || regexp_replace(public._conta_sin_tildes(regexp_replace(regexp_replace(coalesce(p, ''), '\([^)]*\)?', ' ', 'g'), 'SOLO\s+LABORAL', ' ', 'gi')), '[^A-Z0-9 ]', ' ', 'g') || ' ',
             ' SOCIEDAD LIMITADA( UNIPERSONAL)? ', ' SL ', 'g'),
             ' S L U ', ' SL ', 'g'), ' S L ', ' SL ', 'g'), ' SLU ', ' SL ', 'g'), ' S A ', ' SA ', 'g') s)
  select coalesce(array_agg(w order by w), '{}') from t, regexp_split_to_table(btrim(t.s), '\s+') w where w <> ''
$f$;
comment on function public._conta_nombre_palabras(text) is 'R23h · Las palabras de un nombre fiscal, normalizadas y ordenadas, para comparar dos fuentes.';

create or replace function public._conta_es_sociedad(p text) returns boolean language sql immutable parallel safe set search_path = public as $f$
  select public._conta_nombre_palabras(p) && array['SL', 'SA', 'SLL', 'SC', 'SCP', 'CB', 'SOCIEDAD', 'ASOCIACION', 'FUNDACION', 'COOPERATIVA', 'COMUNIDAD']
$f$;
comment on function public._conta_es_sociedad(text) is 'R23h · Si un nombre es de sociedad o entidad (SL, SA, CB, asociación…).';

-- Dos nombres: 'igual' (las mismas palabras), 'contiene_a' (a está dentro de b: b es más completo), 'contiene_b',
-- 'parecido' (alguna letra distinta), 'distinto' o 'falta'. Cegid corta el nombre a 40 letras: uno cortado que empieza
-- igual que el otro cuenta como igual.
create or replace function public._conta_nombre_comparar(a text, b text) returns text language plpgsql immutable parallel safe set search_path = public as $f$
declare ta text[] := public._conta_nombre_palabras(a); tb text[] := public._conta_nombre_palabras(b); sa text[]; sb text[]; ja text; jb text;
begin
  if cardinality(ta) = 0 or cardinality(tb) = 0 then return 'falta'; end if;
  if ta = tb then return 'igual'; end if;
  sa := array(select x from unnest(ta) x where x not in ('SL', 'SA')); sb := array(select x from unnest(tb) x where x not in ('SL', 'SA'));
  if sa = sb then return 'igual'; end if;
  ja := regexp_replace(public._conta_sin_tildes(regexp_replace(coalesce(a, ''), '\([^)]*\)?', '', 'g')), '[^A-Z0-9]', '', 'g');
  jb := regexp_replace(public._conta_sin_tildes(regexp_replace(coalesce(b, ''), '\([^)]*\)?', '', 'g')), '[^A-Z0-9]', '', 'g');
  if length(btrim(coalesce(a, ''))) >= 39 and length(ja) >= 10 and jb like left(ja, length(ja) - 2) || '%' then return 'igual'; end if;
  if length(btrim(coalesce(b, ''))) >= 39 and length(jb) >= 10 and ja like left(jb, length(jb) - 2) || '%' then return 'igual'; end if;
  if cardinality(sa) > 0 and sa <@ sb and cardinality(sa) < cardinality(sb) then return 'contiene_a'; end if;
  if cardinality(sb) > 0 and sb <@ sa and cardinality(sb) < cardinality(sa) then return 'contiene_b'; end if;
  if abs(cardinality(sa) - cardinality(sb)) <= 1 and similarity(array_to_string(sa, ' '), array_to_string(sb, ' ')) >= 0.6 then return 'parecido'; end if;
  return 'distinto';
end $f$;
comment on function public._conta_nombre_comparar(text, text) is 'R23h · Compara dos nombres fiscales: igual, contiene_a, contiene_b, parecido, distinto o falta.';

-- Un correo que vale (forma y dominios mal escritos de siempre).
create or replace function public._conta_correo_ok(p text) returns boolean language sql immutable parallel safe as $f$
  select coalesce(lower(btrim(p)) ~ '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$'
     and split_part(lower(btrim(p)), '@', 2) not in ('gamil.com', 'gmial.com', 'gmai.com', 'ail.com', 'hotmial.com', 'gmail.co', 'gmal.com', 'hotmal.com', 'hotmail.co'), false)
$f$;
comment on function public._conta_correo_ok(text) is 'R23h · Si un correo tiene forma de correo y no lleva un dominio mal escrito (gamil.com…).';

-- Un teléfono en su forma de siempre (+34 y nueve cifras, o internacional) o nulo si no vale.
create or replace function public._conta_telefono(p text) returns text language sql immutable parallel safe as $f$
  select case when d ~ '^\+34[6789]\d{8}$' then d when d ~ '^[6789]\d{8}$' then '+34' || d when d ~ '^34[6789]\d{8}$' then '+' || d
              when d ~ '^\+34' then null when d ~ '^\+\d{9,14}$' then d end
    from (select case when x like '00%' then '+' || substr(x, 3) else x end d from (select regexp_replace(coalesce(p, ''), '[^\d+]', '', 'g') x) y) z
$f$;
comment on function public._conta_telefono(text) is 'R23h · Un teléfono normalizado (+34 y nueve cifras, o internacional con +), o nulo si no vale.';

-- Los municipios de un código postal, del INE (conta_cp_municipio), el de más tramos primero.
create or replace function public._conta_cp_municipios(p_cp text) returns text[] language sql stable parallel safe set search_path = public as $f$
  select coalesce(array_agg(municipio_direccion order by tramos desc, municipio_direccion), '{}') from public.conta_cp_municipio where cp = p_cp
$f$;
comment on function public._conta_cp_municipios(text) is 'R23h · Los municipios de un código postal según el INE (conta_cp_municipio), el de más tramos de calle primero.';

-- Cuál de los municipios de ese código postal es «p» (sin tildes, con o sin el artículo, en cualquiera de sus lenguas), o nulo.
create or replace function public._conta_cp_municipio_de(p text, p_cp text) returns text language sql stable parallel safe set search_path = public as $f$
  select m.municipio_direccion from public.conta_cp_municipio m
   where m.cp = p_cp and exists (select 1 from unnest(array[m.municipio, m.municipio_direccion] || string_to_array(m.municipio_direccion, '/') || string_to_array(m.municipio, '/')) n
                  where public._conta_sin_tildes(n) = public._conta_sin_tildes(p)
                     or regexp_replace(public._conta_sin_tildes(n), '^(L''|LA |LAS |EL |ELS |LOS |LES |A |O |OS |AS |ES |SA |SES )|, (L''|LA|LAS|EL|ELS|LOS|LES|A|O|OS|AS|ES|SA|SES)$', '', 'g')
                      = regexp_replace(public._conta_sin_tildes(p), '^(L''|LA |LAS |EL |ELS |LOS |LES |A |O |OS |AS |ES |SA |SES )|\s*\((L''|LA|LAS|EL|ELS|LOS|LES|A|O|OS|AS|ES|SA|SES)\)$', '', 'g'))
   order by m.tramos desc limit 1
$f$;
comment on function public._conta_cp_municipio_de(text, text) is 'R23h · Cuál de los municipios de un código postal (INE) es un texto, sin tildes y con o sin artículo; nulo si ninguno.';

-- 5 · La comparación -------------------------------------------------------------------------------------------------------
-- Un dato de un cliente, en jsonb. estado: 'bien' (la ficha ya lo tiene), 'solo' (se arregla solo con la propuesta) o
-- 'mirar' (necesita que alguien lo mire).
create or replace function public._conta_dato(p_campo text, p_ficha text, p_fuentes jsonb, p_propuesta text, p_fuente text, p_porque text,
                                              p_seguro boolean, p_opciones text[] default '{}', p_ojo text default null) returns jsonb
language sql immutable parallel safe as $f$
  select jsonb_build_object('campo', p_campo, 'ficha', nullif(btrim(p_ficha), ''), 'fuentes', p_fuentes,
    'coinciden', (select count(distinct v) <= 1 from jsonb_each_text(p_fuentes) e(k, v) where nullif(btrim(v), '') is not null),
    'propuesta', nullif(btrim(p_propuesta), ''), 'fuente', p_fuente, 'porque', p_porque, 'ojo', p_ojo,
    'opciones', to_jsonb(coalesce(p_opciones, '{}')),
    'estado', case when nullif(btrim(p_propuesta), '') is not null and btrim(coalesce(p_ficha, '')) = btrim(p_propuesta) then 'bien'
                   when p_seguro and nullif(btrim(p_propuesta), '') is not null then 'solo' else 'mirar' end)
$f$;
comment on function public._conta_dato(text, text, jsonb, text, text, text, boolean, text[], text) is 'R23h · Un dato de un cliente para «Datos de los clientes»: lo que dice cada fuente, la propuesta, por qué y su estado.';

create or replace function public._conta_clientes_datos(p_company uuid)
returns table (party_id uuid, codigo int, nombre text, se_factura boolean, estado text, datos jsonb, nota_nombre text)
language plpgsql stable security definer set search_path = public as $f$
#variable_conflict use_column
declare
  v_cuenta uuid; v_correo_propio text; r record; d jsonb; v_datos jsonb;
  bn text; bnota text; cn text; nb text; nc text; tb text; tc text; v_nif text; v_rel text; v_nombre_bn text; v_persona_sociedad boolean;
  v_dir_fuente text; v_calle text; v_cp text; v_ciu text; v_prov text; v_bp jsonb; v_b_completa boolean; v_c_completa boolean; v_cps text[];
  v_q record; v_op text[]; v_ojo text; v_bc text; v_cc text; v_gc text; v_bt text; v_ct text; v_nif_facturas text;
  v_cod int; v_cod_nif int; v_estados text[]; v_conf jsonb;
begin
  select account_id, lower(nullif(btrim(email), '')) into v_cuenta, v_correo_propio from public.company where id = p_company;
  if v_cuenta is null or not (auth.uid() is null or public.belongs_to_account(v_cuenta)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  for r in
    select c.party_id pid, c.codigo_cliente cod, p.name pname, p.tax_id ptax, f.legal_name fln, f.entity_kind fek, f.fiscal_street fst, f.fiscal_postal_code fcp, f.fiscal_city fci,
           f.fiscal_province fpr, f.email fem, f.phone fph, f.notes fno, g.ficha bx, k.codigo kcod, k.nombre_fiscal kn, k.nif kni, k.email kem, k.direccion kdir, k.codigo_postal kcp,
           k.poblacion kpob, k.provincia kpro, k.telefonos ktel, gc.nombre gn, gc.correo gem,
           exists (select 1 from public.conta_linea l where l.party_id = c.party_id and l.company_id = p_company and l.desde <= current_date and (l.hasta is null or l.hasta >= date_trunc('month', current_date))) factura,
           b.cp bcp, b.municipio bmun, b.consulta bcon
      from public.conta_cobro_cliente c
      join public.party p on p.id = c.party_id and p.account_id = v_cuenta and p.archived_at is null
      left join public.customer_fiscal f on f.party_id = c.party_id
      left join public.conta_gestoria_cliente g on g.party_id = c.party_id
      left join public.conta_cegid_cliente k on k.company_id = p_company and k.codigo = c.codigo_cliente
      left join public.conta_gc_cliente gc on gc.company_id = p_company and gc.gc_id = c.gc_cliente_id
      left join public.conta_cliente_cp_buscado b on b.party_id = c.party_id
     where c.company_id = p_company
  loop
    v_datos := '[]'::jsonb;
    -- Lo que ya confirmó QBO (una persona), dato a dato: manda sobre las fuentes (abajo); el código postal confirmado,
    -- además, es del que salen la ciudad y la provincia.
    select coalesce(jsonb_object_agg(z.campo, z.valor_nuevo), '{}'::jsonb) into v_conf from (
      select distinct on (x.campo) x.campo, x.valor_nuevo from public.conta_cliente_dato_cambio x
       where x.party_id = r.pid and x.company_id = p_company and x.como in ('elegido', 'escrito') order by x.campo, x.hecho_at desc) z;
    -- Bitrix24
    bn := nullif(btrim(public.conta_nombre_fiscal_partir(r.bx->>'nombre')->>'nombre'), ''); bnota := public.conta_nombre_fiscal_partir(r.bx->>'nombre')->>'nota';
    nb := public.party_nif(coalesce(nullif(r.bx->>'nifEnCrm', ''), r.bx->>'nif'));
    -- Sin ficha de Bitrix24, lo que se cargó de Cegid en la ficha de Sumied cuenta como su copia.
    if r.bx is null then nb := coalesce(nb, public.party_nif(r.ptax)); end if;
    cn := nullif(btrim(regexp_replace(coalesce(r.kn, ''), '\s+', ' ', 'g')), ''); nc := public.party_nif(r.kni);
    tb := public._conta_nif_clase(nb); tc := public._conta_nif_clase(nc);
    v_nombre_bn := coalesce(bn, case when r.bx is null then nullif(btrim(r.pname), '') end);
    v_rel := public._conta_nombre_comparar(v_nombre_bn, cn);
    v_persona_sociedad := false; v_nif := null;

    -- NIF ------------------------------------------------------------------------------------------------------------
    select string_agg(distinct public.party_nif(x.nif), ', ') into v_nif_facturas from public.conta_cegid_factura x
     where x.company_id = p_company and x.cliente = r.cod and public.party_nif(x.nif) is distinct from nc and x.nif is not null;
    if tb <> '' and tc <> '' and nb = nc then
      v_nif := nb; d := public._conta_dato('nif', r.ptax, jsonb_build_object('bitrix', nb, 'cegid', nc), nb, case when r.bx is null then 'Sumied y Cegid' else 'Bitrix24 y Cegid' end, 'El mismo NIF en las dos, con la letra bien.', true, '{}',
        case when v_nif_facturas is not null then 'Hay facturas de Cegid con otro número: ' || v_nif_facturas || '.' end);
    elsif tb <> '' and tc <> '' then
      if tb in ('dni', 'nie') and tc in ('dni', 'nie') and tb <> tc then
        v_nif := case when tb = 'dni' then nb else nc end;
        d := public._conta_dato('nif', r.ptax, jsonb_build_object('bitrix', nb, 'cegid', nc), v_nif, case when tb = 'dni' then 'Bitrix24 (el DNI)' else 'Cegid (el DNI)' end,
          format('Una fuente tiene el NIE (%s) y la otra el DNI (%s). Un NIE pasa a DNI al obtener la nacionalidad, nunca al revés: se propone el DNI, pero confírmalo.', case when tb = 'nie' then nb else nc end, v_nif),
          false, array[nb, nc]);
      elsif (tb = 'cif') <> (tc = 'cif') and tc = 'cif' and public._conta_es_sociedad(v_nombre_bn) and public._conta_es_sociedad(cn) then
        v_nif := nc; d := public._conta_dato('nif', r.ptax, jsonb_build_object('bitrix', nb, 'cegid', nc), nc, 'Cegid',
          format('El nombre es de una sociedad, y una sociedad no tiene DNI: el de Bitrix24 (%s) será el del administrador. Cegid tiene el CIF, con la letra bien.', nb), true);
      elsif (tb = 'cif') <> (tc = 'cif') then
        v_persona_sociedad := true;
        d := public._conta_dato('nif', r.ptax, jsonb_build_object('bitrix', nb, 'cegid', nc), null, null,
          format('Bitrix24 dice %s (%s) y Cegid dice %s (%s): son dos titulares distintos. ¿A quién se factura?', case when tb = 'cif' then 'una sociedad' else 'una persona' end, nb,
                 case when tc = 'cif' then 'una sociedad' else 'una persona' end, nc), false, array[nb, nc]);
      else
        v_nif := nb; d := public._conta_dato('nif', r.ptax, jsonb_build_object('bitrix', nb, 'cegid', nc), null, null,
          format('Bitrix24 (%s) y Cegid (%s) tienen dos NIF distintos, los dos con la letra bien. Mira cuál es el bueno.', nb, nc), false, array[nb, nc]);
      end if;
    elsif tc <> '' then
      if v_rel = 'distinto' and public._conta_es_sociedad(v_nombre_bn) <> public._conta_es_sociedad(cn) and v_nombre_bn is not null then
        v_persona_sociedad := true;
        d := public._conta_dato('nif', r.ptax, jsonb_build_object('bitrix', nb, 'cegid', nc), null, null,
          format('En Bitrix24 la ficha es «%s» y en Cegid «%s» (%s): una es sociedad y la otra persona. ¿A quién se factura?', v_nombre_bn, cn, nc), false, array[nc]);
      else
        v_nif := nc; d := public._conta_dato('nif', r.ptax, jsonb_build_object('bitrix', nb, 'cegid', nc), nc, 'Cegid',
          case when nb is null then 'Bitrix24 no tiene NIF. Cegid sí, con la letra bien.' else format('El de Bitrix24 (%s) está mal escrito. El de Cegid tiene la letra bien.', nb) end, true);
      end if;
    elsif tb <> '' then
      v_nif := nb; d := public._conta_dato('nif', r.ptax, jsonb_build_object('bitrix', nb, 'cegid', nc), nb, 'Bitrix24',
        case when nc is null then 'Cegid no tiene NIF. El de Bitrix24 tiene la letra bien.' else format('El de Cegid (%s) no vale. El de Bitrix24 tiene la letra bien.', nc) end, true);
    else
      d := public._conta_dato('nif', r.ptax, jsonb_build_object('bitrix', nb, 'cegid', nc), null, null, 'Ninguna fuente tiene un NIF que valga. Escríbelo.', false,
        array(select x from unnest(array[nb, nc]) x where x is not null));
    end if;
    v_datos := v_datos || d;

    -- Nombre fiscal --------------------------------------------------------------------------------------------------
    if v_persona_sociedad then
      d := public._conta_dato('nombre', r.fln, jsonb_build_object('bitrix', v_nombre_bn, 'cegid', cn, 'gocardless', r.gn), null, null,
        'Depende de a quién se facture (mira el NIF).', false, array(select x from unnest(array[v_nombre_bn, cn]) x where x is not null));
    elsif v_nombre_bn is null and cn is null then
      d := public._conta_dato('nombre', r.fln, jsonb_build_object('gocardless', r.gn), null, null, 'Ni Bitrix24 ni Cegid tienen el nombre fiscal (el de GoCardless no vale). Escríbelo.', false);
    elsif v_nombre_bn is null then
      d := public._conta_dato('nombre', r.fln, jsonb_build_object('cegid', cn, 'gocardless', r.gn), cn, 'Cegid', 'Solo lo tiene Cegid.', true);
    elsif cn is null then
      d := public._conta_dato('nombre', r.fln, jsonb_build_object('bitrix', v_nombre_bn, 'gocardless', r.gn), v_nombre_bn, 'Bitrix24',
        'Solo lo tiene Bitrix24.' || case when bnota is not null then ' Lo de entre paréntesis va a Observaciones.' else '' end, true);
    elsif v_rel = 'igual' then
      d := public._conta_dato('nombre', r.fln, jsonb_build_object('bitrix', v_nombre_bn, 'cegid', cn, 'gocardless', r.gn), v_nombre_bn, 'Bitrix24 y Cegid',
        'El mismo nombre en Bitrix24 y en Cegid (cambia solo el orden, las mayúsculas, las tildes o los puntos).' || case when bnota is not null then ' Lo de entre paréntesis va a Observaciones.' else '' end, true);
    elsif v_rel = 'contiene_a' or (v_rel = 'parecido' and cardinality(public._conta_nombre_palabras(cn)) > cardinality(public._conta_nombre_palabras(v_nombre_bn))) then
      d := public._conta_dato('nombre', r.fln, jsonb_build_object('bitrix', v_nombre_bn, 'cegid', cn, 'gocardless', r.gn), cn, 'Cegid',
        format('Es el mismo nombre, más completo en Cegid: Bitrix24 «%s», Cegid «%s». Se coge el completo.', v_nombre_bn, cn), true, '{}',
        case when v_rel = 'parecido' then 'Además cambia alguna letra: mira cuál está bien escrito.' end);
    elsif v_rel = 'contiene_b' then
      d := public._conta_dato('nombre', r.fln, jsonb_build_object('bitrix', v_nombre_bn, 'cegid', cn, 'gocardless', r.gn), v_nombre_bn, 'Bitrix24',
        format('Es el mismo nombre, más completo en Bitrix24: Bitrix24 «%s», Cegid «%s».', v_nombre_bn, cn), true);
    elsif v_rel = 'parecido' then
      d := public._conta_dato('nombre', r.fln, jsonb_build_object('bitrix', v_nombre_bn, 'cegid', cn, 'gocardless', r.gn), v_nombre_bn, 'Bitrix24',
        format('Es el mismo cliente escrito con alguna letra distinta: Bitrix24 «%s», Cegid «%s». Manda Bitrix24.', v_nombre_bn, cn), true, '{}', 'Mira cuál está bien escrito.');
    else
      d := public._conta_dato('nombre', r.fln, jsonb_build_object('bitrix', v_nombre_bn, 'cegid', cn, 'gocardless', r.gn), null, null,
        format('El nombre no coincide: Bitrix24 «%s», Cegid «%s».', v_nombre_bn, cn) || case when v_nif is not null and nb = nc then format(' El NIF es el mismo (%s).', v_nif) else '' end,
        false, array[v_nombre_bn, cn]);
    end if;
    v_datos := v_datos || d;

    -- Tipo (persona o sociedad), por el NIF -------------------------------------------------------------------------
    if v_persona_sociedad or v_nif is null then
      d := public._conta_dato('tipo', r.fek, '{}'::jsonb, null, null, case when v_nif is null then 'Sin un NIF que valga no se puede saber.' else 'Una fuente dice persona y otra sociedad (mira el NIF).' end,
        false, array['company', 'self_employed']);
    elsif public._conta_nif_clase(v_nif) = 'cif' then
      d := public._conta_dato('tipo', r.fek, '{}'::jsonb, 'company', 'El NIF', format('El NIF %s es de una sociedad o entidad (CIF).', v_nif), true);
    elsif public._conta_es_sociedad(coalesce(d->>'propuesta', v_nombre_bn, cn)) then
      d := public._conta_dato('tipo', r.fek, '{}'::jsonb, null, null, format('El NIF %s es de una persona pero el nombre es de una sociedad.', v_nif), false, array['company', 'self_employed']);
    else
      -- Persona: autónomo o particular son los dos «persona física»; si la ficha ya dice uno, está bien.
      d := public._conta_dato('tipo', r.fek, '{}'::jsonb, case when r.fek in ('self_employed', 'person') then r.fek else 'self_employed' end, 'El NIF',
        format('El NIF %s es de una persona (DNI o NIE).', v_nif), true);
    end if;
    v_datos := v_datos || d;

    -- Dirección: entera de una fuente. Bitrix24 si está completa; si no, Cegid (con la que QBO ha facturado siempre). ---
    v_bp := public.conta_direccion_partir(r.bx->>'calle', r.bx->>'cp');
    v_bp := v_bp || jsonb_build_object('ciudad', coalesce(nullif(btrim(r.bx->>'poblacion'), ''), v_bp->>'ciudad'), 'provincia', coalesce(nullif(btrim(r.bx->>'provincia'), ''), v_bp->>'provincia'));
    v_b_completa := coalesce(v_bp->>'calle', '') ~ '\d' and length(coalesce(v_bp->>'calle', '')) >= 9 and coalesce(v_bp->>'cp', '') ~ '^\d{5}$';
    v_c_completa := coalesce(r.kdir, '') ~ '\d' and length(btrim(coalesce(r.kdir, ''))) >= 9 and coalesce(r.kcp, '') ~ '^\d{5}$';
    if v_b_completa then v_dir_fuente := 'Bitrix24';
    elsif v_c_completa then v_dir_fuente := 'Cegid';
    elsif nullif(v_bp->>'calle', '') is not null then v_dir_fuente := 'Bitrix24';
    elsif nullif(btrim(r.kdir), '') is not null then v_dir_fuente := 'Cegid';
    else v_dir_fuente := null; end if;
    if v_dir_fuente = 'Cegid' then
      v_calle := btrim(regexp_replace(r.kdir, '\s+', ' ', 'g')); v_cp := nullif(r.kcp, '');
      -- Cegid guarda la dirección en 40 letras: si llega cortada («…4F, Mad», «…, Madrid,», «…, Carab»), la factura no
      -- saca el trozo cortado: se queda la calle con su número y piso (la ciudad sale del código postal). Julio, 30/11.
      if length(v_calle) >= 39 and v_calle ~ ',\s*[[:alpha:] .]*,?\s*$' and v_calle ~ '\d' then
        v_calle := btrim(regexp_replace(v_calle, ',\s*[[:alpha:] .]*,?\s*$', ''), ' ,.;-');
      end if; v_ciu := nullif(btrim(r.kpob), ''); v_prov := nullif(btrim(r.kpro), '');
    else
      v_calle := v_bp->>'calle'; v_cp := v_bp->>'cp'; v_ciu := v_bp->>'ciudad'; v_prov := v_bp->>'provincia';
    end if;
    -- Calle
    if v_calle is null then
      d := public._conta_dato('calle', r.fst, jsonb_build_object('bitrix', r.bx->>'calle', 'cegid', r.kdir), null, null,
        'Ni Bitrix24 ni Cegid tienen la dirección. Escribe la calle con su número, piso y puerta.', false);
    elsif v_calle !~ '\d' or length(v_calle) < 9 then
      d := public._conta_dato('calle', r.fst, jsonb_build_object('bitrix', r.bx->>'calle', 'cegid', r.kdir), null, null,
        format('Lo que hay en %s no es una dirección completa: «%s».', v_dir_fuente, v_calle), false, array[v_calle]);
    else
      d := public._conta_dato('calle', r.fst, jsonb_build_object('bitrix', r.bx->>'calle', 'cegid', r.kdir), v_calle, v_dir_fuente,
        case when v_dir_fuente = 'Cegid' and r.bx->>'calle' is not null then 'La de Bitrix24 está incompleta (le falta el número o el código postal): se coge la de Cegid, con la que se ha facturado siempre.'
             when v_dir_fuente = 'Cegid' then 'Bitrix24 no tiene dirección: se coge la de Cegid, con la que se ha facturado siempre.'
             when v_c_completa and r.kcp is distinct from v_cp then format('La de Bitrix24, partida en calle, código postal y ciudad. Cegid tiene otra (%s, %s): manda Bitrix24.', r.kdir, r.kcp)
             else 'La de Bitrix24, partida en calle, código postal y ciudad.' end, true);
    end if;
    v_datos := v_datos || d;
    -- Código postal
    if v_cp ~ '^\d{5}$' and exists (select 1 from public.conta_provincia_cp where prefijo = left(v_cp, 2)) then
      d := public._conta_dato('cp', r.fcp, jsonb_build_object('bitrix', v_bp->>'cp', 'cegid', r.kcp), v_cp, v_dir_fuente,
        case when exists (select 1 from public.conta_cp_municipio where cp = v_cp) then format('El de %s.', v_dir_fuente)
             else format('El de %s. Ojo: el INE no tiene ese código en su callejero.', v_dir_fuente) end,
        exists (select 1 from public.conta_cp_municipio where cp = v_cp));
    elsif r.bcp is not null and v_calle is not null then
      d := public._conta_dato('cp', r.fcp, jsonb_build_object('bitrix', v_bp->>'cp', 'cegid', r.kcp, 'cartociudad', r.bcp), r.bcp, 'CartoCiudad',
        format('Ninguna fuente tiene el código postal. El callejero de CartoCiudad (IGN) dice %s%s para «%s»: confírmalo.', r.bcp, coalesce(' (' || r.bmun || ')', ''), r.bcon), false, array[r.bcp]);
      v_cp := r.bcp;
    else
      d := public._conta_dato('cp', r.fcp, jsonb_build_object('bitrix', v_bp->>'cp', 'cegid', r.kcp), null, null,
        'Ninguna fuente tiene el código postal.' || case when v_calle is not null then ' Pulsa «Buscar los códigos postales» para preguntarlo al callejero de CartoCiudad, o escríbelo.' else '' end, false);
      v_cp := null;
    end if;
    v_datos := v_datos || d;
    if v_conf->>'cp' ~ '^\d{5}$' then v_cp := v_conf->>'cp'; end if;
    -- Ciudad, por el código postal (INE)
    v_cps := case when v_cp is not null then public._conta_cp_municipios(v_cp) else '{}' end;
    if v_cp is null then
      d := public._conta_dato('ciudad', r.fci, jsonb_build_object('bitrix', v_bp->>'ciudad', 'cegid', r.kpob), null, null, 'Sin código postal no se puede saber.', false,
        array(select x from unnest(array[v_ciu]) x where x is not null));
    elsif v_ciu is not null and public._conta_cp_municipio_de(v_ciu, v_cp) is not null then
      d := public._conta_dato('ciudad', r.fci, jsonb_build_object('bitrix', v_bp->>'ciudad', 'cegid', r.kpob), public._conta_cp_municipio_de(v_ciu, v_cp), v_dir_fuente || ' y el INE',
        format('%s dice «%s» y el INE lo confirma para el %s.', v_dir_fuente, v_ciu, v_cp), true);
    elsif cardinality(v_cps) = 1 then
      d := public._conta_dato('ciudad', r.fci, jsonb_build_object('bitrix', v_bp->>'ciudad', 'cegid', r.kpob), v_cps[1], 'El código postal (INE)',
        case when v_ciu is null then format('El código postal %s es de %s (INE).', v_cp, v_cps[1]) else format('%s dice «%s», pero el %s es de %s (INE). Mira cuál vale.', v_dir_fuente, v_ciu, v_cp, v_cps[1]) end,
        v_ciu is null, case when v_ciu is null then '{}' else array[v_cps[1], v_ciu] end);
    elsif cardinality(v_cps) > 1 and (select count(*) from unnest(v_cps) x where position(public._conta_sin_tildes(x) in public._conta_sin_tildes(coalesce(case when v_dir_fuente = 'Cegid' then r.kdir else r.bx->>'calle' end, ''))) > 0) = 1 then
      -- Un código de varios municipios, pero el texto de la dirección nombra uno solo de ellos.
      v_op := array(select x from unnest(v_cps) x where position(public._conta_sin_tildes(x) in public._conta_sin_tildes(coalesce(case when v_dir_fuente = 'Cegid' then r.kdir else r.bx->>'calle' end, ''))) > 0);
      d := public._conta_dato('ciudad', r.fci, jsonb_build_object('bitrix', v_bp->>'ciudad', 'cegid', r.kpob), v_op[1], v_dir_fuente || ' y el INE',
        format('El código postal %s es de %s municipios (INE: %s) y la dirección de %s dice %s.', v_cp, cardinality(v_cps), array_to_string(v_cps, ', '), v_dir_fuente, v_op[1]), true);
    elsif cardinality(v_cps) > 1 then
      d := public._conta_dato('ciudad', r.fci, jsonb_build_object('bitrix', v_bp->>'ciudad', 'cegid', r.kpob), v_cps[1], 'El código postal (INE)',
        format('El código postal %s es de %s municipios (INE): %s. Elige el suyo.', v_cp, cardinality(v_cps), array_to_string(v_cps, ', ')), false, v_cps);
    else
      d := public._conta_dato('ciudad', r.fci, jsonb_build_object('bitrix', v_bp->>'ciudad', 'cegid', r.kpob), v_ciu, v_dir_fuente,
        format('El INE no tiene el código postal %s: no se puede comprobar la ciudad.', v_cp), false, array(select x from unnest(array[v_ciu]) x where x is not null));
    end if;
    v_datos := v_datos || d;
    -- Provincia, por las dos primeras cifras del código postal
    if v_cp is not null then
      d := public._conta_dato('provincia', r.fpr, jsonb_build_object('bitrix', v_bp->>'provincia', 'cegid', r.kpro),
        (select provincia from public.conta_provincia_cp where prefijo = left(v_cp, 2)), 'El código postal',
        format('Las dos primeras cifras del código postal (%s) son de %s.', left(v_cp, 2), (select provincia from public.conta_provincia_cp where prefijo = left(v_cp, 2))),
        (v_datos -> -2 ->> 'estado') <> 'mirar');
    else
      d := public._conta_dato('provincia', r.fpr, jsonb_build_object('bitrix', v_bp->>'provincia', 'cegid', r.kpro), null, null, 'Sin código postal no se puede saber.', false);
    end if;
    v_datos := v_datos || d;

    -- Correo ------------------------------------------------------------------------------------------------------------
    v_bc := (select lower(btrim(x)) from jsonb_array_elements_text(coalesce(r.bx->'correos', '[]'::jsonb)) with ordinality t(x, i) where public._conta_correo_ok(x) order by i limit 1);
    v_cc := case when public._conta_correo_ok(r.kem) and lower(btrim(r.kem)) is distinct from v_correo_propio then lower(btrim(r.kem)) end;
    v_gc := case when public._conta_correo_ok(r.gem) then lower(btrim(r.gem)) end;
    if v_bc is not null then
      d := public._conta_dato('correo', r.fem, jsonb_build_object('bitrix', v_bc, 'cegid', v_cc, 'gocardless', v_gc), v_bc, 'Bitrix24',
        case when coalesce(v_cc, v_bc) = v_bc and coalesce(v_gc, v_bc) = v_bc then 'El mismo correo en todas las fuentes que lo tienen.' else 'No coinciden: manda Bitrix24.' end, true, '{}',
        case when coalesce(v_cc, v_bc) <> v_bc or coalesce(v_gc, v_bc) <> v_bc then concat_ws(' ', case when coalesce(v_cc, v_bc) <> v_bc then format('Cegid tiene «%s».', v_cc) end,
          case when coalesce(v_gc, v_bc) <> v_bc then format('GoCardless tiene «%s».', v_gc) end) end);
    elsif v_cc is not null then
      d := public._conta_dato('correo', r.fem, jsonb_build_object('bitrix', r.bx->'correos'->>0, 'cegid', v_cc, 'gocardless', v_gc), v_cc, 'Cegid', 'Bitrix24 no tiene un correo que valga. Cegid sí.', true, '{}',
        case when v_gc is not null and v_gc <> v_cc then format('GoCardless tiene otro: «%s». Manda Cegid; mira cuál es el bueno.', v_gc) end);
    elsif v_gc is not null then
      d := public._conta_dato('correo', r.fem, jsonb_build_object('bitrix', r.bx->'correos'->>0, 'gocardless', v_gc), v_gc, 'GoCardless', 'Solo lo tiene GoCardless (es el correo de quien paga).', true, '{}',
        'Es el correo del titular de la cuenta: puede no ser el del cliente.');
    else
      d := public._conta_dato('correo', r.fem, jsonb_build_object('bitrix', r.bx->'correos'->>0, 'cegid', r.kem), null, null, 'Ninguna fuente tiene un correo que valga. Escríbelo.', false);
    end if;
    v_datos := v_datos || d;

    -- Teléfono ----------------------------------------------------------------------------------------------------------
    v_bt := (select public._conta_telefono(x) from jsonb_array_elements_text(coalesce(r.bx->'telefonos', '[]'::jsonb)) with ordinality t(x, i) where public._conta_telefono(x) is not null order by i limit 1);
    v_ct := (select public._conta_telefono(x) from regexp_split_to_table(coalesce(r.ktel, ''), '[,;/]|\s{2,}|\s-\s') with ordinality t(x, i) where public._conta_telefono(x) is not null order by i limit 1);
    if v_bt is not null then
      d := public._conta_dato('telefono', r.fph, jsonb_build_object('bitrix', v_bt, 'cegid', v_ct), v_bt, 'Bitrix24', case when coalesce(v_ct, v_bt) = v_bt then 'El de Bitrix24.' else 'No coinciden: manda Bitrix24.' end, true);
    elsif v_ct is not null then
      d := public._conta_dato('telefono', r.fph, jsonb_build_object('bitrix', r.bx->'telefonos'->>0, 'cegid', v_ct), v_ct, 'Cegid', 'Bitrix24 no tiene un teléfono que valga. Cegid sí.', true);
    else
      d := public._conta_dato('telefono', r.fph, jsonb_build_object('bitrix', r.bx->'telefonos'->>0, 'cegid', r.ktel), null, null, 'Ninguna fuente tiene un teléfono que valga. Escríbelo.', false);
    end if;
    v_datos := v_datos || d;

    -- Código de Cegid ---------------------------------------------------------------------------------------------------
    if r.cod is not null and r.kcod is not null and (nc is not distinct from v_nif or v_rel in ('igual', 'contiene_a', 'contiene_b', 'parecido')) then
      d := public._conta_dato('codigo_cegid', r.cod::text, jsonb_build_object('cegid', r.kcod::text), r.cod::text, 'Sumied y Cegid', format('En Cegid el %s es este cliente.', r.cod), true);
    elsif r.cod is not null and r.kcod is null then
      d := public._conta_dato('codigo_cegid', r.cod::text, '{}'::jsonb, null, null, format('La ficha tiene el código %s, pero ese código no está en la lista de clientes de Cegid.', r.cod), false);
    elsif r.cod is not null then
      d := public._conta_dato('codigo_cegid', r.cod::text, jsonb_build_object('cegid', r.kcod::text), null, null,
        format('La ficha está unida al %s de Cegid, que allí es «%s» (%s). ¿Es el mismo cliente?', r.cod, coalesce(cn, '¿?'), coalesce(nc, 'sin NIF')), false, array[r.cod::text]);
    else
      v_cod_nif := null;
      select min(k.codigo) into v_cod_nif from public.conta_cegid_cliente k where k.company_id = p_company and v_nif is not null and public.party_nif(k.nif) = v_nif
        having count(*) = 1;
      if v_cod_nif is not null and not exists (select 1 from public.conta_cobro_cliente o where o.company_id = p_company and o.codigo_cliente = v_cod_nif) then
        d := public._conta_dato('codigo_cegid', null, jsonb_build_object('cegid', v_cod_nif::text), v_cod_nif::text, 'Cegid (mismo NIF)',
          format('La ficha no tiene código. En Cegid el %s tiene el mismo NIF (%s).', v_cod_nif, v_nif), true);
      else
        d := public._conta_dato('codigo_cegid', null, '{}'::jsonb, null, null,
          case when v_cod_nif is not null then format('En Cegid el %s tiene su NIF, pero ese código ya es de otra ficha de Sumied.', v_cod_nif) else 'La ficha no tiene código de Cegid y no se encuentra por su NIF.' end, false,
          array(select x::text from unnest(array[v_cod_nif]) x where x is not null));
      end if;
    end if;
    v_datos := v_datos || d;

    -- Lo que confirmó QBO (una persona) manda: si la ficha ya lo dice, está bien; si no, es lo que se propone.
    for v_q in select distinct on (x.campo) x.campo, x.valor_nuevo, x.hecho_por_nombre, x.hecho_at from public.conta_cliente_dato_cambio x
                where x.party_id = r.pid and x.company_id = p_company and x.como in ('elegido', 'escrito') order by x.campo, x.hecho_at desc loop
      v_datos := (select jsonb_agg(case when e->>'campo' = v_q.campo then
                    e || jsonb_build_object('propuesta', v_q.valor_nuevo, 'fuente', 'QBO',
                      'porque', format('Lo confirmó %s el %s.', v_q.hecho_por_nombre, to_char(v_q.hecho_at at time zone 'Europe/Madrid', 'DD/MM/YYYY')),
                      'estado', case when btrim(coalesce(e->>'ficha', '')) = btrim(coalesce(v_q.valor_nuevo, '')) then 'bien' else 'solo' end,
                      'fuentes', (e->'fuentes') || jsonb_build_object('qbo', v_q.valor_nuevo))
                    else e end order by i) from jsonb_array_elements(v_datos) with ordinality t(e, i));
    end loop;

    v_estados := array(select e->>'estado' from jsonb_array_elements(v_datos) e);
    party_id := r.pid; codigo := r.cod; se_factura := r.factura; datos := v_datos;
    nombre := coalesce((select e->>'propuesta' from jsonb_array_elements(v_datos) e where e->>'campo' = 'nombre'), r.fln, cn, v_nombre_bn, r.pname);
    estado := case when 'mirar' = any(v_estados) then 'mirar' when 'solo' = any(v_estados) then 'solo' else 'bien' end;
    -- Lo de entre paréntesis y «SOLO LABORAL» de Bitrix24, para Observaciones (si aún no está).
    nota_nombre := case when bnota is not null and position(bnota in coalesce(r.fno, '')) = 0 then bnota end;
    return next;
  end loop;
end $f$;
comment on function public._conta_clientes_datos(uuid) is 'R23h · La comparación de las cuatro fuentes por cliente de una empresa (ver conta_clientes_datos). Solo lee.';
revoke all on function public._conta_clientes_datos(uuid) from public, anon, authenticated;
grant execute on function public._conta_clientes_datos(uuid) to service_role;

-- La pantalla: el resumen arriba y cada cliente con sus datos. Solo lee.
create or replace function public.conta_clientes_datos(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare v_cuenta uuid; v jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (auth.uid() is null or public.belongs_to_account(v_cuenta)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  with x as (select * from public._conta_clientes_datos(p_company))
  select jsonb_build_object(
    'resumen', jsonb_build_object('total', count(*), 'bien', count(*) filter (where estado = 'bien'), 'solos', count(*) filter (where estado = 'solo'),
                                  'mirar', count(*) filter (where estado = 'mirar'),
                                  'datosSolos', coalesce(sum((select count(*) from jsonb_array_elements(datos) e where e->>'estado' = 'solo')), 0)
                                                + count(*) filter (where nota_nombre is not null and exists (select 1 from jsonb_array_elements(datos) e where e->>'campo' = 'nombre' and e->>'estado' = 'solo')),
                                  'porCampo', (select coalesce(jsonb_object_agg(campo, n), '{}'::jsonb) from (select e->>'campo' campo, count(*) n from x y, jsonb_array_elements(y.datos) e where e->>'estado' = 'solo' group by 1) z)),
    'clientes', coalesce(jsonb_agg(jsonb_build_object('partyId', party_id, 'codigo', codigo, 'nombre', nombre, 'seFactura', se_factura, 'estado', estado, 'notaNombre', nota_nombre, 'datos', datos)
                           order by case estado when 'mirar' then 0 when 'solo' then 1 else 2 end, se_factura desc, nombre), '[]'::jsonb),
    'bitrix', jsonb_build_object('copiar', false, 'porque', 'Copiar los datos de la ficha a Bitrix24 está apagado: necesita el sí de Julio.'))
  into v from x;
  return v;
end $f$;
comment on function public.conta_clientes_datos(uuid) is 'R23h · «Datos de los clientes»: por cliente de la empresa, cada dato (nombre fiscal, NIF, tipo, calle, código postal, ciudad, provincia, correo, teléfono y código de Cegid) en las cuatro fuentes, si coinciden, la propuesta, de dónde sale y por qué, y si está bien, se arregla solo o hay que mirarlo; arriba, cuántos de cada. Solo lee.';
revoke all on function public.conta_clientes_datos(uuid) from public, anon;
grant execute on function public.conta_clientes_datos(uuid) to authenticated, service_role;

-- 6, 7 · Escribir en la ficha ---------------------------------------------------------------------------------------------
-- Un dato en la ficha, con su apunte. Devuelve el valor de antes (o lanza un error en palabras).
create or replace function public._conta_cliente_dato_escribir(p_company uuid, p_party uuid, p_campo text, p_valor text, p_fuente text, p_porque text, p_como text, p_lote uuid)
returns text language plpgsql security definer set search_path = public as $f$
declare v_cuenta uuid; v_antes text; v_valor text := nullif(btrim(p_valor), ''); v_prov text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if not exists (select 1 from public.conta_cobro_cliente c join public.party p on p.id = c.party_id where c.company_id = p_company and c.party_id = p_party and p.account_id = v_cuenta) then
    raise exception 'Ese cliente no es de esta empresa.' using errcode = 'P0002';
  end if;
  insert into public.customer_fiscal (party_id, account_id) values (p_party, v_cuenta) on conflict (party_id) do nothing;
  case p_campo
    when 'nombre' then
      if v_valor is null then raise exception 'El nombre fiscal no puede quedar vacío.' using errcode = '22023'; end if;
      select legal_name into v_antes from public.customer_fiscal where party_id = p_party;
      update public.customer_fiscal set legal_name = v_valor, updated_at = now() where party_id = p_party;
    when 'notas' then
      select notes into v_antes from public.customer_fiscal where party_id = p_party;
      update public.customer_fiscal set notes = v_valor, updated_at = now() where party_id = p_party;
    when 'nif' then
      v_valor := public.party_nif(v_valor);
      if public._conta_nif_clase(v_valor) = '' then raise exception 'El NIF % no vale: revisa la letra.', coalesce(v_valor, '') using errcode = '22023'; end if;
      if exists (select 1 from public.party o where o.account_id = v_cuenta and o.id <> p_party and o.tax_id = v_valor) then
        raise exception 'El NIF % ya lo tiene otra ficha de Sumied: hay que juntarlas antes.', v_valor using errcode = '23505';
      end if;
      select tax_id into v_antes from public.party where id = p_party;
      update public.party set tax_id = v_valor, updated_at = now() where id = p_party;
      update public.customer_fiscal set tax_id_type = coalesce(tax_id_type, 'nif_es'), updated_at = now() where party_id = p_party;
    when 'tipo' then
      if v_valor not in ('company', 'self_employed', 'person') then raise exception 'El tipo es sociedad, autónomo o particular.' using errcode = '22023'; end if;
      select entity_kind into v_antes from public.customer_fiscal where party_id = p_party;
      update public.customer_fiscal set entity_kind = v_valor, updated_at = now() where party_id = p_party;
    when 'calle' then
      if v_valor is null or length(v_valor) > 200 then raise exception 'Escribe la calle con su número (como mucho 200 letras).' using errcode = '22023'; end if;
      select fiscal_street into v_antes from public.customer_fiscal where party_id = p_party;
      update public.customer_fiscal set fiscal_street = v_valor, updated_at = now() where party_id = p_party;
    when 'cp' then
      if v_valor !~ '^\d{5}$' or not exists (select 1 from public.conta_provincia_cp where prefijo = left(v_valor, 2)) then
        raise exception 'El código postal son cinco cifras de una provincia española.' using errcode = '22023';
      end if;
      select fiscal_postal_code into v_antes from public.customer_fiscal where party_id = p_party;
      update public.customer_fiscal set fiscal_postal_code = v_valor, updated_at = now() where party_id = p_party;
    when 'ciudad' then
      if v_valor is null or length(v_valor) > 80 or v_valor !~ '[[:alpha:]]' then raise exception 'Escribe solo el nombre de la ciudad.' using errcode = '22023'; end if;
      select fiscal_city into v_antes from public.customer_fiscal where party_id = p_party;
      update public.customer_fiscal set fiscal_city = v_valor, ciudad_confirmada_at = case when p_como <> 'solo' then now() else ciudad_confirmada_at end,
             ciudad_confirmada_por = case when p_como <> 'solo' then public.conta_nombre_actor() else ciudad_confirmada_por end, updated_at = now() where party_id = p_party;
    when 'provincia' then
      if v_valor is null or length(v_valor) > 60 then raise exception 'Escribe solo el nombre de la provincia.' using errcode = '22023'; end if;
      select fiscal_province into v_antes from public.customer_fiscal where party_id = p_party;
      update public.customer_fiscal set fiscal_province = v_valor, updated_at = now() where party_id = p_party;
    when 'correo' then
      if not public._conta_correo_ok(v_valor) then raise exception 'Ese correo no tiene forma de correo.' using errcode = '22023'; end if;
      v_valor := lower(v_valor);
      select email into v_antes from public.customer_fiscal where party_id = p_party;
      update public.customer_fiscal set email = v_valor, updated_at = now() where party_id = p_party;
    when 'telefono' then
      v_valor := public._conta_telefono(v_valor);
      if v_valor is null then raise exception 'Ese teléfono no vale: nueve cifras, o con el prefijo del país.' using errcode = '22023'; end if;
      select phone into v_antes from public.customer_fiscal where party_id = p_party;
      update public.customer_fiscal set phone = v_valor, updated_at = now() where party_id = p_party;
    when 'codigo_cegid' then
      if v_valor !~ '^\d{1,9}$' then raise exception 'El código de Cegid es un número.' using errcode = '22023'; end if;
      if exists (select 1 from public.conta_cobro_cliente o where o.company_id = p_company and o.codigo_cliente = v_valor::int and o.party_id <> p_party) then
        raise exception 'El código % de Cegid ya es de otra ficha de Sumied.', v_valor using errcode = '23505';
      end if;
      select codigo_cliente::text into v_antes from public.conta_cobro_cliente where company_id = p_company and party_id = p_party;
      update public.conta_cobro_cliente set codigo_cliente = v_valor::int, updated_at = now(), updated_by_name = public.conta_nombre_actor() where company_id = p_company and party_id = p_party;
    else raise exception 'Ese dato no se cambia desde aquí.' using errcode = '22023';
  end case;
  insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
  values (v_cuenta, p_company, p_party, p_campo, v_antes, v_valor, coalesce(nullif(btrim(p_fuente), ''), 'QBO'), p_porque, p_como, p_lote, auth.uid(), public.conta_nombre_actor());
  perform public._conta_crm_choques_cerrar(p_party);
  return v_antes;
end $f$;
comment on function public._conta_cliente_dato_escribir(uuid, uuid, text, text, text, text, text, uuid) is 'R23h · Escribe un dato en la ficha del cliente y lo apunta en conta_cliente_dato_cambio (y cierra el aviso de choque con Bitrix24 si ya coincide). Solo desde las funciones de «Datos de los clientes».';
revoke all on function public._conta_cliente_dato_escribir(uuid, uuid, text, text, text, text, text, uuid) from public, anon, authenticated;

-- «Aplicar los que se arreglan solos». p_esperados es cuántos datos vio la persona en la confirmación: si ya no son esos,
-- no se aplica nada y se dice (alguien ha cambiado algo mientras tanto).
create or replace function public.conta_clientes_datos_aplicar(p_company uuid, p_esperados int)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare v_cuenta uuid; v_lote uuid := gen_random_uuid(); x record; e jsonb; v_n int := 0; v_clientes int := 0; v_fallos jsonb := '[]'::jsonb; v_total int; v_ok boolean; v_por jsonb := '{}'::jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia los datos de los clientes.' using errcode = '42501';
  end if;
  select (conta_clientes_datos(p_company)->'resumen'->>'datosSolos')::int into v_total;
  if v_total is distinct from p_esperados then
    raise exception 'Mientras mirabas han cambiado los datos: ahora se arreglan solos %, no %. Vuelve a abrir la confirmación.', v_total, p_esperados using errcode = '40001';
  end if;
  for x in select * from public._conta_clientes_datos(p_company) where estado in ('solo', 'mirar') loop
    v_ok := false;
    for e in select * from jsonb_array_elements(x.datos) loop
      continue when e->>'estado' <> 'solo';
      begin
        perform public._conta_cliente_dato_escribir(p_company, x.party_id, e->>'campo', e->>'propuesta', e->>'fuente', e->>'porque', 'solo', v_lote);
        v_n := v_n + 1; v_ok := true; v_por := v_por || jsonb_build_object(e->>'campo', coalesce((v_por->>(e->>'campo'))::int, 0) + 1);
        if e->>'campo' = 'nombre' and x.nota_nombre is not null then
          perform public._conta_cliente_dato_escribir(p_company, x.party_id, 'notas',
            concat_ws(' · ', nullif(btrim((select notes from public.customer_fiscal where party_id = x.party_id)), ''), x.nota_nombre), 'Bitrix24', 'Lo de entre paréntesis o «SOLO LABORAL» del nombre de Bitrix24.', 'solo', v_lote);
          v_n := v_n + 1; v_por := v_por || jsonb_build_object('notas', coalesce((v_por->>'notas')::int, 0) + 1);
        end if;
      exception when others then
        v_fallos := v_fallos || jsonb_build_object('partyId', x.party_id, 'nombre', x.nombre, 'campo', e->>'campo', 'porque', sqlerrm);
      end;
    end loop;
    if v_ok then v_clientes := v_clientes + 1; end if;
  end loop;
  return jsonb_build_object('lote', v_lote, 'datos', v_n, 'clientes', v_clientes, 'porCampo', v_por, 'fallos', v_fallos,
    'frase', format('Aplicados %s %s en %s %s.', v_n, case when v_n = 1 then 'dato' else 'datos' end, v_clientes, case when v_clientes = 1 then 'cliente' else 'clientes' end)
             || case when jsonb_array_length(v_fallos) > 0 then format(' %s no se han podido escribir (salen abajo, con el porqué).', jsonb_array_length(v_fallos)) else '' end);
end $f$;
comment on function public.conta_clientes_datos_aplicar(uuid, int) is 'R23h · «Aplicar los que se arreglan solos»: escribe en las fichas los datos con estado «solo» (y lo de entre paréntesis del nombre en Observaciones), si siguen siendo los que vio la persona, y apunta cada uno (quién, cuándo, de qué fuente, el valor de antes). Administrador o encargado.';
revoke all on function public.conta_clientes_datos_aplicar(uuid, int) from public, anon;
grant execute on function public.conta_clientes_datos_aplicar(uuid, int) to authenticated;

-- Un dato elegido o escrito por QBO: manda sobre las fuentes desde ese momento.
create or replace function public.conta_cliente_dato_guardar(p_company uuid, p_party uuid, p_campo text, p_valor text, p_fuente text default null)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare v_cuenta uuid; v_antes text; v_como text := case when nullif(btrim(p_fuente), '') is null then 'escrito' else 'elegido' end;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia los datos de los clientes.' using errcode = '42501';
  end if;
  if p_campo = 'notas' then raise exception 'Observaciones se cambia en la ficha del cliente.' using errcode = '22023'; end if;
  v_antes := public._conta_cliente_dato_escribir(p_company, p_party, p_campo, p_valor, coalesce(nullif(btrim(p_fuente), ''), 'QBO (escrito)'),
    case when v_como = 'escrito' then 'Lo escribió QBO.' else 'Lo eligió QBO.' end, v_como, null);
  return jsonb_build_object('antes', v_antes, 'frase', format('Guardado en la ficha%s.', case when v_antes is not null and v_antes <> btrim(p_valor) then format(' (antes decía «%s»)', v_antes) else '' end));
end $f$;
comment on function public.conta_cliente_dato_guardar(uuid, uuid, text, text, text) is 'R23h · Un dato de un cliente elegido entre las fuentes (p_fuente) o escrito (sin p_fuente) por QBO: se guarda en la ficha, se apunta, y manda sobre las fuentes desde entonces. Administrador o encargado.';
revoke all on function public.conta_cliente_dato_guardar(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.conta_cliente_dato_guardar(uuid, uuid, text, text, text) to authenticated;

-- 3 · Lo que contestó CartoCiudad, desde conta-cp-buscar (solo el servidor).
create or replace function public.conta_cliente_cp_buscado_guardar(p_account uuid, p_party uuid, p_consulta text, p_cp text, p_municipio text, p_provincia text, p_tipo text, p_respuesta jsonb)
returns void language sql security definer set search_path = public as $f$
  insert into public.conta_cliente_cp_buscado (party_id, account_id, consulta, cp, municipio, provincia, tipo, respuesta, buscado_at)
  select p.id, p.account_id, left(p_consulta, 300), case when p_cp ~ '^\d{5}$' then p_cp end, left(p_municipio, 120), left(p_provincia, 120), left(p_tipo, 40), coalesce(p_respuesta, '{}'::jsonb), now()
    from public.party p where p.id = p_party and p.account_id = p_account
  on conflict (party_id) do update set consulta = excluded.consulta, cp = excluded.cp, municipio = excluded.municipio, provincia = excluded.provincia,
    tipo = excluded.tipo, respuesta = excluded.respuesta, buscado_at = now()
$f$;
comment on function public.conta_cliente_cp_buscado_guardar(uuid, uuid, text, text, text, text, text, jsonb) is 'R23h · Guarda lo que contestó CartoCiudad a la calle de un cliente. Solo el servidor (conta-cp-buscar).';
revoke all on function public.conta_cliente_cp_buscado_guardar(uuid, uuid, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.conta_cliente_cp_buscado_guardar(uuid, uuid, text, text, text, text, text, jsonb) to service_role;

-- 8 · El aviso de choque con Bitrix24 se cierra solo cuando la ficha ya dice lo mismo -----------------------------------------
create or replace function public._conta_crm_choques_cerrar(p_party uuid) returns int
language plpgsql security definer set search_path = public as $f$
declare v_n int;
begin
  update public.conta_gestoria_diferencia d set vigente = false
    from public.party p left join public.customer_fiscal f on f.party_id = p.id
   where p.id = p_party and d.party_id = p_party and d.tipo = 'bitrix_cambiado' and d.vigente and d.datos->>'origen' = 'lectura'
     and case d.datos->>'campo'
           when 'NIF' then public.party_nif(p.tax_id) is not distinct from public.party_nif(d.datos->>'en_bitrix')
           when 'Nombre fiscal' then public._conta_nombre_palabras(coalesce(f.legal_name, p.name)) = public._conta_nombre_palabras(d.datos->>'en_bitrix')
           else false end;
  get diagnostics v_n = row_count;
  return v_n;
end $f$;
comment on function public._conta_crm_choques_cerrar(uuid) is 'R23h · Cierra los avisos de choque con Bitrix24 de la lectura (bitrix_cambiado, origen lectura) de un cliente cuya ficha ya dice lo mismo que Bitrix24.';
revoke all on function public._conta_crm_choques_cerrar(uuid) from public, anon, authenticated;

-- Y se apunta en la lectura de cada noche (la 0702): si Bitrix24 cambia el nombre fiscal o el NIF de una ficha que ya
-- existe y la ficha de Sumied dice otra cosa, no se pisa: sale un aviso de choque (bitrix_cambiado, como los de la
-- pestaña, con origen «lectura» y sin empresa, para que la lectura de GoCardless no lo quite). Uno por campo.
create or replace function public._conta_crm_choques_apuntar(p_account uuid, p_party uuid, p_crm text, p_tipo_ficha text, p_id_externo text, p_antes jsonb, p_nuevo jsonb)
returns int language plpgsql security definer set search_path = public as $f$
declare v_lectura uuid; v_n int := 0; x record; v_id uuid; v_porque text;
begin
  select l.id into v_lectura from public.conta_gestoria_lectura l where l.account_id = p_account and l.origen = 'crm' order by l.empezada_at desc limit 1;
  if v_lectura is null then return 0; end if;
  for x in
    select 'Nombre fiscal' campo, public.conta_nombre_fiscal_partir(p_nuevo->>'nombre')->>'nombre' nuevo, public.conta_nombre_fiscal_partir(p_antes->>'nombre')->>'nombre' antes,
           coalesce(f.legal_name, p.name) sumied
      from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = p_party
    union all
    select 'NIF', public.party_nif(p_nuevo->>'nif'), public.party_nif(p_antes->>'nif'), p.tax_id from public.party p where p.id = p_party
  loop
    continue when x.nuevo is null or x.sumied is null;
    continue when case when x.campo = 'NIF' then x.nuevo is not distinct from x.antes or x.nuevo = public.party_nif(x.sumied)
                       else public._conta_nombre_palabras(x.nuevo) = public._conta_nombre_palabras(x.antes) or public._conta_nombre_palabras(x.nuevo) = public._conta_nombre_palabras(x.sumied) end;
    v_porque := format('En Bitrix24 alguien ha cambiado «%s» a «%s»; Sumied dice «%s». No se ha pisado: mira cuál vale y corrígelo en la ficha si hace falta.', x.campo, x.nuevo, x.sumied);
    select id into v_id from public.conta_gestoria_diferencia
     where account_id = p_account and party_id = p_party and tipo = 'bitrix_cambiado' and vigente and datos->>'campo' = x.campo and datos->>'origen' = 'lectura' order by created_at desc limit 1;
    if v_id is null then
      insert into public.conta_gestoria_diferencia (account_id, lectura_id, company_id, party_id, bitrix_id, crm, tipo_ficha, id_externo, tipo, porque_codigo, porque, datos)
      values (p_account, v_lectura, null, p_party, case when p_crm = 'bitrix24' and p_tipo_ficha = 'empresa' then p_id_externo end, p_crm, p_tipo_ficha, p_id_externo,
              'bitrix_cambiado', 'bitrix_cambiado', v_porque, jsonb_build_object('campo', x.campo, 'en_bitrix', x.nuevo, 'sumied', x.sumied, 'origen', 'lectura'));
    else
      update public.conta_gestoria_diferencia set porque = v_porque, lectura_id = v_lectura,
             datos = jsonb_build_object('campo', x.campo, 'en_bitrix', x.nuevo, 'sumied', x.sumied, 'origen', 'lectura') where id = v_id;
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $f$;
comment on function public._conta_crm_choques_apuntar(uuid, uuid, text, text, text, jsonb, jsonb) is 'R23h · Si la lectura del CRM trae un nombre fiscal o un NIF cambiado y la ficha de Sumied dice otra cosa, apunta el aviso de choque (bitrix_cambiado, origen lectura), uno por campo. No pisa la ficha.';
revoke all on function public._conta_crm_choques_apuntar(uuid, uuid, text, text, text, jsonb, jsonb) from public, anon, authenticated;

-- 9 · Lo que habría que copiar a Bitrix24 (APAGADO: solo lee; nada escribe en Bitrix24) ----------------------------------------
create or replace function public.conta_clientes_datos_para_bitrix(p_company uuid)
returns table (party_id uuid, codigo int, id_externo text, campo text, en_bitrix text, en_la_ficha text)
language sql stable security definer set search_path = public as $f$
  select x.party_id, x.codigo, g.id_externo, e->>'campo', e->'fuentes'->>'bitrix', e->>'ficha'
    from public._conta_clientes_datos(p_company) x
    join public.conta_gestoria_cliente g on g.party_id = x.party_id
    cross join lateral jsonb_array_elements(x.datos) e
   where e->>'campo' in ('nombre', 'nif', 'calle', 'cp', 'ciudad', 'provincia', 'correo', 'telefono') and e->>'estado' = 'bien'
     and nullif(e->>'ficha', '') is not null and e->'fuentes'->>'bitrix' is distinct from e->>'ficha'
     and public.belongs_to_account((select account_id from public.company where id = p_company))
$f$;
comment on function public.conta_clientes_datos_para_bitrix(uuid) is 'R23h · Lo que la ficha de Sumied dice distinto de Bitrix24, para copiarlo allí cuando Julio lo encienda. APAGADO: solo lee; no hay ninguna función que escriba en Bitrix24.';
revoke all on function public.conta_clientes_datos_para_bitrix(uuid) from public, anon;
grant execute on function public.conta_clientes_datos_para_bitrix(uuid) to authenticated;
