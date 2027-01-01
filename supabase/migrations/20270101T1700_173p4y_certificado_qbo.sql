-- supabase/migrations/20270101T1700_173p4y_certificado_qbo.sql
--
-- EL CERTIFICADO DE QBO, EN SU PROPIA CUENTA · Julio, 01/01/2027: «Sí, abrirlo para QBO». Hasta ahora el almacén de certificados solo admitía la
-- cuenta de Foodint. Se admite también la de QBO, y ninguna más: cada cuenta nueva se autoriza aquí, una a una, hasta que haya almacén con clave externa.
--
--   conta_cert_cuenta_admite_vault(cuenta)   nueva: ¿se guardan aquí los certificados de esta cuenta?
--   conta_cert_guardar y conta_impuesto_certificados_ver   preguntan a esa función en vez de comparar con Foodint. No cambia nada más en ellas:
--     lo sube un administrador de esa cuenta, queda cifrado, solo presenta quien tiene permiso y cada uso queda apuntado.
-- No guarda ni mueve ningún certificado, no toca ninguna fila y no abre la conexión con Hacienda.
-- cambia: public.conta_cert_guardar(uuid,uuid,jsonb,text) · prueba: supabase/staging/sql/20270101_certificado_qbo_prueba.sql
-- cambia: public.conta_impuesto_certificados_ver(uuid) · prueba: supabase/staging/sql/20270101_certificado_qbo_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20270101T1700_173p4y_certificado_qbo.down.sql
create or replace function public.conta_cert_cuenta_admite_vault(p_account uuid)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_account in ('51ad1792-6629-4ef7-833a-b57b09a86710'::uuid,   -- Foodint
                                'f4e8032d-510a-4e57-914c-4b67732d8655'::uuid),  -- QBO (Julio, 01/01/2027)
                  false)
$$;
comment on function public.conta_cert_cuenta_admite_vault(uuid) is
  'Las cuentas cuyos certificados se guardan en el almacén de la base, autorizadas una a una. Las demás esperan al almacén con clave externa (KMS).';
revoke all on function public.conta_cert_cuenta_admite_vault(uuid) from public, anon;
grant execute on function public.conta_cert_cuenta_admite_vault(uuid) to authenticated, service_role;

-- Las de antes, guardadas tal cual para la vuelta atrás.
select public._respaldar_funcion('public.conta_cert_guardar(uuid, uuid, jsonb, text)', '20270101T1700_173p4y_certificado_qbo');
select public._respaldar_funcion('public.conta_impuesto_certificados_ver(uuid)', '20270101T1700_173p4y_certificado_qbo');

CREATE OR REPLACE FUNCTION public.conta_cert_guardar(p_user uuid, p_account uuid, p_ficha jsonb, p_material text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid := gen_random_uuid(); v_secreto uuid; v_hasta timestamptz; v_desde timestamptz; v_huella text; v_nombre text;
begin
  if p_user is null or p_account is null then raise exception 'Falta quién lo sube o la cuenta.' using errcode = '22023'; end if;
  if not public.conta_cert_es_admin(p_user, p_account) then
    raise exception 'Solo un administrador de la cuenta puede subir un certificado.' using errcode = '42501';
  end if;
  -- Con el Vault, solo las cuentas autorizadas una a una. El KMS no está: no hay otro almacén donde guardarlo.
  if not public.conta_cert_cuenta_admite_vault(p_account) then
    raise exception 'Todavía no se pueden guardar certificados en esta cuenta: falta el almacén con clave externa (KMS), y hasta que esté solo se guardan en las cuentas autorizadas una a una. No se ha guardado nada.'
      using errcode = '42501';
  end if;
  if p_material is null or length(p_material) < 100 or p_material !~ 'BEGIN CERTIFICATE' or p_material !~ 'PRIVATE KEY' then
    raise exception 'Falta el certificado o su clave.' using errcode = '22023';
  end if;
  v_desde := (p_ficha->>'valid_from')::timestamptz;
  v_hasta := (p_ficha->>'valid_to')::timestamptz;
  v_huella := lower(p_ficha->>'fingerprint_sha256');
  if v_hasta is null or v_hasta <= now() then
    raise exception 'El certificado caducó el %. No se guarda.', to_char(v_hasta at time zone 'Europe/Madrid', 'DD/MM/YYYY') using errcode = '22023';
  end if;
  if exists (select 1 from public.tax_certificate where fingerprint_sha256 = v_huella and status <> 'removed') then
    raise exception 'Ese certificado ya está guardado.' using errcode = '23505';
  end if;
  v_nombre := public.conta_cert_nombre(p_user, p_account);
  v_secreto := vault.create_secret(p_material, 'tax_certificate:' || v_id::text, 'I01a · certificado de Hacienda (cert y clave en PEM)');
  insert into public.tax_certificate (id, owner_account_id, subject_name, subject_tax_id_hash, subject_tax_id_tail, issuer, serial,
                                      valid_from, valid_to, fingerprint_sha256, kind, storage, vault_secret_id, uploaded_by, uploaded_by_name)
  values (v_id, p_account, p_ficha->>'subject_name', lower(p_ficha->>'subject_tax_id_hash'), upper(p_ficha->>'subject_tax_id_tail'),
          p_ficha->>'issuer', p_ficha->>'serial', v_desde, v_hasta, v_huella, p_ficha->>'kind', 'vault', v_secreto, p_user, v_nombre);
  insert into public.tax_certificate_grant (certificate_id, user_id, permission, granted_by) values (v_id, p_user, 'file', p_user);
  insert into public.tax_certificate_use (certificate_id, owner_account_id, user_id, user_name, action, result, message)
  values (v_id, p_account, p_user, v_nombre, 'upload', 'ok', 'Subido y comprobado: la clave corresponde al certificado y está en vigor.');
  return jsonb_build_object('id', v_id, 'custodia', public.conta_cert_custodia('vault'));
end $function$;

CREATE OR REPLACE FUNCTION public.conta_impuesto_certificados_ver(p_company uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c public.company; pr public.company_tax_presenter; v_admin boolean; v_no text;
begin
  select * into c from public.company where id = p_company;
  if c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.conta_impuesto_puede_ver(p_company) then
    raise exception 'No puedes ver los impuestos de esta empresa.' using errcode = '42501';
  end if;
  select * into pr from public.company_tax_presenter where company_id = p_company;
  v_admin := public.current_user_is_admin_of(c.account_id);
  -- Por qué no puede subir uno: lo mismo, y en el mismo orden, que conta_cert_guardar.
  v_no := case
    when not v_admin then 'Solo un administrador de la cuenta puede subir un certificado.'
    when not public.conta_cert_cuenta_admite_vault(c.account_id) then
      'Todavía no se pueden guardar certificados en esta cuenta: falta el almacén con clave externa (KMS), y hasta que esté solo se guardan en las cuentas autorizadas una a una. No se ha guardado nada.'
  end;
  return jsonb_build_object(
    'cuenta', c.account_id,
    'es_admin', v_admin,
    'puede_subir', v_no is null,
    'por_que_no_subir', v_no,
    'presentador', jsonb_build_object(
      'modo', coalesce(pr.mode, 'company'),
      'certificado', pr.certificate_id,
      'asesoria', (select a.name from public.accounts a where a.id = pr.advisor_account_id),
      'base', pr.advisor_basis,
      'consentida_por', pr.consented_by_name, 'consentida_el', pr.consented_at,
      'retirada_el', pr.revoked_at, 'desde', pr.since),
    'certificados', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', t.id, 'titular', t.subject_name, 'nif_cola', t.subject_tax_id_tail, 'tipo', t.kind, 'emisor', t.issuer,
               'desde', t.valid_from, 'caduca', t.valid_to, 'estado', t.status, 'almacen', t.storage,
               'custodia', public.conta_cert_custodia(t.storage),
               'subido', t.uploaded_at, 'subido_por', t.uploaded_by_name,
               'quitado', t.removed_at, 'quitado_por', t.removed_by_name,
               'probado', t.last_test_at, 'prueba', t.last_test_result, 'prueba_mensaje', t.last_test_message,
               'presenta', t.id = pr.certificate_id and coalesce(pr.mode, 'company') = 'company',
               'permisos', (select coalesce(jsonb_agg(jsonb_build_object('persona', g.user_id, 'nombre', public.conta_cert_nombre(g.user_id, t.owner_account_id),
                                                                        'permiso', g.permission) order by g.permission, g.granted_at), '[]')
                              from public.tax_certificate_grant g where g.certificate_id = t.id and g.revoked_at is null))
             order by (t.status = 'active') desc, t.uploaded_at desc), '[]')
        from public.tax_certificate t
       where t.owner_account_id = c.account_id and (t.status <> 'removed' or t.removed_at > now() - interval '90 days')),
    'usos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'cuando', u.at, 'quien', u.user_name, 'accion', u.action, 'resultado', u.result, 'mensaje', u.message,
               'declaracion', case when r.id is null then null else jsonb_build_object(
                 'id', r.id, 'modelo', r.form_code, 'ejercicio', r.fiscal_year, 'periodo', r.period, 'justificante_pdf', r.receipt_document_path) end)
             order by u.at desc), '[]')
        from (select * from public.tax_certificate_use u0
               where u0.owner_account_id = c.account_id
                 and exists (select 1 from public.tax_certificate t0 where t0.id = u0.certificate_id and t0.owner_account_id = c.account_id)
               order by u0.at desc limit 50) u
        left join public.tax_return r on r.id = u.tax_return_id and r.company_id = p_company),
    'personas', case when not v_admin then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.user_id, 'nombre', coalesce(nullif(trim(p.display_name), ''), 'Sin nombre'), 'papel', p.role)
                                order by p.display_name), '[]')
        from public.user_profiles p where p.account_id = c.account_id and p.active) end);
end $function$;
