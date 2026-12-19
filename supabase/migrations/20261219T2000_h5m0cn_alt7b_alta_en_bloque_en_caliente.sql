-- supabase/migrations/20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente.sql
-- cambia: public._conta_estimacion_empresa · prueba: supabase/staging/sql/20261219_alt7b_alta_en_bloque_en_caliente_prueba.sql
-- cambia: public.conta_alta_erp10_codigo · prueba: supabase/staging/sql/20261219_alt7b_alta_en_bloque_en_caliente_prueba.sql
-- cambia: public.conta_erp10_cuadre_pendientes · prueba: supabase/staging/sql/20261219_alt7b_alta_en_bloque_en_caliente_prueba.sql
-- cambia: public.conta_erp10_cuadre_reservar · prueba: supabase/staging/sql/20261219_alt7b_alta_en_bloque_en_caliente_prueba.sql
--
-- ALT7b · El alta nocturna en bloque, LOS CAMBIOS EN CALIENTE (autonomos/alta_erp10/ALT7_especificacion.md §2.1, §2.2). Cuatro funciones que ya
-- existen, con respaldo (_respaldar_funcion), y una nueva. Sin tablas ni filas nuevas. Nada en el camino del pedido. Sin cron, sin edge (ALT7c).
--
--   _conta_estimacion_empresa(uuid)       la puerta común de los libros de estimación: una línea al principio. service_role pasa SOLO si
--                                         el «pase» (GUC sumied.alta_bloque_empresa, de esta transacción) es de ESA empresa. Sin pase,
--                                         todo igual que hoy (service_role y un usuario sin permiso dan el mismo error de antes).
--   conta_alta_bloque_traer(item, funcion, args)  NUEVA, solo service_role: comprueba ítem en curso, su empresa y su marca de prueba,
--                                         pone el pase y llama a UNA de las tres de traer (traer_erp10, traer_erp10_ingresos,
--                                         importar_empresa_erp10_bienes) con argumentos fijos, sin SQL dinámico. Firma el nombre
--                                         «Alta en bloque · OK de <nombre> <fecha>» (las columnas de autoría por uid quedan nulas).
--   conta_alta_erp10_codigo(...)          ALT2: si elegido.en_prueba_item viene, la salida nace encendida = false con esa marca (sin
--                                         parámetro nuevo: va dentro del jsonb, no es DROP+CREATE). Sin él, byte a byte como hoy.
--   conta_erp10_cuadre_pendientes(date) / conta_erp10_cuadre_reservar(date, uuid)
--                                         el cuadre también elige las salidas EN PRUEBA, y no cuadra una empresa con un ítem pendiente
--                                         o en curso (no se cuadra a medio traer).
--
-- Vuelta atrás: supabase/vuelta-atras/20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente.down.sql (restaura las cuatro del respaldo y quita la nueva).
-- Prueba (rollback): supabase/staging/sql/20261219_alt7b_alta_en_bloque_en_caliente_prueba.sql

select public._respaldar_funcion('public._conta_estimacion_empresa(uuid)', '20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente');
select public._respaldar_funcion('public.conta_alta_erp10_codigo(uuid,jsonb,uuid)', '20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente');
select public._respaldar_funcion('public.conta_erp10_cuadre_pendientes(date)', '20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente');
select public._respaldar_funcion('public.conta_erp10_cuadre_reservar(date,uuid)', '20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente');

-- 1 · La puerta común, con el pase ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_estimacion_empresa(p_company uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_account uuid;
begin
  -- ALT7b · el pase del alta en bloque: solo service_role, solo para la empresa que puso conta_alta_bloque_traer en ESTA transacción.
  if auth.role() = 'service_role' and nullif(current_setting('sumied.alta_bloque_empresa', true), '') = p_company::text then
    select account_id into v_account from public.company where id = p_company;
    if v_account is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
    return v_account;
  end if;
  select account_id into v_account from public.company where id = p_company;
  if v_account is null or not public.belongs_to_account(v_account) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if not public.current_user_is_admin_or_manager_of(v_account) then
    raise exception 'Solo un administrador o un encargado de la cuenta apunta en los libros.' using errcode = '42501';
  end if;
  return v_account;
end $$;
revoke all on function public._conta_estimacion_empresa(uuid) from public, anon, authenticated;

-- 2 · Traer de noche, con el pase ──────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_alta_bloque_traer(p_item uuid, p_funcion text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_i public.conta_alta_bloque_item;
  v_b public.conta_alta_bloque;
  v_company uuid;
  v_nombre text;
  v_r jsonb;
  v_args jsonb := coalesce(p_args, '{}'::jsonb);
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Solo la función de la noche trae lo del alta en bloque.' using errcode = '42501';
  end if;
  if p_funcion is null or p_funcion not in ('traer_erp10', 'traer_erp10_ingresos', 'importar_empresa_erp10_bienes') then
    raise exception 'Esa función no se puede llamar desde el alta en bloque.' using errcode = '22023';
  end if;
  select * into v_i from public.conta_alta_bloque_item where id = p_item;
  if not found then raise exception 'Ese ítem no existe.' using errcode = 'P0002'; end if;
  if v_i.estado <> 'en_curso' then raise exception 'El ítem no está en curso.' using errcode = '22023'; end if;
  begin v_company := nullif(v_args ->> 'p_company', '')::uuid; exception when others then
    raise exception 'La empresa de los argumentos no es válida.' using errcode = '22023'; end;
  -- La empresa es la del ítem. Si el ítem aún no la tiene apuntada (el alta y los traeres van en la misma vuelta, y apuntar suelta la reserva),
  -- vale la que su propia salida en prueba dice que es de este ítem: solo ALT2, con la marca del ítem en curso, la pone.
  if v_company is null or (v_i.company_id is not null and v_company is distinct from v_i.company_id) then
    raise exception 'La empresa no es la del ítem.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.conta_erp10_salida_empresa s where s.company_id = v_company and s.en_prueba_item = p_item) then
    raise exception 'La empresa no está en prueba por este ítem.' using errcode = '22023';
  end if;
  select * into v_b from public.conta_alta_bloque where id = v_i.lote_id;
  v_nombre := 'Alta en bloque · OK de ' || v_b.ok_por_nombre || ' ' || to_char(v_b.ok_en at time zone 'Europe/Madrid', 'DD/MM/YYYY');

  perform set_config('sumied.alta_bloque_empresa', v_company::text, true);
  if p_funcion = 'traer_erp10' then
    v_r := public.conta_estimacion_traer_erp10(v_company, coalesce(v_args -> 'p_recibidas', '[]'::jsonb), coalesce(v_args -> 'p_otros', '[]'::jsonb),
             coalesce(v_args -> 'p_actividades', '[]'::jsonb), coalesce((v_args ->> 'p_ensayo')::boolean, false), v_nombre);
  elsif p_funcion = 'traer_erp10_ingresos' then
    v_r := public.conta_estimacion_traer_erp10_ingresos(v_company, coalesce(v_args -> 'p_emitidas', '[]'::jsonb), coalesce(v_args -> 'p_otros', '[]'::jsonb),
             coalesce(v_args -> 'p_actividades', '[]'::jsonb), coalesce((v_args ->> 'p_ensayo')::boolean, false), v_nombre);
  else
    v_r := public.conta_importar_empresa_erp10_bienes(v_company, coalesce(v_args -> 'p_bienes', '[]'::jsonb), coalesce(v_args -> 'p_amortizaciones', '[]'::jsonb),
             coalesce(v_args -> 'p_personal', '[]'::jsonb), coalesce(v_args -> 'p_meses', '[]'::jsonb));
    -- Esta usa conta_nombre_actor() (sin sesión, nulo): se firma con el mismo nombre de la noche las filas que acaba de traer sin autor.
    update public.conta_estimacion_bien set creado_por_nombre = coalesce(creado_por_nombre, v_nombre), cambiado_por_nombre = coalesce(cambiado_por_nombre, v_nombre)
     where company_id = v_company and origen = 'erp10' and (creado_por_nombre is null or cambiado_por_nombre is null);
    update public.conta_estimacion_personal set creado_por_nombre = v_nombre where company_id = v_company and origen = 'erp10' and creado_por_nombre is null;
  end if;
  perform set_config('sumied.alta_bloque_empresa', '', true);
  return v_r;
end $$;
comment on function public.conta_alta_bloque_traer(uuid, text, jsonb) is
  'ALT7b · El pase de la noche: comprueba ítem en curso, su empresa y su marca de prueba, pone el pase de ESA empresa en esta transacción y llama a una de las tres de traer. Solo service_role.';
revoke all on function public.conta_alta_bloque_traer(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.conta_alta_bloque_traer(uuid, text, jsonb) to service_role;

-- 3 · ALT2 con la salida en prueba ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_alta_erp10_codigo(p_despacho uuid, p_propuesta jsonb, p_quien uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_el jsonb := coalesce(p_propuesta -> 'elegido', '{}'::jsonb);
  v_codigo text := upper(nullif(btrim(coalesce(v_el ->> 'codigo', p_propuesta ->> 'codigo', p_propuesta #>> '{salida,codigo_erp10}')), ''));
  v_ficha jsonb := coalesce(p_propuesta -> 'ficha', '{}'::jsonb);
  -- El NIF: el de la ficha de la propuesta o, si ALT1 la devolvió vacía por un freno (1 o 2), el que da quien llama (CIF de /api/parametros).
  v_nif text := public.party_nif(coalesce(nullif(v_ficha ->> 'tax_id', ''), v_el ->> 'nif'));
  v_regimen text := v_el ->> 'regimen';
  v_territorio text := v_el ->> 'territorio';
  v_atar uuid;
  v_conector uuid;
  v_nombre_quien text;
  v_company uuid;
  v_nombre text;
  v_party uuid;
  v_fila uuid;
  v_modelos text[];
  v_mod text;
  v_a jsonb;
  v_n_act int := 0;
  v_mains int := 0;
  v_otra text;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_atando boolean := false;
  v_prueba uuid;   -- ALT7b · el ítem del alta en bloque (si viene, la salida nace APAGADA y «en prueba»)
begin
  -- Quién: administrador activo del despacho (service_role no tiene auth.uid(): se mira p_quien).
  if p_quien is null or not exists (select 1 from public.user_profiles p where p.user_id = p_quien and p.account_id = p_despacho
                                       and p.role = 'admin' and coalesce(p.active, true) and p.suspended_at is null) then
    raise exception 'El alta desde ERP10 la hace el administrador del despacho.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.accounts a where a.id = p_despacho and a.tax_advisor_since is not null and a.deleted_at is null) then
    raise exception 'Esa cuenta no es un despacho.' using errcode = '42501';
  end if;
  select coalesce(nullif(btrim(p.display_name), ''), 'Sumied') into v_nombre_quien from public.user_profiles p where p.user_id = p_quien and p.account_id = p_despacho limit 1;

  if v_codigo is null or v_codigo !~ '^[A-Za-z0-9]{1,10}$' then
    raise exception 'El código de ERP10 no es válido (letras y cifras, hasta 10).' using errcode = '22023';
  end if;
  begin v_atar := nullif(v_el ->> 'atar_empresa', '')::uuid; exception when others then
    raise exception 'La empresa que se quiere atar no es válida.' using errcode = '22023'; end;

  -- ALT7b · Alta en bloque: la salida nace en prueba (apagada) por este ítem. No se ata nada (eso se hace a mano) y el ítem tiene que estar en curso, sin empresa aún.
  begin v_prueba := nullif(v_el ->> 'en_prueba_item', '')::uuid; exception when others then
    raise exception 'El ítem del alta en bloque no es válido.' using errcode = '22023'; end;
  if v_prueba is not null then
    if v_atar is not null then
      raise exception 'En el alta en bloque no se ata una empresa: se hace a mano.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.conta_alta_bloque_item i join public.conta_alta_bloque b on b.id = i.lote_id
                    where i.id = v_prueba and i.account_id = p_despacho and i.codigo = v_codigo and i.estado = 'en_curso'
                      and i.company_id is null and b.estado in ('esperando', 'en_marcha')) then
      raise exception 'Ese ítem del alta en bloque no está en curso para este código.' using errcode = '22023';
    end if;
  end if;

  -- Dos altas a la vez del mismo código o NIF en el mismo despacho esperan una a la otra (la segunda dirá «Ya está»).
  perform pg_advisory_xact_lock(hashtextextended('alt2:' || p_despacho::text || ':c:' || v_codigo, 0));
  if v_nif is not null then perform pg_advisory_xact_lock(hashtextextended('alt2:' || p_despacho::text || ':n:' || v_nif, 0)); end if;

  -- Freno 1 · el código ya tiene empresa en el despacho (fila del despacho, conexión o salida de otra empresa de la cuenta)
  select d.company_id, coalesce(nullif(c.legal_name, ''), c.trade_name, 'sin nombre') into v_company, v_nombre
    from public.conta_despacho_empresa d left join public.company c on c.id = d.company_id
   where d.account_id = p_despacho and d.codigo = v_codigo and d.company_id is not null;
  if not found then
    select c.id, coalesce(nullif(c.legal_name, ''), c.trade_name, 'sin nombre') into v_company, v_nombre
      from public.company c
     where c.account_id = p_despacho and c.id is distinct from v_atar
       and (exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                     where ac.company_id = c.id and k.code = 'erp10' and ac.scope = 'company' and upper(btrim(ac.external_account_id)) = v_codigo)
         or exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = c.id and upper(z.codigo_erp10) = v_codigo))
     order by c.created_at limit 1;
  end if;
  if found then
    return jsonb_build_object('hecho', false, 'freno', 1, 'company_id', v_company,
      'texto', 'Ya está: ' || v_codigo || ' es ' || v_nombre || '.');
  end if;

  -- Freno 2 · el NIF ya está en una empresa de la cuenta
  if v_nif is not null then
    -- Las de la cuenta del despacho y las de otras cuentas que el despacho tiene enlazadas en su lista.
    select c.id, coalesce(nullif(c.legal_name, ''), c.trade_name, 'sin nombre') into v_company, v_nombre
      from public.company c
     where public.party_nif(c.tax_id) = v_nif
       and (c.account_id = p_despacho or exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_despacho and d.company_id = c.id))
     order by (c.account_id = p_despacho) desc, c.created_at limit 1;
    if found then
      if v_atar is distinct from v_company then
        return jsonb_build_object('hecho', false, 'freno', 2, 'company_id', v_company,
          'texto', 'El NIF ya está en una empresa de la cuenta (' || v_nombre || '). ¿Es esta? Atarla al código ' || v_codigo || '.');
      end if;
      v_atando := true;
    end if;
  end if;
  if v_atando and coalesce((p_propuesta ->> 'ok')::boolean, false) is not true then
    raise exception 'Para atar, la propuesta tiene que venir sin frenos (ALT3 la recalcula sin el aviso del NIF cuando la persona dice que sí).' using errcode = '22023';
  end if;
  if nullif(p_propuesta #>> '{salida,codigo_erp10}', '') is not null and upper(p_propuesta #>> '{salida,codigo_erp10}') <> v_codigo then
    raise exception 'El código elegido no es el de la salida de la propuesta.' using errcode = '22023';
  end if;
  if v_atar is not null and not v_atando then
    -- Piden atar una empresa que no es la del NIF: no se ata a ciegas.
    raise exception 'La empresa que se quiere atar no tiene el NIF de ERP10.' using errcode = '22023';
  end if;

  select k.id into v_conector from public.connector k where k.code = 'erp10';
  if v_conector is null then raise exception 'Falta el conector de ERP10 en esta base.' using errcode = 'P0002'; end if;

  if not v_atando then
    -- ── Validar lo que se va a escribir (nada se escribe antes) ────────────────────────────────────────────────────────
    if coalesce((p_propuesta ->> 'ok')::boolean, false) is not true then
      raise exception 'La propuesta trae frenos: no se da de alta.' using errcode = '22023';
    end if;
    if coalesce(btrim(v_ficha ->> 'legal_name'), '') = '' or v_nif is null then
      raise exception 'ERP10 no da el CIF o el nombre de la empresa.' using errcode = '22023';
    end if;
    if v_regimen is null or v_regimen not in ('simplificada', 'normal') then
      raise exception 'Elige la modalidad: simplificada o normal.' using errcode = '22023';
    end if;
    if v_regimen = 'simplificada' and coalesce((p_propuesta #>> '{perfil,puede_elegir_simplificada}')::boolean, false) is not true then
      raise exception 'Con más de 600.000 € de cifra de negocios el año anterior la modalidad es la normal.' using errcode = '22023';
    end if;
    if v_territorio is null or v_territorio not in ('peninsula_baleares', 'canarias', 'ceuta_melilla') then
      raise exception 'Elige el territorio fiscal.' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct m), '{}') into v_modelos from jsonb_array_elements_text(coalesce(v_el -> 'modelos', '[]'::jsonb)) m;
    foreach v_mod in array v_modelos loop
      if not exists (select 1 from public.tax_form f where f.code = v_mod) then
        raise exception 'El modelo % no existe.', v_mod using errcode = '22023';
      end if;
    end loop;
    if jsonb_typeof(p_propuesta -> 'actividades') is distinct from 'array' or jsonb_array_length(p_propuesta -> 'actividades') = 0 then
      raise exception 'ERP10 no trae ninguna actividad.' using errcode = '22023';
    end if;
    for v_a in select * from jsonb_array_elements(p_propuesta -> 'actividades') loop
      if not exists (select 1 from public.iae_heading h where h.code = v_a ->> 'iae_code') then
        raise exception 'La actividad % no tiene un epígrafe del I.A.E. del catálogo (%).', v_a ->> 'erp10_number', coalesce(v_a ->> 'iae_code', 'vacío') using errcode = '22023';
      end if;
      if coalesce(v_a ->> 'erp10_number', '') !~ '^[0-9]{1,4}$' or (v_a ->> 'erp10_number')::int < 1 then
        raise exception 'Una actividad llega sin su número de ERP10.' using errcode = '22023';
      end if;
      if coalesce(v_a ->> 'kind', '') not in ('business', 'professional') then
        raise exception 'La actividad % trae un tipo que Sumied no conoce.', v_a ->> 'erp10_number' using errcode = '22023';
      end if;
      if coalesce((v_a ->> 'is_main')::boolean, false) and nullif(v_a ->> 'ended_on', '') is null then v_mains := v_mains + 1; end if;
    end loop;
    if v_mains > 1 then raise exception 'Hay más de una actividad principal viva.' using errcode = '22023'; end if;
    if v_mains = 0 and exists (select 1 from jsonb_array_elements(p_propuesta -> 'actividades') x where nullif(x ->> 'ended_on', '') is null) then
      raise exception 'Hay actividades vivas y ninguna es la principal.' using errcode = '22023';
    end if;

    -- ── La ficha ──────────────────────────────────────────────────────────────────────────────────────────────────────
    insert into public.company (account_id, legal_name, trade_name, tax_id, tax_id_type, entity_kind, fiscal_country, fiscal_city, fiscal_province,
                                is_active, setup_step, setup_completed_at, created_by, updated_by)
    values (p_despacho, btrim(v_ficha ->> 'legal_name'), nullif(btrim(v_ficha ->> 'trade_name'), ''), v_nif, 'nif_es', 'self_employed', 'ES',
            nullif(btrim(v_ficha ->> 'poblacion'), ''), nullif(btrim(v_ficha ->> 'provincia'), ''), true, 'hecho', now(), p_quien, p_quien)
    returning id into v_company;

    insert into public.company_tax_profile (company_id, account_id, tax_territory, vat_period, sii, chart_kind, account_digits, tax_forms, tax_regime, updated_by)
    values (v_company, p_despacho, v_territorio, 'quarterly', false, 'pymes', 8, v_modelos, 'directa_' || v_regimen, p_quien);

    for v_a in select * from jsonb_array_elements(p_propuesta -> 'actividades') loop
      insert into public.company_activity (account_id, company_id, kind, iae_code, description, started_on, ended_on, is_main,
                                           erp10_number, erp10_epigrafe, income_group, expense_group, vat_regime, created_by)
      values (p_despacho, v_company, v_a ->> 'kind', v_a ->> 'iae_code', coalesce(nullif(btrim(v_a ->> 'description'), ''), 'Epígrafe ' || coalesce(v_a ->> 'erp10_epigrafe', '')),
              nullif(v_a ->> 'started_on', '')::date, nullif(v_a ->> 'ended_on', '')::date, coalesce((v_a ->> 'is_main')::boolean, false),
              (v_a ->> 'erp10_number')::smallint, nullif(v_a ->> 'erp10_epigrafe', ''), nullif(v_a ->> 'income_group', ''),
              nullif(v_a ->> 'expense_group', ''), nullif(v_a ->> 'vat_regime', ''), p_quien);
      v_n_act := v_n_act + 1;
    end loop;
  else
    v_company := v_atar;
  end if;

  -- ── La conexión con ERP10 (lo mismo que hace guardarCodigoErp10 desde el cliente; sin diezrec) ─────────────────────────
  if exists (select 1 from public.account_connector ac where ac.company_id = v_company and ac.connector_id = v_conector and ac.scope = 'company'
               and coalesce(btrim(ac.external_account_id), '') not in ('', v_codigo)) then
    raise exception 'Esa empresa ya está atada a otro código de ERP10.' using errcode = '23505';
  end if;
  insert into public.account_connector (account_id, connector_id, scope, company_id, external_account_id, status, config, created_by, created_by_name, connected_by, connected_at)
  values (p_despacho, v_conector, 'company', v_company, v_codigo, 'connected', '{}'::jsonb, p_quien, v_nombre_quien, p_quien, now())
  on conflict (company_id, connector_id) where (scope = 'company')
  do update set external_account_id = excluded.external_account_id, status = 'connected', last_error = null, is_active = true, archived_at = null, updated_at = now();

  -- ── La salida: encendida (la lee el cuadre nocturno); libro_sola FALSE ──────────────────────────────────────────────────
  if exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = v_company and z.codigo_erp10 <> v_codigo) then
    raise exception 'Esa empresa ya tiene otro código de ERP10 en su salida.' using errcode = '23505';
  end if;
  if v_prueba is not null then
    -- ALT7b · EN PRUEBA: encendida = false (los cuatro caminos que escriben a ERP10 ya cortan con eso) y la marca del ítem. Empresa nueva: no hay salida previa.
    insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, libro_sola, cambiado_por, cambiado_por_nombre, en_prueba_item)
    values (v_company, p_despacho, false, v_codigo, 8, v_hoy, false, p_quien, v_nombre_quien, v_prueba);
    -- La empresa queda apuntada en el ítem en la misma transacción: si la vuelta se corta después, el reintento no la ve como «ya en Sumied» ni la deja huérfana.
    update public.conta_alta_bloque_item set company_id = v_company, actualizado_en = now() where id = v_prueba;
  else
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, libro_sola, cambiado_por, cambiado_por_nombre)
  values (v_company, p_despacho, true, v_codigo, 8, v_hoy, false, p_quien, v_nombre_quien)
  on conflict (company_id) do update set encendida = true;   -- una salida que ya existía con ese código se enciende (libro_sola no se toca)
  end if;

  -- ── La fila del despacho: la de «Solo en ERP10» con ese código, la de la empresa si ya la tenía, o una nueva ───────────────
  select p.id into v_party from public.party p where p.account_id = p_despacho and public.party_nif(p.tax_id) = v_nif limit 1;
  if v_party is not null and exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_despacho and d.party_id = v_party
                                        and d.company_id is distinct from v_company and d.codigo is distinct from v_codigo) then
    v_party := null;   -- ese cliente ya cuelga de otra fila: no se le quita
  end if;
  declare v_solo uuid; v_de_empresa uuid; v_party_solo uuid;
  begin
    select d.id, d.party_id into v_solo, v_party_solo from public.conta_despacho_empresa d where d.account_id = p_despacho and d.codigo = v_codigo and d.company_id is null;
    select d.id into v_de_empresa from public.conta_despacho_empresa d where d.account_id = p_despacho and d.company_id = v_company;
    if v_de_empresa is not null and v_solo is not null then
      -- Las dos filas son la misma empresa: queda la de la empresa, con el cliente de la otra si ella no lo tenía.
      delete from public.conta_despacho_empresa where id = v_solo;
      v_party := coalesce(v_party, v_party_solo);
      v_fila := v_de_empresa;
    else
      v_fila := coalesce(v_solo, v_de_empresa);
    end if;
  end;
  if v_fila is not null then
    if exists (select 1 from public.conta_despacho_empresa d where d.id = v_fila and d.codigo is not null and d.codigo <> v_codigo) then
      raise exception 'Esa empresa ya figura en el despacho con otro código.' using errcode = '23505';
    end if;
    update public.conta_despacho_empresa
       set company_id = v_company, codigo = v_codigo, party_id = coalesce(party_id, v_party), cambiado_en = now(), cambiado_por = p_quien
     where id = v_fila;
  else
    insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id, creado_por, cambiado_por)
    values (p_despacho, v_codigo, 'erp10', v_company, v_party, p_quien, p_quien);
  end if;

  select coalesce(nullif(c.legal_name, ''), c.trade_name) into v_nombre from public.company c where c.id = v_company;
  return jsonb_build_object('hecho', true, 'company_id', v_company, 'atada', v_atando, 'en_prueba', v_prueba is not null, 'actividades', v_n_act, 'cliente_enlazado', v_party is not null,
    'texto', case when v_atando then 'Atada: ' || v_nombre || ' es el código ' || v_codigo || '.'
                  else 'Dada de alta: ' || v_codigo || ' · ' || v_nombre || ' · ' || v_n_act || ' actividad' || case when v_n_act = 1 then '' else 'es' end || '.' end);
end $$;
comment on function public.conta_alta_erp10_codigo(uuid, jsonb, uuid) is
  'ALT2 · Da de alta un autónomo del despacho con solo su código de ERP10 (ficha, perfil, actividades, conexión, salida y fila del despacho) en una transacción. Solo service_role. ALT7b: con elegido.en_prueba_item la salida nace apagada y en prueba.';
revoke all on function public.conta_alta_erp10_codigo(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.conta_alta_erp10_codigo(uuid, jsonb, uuid) to service_role;

-- 4 · El cuadre elige también las salidas en prueba ────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_cuadre_pendientes(p_noche date default null)
returns table (company_id uuid, account_id uuid, codigo_erp10 text, intentos integer)
language sql
stable
security definer
set search_path = public
as $$
  select s.company_id, s.account_id, s.codigo_erp10, coalesce(c.intento, 0)::integer
    from public.conta_erp10_salida_empresa s
    left join public.conta_erp10_cuadre c on c.company_id = s.company_id and c.origen = 'noche'
         and c.noche = coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date)
   where (s.encendida or s.en_prueba_item is not null) and coalesce(s.es_pruebas, false) = false and nullif(btrim(s.codigo_erp10), '') is not null
     and not exists (select 1 from public.conta_alta_bloque_item i where (i.company_id = s.company_id or i.id = s.en_prueba_item) and i.estado in ('pendiente', 'en_curso'))
     and (exists (select 1 from public.conta_erp10_vinculo v where v.company_id = s.company_id and v.modo = 'estimacion')
          or exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = s.company_id))
     and (c.id is null or (c.estado = 'no_se_pudo' and c.intento < 3))
   order by s.company_id;
$$;
revoke all on function public.conta_erp10_cuadre_pendientes(date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_pendientes(date) to service_role;

create or replace function public.conta_erp10_cuadre_reservar(p_noche date default null, p_company uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_noche date := coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date);
  v_p record;
  v_r public.conta_erp10_cuadre_reserva;
begin
  if p_company is not null then
    select s.company_id, s.account_id, s.codigo_erp10 into v_p
      from public.conta_erp10_salida_empresa s where s.company_id = p_company and (s.encendida or s.en_prueba_item is not null) and nullif(btrim(s.codigo_erp10), '') is not null
         and not exists (select 1 from public.conta_alta_bloque_item i where (i.company_id = s.company_id or i.id = s.en_prueba_item) and i.estado in ('pendiente', 'en_curso'));
    if v_p.company_id is null then return null; end if;
    insert into public.conta_erp10_cuadre_reserva as r (company_id, account_id, noche, desde, intentos)
    values (v_p.company_id, v_p.account_id, v_noche, now(), 1)
    on conflict (company_id) do update set desde = now(), intentos = case when r.noche = v_noche then r.intentos else 1 end, noche = v_noche where r.desde < now() - interval '10 minutes'
    returning * into v_r;
    if v_r.company_id is null then return null; end if;
    return jsonb_build_object('company_id', v_p.company_id, 'account_id', v_p.account_id, 'codigo_erp10', v_p.codigo_erp10, 'noche', v_noche, 'intento', 1);
  end if;

  for v_p in
    select p.company_id, p.account_id, p.codigo_erp10, p.intentos
      from public.conta_erp10_cuadre_por_cuadrar(v_noche) p
      left join public.conta_erp10_cuadre_reserva r on r.company_id = p.company_id
     where r.company_id is null or r.desde < now() - interval '10 minutes'
     order by p.company_id
  loop
    select * into v_r from public.conta_erp10_cuadre_reserva where company_id = v_p.company_id;
    -- Una reserva cortada de esta noche (nunca llegó a guardar) cuenta como un intento; a la tercera, la noche queda «no_se_pudo».
    if v_r.company_id is not null and v_r.noche = v_noche and v_r.desde < now() - interval '10 minutes' and v_r.intentos >= 3 then
      perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', v_p.company_id, 'noche', v_noche, 'estado', 'no_se_pudo',
        'motivo', 'La pasada se cortó tres veces seguidas (tiempo agotado o caída de la función).', 'intento', 3));
      delete from public.conta_erp10_cuadre_reserva where company_id = v_p.company_id;
      continue;
    end if;
    insert into public.conta_erp10_cuadre_reserva as r (company_id, account_id, noche, desde, intentos)
    values (v_p.company_id, v_p.account_id, v_noche, now(), 1)
    on conflict (company_id) do update set
      intentos = case when r.noche = v_noche then r.intentos + 1 else 1 end, noche = v_noche, desde = now()
      where r.desde < now() - interval '10 minutes'
    returning * into v_r;
    if v_r.company_id is null then continue; end if;
    return jsonb_build_object('company_id', v_p.company_id, 'account_id', v_p.account_id, 'codigo_erp10', v_p.codigo_erp10, 'noche', v_noche, 'intento', greatest(v_p.intentos, v_r.intentos - 1) + 1);
  end loop;
  return null;
end;
$$;
comment on function public.conta_erp10_cuadre_reservar(date, uuid) is
  'CN2a · Reserva (10 min) la siguiente empresa sin su noche cerrada, o la pedida (cuadrar ahora). Una reserva cortada cuenta como intento; a la tercera, no_se_pudo. ALT7b: también las salidas en prueba.';
revoke all on function public.conta_erp10_cuadre_reservar(date, uuid) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_reservar(date, uuid) to service_role;
