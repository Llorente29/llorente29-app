-- supabase/migrations/20261130T0550_r23f_direccion_por_partes.sql
--
-- R23f · La dirección completa de cada cliente, cada parte en su sitio (respuesta 5 al R23, Julio 29/11; con el cambio
-- de Julio del 30/11: la ficha del cliente en Sumied es la única dueña de sus datos fiscales, y la primera vez se
-- rellena comparando QBO, Bitrix24, Cegid y GoCardless, fuera de esta tanda). Esta migración SOLO AÑADE y NO TOCA
-- NINGUNA FICHA:
--   1. customer_fiscal: dos columnas que admiten nulos: quién confirmó la ciudad y cuándo.
--   2. conta_provincia_cp (NUEVA, catálogo público): la provincia por las dos primeras cifras del código postal, que
--      son el código de provincia del INE (01 a 52), con los otros nombres con que se escribe. Sin un dato de nadie.
--   3. conta_direccion_partir (NUEVA, pura): parte el texto de una dirección de Bitrix24 en calle, código postal y
--      ciudad SOLO cuando el texto la dice claramente detrás del código postal («… 28051 MADRID», «… 39002 SANTANDER
--      (CANTABRIA)»). Si la ciudad va delante o con dudas («…, MADRID 28031», «… 28300 ARANJUEZ MADRID»), no la pone:
--      la devuelve como «ciudad_dudosa», para proponerla.
--   4. _conta_ciudad_proponer (NUEVA): la ciudad que se PROPONE cuando falta, por este orden: otra dirección de la misma
--      ficha de Bitrix24 con el mismo código postal; lo que dice el texto con dudas («…, GETAFE. CP 28904»); otros
--      clientes de la misma cuenta con ese código postal y una sola ciudad. Sin código postal, ninguna: no se inventa.
--      Se calcula al leer: no se guarda. La ciudad por el código postal con la tabla oficial (INE o Correos) y el código
--      postal que falta con el callejero de CartoCiudad (Julio, 30/11) llegan en el PR siguiente.
--   5. _conta_cliente_direccion (NUEVA): la dirección de un cliente NUEVO que llega del CRM, cada parte en su campo
--      (la usa conta_crm_guardar_clientes, la 0551, solo al crear la ficha; a una ficha que ya existe no la toca).
--   6. conta_cliente_direccion y conta_cliente_ciudad_confirmar (NUEVAS): lo que ve y confirma una persona en la ficha
--      del cliente («Contacto»): «Sí, es Madrid» o la ciudad que escriba. La propuesta no vale para facturar.
--   7. conta_nombre_fiscal_partir (NUEVA, pura): el nombre del CRM sin lo de entre paréntesis (el administrador) ni
--      «SOLO LABORAL», que no van en el nombre fiscal; eso va a la nota interna de la ficha (customer_fiscal.notes,
--      «Observaciones»: la ve QBO, no sale en la factura). Julio, 30/11.
--   8. conta_direccion_en_bitrix (NUEVA, solo lectura): por cliente de una empresa (su código de cliente), la dirección
--      que trae Bitrix24 campo a campo y su nombre fiscal con su nota, para la comparación de las cuatro fuentes y para
--      la pantalla.
-- No cambia ninguna fila al aplicarse. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261130T0550_r23f_direccion_por_partes.down.sql

-- 1 · Quién confirmó la ciudad --------------------------------------------------------------------------------------------------
alter table public.customer_fiscal add column if not exists ciudad_confirmada_at timestamptz;
alter table public.customer_fiscal add column if not exists ciudad_confirmada_por text;
comment on column public.customer_fiscal.ciudad_confirmada_at is 'R23f · Cuándo puso una persona la ciudad desde la ficha (la propuesta de Sumied o la que escribió).';
comment on column public.customer_fiscal.ciudad_confirmada_por is 'R23f · Quién puso la ciudad desde la ficha.';

-- 2 · La provincia y su capital por el código postal (catálogo público) -------------------------------------------------------
create table if not exists public.conta_provincia_cp (
  prefijo text primary key check (prefijo ~ '^\d{2}$'),
  provincia text not null,
  otros_nombres text[] not null default '{}'
);
comment on table public.conta_provincia_cp is 'R23f · Las dos primeras cifras del código postal (el código de provincia del INE) → la provincia y otros nombres con que se escribe. Catálogo público.';
alter table public.conta_provincia_cp enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_provincia_cp' and policyname = 'conta_provincia_cp_leer') then
    create policy conta_provincia_cp_leer on public.conta_provincia_cp for select to authenticated using (true);
  end if;
end $$;
grant select on public.conta_provincia_cp to authenticated;
insert into public.conta_provincia_cp (prefijo, provincia, otros_nombres) values
 ('01','Araba/Álava','{Álava,Araba,Alava}'),('02','Albacete','{}'),('03','Alicante/Alacant','{Alicante,Alacant}'),
 ('04','Almería','{}'),('05','Ávila','{}'),('06','Badajoz','{}'),('07','Illes Balears','{Baleares,Balears,Islas Baleares}'),
 ('08','Barcelona','{}'),('09','Burgos','{}'),('10','Cáceres','{}'),('11','Cádiz','{}'),
 ('12','Castellón/Castelló','{Castellón,Castelló,Castellon}'),('13','Ciudad Real','{}'),('14','Córdoba','{}'),
 ('15','A Coruña','{La Coruña,Coruña}'),('16','Cuenca','{}'),('17','Girona','{Gerona}'),('18','Granada','{}'),
 ('19','Guadalajara','{}'),('20','Gipuzkoa','{Guipúzcoa,Guipuzcoa}'),('21','Huelva','{}'),
 ('22','Huesca','{}'),('23','Jaén','{}'),('24','León','{}'),('25','Lleida','{Lérida}'),('26','La Rioja','{Rioja}'),
 ('27','Lugo','{}'),('28','Madrid','{Comunidad de Madrid}'),('29','Málaga','{}'),('30','Murcia','{Región de Murcia}'),
 ('31','Navarra','{Nafarroa}'),('32','Ourense','{Orense}'),('33','Asturias','{}'),('34','Palencia','{}'),
 ('35','Las Palmas','{Palmas (Las)}'),('36','Pontevedra','{}'),('37','Salamanca','{}'),
 ('38','Santa Cruz de Tenerife','{Tenerife}'),('39','Cantabria','{}'),('40','Segovia','{}'),
 ('41','Sevilla','{}'),('42','Soria','{}'),('43','Tarragona','{}'),('44','Teruel','{}'),('45','Toledo','{}'),
 ('46','Valencia/València','{Valencia,València}'),('47','Valladolid','{}'),('48','Bizkaia','{Vizcaya}'),
 ('49','Zamora','{}'),('50','Zaragoza','{}'),('51','Ceuta','{}'),('52','Melilla','{}')
on conflict (prefijo) do nothing;

-- 3 · Partir el texto de una dirección -------------------------------------------------------------------------------------
create or replace function public._conta_sin_tildes(p text) returns text language sql immutable parallel safe as $f$
  select upper(btrim(regexp_replace(translate(coalesce(p, ''), 'ÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛÑÇáàäâéèëêíìïîóòöôúùüûñç·', 'AAAAEEEEIIIIOOOOUUUUNCAAAAEEEEIIIIOOOOUUUUNC.'), '\s+', ' ', 'g')))
$f$;
comment on function public._conta_sin_tildes(text) is 'R23f · Un texto en mayúsculas y sin tildes, para comparar nombres de ciudades y provincias.';

-- ¿Es «p» el nombre de la provincia de ese código postal? (Madrid, «Comunidad de Madrid», Alacant…)
create or replace function public._conta_es_provincia(p text, p_cp text) returns boolean language sql stable parallel safe set search_path = public as $f$
  select exists (select 1 from public.conta_provincia_cp v, unnest(array[v.provincia] || v.otros_nombres || string_to_array(v.provincia, '/')) n
                  where v.prefijo = left(p_cp, 2) and public._conta_sin_tildes(n) = public._conta_sin_tildes(btrim(p, ' .,-/')))
$f$;
comment on function public._conta_es_provincia(text, text) is 'R23f · Si un texto es el nombre de la provincia de un código postal.';
create or replace function public.conta_direccion_partir(p_texto text, p_cp text default null)
returns jsonb language plpgsql stable parallel safe set search_path = public as $f$
declare
  t text := btrim(regexp_replace(coalesce(p_texto, ''), '\s+', ' ', 'g'));
  v_cp text; m text[]; v_pre text; v_cola text; v_ciudad text; v_prov text; v_duda text; v_seg text;
  -- Lo que nunca es una ciudad: piso, puerta, portal…
  v_no constant text := '\m(PISO|PLANTA|PTA|PUERTA|NUM|NUMERO|N|NO|ESC|ESCALERA|PORTAL|BLOQUE|BAJO|BJ|LOCAL|OFICINA|CALLE|CL|AVDA|AVENIDA|AV|PLAZA|CTRA|URB|IZQ|DCHA|DR|COMPLEM|APTO|CHALET|SALA|S/N)\M';
  v_letras constant text := '^[[:alpha:]][[:alpha:] ''.·-]*$';
begin
  if t = '' then return jsonb_build_object('calle', null, 'cp', nullif(btrim(coalesce(p_cp, '')), ''), 'ciudad', null, 'provincia', null, 'ciudad_dudosa', null); end if;
  v_cp := case when p_cp ~ '^\d{5}$' then p_cp else (regexp_match(t, '(?:^|\D)(\d{5})(?:\D|$)'))[1] end;
  v_pre := t; v_cola := '';
  if v_cp is not null then
    -- La última vez que sale ese código postal, suelto (sin cifras pegadas).
    m := regexp_match(t, '^(.*\D|)' || v_cp || '(\D.*|)$');
    if m is not null then
      v_pre := regexp_replace(m[1], '[\s,.;:/-]*(\m(C\.?\s?P\.?|C[OÓ]D(IGO|\.)?\s+POSTAL)(\s+L)?\s*[:.]?)?[\s,.;:/-]*$', '', 'i');
      v_cola := btrim(m[2], ' ,.;:-/');
    end if;
  end if;
  -- Lo de después del código postal: la ciudad, y la provincia entre paréntesis o tras una coma.
  v_cola := btrim(regexp_replace(v_cola, '[\s,]*\m(ESPA[NÑ]A|SPAIN)\M[\s.]*$', '', 'i'), ' ,.;:-/');
  v_cola := regexp_replace(v_cola, ',\s*\(', ' (', 'g');
  if v_cola <> '' and v_cola ~ '^[[:alpha:]][[:alpha:] ''.·-]*(\([[:alpha:] ''.-]+\))?(\s*,\s*[[:alpha:]][[:alpha:] ''.-]*)?$'
     and public._conta_sin_tildes(v_cola) !~ v_no and length(v_cola) <= 60 then
    v_ciudad := btrim(regexp_replace(v_cola, '\s*[(,].*$', ''), ' .-');
    v_prov := btrim(coalesce((regexp_match(v_cola, '\(([^)]+)\)'))[1], (regexp_match(v_cola, ',\s*(.+)$'))[1], ''), ' .-');
    if v_prov <> '' and not public._conta_es_provincia(v_prov, v_cp) then
      if v_cola ~ '\(\s*(LA|LAS|EL|LOS|L''|ELS|ES|SA|O|A|OS|AS)\s*\)' and v_cola !~ ',' then
        v_ciudad := btrim(v_cola, ' .-'); v_prov := '';            -- «ROZAS DE MADRID (LAS)»: así se escribe el municipio
      else
        v_duda := v_ciudad; v_ciudad := null;                        -- lo de después no es la provincia: se pregunta
      end if;
    end if;
    if v_ciudad is not null and v_prov = '' and v_ciudad ~ ' ' then
      -- «MADRID MADRID»: la ciudad y la provincia sin separar.
      m := regexp_match(v_ciudad, '^(.+) (\S+)$');
      if public._conta_sin_tildes(m[1]) = public._conta_sin_tildes(m[2]) then v_ciudad := m[1]; v_prov := m[2];
      elsif public._conta_es_provincia(m[2], v_cp) then v_duda := m[1]; v_ciudad := null;   -- «ARANJUEZ MADRID»: casi seguro, pero se pregunta
      end if;
    end if;
    if v_ciudad is not null then
      -- La calle, sin el «Localidad/Población …» que va delante del código postal.
      v_pre := regexp_replace(v_pre, '[\s,.;-]*\mLOCALIDAD(\s*/\s*POBLACI[OÓ]N)?\M.*$', '', 'i');
    end if;
  elsif v_cola = '' then
    -- Sin nada detrás: la ciudad puede ir delante del código postal («…, MADRID 28031», «Localidad/Población MURCIA 30820»). Se pregunta.
    m := regexp_match(v_pre, '\mLOCALIDAD(?:\s*/\s*POBLACI[OÓ]N)?\s+([[:alpha:]][[:alpha:] ''.-]*?)\s*$', 'i');
    v_seg := coalesce(m[1], btrim((regexp_match(v_pre, '[,.]\s*([^,.]+)$'))[1]), '');
    if v_seg ~ v_letras and public._conta_sin_tildes(v_seg) !~ v_no and length(btrim(v_seg, ' .-')) between 3 and 40
       and public._conta_sin_tildes(v_seg) not in ('ESPANA', 'SPAIN') and array_length(string_to_array(v_seg, ' '), 1) <= 4 then
      v_duda := btrim(v_seg, ' .-');
      if public._conta_es_provincia(split_part(v_duda, ' ', array_length(string_to_array(v_duda, ' '), 1)), v_cp) and v_duda ~ ' '
         and not public._conta_es_provincia(v_duda, v_cp) then
        v_duda := regexp_replace(v_duda, ' \S+$', '');               -- «DOS HERMANAS SEVILLA» → «DOS HERMANAS»
      end if;
    end if;
  else
    v_pre := t;   -- lo de detrás del código postal no es una ciudad: la calle se queda entera, como la escribieron
  end if;
  return jsonb_build_object('calle', nullif(btrim(v_pre, ' ,.;:-'), ''), 'cp', v_cp, 'ciudad', nullif(v_ciudad, ''), 'provincia', nullif(v_prov, ''),
                            'ciudad_dudosa', nullif(v_duda, ''));
end $f$;
comment on function public.conta_direccion_partir(text, text) is
  'R23f · Parte el texto de una dirección del CRM en calle, código postal, ciudad y provincia, solo cuando la ciudad va claramente detrás del código postal. Si hay dudas, «ciudad_dudosa» (se propone, no se pone). Pura.';
grant execute on function public.conta_direccion_partir(text, text) to authenticated, service_role;

-- 4 · La ciudad que se propone -----------------------------------------------------------------------------------------------
create or replace function public._conta_ciudad_proponer(p_account uuid, p_party uuid, p_cp text, p_otra jsonb, p_duda text)
returns jsonb language plpgsql stable set search_path = public as $f$
declare v public.conta_provincia_cp; v_c text; v_n int; v_grupos int;
begin
  if coalesce(p_cp, '') !~ '^\d{5}$' then return null; end if;   -- sin código postal no se propone nada: no se inventa
  select * into v from public.conta_provincia_cp where prefijo = left(p_cp, 2);
  -- 1. Otra dirección de la misma ficha del CRM, con el mismo código postal, que sí trae la ciudad.
  if nullif(btrim(p_otra->>'ciudad'), '') is not null then
    return jsonb_build_object('ciudad', btrim(p_otra->>'ciudad'), 'provincia', coalesce(nullif(btrim(p_otra->>'provincia'), ''), v.provincia),
      'porque', format('En «%s» de tu CRM, con el mismo código postal, pone %s', coalesce(nullif(p_otra->>'de', ''), 'otra dirección'), btrim(p_otra->>'ciudad')));
  end if;
  -- (Julio, 30/11: la ciudad por el código postal, de una tabla oficial —INE o Correos— y no de una regla escrita a
  -- mano; llega en el PR siguiente. Hasta entonces, solo lo que dice el propio CRM y los otros clientes.)
  -- 2. Lo que dice la dirección del CRM, aunque no esté en su sitio («…, GETAFE. CP 28904»).
  if nullif(btrim(p_duda), '') is not null then
    return jsonb_build_object('ciudad', btrim(p_duda), 'provincia', v.provincia, 'porque', format('En la dirección de tu CRM pone «%s»', btrim(p_duda)));
  end if;
  -- 3. Otros clientes de la cuenta con ese código postal, si todos dicen la misma ciudad.
  select count(distinct public._conta_sin_tildes(f.fiscal_city)) into v_grupos from public.customer_fiscal f
   where f.account_id = p_account and f.party_id <> p_party and f.fiscal_postal_code = p_cp and nullif(btrim(f.fiscal_city), '') is not null;
  if v_grupos = 1 then
    select f.fiscal_city into v_c from public.customer_fiscal f
     where f.account_id = p_account and f.party_id <> p_party and f.fiscal_postal_code = p_cp and nullif(btrim(f.fiscal_city), '') is not null
     group by f.fiscal_city order by count(*) desc, f.fiscal_city limit 1;
    select count(*) into v_n from public.customer_fiscal f
     where f.account_id = p_account and f.party_id <> p_party and f.fiscal_postal_code = p_cp and nullif(btrim(f.fiscal_city), '') is not null;
    return jsonb_build_object('ciudad', v_c, 'provincia', v.provincia,
      'porque', format('%s con el código postal %s %s de %s', case when v_n = 1 then 'Otro cliente' else format('Otros %s clientes', v_n) end, p_cp,
                       case when v_n = 1 then 'es' else 'son' end, v_c));
  end if;
  return null;
end $f$;
comment on function public._conta_ciudad_proponer(uuid, uuid, text, jsonb, text) is
  'R23f · La ciudad que se propone (no se factura con ella) cuando el CRM no la trae: otra dirección del CRM con el mismo código postal, la capital, el texto con dudas u otros clientes con ese código postal. Sin código postal, ninguna.';
revoke all on function public._conta_ciudad_proponer(uuid, uuid, text, jsonb, text) from public, anon, authenticated;

-- 5 · La dirección de un cliente nuevo del CRM, cada parte en su campo -------------------------------------------------------
-- p_ficha: la ficha principal leída del CRM ({ calle, cp, poblacion, provincia, pais }). Solo la usa la creación de la
-- ficha (conta_crm_guardar_clientes): la ficha de Sumied es la dueña de sus datos y la lectura de cada noche no la pisa.
create or replace function public._conta_direccion_de_ficha(p_ficha jsonb)
returns jsonb language plpgsql stable set search_path = public as $f$
declare v_calle text := nullif(btrim(p_ficha->>'calle'), ''); v_cp text := nullif(btrim(p_ficha->>'cp'), '');
        v_ciudad text := nullif(btrim(p_ficha->>'poblacion'), ''); v_prov text := nullif(btrim(p_ficha->>'provincia'), ''); v_p jsonb;
begin
  if v_ciudad is null and v_calle is not null then
    -- Un campo de dirección de texto (la «Dirección Fiscal» de QBO): se parte cuando el texto lo dice claro.
    v_p := public.conta_direccion_partir(v_calle, v_cp);
    v_cp := coalesce(v_cp, v_p->>'cp');
    v_calle := coalesce(v_p->>'calle', v_calle);
    v_ciudad := v_p->>'ciudad';
    v_prov := coalesce(v_prov, v_p->>'provincia');
  end if;
  return jsonb_build_object('calle', v_calle, 'cp', v_cp, 'ciudad', v_ciudad, 'provincia', v_prov, 'pais', nullif(btrim(p_ficha->>'pais'), ''),
                            'ciudad_dudosa', v_p->>'ciudad_dudosa', 'partida_del_texto', v_p is not null);
end $f$;
comment on function public._conta_direccion_de_ficha(jsonb) is 'R23f · La dirección de una ficha leída del CRM, cada parte en su campo (partiendo el texto solo si la ciudad va clara). No escribe.';
grant execute on function public._conta_direccion_de_ficha(jsonb) to service_role;

create or replace function public._conta_cliente_direccion(p_party uuid, p_ficha jsonb)
returns void language plpgsql security definer set search_path = public as $f$
declare d jsonb := public._conta_direccion_de_ficha(p_ficha);
begin
  update public.customer_fiscal set fiscal_street = d->>'calle', fiscal_postal_code = d->>'cp', fiscal_city = d->>'ciudad', fiscal_province = d->>'provincia'
   where party_id = p_party;
end $f$;
comment on function public._conta_cliente_direccion(uuid, jsonb) is
  'R23f · La dirección de una ficha NUEVA que llega del CRM, cada parte en su campo. La usa conta_crm_guardar_clientes solo al crearla. Solo el servidor.';
revoke all on function public._conta_cliente_direccion(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._conta_cliente_direccion(uuid, jsonb) to service_role;

-- 6 · Lo que ve y confirma una persona -------------------------------------------------------------------------------------------
-- La propuesta se calcula al leer, con la ficha de Sumied (su calle y su código postal) y lo último leído del CRM.
create or replace function public._conta_cliente_propuesta(p_party uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare r public.customer_fiscal; v_crm jsonb; v_otra jsonb;
begin
  select * into r from public.customer_fiscal where party_id = p_party;
  if not found or nullif(btrim(r.fiscal_city), '') is not null or coalesce(r.fiscal_postal_code, '') !~ '^\d{5}$' then return null; end if;
  select g.ficha into v_crm from public.conta_gestoria_cliente g where g.party_id = p_party;
  v_otra := case when v_crm->'ciudadDeOtra'->>'cp' = r.fiscal_postal_code then v_crm->'ciudadDeOtra' end;
  return public._conta_ciudad_proponer(r.account_id, p_party, r.fiscal_postal_code, v_otra,
    coalesce((public.conta_direccion_partir(r.fiscal_street, r.fiscal_postal_code))->>'ciudad_dudosa',
             (public.conta_direccion_partir(v_crm->>'calle', r.fiscal_postal_code))->>'ciudad_dudosa'));
end $f$;
comment on function public._conta_cliente_propuesta(uuid) is 'R23f · La ciudad que Sumied propone para un cliente sin ciudad (no se guarda; no vale para facturar). Solo el servidor.';
revoke all on function public._conta_cliente_propuesta(uuid) from public, anon, authenticated;

create or replace function public.conta_cliente_direccion(p_cuenta uuid, p_cliente uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare r public.customer_fiscal; v_estado text; v_prop jsonb;
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es tuya.' using errcode = '42501'; end if;
  select f.* into r from public.customer_fiscal f join public.party p on p.id = f.party_id and p.account_id = p_cuenta where f.party_id = p_cliente;
  if not found then return jsonb_build_object('estado', 'sin_datos'); end if;
  v_prop := public._conta_cliente_propuesta(p_cliente);
  v_estado := case when nullif(btrim(r.fiscal_street), '') is null then 'falta_calle'
                   when nullif(btrim(r.fiscal_postal_code), '') is null then 'falta_cp'
                   when nullif(btrim(r.fiscal_city), '') is not null then case when r.ciudad_confirmada_at is not null then 'confirmada' else 'completa' end
                   when v_prop is not null then 'propuesta' else 'falta_ciudad' end;
  return jsonb_build_object('estado', v_estado, 'calle', r.fiscal_street, 'cp', r.fiscal_postal_code, 'ciudad', r.fiscal_city, 'provincia', r.fiscal_province,
    'pais', r.country_code, 'propuesta', v_prop,
    'confirmada', case when r.ciudad_confirmada_at is not null then jsonb_build_object('por', r.ciudad_confirmada_por, 'cuando', r.ciudad_confirmada_at) end);
end $f$;
comment on function public.conta_cliente_direccion(uuid, uuid) is 'R23f · La dirección de las facturas de un cliente, con la ciudad propuesta si falta, para su ficha.';
revoke all on function public.conta_cliente_direccion(uuid, uuid) from public, anon;
grant execute on function public.conta_cliente_direccion(uuid, uuid) to authenticated;

-- p_ciudad vacía: la que propone Sumied («Sí, es Madrid»). Escrita: la que dice la persona («Es otra»).
create or replace function public.conta_cliente_ciudad_confirmar(p_cuenta uuid, p_cliente uuid, p_ciudad text default null)
returns jsonb language plpgsql security definer set search_path = public as $f$
declare r public.customer_fiscal; v_nombre text; v_quien text := public.conta_nombre_actor(); v_prop jsonb; v_ciudad text := nullif(btrim(p_ciudad), ''); v_prov text;
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta pone la ciudad de un cliente.' using errcode = '42501';
  end if;
  select f.* into r from public.customer_fiscal f join public.party p on p.id = f.party_id and p.account_id = p_cuenta where f.party_id = p_cliente for update of f;
  if not found then raise exception 'Ese cliente no tiene datos fiscales en Sumied.' using errcode = 'P0002'; end if;
  if nullif(btrim(r.fiscal_city), '') is not null then raise exception 'Este cliente ya tiene ciudad (%): no hay nada que poner.', r.fiscal_city using errcode = '23514'; end if;
  if v_ciudad is null then
    v_prop := public._conta_cliente_propuesta(p_cliente);
    if v_prop is null then raise exception 'Sumied no tiene ninguna ciudad que proponer para este cliente: escríbela.' using errcode = '23514'; end if;
    v_ciudad := v_prop->>'ciudad'; v_prov := v_prop->>'provincia';
  else
    if length(v_ciudad) > 80 or v_ciudad !~ '[[:alpha:]]' then raise exception 'Escribe solo el nombre de la ciudad.' using errcode = '22023'; end if;
    select provincia into v_prov from public.conta_provincia_cp where prefijo = left(r.fiscal_postal_code, 2) and r.fiscal_postal_code ~ '^\d{5}$';
  end if;
  update public.customer_fiscal set fiscal_city = v_ciudad, fiscal_province = coalesce(nullif(btrim(r.fiscal_province), ''), v_prov),
         ciudad_confirmada_at = now(), ciudad_confirmada_por = v_quien
   where party_id = p_cliente;
  select coalesce(nullif(btrim(r.legal_name), ''), p.name) into v_nombre from public.party p where p.id = p_cliente;
  return jsonb_build_object('frase', format('Guardado: %s es de %s%s. Sus facturas ya salen con esta dirección.', v_nombre, v_ciudad,
    case when r.fiscal_postal_code is not null then format(' (%s)', r.fiscal_postal_code) else '' end));
end $f$;
comment on function public.conta_cliente_ciudad_confirmar(uuid, uuid, text) is 'R23f · Una persona pone la ciudad de un cliente: la propuesta de Sumied o la que escribe. Pasa a ser la de sus facturas.';
revoke all on function public.conta_cliente_ciudad_confirmar(uuid, uuid, text) from public, anon;
grant execute on function public.conta_cliente_ciudad_confirmar(uuid, uuid, text) to authenticated;

-- 7 · El nombre fiscal sin el administrador ni «SOLO LABORAL» -------------------------------------------------------------------
create or replace function public.conta_nombre_fiscal_partir(p_nombre text)
returns jsonb language plpgsql immutable parallel safe as $f$
declare t text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g')); v_notas text[] := '{}'; m text[];
begin
  if t = '' then return jsonb_build_object('nombre', null, 'nota', null); end if;
  for m in select regexp_matches(t, '\(([^()]*)\)', 'g') loop
    if btrim(m[1]) <> '' then v_notas := v_notas || btrim(m[1])::text; end if;
  end loop;
  t := regexp_replace(t, '\s*\([^()]*\)', '', 'g');
  if t ~* '\mSOLO\s+LABORAL\M' then
    v_notas := v_notas || 'SOLO LABORAL'::text;
    t := regexp_replace(t, '[\s,;.-]*\mSOLO\s+LABORAL\M[\s,;.-]*', ' ', 'gi');
  end if;
  t := btrim(regexp_replace(t, '\s+', ' ', 'g'), ' ,;-');
  return jsonb_build_object('nombre', nullif(t, ''), 'nota', nullif(array_to_string(v_notas, ' · '), ''));
end $f$;
comment on function public.conta_nombre_fiscal_partir(text) is
  'R23f · El nombre del CRM sin lo de entre paréntesis (el administrador) ni «SOLO LABORAL», que van a la nota interna de la ficha (Julio, 30/11). Pura.';
grant execute on function public.conta_nombre_fiscal_partir(text) to authenticated, service_role;

-- 8 · La dirección que trae Bitrix24, campo a campo, por cliente de una empresa (solo lectura) ----------------------------------
-- De lo último leído de cada ficha (conta_gestoria_cliente.ficha, que llena la lectura de cada noche): de qué campo sale,
-- el texto tal cual, cada parte (la de su campo; si es un campo de texto, partida solo si la ciudad va clara), la ciudad
-- con dudas, la de otra dirección con el mismo código postal y la propuesta. Para la comparación de las cuatro fuentes
-- (Julio, 30/11) y para la pantalla. Solo lee.
create or replace function public.conta_direccion_en_bitrix(p_company uuid)
returns table (codigo_cliente int, party_id uuid, nombre_crm text, nombre_fiscal text, nota text, direccion_de text, texto text, calle text, cp text, ciudad text, provincia text, pais text,
               partida_del_texto boolean, ciudad_dudosa text, ciudad_de_otra jsonb, otras_direcciones jsonb, propuesta jsonb, leido_at timestamptz)
language plpgsql stable security definer set search_path = public as $f$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  -- Sin usuario (el servidor o la consulta de la comparación, con la clave de servicio): vale; con usuario, de su cuenta.
  if v_cuenta is null or not (auth.uid() is null or public.belongs_to_account(v_cuenta)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  return query
  select c.codigo_cliente, c.party_id, g.ficha->>'nombre', n->>'nombre', n->>'nota', g.ficha->>'direccionDe', g.ficha->>'calle', d->>'calle', d->>'cp', d->>'ciudad', d->>'provincia', d->>'pais',
         coalesce((d->>'partida_del_texto')::boolean, false), d->>'ciudad_dudosa', g.ficha->'ciudadDeOtra', coalesce(g.ficha->'otrasDirecciones', '[]'::jsonb),
         public._conta_ciudad_proponer(v_cuenta, c.party_id, d->>'cp',
           case when g.ficha->'ciudadDeOtra'->>'cp' = d->>'cp' then g.ficha->'ciudadDeOtra' end, d->>'ciudad_dudosa'),
         g.leido_at
    from public.conta_cobro_cliente c
    join public.party p on p.id = c.party_id and p.account_id = v_cuenta
    left join public.conta_gestoria_cliente g on g.party_id = c.party_id
    left join lateral (select public._conta_direccion_de_ficha(g.ficha) d, public.conta_nombre_fiscal_partir(g.ficha->>'nombre') n) x on true
   where c.company_id = p_company
   order by c.codigo_cliente;
end $f$;
comment on function public.conta_direccion_en_bitrix(uuid) is
  'R23f · Por cliente de una empresa (su código de cliente), su nombre fiscal y su nota, y la dirección que trae Bitrix24 campo a campo, con la ciudad propuesta si falta (no vale para facturar). Solo lee.';
revoke all on function public.conta_direccion_en_bitrix(uuid) from public, anon;
grant execute on function public.conta_direccion_en_bitrix(uuid) to authenticated, service_role;
