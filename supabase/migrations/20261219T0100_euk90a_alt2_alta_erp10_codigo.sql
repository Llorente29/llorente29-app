-- supabase/migrations/20261219T0100_euk90a_alt2_alta_erp10_codigo.sql
--
-- ALT2 · El alta de un autónomo en Sumied con solo su código de ERP10: la ESCRITURA (especificación ALT_especificacion.md §2.2–2.4 y §3).
-- SOLO AÑADE una función. No cambia ninguna tabla, ninguna fila ni ninguna función que exista. Nada en el camino del pedido.
--
--   conta_alta_erp10_codigo(p_despacho uuid, p_propuesta jsonb, p_quien uuid) → jsonb
--
-- La llama solo el servidor (service_role) desde la edge function conta-erp10-alta (ALT3), que ya comprobó con quien llama que es
-- administrador del despacho y que no es la demo; aquí se vuelve a comprobar con p_quien (las claves no se fían de nadie).
-- Todo en una transacción: o entra la empresa entera o no entra nada.
--
-- p_propuesta = la propuesta de ALT1 (proponerAlta, _shared/erp10Alta.ts) más lo que eligió quien da de alta:
--   { ok, ficha{legal_name, trade_name, tax_id, poblacion, provincia}, perfil{puede_elegir_simplificada, …},
--     actividades[{erp10_number, erp10_epigrafe, description, iae_code, kind, started_on, ended_on, income_group,
--                  expense_group, vat_regime, is_main}], salida{codigo_erp10},
--     elegido{ codigo, regimen 'simplificada'|'normal', modelos[], territorio, atar_empresa? } }
--
-- Qué escribe (todo en el despacho p_despacho):
--   company (autónomo, setup_step 'hecho') · company_tax_profile (directa_normal/simplificada, pymes, 8 dígitos, trimestral, sin SII)
--   · company_activity (una por cada actividad de ERP10, con erp10_number = Codigo) · account_connector (scope company, conector erp10,
--   external_account_id = código, connected) · conta_erp10_salida_empresa (encendida, libro_sola FALSE: nada sale solo a ERP10)
--   · conta_despacho_empresa (completa la fila «Solo en ERP10» de ese código, o crea una con origen 'erp10').
-- Qué NO escribe: dirección de calle, teléfonos, correos; ni al cliente (party) si no existe (eso es del CRM).
--
-- Frenos (devuelve {hecho:false, freno:N, texto}; no escribe):
--   1 · el código ya tiene empresa en el despacho  →  «Ya está: <código> es <nombre>.» (+ company_id para abrirla)
--   2 · el NIF ya está en una empresa de la cuenta →  pregunta (company_id). Con elegido.atar_empresa = esa empresa, SOLO completa
--       conexión, salida y fila del despacho, sin tocar su ficha, su perfil ni sus actividades.
--   El freno 1 mira también la conexión y la salida de otras empresas de la cuenta (no solo la fila del despacho).
--   CONTRATO con ALT1/ALT3: ALT1 pone el NIF repetido como freno (ok=false, ficha vacía). Cuando la persona dice «sí, atarla», ALT3 recalcula
--   la propuesta SIN ese aviso (ok=true, con ficha) y llama con elegido.atar_empresa. Al atar se exige ok=true: con módulos (3), sin CIF (5) o
--   NIF distinto en la lista E7b (6) la propuesta no es ok y no se ata. `elegido.nif` solo sirve para localizar la empresa si la ficha viniera vacía.
--   elegido.codigo tiene que ser igual a salida.codigo_erp10.
-- Errores (excepción, en palabras): no es administrador del despacho, régimen o territorio sin elegir, simplificada con más de
--   600.000 €, modelo desconocido, actividad sin epígrafe del catálogo, ninguna actividad, código de ERP10 mal escrito.
-- Pasarla dos veces no duplica nada: la segunda dice «Ya está» (freno 1).
--
-- Vuelta atrás: supabase/vuelta-atras/20261219T0100_euk90a_alt2_alta_erp10_codigo.down.sql
-- Prueba (rollback): supabase/staging/sql/20261219_alt2_alta_erp10_codigo_prueba.sql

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
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, libro_sola, cambiado_por, cambiado_por_nombre)
  values (v_company, p_despacho, true, v_codigo, 8, v_hoy, false, p_quien, v_nombre_quien)
  on conflict (company_id) do update set encendida = true;   -- una salida que ya existía con ese código se enciende (libro_sola no se toca)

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
  return jsonb_build_object('hecho', true, 'company_id', v_company, 'atada', v_atando, 'actividades', v_n_act, 'cliente_enlazado', v_party is not null,
    'texto', case when v_atando then 'Atada: ' || v_nombre || ' es el código ' || v_codigo || '.'
                  else 'Dada de alta: ' || v_codigo || ' · ' || v_nombre || ' · ' || v_n_act || ' actividad' || case when v_n_act = 1 then '' else 'es' end || '.' end);
end $$;
comment on function public.conta_alta_erp10_codigo(uuid, jsonb, uuid) is
  'ALT2 · Da de alta un autónomo del despacho con solo su código de ERP10 (ficha, perfil, actividades, conexión, salida y fila del despacho) en una transacción. Solo service_role.';
revoke all on function public.conta_alta_erp10_codigo(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.conta_alta_erp10_codigo(uuid, jsonb, uuid) to service_role;
