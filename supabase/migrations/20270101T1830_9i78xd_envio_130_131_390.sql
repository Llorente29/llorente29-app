-- supabase/migrations/20270101T1830_9i78xd_envio_130_131_390.sql
--
-- EL 130, EL 131 Y EL 390, POR EL MISMO ENVÍO A HACIENDA que ya usan el 303, el 111 y el 115. No enciende nada: la conexión con Hacienda sigue
-- cerrada, y no toca ninguna fila.
--
-- El 390 ya tiene su declaración en tax_return: solo hay que dejarlo pasar. El 130 y el 131 se revisan en conta_modelo_fraccionado, y la
-- confirmación de un solo uso, el uso del certificado y el registro de Hacienda van con una declaración de tax_return. Por eso, al ir a
-- presentarlos, su declaración se crea ahí con lo revisado, y al quedar presentada se apunta también en conta_modelo_fraccionado.
--
--   conta_modelo_envio_declaracion(empresa, modelo, año, trimestre, casillas, tipo, IBAN, detalle)   nueva [la persona, desde la pantalla]
--     Con el 130 o el 131 revisado y sin cambios, deja su declaración lista y devuelve cuál es. Se niega si falta algo que haría presentar mal:
--     a ingresar sin domiciliar (no se pide NRC), una cuenta que no es de la empresa, el 130 sin los trimestres anteriores (la casilla 05 saldría
--     de menos) o antes de que acabe el trimestre.
--   _conta_impuesto_envio_en_marcha(declaración)   nueva: ¿ha salido un envío hace menos de 5 minutos y no se sabe cómo acabó?
--   _conta_modelo_envio_guarda()   nueva, disparador de conta_modelo_fraccionado: mientras se manda no se cambia, y lo presentado a Hacienda desde
--     Sumied no se deshace (se corrige con una complementaria).
--     Si no salió y cambia, quita su declaración sin presentar y deja en el modelo lo que pasó.
--   conta_impuesto_envio_preparar   admite los tres modelos, cada uno con sus datos.
--   conta_impuesto_presentada y conta_impuesto_justificante_guardar   en el 130 y el 131 lo apuntan además en su modelo, con el PDF.
--   conta_modelo_fraccionado.envio_detalle   columna nueva, vacía: lo que el fichero del 131 lleva además de las casillas.
--   conta_modelo_fraccionado.envios   columna nueva, vacía: los intentos de presentarlo que no salieron.
-- cambia: public.conta_modelo_fraccionado · prueba: supabase/staging/sql/20270101_envio_130_131_390_prueba.sql
-- cambia: public.conta_impuesto_envio_preparar(uuid,uuid,uuid) · prueba: supabase/staging/sql/20270101_envio_130_131_390_prueba.sql
-- cambia: public.conta_impuesto_presentada(uuid,uuid,uuid,text,text,text,timestamptz,jsonb) · prueba: supabase/staging/sql/20270101_envio_130_131_390_prueba.sql
-- cambia: public.conta_impuesto_justificante_guardar(uuid,text,text,bigint) · prueba: supabase/staging/sql/20270101_envio_130_131_390_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20270101T1830_9i78xd_envio_130_131_390.down.sql
alter table public.conta_modelo_fraccionado add column if not exists envio_detalle jsonb;
alter table public.conta_modelo_fraccionado add column if not exists envios jsonb;
comment on column public.conta_modelo_fraccionado.envios is
  'Lo que pasó al intentar presentarlo desde Sumied y no salió (cuándo, quién y qué contestó Hacienda). Se guarda al volver a borrador o al apuntarlo presentado fuera.';
comment on column public.conta_modelo_fraccionado.envio_detalle is
  'Solo el 131: las actividades con sus módulos, que el fichero de Hacienda lleva además de las casillas. Lo guarda la pantalla al ir a presentarlo desde Sumied.';

create or replace function public._conta_impuesto_envio_en_marcha(p_return uuid)
returns boolean language sql stable security definer set search_path = public as $$
  -- La nota del envío se cierra con cualquier respuesta apuntada después (también «no se ha enviado»).
  select coalesce((select max(e.at) from public.tax_return_event e where e.tax_return_id = p_return and e.kind = 'note' and e.detail ? 'envio') > now() - interval '5 minutes', false)
     and not exists (select 1 from public.tax_return_event e where e.tax_return_id = p_return and e.kind = 'aeat_call' and e.aeat_service in ('present', 'query')
                        and e.at >= (select max(n.at) from public.tax_return_event n where n.tax_return_id = p_return and n.kind = 'note' and n.detail ? 'envio'))
$$;
comment on function public._conta_impuesto_envio_en_marcha(uuid) is 'Si esta declaración se está mandando ahora a Hacienda: salió hace menos de 5 minutos y aún no se ha apuntado cómo acabó.';
revoke all on function public._conta_impuesto_envio_en_marcha(uuid) from public, anon, authenticated;
grant execute on function public._conta_impuesto_envio_en_marcha(uuid) to service_role;

create or replace function public.conta_modelo_envio_declaracion(p_company uuid, p_modelo text, p_ejercicio integer, p_trimestre integer, p_casillas jsonb, p_tipo text,
                                                                 p_iban text default null, p_detalle jsonb default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_periodo text := p_trimestre || 'T';
  v_iban text := upper(regexp_replace(coalesce(p_iban, ''), '\s', '', 'g'));
  m public.conta_modelo_fraccionado; r public.tax_return; v_res numeric; v_banco uuid; v_faltan text; v_clase text; z record;
begin
  if not public._acc_empresa_ok(p_company) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_modelo is null or p_modelo not in ('130', '131') or p_trimestre is null or p_trimestre not between 1 and 4 then
    raise exception 'Es el 130 o el 131 de un trimestre (1 a 4).' using errcode = '22023';
  end if;
  -- Siempre en este orden: la declaración y después el modelo (como el envío).
  select * into r from public.tax_return where company_id = p_company and form_code = p_modelo and fiscal_year = p_ejercicio and period = v_periodo and sequence = 1 for update;
  select * into m from public.conta_modelo_fraccionado where account_id = v_account and company_id = p_company and modelo = p_modelo and ejercicio = p_ejercicio and trimestre = p_trimestre for update;
  if m.estado is distinct from 'revisado' then
    raise exception 'Antes de presentar %, alguien tiene que revisarlo.', public._conta_modelo_nombre(p_modelo, p_ejercicio, p_trimestre) using errcode = '22023';
  end if;
  if p_casillas is distinct from m.casillas then
    raise exception 'Los libros han cambiado desde que se revisó: vuelve a borrador, mira lo que ha cambiado y revísalo otra vez.' using errcode = '23514';
  end if;
  if r.id is not null and r.status not in ('pending', 'draft', 'reviewed') then
    raise exception 'Ya consta «%» en Sumied: no se manda otra vez.', public.conta_impuesto_estado_texto(r.status) using errcode = '22023';
  end if;
  if r.id is not null and public._conta_impuesto_envio_en_marcha(r.id) then
    raise exception 'Esta declaración ya se está mandando a Hacienda. Espera a que conteste antes de repetir.' using errcode = '55006';
  end if;
  if v_hoy < (make_date(p_ejercicio, p_trimestre * 3, 1) + interval '1 month')::date then
    raise exception 'El % no ha terminado: se presenta a partir del %.', v_periodo, to_char(make_date(p_ejercicio, p_trimestre * 3, 1) + interval '1 month', 'DD/MM/YYYY') using errcode = '22023';
  end if;

  v_res := (m.casillas ->> case p_modelo when '130' then '19' else '15' end)::numeric;
  if v_res > 0 and p_tipo is distinct from 'U' then
    raise exception 'Desde Sumied, el % a ingresar se presenta domiciliado: pon la cuenta o sube su fichero en la web de Hacienda.', p_modelo using errcode = '22023';
  end if;
  if v_res <= 0 and p_tipo is distinct from (case when v_res < 0 and p_trimestre < 4 then 'B' else 'N' end) then
    raise exception 'El tipo de declaración no casa con el resultado (% €).', translate(to_char(v_res, 'FM999G999G990D00'), ',.', '.,') using errcode = '22023';
  end if;
  if v_res > 0 then
    select t.id into v_banco from public.treasury_account t
     where t.account_id = v_account and t.company_id = p_company and t.kind = 'bank' and t.is_active and upper(regexp_replace(t.iban, '\s', '', 'g')) = v_iban
     order by t.is_default desc, t.created_at limit 1;
    if v_banco is null then
      raise exception 'Esa cuenta no está entre los bancos de la empresa. Añádela en sus bancos para domiciliarlo desde Sumied, o sube su fichero en la web de Hacienda.' using errcode = '22023';
    end if;
  end if;

  if p_modelo = '130' then
    -- La casilla 05 descuenta lo ya pagado en el año: sin los trimestres anteriores se pagaría de más. Lo de antes de empezar la actividad no se presentó.
    select string_agg(q || 'T', ', ' order by q) into v_faltan
      from generate_series(1, p_trimestre - 1) q
     where not exists (select 1 from public.conta_modelo_fraccionado a where a.company_id = p_company and a.modelo = '130' and a.ejercicio = p_ejercicio and a.trimestre = q and a.estado = 'presentado')
       and coalesce((select bool_or(a.started_on is null or a.started_on < (make_date(p_ejercicio, q * 3, 1) + interval '1 month')::date)
                       from public.company_activity a where a.company_id = p_company), true);
    if v_faltan is not null then
      raise exception 'En Sumied faltan los 130 presentados de % (%): sin ellos la casilla 05 no descuenta lo ya pagado. Apúntalos antes con «Presentado fuera de Sumied».', p_ejercicio, v_faltan using errcode = '22023';
    end if;
  elsif p_detalle is null or jsonb_typeof(p_detalle -> 'actividades') is distinct from 'array' then
    raise exception 'Falta el detalle de las actividades del 131.' using errcode = '22023';
  end if;
  update public.conta_modelo_fraccionado
     set envio_detalle = case when p_modelo = '131' then jsonb_build_object('actividades', p_detalle->'actividades', 'detalle', p_detalle->'detalle',
                                                                            'ingresosSinDatosBase', p_detalle->'ingresosSinDatosBase', 'tramoDeduccion', p_detalle->'tramoDeduccion') end
   where id = m.id;

  -- El 130 y el 131 vencen igual (RIRPF, art. 110.1): una sola regla.
  select * into z from public._conta_crm_plazo_por_regla('130', 'quarterly', p_ejercicio, v_periodo);
  if p_tipo = 'U' and (z.domiciliacion is null or v_hoy > z.domiciliacion) then
    raise exception 'Ya no se puede domiciliar% y desde Sumied el % a ingresar solo se presenta domiciliado: descarga el fichero y súbelo en la web de Hacienda.',
      coalesce(' (era hasta el ' || to_char(z.domiciliacion, 'DD/MM/YYYY') || ')', ''), p_modelo using errcode = '22023';
  end if;
  v_clase := case p_tipo when 'U' then 'to_pay' when 'B' then 'to_offset' else 'zero' end;
  if r.id is null then
    insert into public.tax_return (account_id, company_id, obligation_id, form_code, fiscal_year, cadence, period, due_date, due_date_direct_debit, due_provisional, status,
                                   result_kind, amount, payment_mode, payment_treasury_account_id, calculated_at, reviewed_at, reviewed_by_name)
    values (v_account, p_company, (select o.id from public.tax_obligation o where o.company_id = p_company and o.form_code = p_modelo and o.cadence = 'quarterly' and o.active order by o.valid_from desc nulls last limit 1),
            p_modelo, p_ejercicio, 'quarterly', v_periodo, z.presentacion, z.domiciliacion, z.provisional, 'reviewed',
            v_clase, case v_clase when 'zero' then 0 else abs(v_res) end, case when p_tipo = 'U' then 'direct_debit' end, v_banco, now(), m.revisado_en, m.revisado_por_nombre)
    returning * into r;
  else
    if r.status = 'pending' then update public.tax_return set status = 'draft' where id = r.id; end if;
    update public.tax_return
       set status = 'reviewed', due_date = z.presentacion, due_date_direct_debit = z.domiciliacion, due_provisional = z.provisional,
           result_kind = v_clase, amount = case v_clase when 'zero' then 0 else abs(v_res) end, payment_mode = case when p_tipo = 'U' then 'direct_debit' end,
           payment_treasury_account_id = v_banco, calculated_at = now(), reviewed_at = m.revisado_en, reviewed_by_name = m.revisado_por_nombre, updated_at = now()
     where id = r.id;
    delete from public.tax_return_box where tax_return_id = r.id;
  end if;
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, origin)
  select r.id, v_account, p_company, c.key, (c.value #>> '{}')::numeric, 'calculated' from jsonb_each(m.casillas) c where c.key ~ '^[0-9]{2}$';
  return r.id;
end $$;
comment on function public.conta_modelo_envio_declaracion(uuid, text, integer, integer, jsonb, text, text, jsonb) is
  'Antes de mandar a Hacienda un 130 o un 131 revisado: deja su declaración en tax_return con sus casillas, su resultado y su cuenta, y devuelve cuál es. No manda nada.';
revoke all on function public.conta_modelo_envio_declaracion(uuid, text, integer, integer, jsonb, text, text, jsonb) from public, anon;
grant execute on function public.conta_modelo_envio_declaracion(uuid, text, integer, integer, jsonb, text, text, jsonb) to authenticated, service_role;

create or replace function public._conta_modelo_envio_guarda()
returns trigger language plpgsql security definer set search_path = public as $$
declare r public.tax_return;
begin
  if new.estado is not distinct from old.estado and new.casillas is not distinct from old.casillas then return new; end if;
  select * into r from public.tax_return where company_id = old.company_id and form_code = old.modelo and fiscal_year = old.ejercicio and period = old.trimestre || 'T' and sequence = 1;
  if r.id is null then return new; end if;
  if old.estado = 'presentado' and new.estado <> 'presentado' and r.filed_via = 'sumied' then
    raise exception 'Este % se presentó a Hacienda desde Sumied: no se deshace. Si hay que corregirlo, se presenta una complementaria.', old.modelo using errcode = '23514';
  end if;
  if r.filed_via is not null then return new; end if;
  -- El envío bloquea la declaración y después el modelo; aquí es al revés, así que no se espera: si está cogida, es que se está mandando.
  begin
    perform 1 from public.tax_return where id = r.id for update nowait;
  exception when lock_not_available then
    raise exception 'Este % se está mandando ahora a Hacienda. Espera a que conteste antes de cambiarlo.', old.modelo using errcode = '55006';
  end;
  if public._conta_impuesto_envio_en_marcha(r.id) then
    raise exception 'Este % se está mandando ahora a Hacienda. Espera a que conteste antes de cambiarlo.', old.modelo using errcode = '55006';
  end if;
  -- No salió desde Sumied y el modelo cambia (vuelve a borrador o se apunta presentado fuera): su declaración ya no dice la verdad y se quita.
  -- Lo que pasó al mandarla se queda en el modelo; los usos del certificado, en su registro.
  new.envios := nullif(coalesce(old.envios, '[]'::jsonb) || coalesce((
    select jsonb_agg(jsonb_build_object('cuando', e.at, 'quien', e.by_name, 'que', e.kind, 'resultado', e.result, 'mensaje', e.message, 'detalle', e.detail) order by e.at)
      from public.tax_return_event e where e.tax_return_id = r.id and (e.kind = 'aeat_call' or e.detail ? 'envio')), '[]'::jsonb), '[]'::jsonb);
  delete from public.tax_return where id = r.id;
  return new;
end $$;
comment on function public._conta_modelo_envio_guarda() is 'El 130 y el 131 no cambian mientras se mandan a Hacienda y lo presentado desde Sumied no se deshace. Si no salió y cambian, se quita su declaración sin presentar.';
revoke all on function public._conta_modelo_envio_guarda() from public, anon, authenticated;
create or replace trigger conta_modelo_envio_guarda before update of estado, casillas on public.conta_modelo_fraccionado
  for each row execute function public._conta_modelo_envio_guarda();

-- Las de antes, guardadas tal cual para la vuelta atrás.
select public._respaldar_funcion('public.conta_impuesto_envio_preparar(uuid,uuid,uuid)', '20270101T1830_9i78xd_envio_130_131_390');
select public._respaldar_funcion('public.conta_impuesto_presentada(uuid,uuid,uuid,text,text,text,timestamptz,jsonb)', '20270101T1830_9i78xd_envio_130_131_390');
select public._respaldar_funcion('public.conta_impuesto_justificante_guardar(uuid,text,text,bigint)', '20270101T1830_9i78xd_envio_130_131_390');

create or replace function public.conta_impuesto_envio_preparar(p_return uuid, p_user uuid, p_confirmation uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.tax_return; t public.tax_certificate_confirmation; m public.conta_modelo_fraccionado; c public.company; v_datos jsonb; v_casillas jsonb; v_coma int;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select * into r from public.tax_return where id = p_return and form_code in ('303', '111', '115', '130', '131', '390') for update;
  if r.id is null then raise exception 'Esa declaración no está.' using errcode = 'P0002'; end if;
  if not public.conta_impuesto_gestiona(p_user, r.company_id) then
    raise exception 'No puedes presentar los impuestos de esta empresa.' using errcode = '42501';
  end if;
  select * into t from public.tax_certificate_confirmation where id = p_confirmation;
  if t.id is null or t.user_id is distinct from p_user or t.action <> 'file' or t.tax_return_id is distinct from r.id then
    raise exception 'Esa confirmación no es para presentar esta declaración. Vuelve a pulsar y confirmar.' using errcode = '42501';
  end if;
  if t.used_at is not null or t.expires_at <= now() then
    raise exception 'Esa confirmación ya se usó o ha caducado (dura 5 minutos). Vuelve a pulsar y confirmar.' using errcode = '22023';
  end if;
  if r.status <> 'reviewed' then
    raise exception 'Antes de presentar, alguien tiene que revisarla: está «%».', public.conta_impuesto_estado_texto(r.status) using errcode = '22023';
  end if;
  if r.result_kind = 'to_pay' and r.payment_mode = 'direct_debit' and (r.due_date_direct_debit is null or v_hoy > r.due_date_direct_debit) then
    raise exception 'Está domiciliado y ese plazo ya pasó%: quita la domiciliación.',
      coalesce(' (era hasta el ' || to_char(r.due_date_direct_debit, 'DD/MM') || ')', '') using errcode = '22023';
  end if;
  if r.form_code in ('111', '115', '130', '131') and r.result_kind = 'to_pay' and r.payment_mode is distinct from 'direct_debit' then
    raise exception 'Desde Sumied, el % a ingresar se presenta domiciliado: elige en qué banco o sube su fichero en la web de Hacienda.', r.form_code using errcode = '22023';
  end if;
  if r.form_code = '390' and v_hoy <= make_date(r.fiscal_year, 12, 31) then
    raise exception 'El año % no ha terminado: su 390 se presenta a partir del 1 de enero.', r.fiscal_year using errcode = '22023';
  end if;

  if r.form_code = '303' then
    v_datos := public.conta_impuesto_303_fichero(r.id);
  elsif r.form_code = '390' then
    v_datos := public.conta_impuesto_390_fichero(r.id, p_user) || jsonb_build_object('periodo', r.period);
  elsif r.form_code in ('111', '115') then
    v_datos := public.conta_impuesto_retenciones_fichero(r.id);
  else
    -- El 130 y el 131: lo que se manda es lo que sigue revisado, no lo que se confirmó hace un rato.
    select * into m from public.conta_modelo_fraccionado
     where company_id = r.company_id and modelo = r.form_code and ejercicio = r.fiscal_year and trimestre = left(r.period, 1)::int for update;
    select jsonb_object_agg(box, value) into v_casillas from public.tax_return_box where tax_return_id = r.id and value is not null;
    if m.estado is distinct from 'revisado' or m.casillas is distinct from v_casillas then
      raise exception 'El % ha cambiado desde que lo confirmaste. Revísalo y vuelve a presentarlo.', r.form_code using errcode = '22023';
    end if;
    select * into c from public.company where id = r.company_id;
    v_coma := position(',' in c.legal_name);
    if v_coma = 0 or btrim(left(c.legal_name, v_coma - 1)) = '' or btrim(substr(c.legal_name, v_coma + 1)) = '' then
      raise exception 'El nombre de la empresa tiene que estar escrito «APELLIDOS, NOMBRE» para el %: ahora es «%». Corrígelo en su ficha.', r.form_code, c.legal_name using errcode = '22023';
    end if;
    v_datos := jsonb_build_object('ejercicio', r.fiscal_year, 'periodo', r.period, 'nif', upper(regexp_replace(c.tax_id, '[\s.-]', '', 'g')), 'nombre', btrim(left(c.legal_name, v_coma - 1)), 'nombre_pila', btrim(substr(c.legal_name, v_coma + 1)),
      'tipo', case r.result_kind when 'to_pay' then 'U' when 'to_offset' then 'B' else 'N' end,
      'iban', (select upper(regexp_replace(b.iban, '\s', '', 'g')) from public.treasury_account b where b.id = r.payment_treasury_account_id and b.company_id = r.company_id),
      'casillas', v_casillas, 'detalle', m.envio_detalle);
  end if;

  if public._conta_impuesto_envio_en_marcha(r.id) then
    raise exception 'Esta declaración ya se está mandando a Hacienda. Espera a que conteste antes de repetir.' using errcode = '55006';
  end if;
  insert into public.tax_return_event (tax_return_id, account_id, company_id, by_user, by_name, kind, message, detail)
  values (r.id, r.account_id, r.company_id, p_user, public.conta_impuesto_nombre_de(p_user), 'note',
          'Se manda a Hacienda el ' || r.form_code || ' del ' || r.period || '/' || r.fiscal_year || '.', jsonb_build_object('envio', p_confirmation));
  return v_datos || jsonb_build_object('modelo', r.form_code, 'declaracion', r.id, 'empresa', r.company_id, 'cuenta', r.account_id);
end $$;
comment on function public.conta_impuesto_envio_preparar(uuid, uuid, uuid) is
  'Antes de mandar un 303, 111, 115, 130, 131 o 390 a Hacienda: comprueba persona, confirmación, estado, plazo y que no haya otro envío en marcha, lo apunta y da los datos del fichero. La llama conta-hacienda.';

create or replace function public.conta_impuesto_presentada(p_return uuid, p_user uuid, p_use uuid, p_csv text, p_justificante text, p_expediente text, p_fecha timestamptz, p_respuesta jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.tax_return; u public.tax_certificate_use; c public.tax_certificate; v_nombre text := public.conta_impuesto_nombre_de(p_user);
begin
  select * into r from public.tax_return where id = p_return for update;
  if r.id is null then raise exception 'Esa declaración no está.' using errcode = 'P0002'; end if;
  select * into u from public.tax_certificate_use where id = p_use;
  if u.id is null or u.user_id is distinct from p_user or u.action <> 'file' or u.tax_return_id is distinct from r.id then
    raise exception 'Ese uso del certificado no es de esta persona para presentar esta declaración.' using errcode = '42501';
  end if;
  if p_csv is null or p_csv !~ '^[A-Z0-9]{16}$' then raise exception 'Hacienda no ha dado un CSV válido: no se apunta como presentada.' using errcode = '22023'; end if;
  if r.status <> 'reviewed' then raise exception 'Esta declaración está «%».', public.conta_impuesto_estado_texto(r.status) using errcode = '22023'; end if;
  select * into c from public.tax_certificate where id = u.certificate_id;
  update public.tax_return
     set status = 'filed', filed_at = coalesce(p_fecha, now()), filed_by = p_user, filed_by_name = v_nombre, filed_via = 'sumied',
         presenter_kind = case when c.owner_account_id = r.account_id then 'company' else 'advisor' end, certificate_id = c.id,
         aeat_csv = p_csv, aeat_receipt_number = p_justificante, updated_at = now()
   where id = r.id;
  if r.form_code in ('130', '131') then
    update public.conta_modelo_fraccionado m
       set estado = 'presentado', origen = 'sumied', presentado_el = (coalesce(p_fecha, now()) at time zone 'Europe/Madrid')::date, presentado_en = now(), presentado_por_nombre = v_nombre,
           justificante = case when p_justificante ~ '^[0-9]{13}$' then p_justificante end, csv = p_csv,
           tipo_declaracion = case r.result_kind when 'to_pay' then 'U' when 'to_offset' then 'B' else 'N' end,
           iban = (select upper(regexp_replace(b.iban, '\s', '', 'g')) from public.treasury_account b where b.id = r.payment_treasury_account_id),
           casillas = (select jsonb_object_agg(x.box, x.value) from public.tax_return_box x where x.tax_return_id = r.id and x.value is not null), cambiado_en = now()
     where m.company_id = r.company_id and m.modelo = r.form_code and m.ejercicio = r.fiscal_year and m.trimestre = left(r.period, 1)::int;
  end if;
  insert into public.tax_return_event (tax_return_id, account_id, company_id, by_user, by_name, kind, aeat_service, result, message, detail)
  values (r.id, r.account_id, r.company_id, p_user, v_nombre, 'aeat_call', 'present', 'ok',
          'Presentado. Justificante ' || coalesce(p_justificante, '—') || '.',
          jsonb_build_object('expediente', p_expediente, 'csv_cola', right(p_csv, 4), 'respuesta', coalesce(p_respuesta, '{}')));
  return jsonb_build_object('ok', true, 'mensaje', 'Presentado el ' || r.form_code || ' del ' || r.period || '/' || r.fiscal_year ||
                            '. Justificante ' || coalesce(p_justificante, '—') || ', CSV ' || p_csv || '.');
end $$;

create or replace function public.conta_impuesto_justificante_guardar(p_return uuid, p_ruta text, p_huella text, p_tamano bigint)
returns jsonb language plpgsql security definer set search_path = public, storage as $$
declare r public.tax_return; v_tam bigint; v_tipo text;
begin
  select * into r from public.tax_return where id = p_return for update;
  if r.id is null then raise exception 'Esa declaración no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(r.company_id) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, guarda el justificante.' using errcode = '42501';
  end if;
  if r.status not in ('filed', 'booked', 'paid', 'offset', 'refunded') then
    raise exception 'El justificante va con una declaración presentada, y esta está «%».', public.conta_impuesto_estado_texto(r.status) using errcode = '22023';
  end if;
  if p_ruta is null or p_ruta <> r.account_id::text || '/impuestos/' || r.id::text || '/' || p_huella || '.pdf' or p_huella !~ '^[0-9a-f]{64}$' then
    raise exception 'El justificante tiene que estar en la carpeta de esta declaración, con su huella de nombre.' using errcode = '22023';
  end if;
  if r.receipt_document_path is not null then
    if r.receipt_document_path = p_ruta then return jsonb_build_object('ok', true, 'ruta', p_ruta, 'mensaje', 'El justificante ya estaba guardado.'); end if;
    raise exception 'Esta declaración ya tiene su justificante: no se cambia.' using errcode = '22023';
  end if;
  select (o.metadata->>'size')::bigint, o.metadata->>'mimetype' into v_tam, v_tipo
    from storage.objects o where o.bucket_id = 'conta-documentos' and o.name = p_ruta;
  if v_tam is null then raise exception 'El justificante no ha llegado: vuelve a subirlo.' using errcode = 'P0002'; end if;
  if v_tam <> p_tamano or coalesce(v_tipo, 'application/pdf') <> 'application/pdf' then
    raise exception 'El fichero subido no es el justificante que se esperaba (tamaño o tipo distintos).' using errcode = '22023';
  end if;
  update public.tax_return set receipt_document_path = p_ruta, updated_at = now() where id = r.id;
  if r.form_code in ('130', '131') then
    -- El mismo PDF, en su pantalla. Si ya subieron uno de esta presentación, se queda el suyo.
    update public.conta_modelo_fraccionado m
       set documento_ruta = p_ruta, documento_nombre = r.form_code || '_' || r.fiscal_year || '_' || r.period || '.pdf', documento_sha256 = p_huella, documento_bytes = p_tamano::int,
           documento_subido_en = now(), documento_subido_por_nombre = 'Hacienda', cambiado_en = now()
     where m.company_id = r.company_id and m.modelo = r.form_code and m.ejercicio = r.fiscal_year and m.trimestre = left(r.period, 1)::int and m.estado = 'presentado'
       and m.csv = r.aeat_csv and (m.documento_ruta is null or m.documento_subido_en < m.presentado_en);
  end if;
  return jsonb_build_object('ok', true, 'ruta', p_ruta, 'mensaje', 'Guardado el justificante del ' || r.form_code || ' del ' || r.period || '/' || r.fiscal_year || '.');
end $$;
