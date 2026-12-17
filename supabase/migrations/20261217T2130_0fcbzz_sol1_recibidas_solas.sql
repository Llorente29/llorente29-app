-- supabase/migrations/20261217T2130_0fcbzz_sol1_recibidas_solas.sql
-- cambia: public._conta_facturas_apuntar_todas() · prueba: supabase/staging/sql/20261217_0fcbzz_sol1_recibidas_solas_prueba.sql
-- cambia: public.conta_estimacion_guardar(uuid,text,uuid,text,uuid,jsonb,text) · prueba: supabase/staging/sql/20261217_0fcbzz_sol1_recibidas_solas_prueba.sql
-- cambia: public.conta_apuntada_sola_deshacer(uuid,text) · prueba: supabase/staging/sql/20261217_0fcbzz_sol1_recibidas_solas_prueba.sql
--
-- SOL1 (17/12) · Un autónomo en estimación guarda SOLO, en sus libros, las facturas recibidas seguras de proveedores
-- conocidos; las dudosas se quedan en «Por revisar» con su motivo. Diseño: Opus, 17/12 (SOL1_especificacion.md); Julio,
-- 17/12: «Si, hazlo». Con el MISMO interruptor de las sociedades (company_purchase_setting.post_safe_invoices), APAGADO de
-- serie: esta tanda no enciende ninguna empresa.
--
--   1. _conta_estimacion_guardar_interna: lo que hacía conta_estimacion_guardar, sacado sin la comprobación de sesión
--      (_conta_estimacion_empresa exige una persona); conta_estimacion_guardar pasa a comprobar y llamarla (CAMBIA EN CALIENTE,
--      misma firma, mismo resultado).
--   2. _conta_estimacion_recibida_segura(factura) → jsonb: pura lectura; {segura, motivo, grupo, actividad, porque}.
--   3. _conta_estimacion_recibidas_solas(empresa) → jsonb: guarda las seguras, anota las dudosas; cada factura en su bloque.
--   4. _conta_facturas_apuntar_todas() (CAMBIA EN CALIENTE, misma firma): una empresa en estimación va por (3); el resto,
--      por _conta_facturas_apuntar como siempre. Así encender el interruptor en un autónomo ya no le hace asientos.
--   5. conta_apuntada_sola_deshacer (CAMBIA EN CALIENTE, misma firma): las de regla 'estimacion' se quitan de los libros.
--
-- Respaldo antes (_respaldar_funcion) de las tres que cambian. Vuelta atrás: supabase/vuelta-atras/20261217T2130_0fcbzz_sol1_recibidas_solas.down.sql

select public._respaldar_funcion('public._conta_facturas_apuntar_todas()', '20261217T2130_0fcbzz_sol1_recibidas_solas');
select public._respaldar_funcion('public.conta_estimacion_guardar(uuid,text,uuid,text,uuid,jsonb,text)', '20261217T2130_0fcbzz_sol1_recibidas_solas');
select public._respaldar_funcion('public.conta_apuntada_sola_deshacer(uuid,text)', '20261217T2130_0fcbzz_sol1_recibidas_solas');

-- 1 · «Guardar» sin la sesión de una persona --------------------------------------------------------------------------------
create or replace function public._conta_estimacion_guardar_interna(
  p_company uuid, p_account uuid, p_documento text, p_documento_id uuid, p_grupo text, p_actividad uuid default null,
  p_cobro jsonb default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := p_account;
  v_tipo text;
  v_doc text;
  v_fecha date;
  v_grupo text := nullif(btrim(coalesce(p_grupo, '')), '');
  v_desc text;
  v_fila public.conta_estimacion_grupo;
  v_importe numeric;
  v_quien text := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  v_c jsonb := coalesce(p_cobro, '{}'::jsonb);
  v_mov uuid;
  v_otra text;
begin
  if p_documento = 'emitida' then
    v_tipo := 'ingresos';
    select coalesce(number_text, series_code || '/' || number::text, 'sin número'), issue_date into v_doc, v_fecha from public.customer_invoice
     where id = p_documento_id and company_id = p_company and account_id = v_account and status <> 'borrador';
  elsif p_documento = 'recibida' then
    v_tipo := 'gastos';
    select coalesce(invoice_number, code, 'sin número'), invoice_date into v_doc, v_fecha from public.supplier_invoice
     where id = p_documento_id and company_id = p_company and account_id = v_account;
  else
    raise exception 'El documento es una factura emitida o recibida.' using errcode = '22023';
  end if;
  if v_doc is null then raise exception 'Esa factura no es de esta empresa.' using errcode = 'P0002'; end if;
  if v_grupo is null then raise exception 'Falta el grupo de %.', v_tipo using errcode = '22023'; end if;
  select descripcion into v_desc from public.conta_grupo_estimacion where tipo = v_tipo and codigo = v_grupo;
  if v_desc is null then raise exception 'El grupo de % «%» no existe.', v_tipo, v_grupo using errcode = '22023'; end if;
  if p_actividad is not null and not exists (select 1 from public.company_activity where id = p_actividad and company_id = p_company) then
    raise exception 'Esa actividad no es de esta empresa.' using errcode = '22023';
  end if;
  if nullif(v_c ->> 'importe', '') is not null and (v_c ->> 'importe') !~ '^-?[0-9]+(\.[0-9]{1,2})?$' then
    raise exception 'El importe del cobro es un número con dos decimales como mucho.' using errcode = '22023';
  end if;
  v_importe := nullif(v_c ->> 'importe', '')::numeric;
  -- REC1 · El cargo del banco que la paga (p_cobro.movimiento): de esta empresa, un cargo (importe negativo) y de una sola factura.
  if nullif(v_c ->> 'movimiento', '') is not null then
    if p_documento <> 'recibida' then raise exception 'Un cargo del banco paga una factura recibida.' using errcode = '22023'; end if;
    if (v_c ->> 'movimiento') !~ '^[0-9a-fA-F-]{36}$' then raise exception 'Ese cargo del banco no se entiende.' using errcode = '22023'; end if;
    select m.id into v_mov from public.bank_movement m
     where m.id = (v_c ->> 'movimiento')::uuid and m.company_id = p_company and m.account_id = v_account and m.amount < 0;
    if v_mov is null then raise exception 'Ese cargo del banco no es de esta empresa (o no es un cargo).' using errcode = '22023'; end if;
    select coalesce(si.invoice_number, si.code, 'sin número') into v_otra from public.conta_estimacion_grupo g
      join public.supplier_invoice si on si.id = g.documento_id
     where g.cobro_movimiento_id = v_mov and g.documento_id <> p_documento_id;
    if v_otra is not null then
      raise exception 'Ese cargo del banco ya paga la factura %: un cargo paga una sola factura.', v_otra using errcode = '23505';
    end if;
  end if;

  -- El cerrojo de la empresa: dos personas no cogen el mismo número.
  perform 1 from public.company where id = p_company for update;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, actividad_id, grupo, numero,
    cobro_vence, cobro_fecha, cobro_medio, cobro_datos, cobro_importe, cobro_movimiento_id, cambiado_en, cambiado_por, cambiado_por_nombre)
  values (v_account, p_company, p_documento, p_documento_id, p_actividad, v_grupo,
    coalesce((select max(g.numero) from public.conta_estimacion_grupo g
               left join public.customer_invoice ci on p_documento = 'emitida' and ci.id = g.documento_id
               left join public.supplier_invoice si on p_documento = 'recibida' and si.id = g.documento_id
              where g.company_id = p_company and g.documento = p_documento
                and extract(year from coalesce(ci.issue_date, si.invoice_date)) = extract(year from v_fecha)), 0) + 1,
    nullif(v_c ->> 'vence', '')::date, nullif(v_c ->> 'fecha', '')::date, nullif(btrim(coalesce(v_c ->> 'medio', '')), ''),
    nullif(btrim(coalesce(v_c ->> 'datos', '')), ''), v_importe, v_mov, now(), auth.uid(), v_quien)
  on conflict (documento, documento_id) do update set actividad_id = excluded.actividad_id, grupo = excluded.grupo,
    numero = coalesce(public.conta_estimacion_grupo.numero, excluded.numero),
    cobro_vence = excluded.cobro_vence, cobro_fecha = excluded.cobro_fecha, cobro_medio = excluded.cobro_medio,
    cobro_datos = excluded.cobro_datos, cobro_importe = excluded.cobro_importe, cobro_movimiento_id = excluded.cobro_movimiento_id,
    cambiado_en = excluded.cambiado_en, cambiado_por = excluded.cambiado_por, cambiado_por_nombre = excluded.cambiado_por_nombre
  returning * into v_fila;

  return jsonb_build_object('numero', v_fila.numero, 'grupo', v_grupo, 'actividad_id', p_actividad,
    'texto', format('Guardada la factura %s con el número %s: grupo %s %s%s. Ya entra en el libro de %s.', v_doc, v_fila.numero, v_grupo, v_desc,
      case when v_fila.cobro_fecha is not null then format(', %s el %s', case when p_documento = 'emitida' then 'cobrada' else 'pagada' end, to_char(v_fila.cobro_fecha, 'DD/MM/YYYY')) else '' end,
      v_tipo));
end $$;
revoke all on function public._conta_estimacion_guardar_interna(uuid, uuid, text, uuid, text, uuid, jsonb, text) from public, anon, authenticated;
comment on function public._conta_estimacion_guardar_interna(uuid, uuid, text, uuid, text, uuid, jsonb, text) is
  'SOL1 · Lo de conta_estimacion_guardar sin comprobar la sesión de una persona (la pasada de «guardar solas» corre sin ella). Solo la llaman conta_estimacion_guardar y _conta_estimacion_recibidas_solas.';

create or replace function public.conta_estimacion_guardar(
  p_company uuid, p_documento text, p_documento_id uuid, p_grupo text, p_actividad uuid default null,
  p_cobro jsonb default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  return public._conta_estimacion_guardar_interna(p_company, public._conta_estimacion_empresa(p_company), p_documento, p_documento_id,
    p_grupo, p_actividad, p_cobro, p_quien_nombre);
end $$;
comment on function public.conta_estimacion_guardar(uuid, text, uuid, text, uuid, jsonb, text) is
  'AUT1b · REC1 (el cargo del banco que la paga: p_cobro.movimiento) · SOL1 (comprueba la sesión y llama a _conta_estimacion_guardar_interna) · Guarda en los libros una factura emitida o recibida de un autónomo en estimación: grupo, actividad y cobro o pago; la primera vez le da su número (uno más por empresa, documento y año). Devuelve el número y la frase de lo guardado.';
revoke all on function public.conta_estimacion_guardar(uuid, text, uuid, text, uuid, jsonb, text) from public, anon;
grant execute on function public.conta_estimacion_guardar(uuid, text, uuid, text, uuid, jsonb, text) to authenticated, service_role;

-- 2 · ¿Es segura esta recibida? Pura lectura ---------------------------------------------------------------------------------
create or replace function public._conta_estimacion_recibida_segura(p_invoice uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v public.supplier_invoice;
  v_clave text;
  h record;                       -- la guardada más reciente de ese proveedor
  v_n int;                        -- cuántas guardadas tiene el proveedor
  v_grupo text; v_act uuid; v_acts int; v_nombre text; v_cuadra boolean;
  v_total numeric;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null then return jsonb_build_object('segura', false, 'motivo', 'No está.'); end if;
  if v.company_id is null or not public._conta_303_estimacion(v.company_id) then
    return jsonb_build_object('segura', false, 'motivo', 'No es de una empresa en estimación.');
  end if;
  -- a · Candidata
  if coalesce(v.source, '') = 'traida' then return jsonb_build_object('segura', false, 'motivo', 'Viene de ERP10: no se guarda sola.'); end if;
  if v.status not in ('en_revision', 'aprobada') or v.discarded_at is not null then
    return jsonb_build_object('segura', false, 'motivo', 'Ya no está por revisar.');
  end if;
  if exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id) then
    return jsonb_build_object('segura', false, 'motivo', 'Ya está guardada en los libros.');
  end if;
  if exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = v.id and a.estado = 'deshecha') then
    return jsonb_build_object('segura', false, 'motivo', 'Una persona la devolvió a revisar: no se guarda sola otra vez.');
  end if;
  -- b · Lectura segura
  if coalesce(v.reading_confidence, '') <> 'seguro' or coalesce(v.needs_review, false) then
    return jsonb_build_object('segura', false, 'motivo', 'La lectura dudó: la mira una persona.');
  end if;
  -- c · Con lo imprescindible; un abono no es seguro
  if v.supplier_id is null or nullif(btrim(coalesce(v.invoice_number, '')), '') is null or v.invoice_date is null
     or coalesce(v.grand_total, 0) = 0 then
    return jsonb_build_object('segura', false, 'motivo', 'Le falta el proveedor, el número, la fecha o el total.');
  end if;
  if v.doc_kind = 'credit_note' or v.grand_total < 0 then
    return jsonb_build_object('segura', false, 'motivo', 'Es un abono: lo mira una persona.');
  end if;
  -- d · Proveedor conocido: alguna recibida suya guardada en los libros de esta empresa (mismo proveedor o mismo NIF)
  v_clave := public._conta_nif_clave(coalesce(nullif(v.issuer_tax_id, ''), (select s.tax_id from public.supplier s where s.id = v.supplier_id)));
  select count(*) into v_n
    from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
   where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
     and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave));
  if v_n = 0 then
    return jsonb_build_object('segura', false, 'motivo', 'Es la primera vez que llega este proveedor: la mira una persona.');
  end if;
  select g.grupo, g.actividad_id, hh.invoice_date, hh.supplier_id into h
    from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
   where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
     and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
   order by hh.invoice_date desc nulls last, g.cambiado_en desc nulls last, g.id limit 1;
  v_grupo := h.grupo;
  -- e · Actividad: la de esa guardada; si no, la única de la empresa
  v_act := h.actividad_id;
  if v_act is null then
    select count(*) into v_acts from public.company_activity a where a.company_id = v.company_id and a.ended_on is null;
    if v_acts = 1 then select a.id into v_act from public.company_activity a where a.company_id = v.company_id and a.ended_on is null;
    elsif v_acts > 1 then return jsonb_build_object('segura', false, 'motivo', 'No sé de qué actividad es.');
    end if;
  end if;
  -- f · No repetida
  if public.conta_clave_numero(v.invoice_number) is not null and exists (
       select 1 from public.conta_estimacion_grupo g join public.supplier_invoice hh on hh.id = g.documento_id
        where g.documento = 'recibida' and g.company_id = v.company_id and hh.id <> v.id
          and (hh.supplier_id = v.supplier_id or (v_clave is not null and public._conta_nif_clave(hh.issuer_tax_id) = v_clave))
          and public.conta_clave_numero(hh.invoice_number) = public.conta_clave_numero(v.invoice_number)) then
    return jsonb_build_object('segura', false, 'motivo', 'Ya hay una guardada de este proveedor con el mismo número.');
  end if;
  -- g · Su mes abierto y su 303 sin presentar (la misma vara que el aviso de «mes bloqueado» de Drive)
  if public.conta_mes_cerrado(v.company_id, v.invoice_date)
     or exists (select 1 from public.fiscal_period_lock l where l.company_id = v.company_id
                 and l.month = date_trunc('month', v.invoice_date)::date and l.reopened_at is null)
     or public.conta_iva_presentado(v.company_id, v.invoice_date) is not null then
    return jsonb_build_object('segura', false, 'motivo', 'Es de un mes ya bloqueado (trimestre presentado o cerrado): la mira una persona.');
  end if;
  -- h · Cuadra: base + IVA + recargo − retención = total, o autoliquidada (IVA ≠ 0 y total = base − retención)
  v_total := v.grand_total;
  v_cuadra := abs(coalesce(v.tax_base_total, 0) + coalesce(v.tax_total, 0) + coalesce(v.surcharge_total, 0) - coalesce(v.withholding_amount, 0) - v_total) <= 0.02
           or (coalesce(v.tax_total, 0) <> 0 and abs(v_total - (coalesce(v.tax_base_total, 0) - coalesce(v.withholding_amount, 0))) <= 0.02);
  if not v_cuadra then return jsonb_build_object('segura', false, 'motivo', 'Su base, su IVA y su total no cuadran.'); end if;

  select coalesce(nullif(s.name, ''), 'El proveedor') into v_nombre from public.supplier s where s.id = v.supplier_id;
  return jsonb_build_object('segura', true, 'motivo', null, 'grupo', v_grupo, 'actividad', v_act,
    'porque', format('%s ya tiene %s en los libros (grupo %s); lectura segura, cuadra al céntimo y su mes está abierto',
      coalesce(v_nombre, 'El proveedor'), case when v_n = 1 then '1 factura' else v_n || ' facturas' end, v_grupo));
end $$;
revoke all on function public._conta_estimacion_recibida_segura(uuid) from public, anon, authenticated;
comment on function public._conta_estimacion_recibida_segura(uuid) is
  'SOL1 · ¿Se puede guardar sola en los libros de un autónomo esta recibida? {segura, motivo, grupo, actividad, porque}. Pura lectura.';

-- 3 · La pasada de una empresa en estimación ---------------------------------------------------------------------------------
create or replace function public._conta_estimacion_recibidas_solas(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_quien constant text := 'Sumied (guardada sola)';
  v_acc uuid; x record; s jsonb; v_g int := 0; v_d int := 0; v_motivos jsonb := '{}'::jsonb; v_m text;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null then return jsonb_build_object('guardadas', 0, 'dudosas', 0); end if;
  if not coalesce((select ps.post_safe_invoices from public.company_purchase_setting ps where ps.company_id = p_company), false) then
    return jsonb_build_object('guardadas', 0, 'dudosas', 0, 'motivo', 'La empresa tiene apagado «Apuntar solo lo que Sumied tiene seguro».');
  end if;
  for x in
    select si.id from public.supplier_invoice si
     where si.company_id = p_company and si.status in ('en_revision', 'aprobada') and si.discarded_at is null
       and coalesce(si.source, '') <> 'traida'
       and not exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = si.id)
       and not exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = si.id and a.estado = 'deshecha')
     order by si.invoice_date, si.id
  loop
    begin
      s := public._conta_estimacion_recibida_segura(x.id);
      if coalesce((s ->> 'segura')::boolean, false) then
        perform public._conta_estimacion_guardar_interna(p_company, v_acc, 'recibida', x.id, s ->> 'grupo', nullif(s ->> 'actividad', '')::uuid, null, v_quien);
        update public.supplier_invoice
           set status = 'aprobada', approved_at = coalesce(approved_at, now()), approved_by_name = coalesce(approved_by_name, v_quien), updated_at = now()
         where id = x.id and status = 'en_revision';
        insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, regla, porque, entry_id)
        values (x.id, v_acc, p_company, 'apuntada', 'estimacion', s ->> 'porque', null)
        on conflict (invoice_id) do update set estado = 'apuntada', regla = 'estimacion', porque = excluded.porque, entry_id = null, at = now();
        v_g := v_g + 1;
      else
        insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, porque)
        values (x.id, v_acc, p_company, 'no', s ->> 'motivo')
        on conflict (invoice_id) do update set porque = excluded.porque, at = now() where supplier_invoice_auto.estado = 'no';
        v_d := v_d + 1; v_m := coalesce(s ->> 'motivo', 'sin motivo');
        v_motivos := jsonb_set(v_motivos, array[v_m], to_jsonb(coalesce((v_motivos ->> v_m)::int, 0) + 1));
      end if;
    exception when others then
      -- Una que falla no para las demás; se queda por revisar con su motivo.
      insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, porque)
      values (x.id, v_acc, p_company, 'no', 'No ha salido sola: ' || sqlerrm)
      on conflict (invoice_id) do update set porque = excluded.porque, at = now() where supplier_invoice_auto.estado = 'no';
      v_d := v_d + 1;
    end;
  end loop;
  return jsonb_build_object('guardadas', v_g, 'dudosas', v_d, 'motivos', v_motivos);
end $$;
revoke all on function public._conta_estimacion_recibidas_solas(uuid) from public, anon, authenticated;
comment on function public._conta_estimacion_recibidas_solas(uuid) is
  'SOL1 · La pasada de «guardar solas» de un autónomo en estimación: guarda en los libros las recibidas seguras (mismo grupo y actividad que la última guardada de su proveedor) y deja el motivo de las dudosas. Solo si el interruptor de la empresa está encendido.';

-- 4 · La tarea de cada media hora: sociedad por asientos, autónomo por libros -----------------------------------------------
create or replace function public._conta_facturas_apuntar_todas()
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_e uuid; v_mal text[] := '{}';
begin
  for v_e in select company_id from public.company_purchase_setting where post_safe_invoices loop
    begin
      if public._conta_303_estimacion(v_e) then perform public._conta_estimacion_recibidas_solas(v_e);
      else perform public._conta_facturas_apuntar(v_e);
      end if;
    exception when others then v_mal := v_mal || format('%s: %s', v_e, sqlerrm); end;
  end loop;
  -- Las demás empresas ya han pasado; esto solo hace que cron la cuente como fallida (regla 8).
  if cardinality(v_mal) > 0 then raise exception 'S01o·2: la pasada ha fallado en %', array_to_string(v_mal, ' · '); end if;
end $$;
revoke all on function public._conta_facturas_apuntar_todas() from public, anon, authenticated;

-- 5 · «Deshacer»: la de estimación sale de los libros --------------------------------------------------------------------------
create or replace function public.conta_apuntada_sola_deshacer(p_invoice uuid, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v public.supplier_invoice; a public.supplier_invoice_auto; v_quien text; g public.conta_estimacion_grupo;
begin
  select * into v from public.supplier_invoice where id = p_invoice for update;
  if v.id is null or not public.belongs_to_account(v.account_id) then raise exception 'Esa factura no es de tu cuenta.' using errcode = '42501'; end if;
  -- Anular un asiento validado es de administrador (journal_entry_anular): deshacer, también.
  if not public.current_user_is_admin_of(v.account_id) then raise exception 'Solo un administrador deshace lo apuntado solo.' using errcode = '42501'; end if;
  select * into a from public.supplier_invoice_auto where invoice_id = v.id and estado = 'apuntada';
  if a.invoice_id is null then raise exception 'Esta factura no la apuntó Sumied sola.' using errcode = '22023'; end if;
  v_quien := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor(), 'una persona');
  if a.regla = 'estimacion' then
    -- Autónomo: se quita de los libros, salvo que ya se le haya puesto un pago o un movimiento (entonces, primero eso).
    select * into g from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = v.id for update;
    if g.id is not null then
      if g.cobro_fecha is not null or g.cobro_vence is not null or g.cobro_medio is not null or g.cobro_datos is not null
         or g.cobro_importe is not null or g.cobro_movimiento_id is not null then
        raise exception 'Ya tiene su pago puesto en los libros: quítaselo antes de devolverla a «Por revisar».' using errcode = '22023';
      end if;
      delete from public.conta_estimacion_linea where grupo_id = g.id;
      delete from public.conta_estimacion_grupo where id = g.id;
    end if;
    update public.supplier_invoice set status = 'en_revision', approved_at = null, approved_by_name = null, updated_at = now() where id = v.id;
    update public.supplier_invoice_auto set estado = 'deshecha', porque = format('Devuelta a «Por revisar» por %s.', v_quien), at = now() where invoice_id = v.id;
    return jsonb_build_object('texto', format('Devuelta a «Por revisar»: %s sale de los libros.', coalesce(v.invoice_number, 'la factura')));
  end if;
  perform public.journal_entry_anular(a.entry_id, 'Deshecho lo apuntado solo por Sumied', current_date, v_quien);
  delete from public.supplier_invoice_payment where invoice_id = v.id and account_id = v.account_id and method = 'compensation' and created_by_name = 'Sumied · compensada con la liquidación';
  if v.paid_at is not null then
    insert into public.supplier_invoice_payment_log (account_id, invoice_id, action, paid_at, paid_method, actor_name)
    values (v.account_id, v.id, 'unpaid', v.paid_at, v.paid_method, v_quien);
  end if;
  update public.supplier_invoice set status = 'en_revision', paid_at = null, paid_method = null, paid_by_name = null, approved_at = null, approved_by_name = null, updated_at = now() where id = v.id;
  update public.supplier_invoice_auto set estado = 'deshecha', porque = format('Devuelta a «Por revisar» por %s.', v_quien), at = now() where invoice_id = v.id;
  return jsonb_build_object('texto', format('Devuelta a «Por revisar»: %s. Su asiento queda anulado con su contraasiento.', coalesce(v.invoice_number, 'la factura')));
end $$;
revoke all on function public.conta_apuntada_sola_deshacer(uuid, text) from public, anon;
grant execute on function public.conta_apuntada_sola_deshacer(uuid, text) to authenticated;
