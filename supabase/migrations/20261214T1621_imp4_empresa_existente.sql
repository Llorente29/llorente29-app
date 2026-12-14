-- cambia: public.conta_importar_empresa_erp10_alta(uuid,jsonb,uuid,text) · prueba: supabase/staging/sql/20261214_imp4_empresa_existente_prueba.sql
--
-- supabase/migrations/20261214T1621_imp4_empresa_existente.sql
--
-- IMP4 (Julio, 14/12) · LA EMPRESA YA EXISTE CON EL MISMO N.I.F.: SE ACTUALIZA. conta_importar_empresa_erp10_alta (CAMBIA EN
-- CALIENTE, la misma firma; la de producción, md5 de pg_get_functiondef 79ec409725dd19a272ac9c2d3e2f49e8 medido el 14/12 a
-- las 16:05, con respaldo):
--
--   · Sin «empresa_existente» en p_datos, si el fichero es de una empresa que YA está en el despacho —una con su N.I.F., o la
--     que dio de alta una importación anterior de ese mismo código y sigue existiendo—, ya no para con «No se importa»: NO
--     ESCRIBE NADA y devuelve la pregunta ({"pregunta": {company_id, nombre, nif, por: 'nif' | 'codigo', importada_el}}). La
--     pantalla pregunta «Esta empresa ya está en el despacho. ¿Traer sus libros de ERP10 a la empresa que ya existe?».
--   · Con «empresa_existente» (la respuesta «sí»: el id de esa empresa): comprueba que es de este despacho y que es la misma
--     (su N.I.F. es el del fichero, o la dio de alta una importación de ese código), y deja solo la lectura (import_run) y el
--     registro de la importación (existente = true). No da de alta la empresa, ni su perfil, ni cambia nada de su ficha. Si
--     es de estimación y su ficha no dice estimación directa, para y dice qué hacer (los libros de un autónomo van ahí).
--   · Lo demás, como antes: el permiso, las comprobaciones del fichero, el intento fallido que deja reutilizar su empresa y,
--     sin empresa en el despacho, el alta inactiva.
--
-- Lo de traer los libros a esa empresa (sin duplicar: la clave de ERP10; las emitidas que ya están en Sumied, casadas por
-- número y total) no cambia: lo hacen las mismas funciones de siempre. Va detrás de la 1620 (la columna «existente» y el
-- índice de una importación en marcha por código). Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1621_imp4_empresa_existente.down.sql

select public._respaldar_funcion('public.conta_importar_empresa_erp10_alta(uuid,jsonb,uuid,text)', '20261214T1621_imp4_empresa_existente');

create or replace function public.conta_importar_empresa_erp10_alta(p_account uuid, p_datos jsonb, p_quien uuid default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_nif text := upper(regexp_replace(coalesce(p_datos ->> 'nif', ''), '[^A-Za-z0-9]', '', 'g'));
  v_codigo int := (p_datos ->> 'codigo')::int;
  v_app text := p_datos ->> 'aplicacion';
  v_nombre text := nullif(trim(coalesce(p_datos ->> 'nombre', '')), '');
  v_dig int := coalesce((p_datos ->> 'digitos')::int, 8);
  v_cp text := nullif(trim(coalesce(p_datos ->> 'cp', '')), '');
  v_ya record; v_emp uuid; v_run uuid; v_reg uuid; v_quien text;
  -- IMP4 · La empresa que ya está en el despacho.
  v_existente uuid := case when coalesce(p_datos ->> 'empresa_existente', '') ~* '^[0-9a-f-]{36}$' then (p_datos ->> 'empresa_existente')::uuid end;
  v_c public.company;
begin
  if auth.uid() is not null and not public.current_user_is_admin_or_manager_of(p_account) then
    raise exception 'No tienes permiso para dar de alta empresas en este despacho.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.accounts where id = p_account) then raise exception 'Ese despacho no existe.' using errcode = 'P0002'; end if;
  if v_codigo is null or v_codigo <= 0 then raise exception 'La exportación no trae el código de la empresa en ERP10.' using errcode = '22023'; end if;
  if v_app not in ('contabilidad', 'estimacion') then raise exception 'Sumied importa empresas de Contabilidad y de Estimación de ERP10.' using errcode = '22023'; end if;
  if v_nombre is null then raise exception 'La exportación no trae el nombre de la empresa.' using errcode = '22023'; end if;
  if v_dig not between 6 and 12 then v_dig := 8; end if;
  if v_cp is not null and v_cp !~ '^[0-9]{5}$' then v_cp := null; end if;
  if exists (select 1 from public.conta_erp10_empresa_importada r where r.account_id = p_account and r.codigo = v_codigo and r.estado = 'importando') then
    raise exception 'La empresa % de ERP10 se está importando ahora mismo. Si se ha parado, vuelve a importarla dentro de unos minutos: seguirá donde se quedó.', v_codigo using errcode = '55000';
  end if;
  v_quien := coalesce(nullif(trim(p_quien_nombre), ''), 'Importación empresa');

  -- ── IMP4 · La respuesta «sí»: los libros a la empresa que ya existe, sin darla de alta ni tocar su ficha ──
  if v_existente is not null then
    select * into v_c from public.company where id = v_existente and account_id = p_account;
    if v_c.id is null then raise exception 'Esa empresa no es de este despacho.' using errcode = '42501'; end if;
    if not ((v_nif <> '' and upper(regexp_replace(coalesce(v_c.tax_id, ''), '[^A-Za-z0-9]', '', 'g')) = v_nif)
            or exists (select 1 from public.conta_erp10_empresa_importada r where r.account_id = p_account and r.codigo = v_codigo
                        and r.company_id = v_existente and r.estado <> 'fallida')) then
      raise exception 'No se importa: % no tiene el N.I.F. del fichero (%), ni se importó antes de este fichero.', coalesce(v_c.legal_name, 'esa empresa'), coalesce(nullif(v_nif, ''), 'sin N.I.F.') using errcode = '23514';
    end if;
    if v_app = 'estimacion' and not exists (select 1 from public.company_tax_profile p where p.company_id = v_existente
                                               and p.tax_regime in ('directa_normal', 'directa_simplificada')) then
      raise exception 'No se importa: en la ficha de % no pone estimación directa, y sus libros de ERP10 son los de un autónomo en estimación. Pon su régimen en la ficha (Empresa › Datos fiscales) y vuelve a importar.', coalesce(v_c.legal_name, 'la empresa') using errcode = '23514';
    end if;
    insert into public.import_run (account_id, company_id, program, kind, status, created_by, created_by_name, detail)
    values (p_account, v_existente, 'erp10', 'historico', 'en_curso', p_quien, v_quien,
            jsonb_build_object('origen', 'importacion_empresa', 'codigo', v_codigo, 'aplicacion', v_app, 'fichero', p_datos ->> 'fichero', 'existente', true))
    returning id into v_run;
    insert into public.conta_erp10_empresa_importada (account_id, company_id, import_run_id, codigo, aplicacion, nombre, nif, fichero, version, exportada, creado_por, creado_por_nombre, existente)
    values (p_account, v_existente, v_run, v_codigo, v_app, v_nombre, nullif(v_nif, ''), p_datos ->> 'fichero', p_datos ->> 'version',
            nullif(p_datos ->> 'exportada', '')::date, p_quien, v_quien, true)
    returning id into v_reg;
    return jsonb_build_object('company_id', v_existente, 'run_id', v_run, 'registro_id', v_reg, 'existente', true);
  end if;

  -- ── IMP4 · ¿Ya está en el despacho? Se pregunta (no se escribe nada) ──
  -- 1) La que dio de alta una importación anterior de este código y sigue existiendo.
  select r.company_id, c.legal_name, c.tax_id, r.creado_en into v_ya from public.conta_erp10_empresa_importada r
    join public.company c on c.id = r.company_id and c.account_id = r.account_id
   where r.account_id = p_account and r.codigo = v_codigo and r.estado <> 'fallida'
   order by r.creado_en desc limit 1;
  if found then
    return jsonb_build_object('pregunta', jsonb_build_object('company_id', v_ya.company_id, 'nombre', v_ya.legal_name, 'nif', v_ya.tax_id, 'por', 'codigo',
      'importada_el', to_char(v_ya.creado_en at time zone 'Europe/Madrid', 'DD/MM/YYYY')));
  end if;

  -- Un intento que falló deja su empresa inactiva a medias: el siguiente la reutiliza (todo lo de abajo
  -- no duplica: ejercicios, subcuentas y asientos ya traídos se saltan).
  select r.company_id into v_emp from public.conta_erp10_empresa_importada r
   where r.account_id = p_account and r.codigo = v_codigo and r.estado = 'fallida' and r.company_id is not null
     and coalesce(r.existente, false) = false
   order by r.creado_en desc limit 1;
  -- 2) Una con su N.I.F. (que no sea la del intento fallido).
  if v_nif <> '' then
    select c.id, c.legal_name, c.tax_id into v_ya from public.company c
     where c.account_id = p_account and upper(regexp_replace(coalesce(c.tax_id, ''), '[^A-Za-z0-9]', '', 'g')) = v_nif
       and c.id is distinct from v_emp
     order by c.is_active desc nulls last, c.created_at limit 1;
    if found then
      return jsonb_build_object('pregunta', jsonb_build_object('company_id', v_ya.id, 'nombre', v_ya.legal_name, 'nif', v_ya.tax_id, 'por', 'nif', 'importada_el', null));
    end if;
  end if;

  if v_emp is null then
  insert into public.company (account_id, legal_name, trade_name, tax_id, tax_id_type, entity_kind,
      fiscal_street_type, fiscal_street, fiscal_number, fiscal_extra, fiscal_postal_code, fiscal_city, fiscal_province, fiscal_country,
      phone, is_active, created_by)
  values (p_account, v_nombre, null, nullif(v_nif, ''), case when v_nif <> '' then 'nif_es' end,
      case v_app when 'estimacion' then 'self_employed' else 'company' end,
      nullif(trim(p_datos ->> 'via'), ''), nullif(trim(p_datos ->> 'calle'), ''), nullif(trim(p_datos ->> 'numero'), ''), nullif(trim(p_datos ->> 'extra'), ''),
      v_cp, nullif(trim(p_datos ->> 'poblacion'), ''), nullif(trim(p_datos ->> 'provincia'), ''), 'ES',
      nullif(trim(p_datos ->> 'telefono'), ''), false, p_quien)
  returning id into v_emp;
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits, tax_forms)
  values (v_emp, p_account, 'pymes', v_dig, '{}');
  end if;
  insert into public.import_run (account_id, company_id, program, kind, status, created_by, created_by_name, detail)
  values (p_account, v_emp, 'erp10', 'historico', 'en_curso', p_quien, v_quien,
          jsonb_build_object('origen', 'importacion_empresa', 'codigo', v_codigo, 'aplicacion', v_app, 'fichero', p_datos ->> 'fichero'))
  returning id into v_run;
  insert into public.conta_erp10_empresa_importada (account_id, company_id, import_run_id, codigo, aplicacion, nombre, nif, fichero, version, exportada, creado_por, creado_por_nombre)
  values (p_account, v_emp, v_run, v_codigo, v_app, v_nombre, nullif(v_nif, ''), p_datos ->> 'fichero', p_datos ->> 'version',
          nullif(p_datos ->> 'exportada', '')::date, p_quien, v_quien)
  returning id into v_reg;
  return jsonb_build_object('company_id', v_emp, 'run_id', v_run, 'registro_id', v_reg);
end $$;
revoke all on function public.conta_importar_empresa_erp10_alta(uuid, jsonb, uuid, text) from public, anon, authenticated;
comment on function public.conta_importar_empresa_erp10_alta(uuid, jsonb, uuid, text) is
  'A01 · IMP4: da de alta INACTIVA una empresa traída del fichero de ERP10, con su perfil y su lectura. Si ya está en el despacho (su N.I.F., o importada antes con ese código) no escribe nada y devuelve la pregunta; con «empresa_existente» (la respuesta sí), solo la lectura y el registro, en esa empresa, sin tocar su ficha.';
