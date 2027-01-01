-- supabase/migrations/20270101T1600_173p4y_envio_comun.sql
--
-- EL ENVÍO A HACIENDA, UNO PARA EL 303, EL 111 Y EL 115 · lo que la función conta-hacienda le pide a la base antes de mandar nada. Solo AÑADE
-- dos funciones para el servidor: no cambia ninguna otra ni toca ninguna fila. No enciende nada: la conexión con Hacienda sigue cerrada.
--
--   conta_impuesto_envio_preparar(declaración, persona, confirmación)                                [solo service_role]
--     Lo de conta_impuesto_303_preparar (que la sustituye y se quitará en otro paso), para los tres modelos: la persona gestiona la empresa, la
--     confirmación es suya, para esta declaración y sin usar, y está revisada. Devuelve los datos del fichero de ese modelo. Y además:
--       · dos envíos a la vez de la misma declaración, no: apunta que sale uno, y hasta que se sepa cómo acabó no deja otro (5 minutos);
--       · domiciliado fuera de plazo, no: Hacienda lo rechazaría;
--       · el 111 y el 115 a ingresar, solo domiciliados: pagados de otra forma hace falta el NRC del banco, y Sumied no lo pide todavía.
--   conta_impuesto_envio_fichero(declaración, vale, fallos, huella, diseño)                          [solo service_role]
--     Apunta si el fichero cumple el diseño de registro, diciendo cuál.
-- Vuelta atrás: supabase/vuelta-atras/20270101T1600_173p4y_envio_comun.down.sql
create or replace function public.conta_impuesto_envio_preparar(p_return uuid, p_user uuid, p_confirmation uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.tax_return; t public.tax_certificate_confirmation; v_datos jsonb; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_salio timestamptz;
begin
  select * into r from public.tax_return where id = p_return and form_code in ('303', '111', '115') for update;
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
  if r.form_code in ('111', '115') and r.result_kind = 'to_pay' and r.payment_mode is distinct from 'direct_debit' then
    raise exception 'Desde Sumied, el % a ingresar se presenta domiciliado: elige en qué banco o sube su fichero en la web de Hacienda.', r.form_code using errcode = '22023';
  end if;
  v_datos := case when r.form_code = '303' then public.conta_impuesto_303_fichero(r.id) else public.conta_impuesto_retenciones_fichero(r.id) end;

  -- ¿Hay otro envío en marcha? Su nota se cierra con cualquier respuesta apuntada después (también «no se ha enviado»).
  select max(e.at) into v_salio from public.tax_return_event e where e.tax_return_id = r.id and e.kind = 'note' and e.detail ? 'envio';
  if v_salio > now() - interval '5 minutes' and not exists (
       select 1 from public.tax_return_event e where e.tax_return_id = r.id and e.kind = 'aeat_call' and e.aeat_service in ('present', 'query') and e.at >= v_salio) then
    raise exception 'Esta declaración ya se está mandando a Hacienda. Espera a que conteste antes de repetir.' using errcode = '55006';
  end if;
  insert into public.tax_return_event (tax_return_id, account_id, company_id, by_user, by_name, kind, message, detail)
  values (r.id, r.account_id, r.company_id, p_user, public.conta_impuesto_nombre_de(p_user), 'note',
          'Se manda a Hacienda el ' || r.form_code || ' del ' || r.period || '/' || r.fiscal_year || '.', jsonb_build_object('envio', p_confirmation));
  return v_datos || jsonb_build_object('modelo', r.form_code, 'declaracion', r.id, 'empresa', r.company_id, 'cuenta', r.account_id);
end $$;
comment on function public.conta_impuesto_envio_preparar(uuid, uuid, uuid) is
  'Antes de mandar un 303, un 111 o un 115 a Hacienda: comprueba persona, confirmación, estado, plazo y que no haya otro envío en marcha, lo apunta y da los datos del fichero. La llama conta-hacienda.';
revoke all on function public.conta_impuesto_envio_preparar(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.conta_impuesto_envio_preparar(uuid, uuid, uuid) to service_role;

create or replace function public.conta_impuesto_envio_fichero(p_return uuid, p_ok boolean, p_fallos jsonb, p_huella text, p_diseno text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.tax_return;
begin
  select * into r from public.tax_return where id = p_return;
  if r.id is null then raise exception 'Esa declaración no está.' using errcode = 'P0002'; end if;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, r.account_id, r.company_id, 'file_layout', case when p_ok then 'ok' else 'error' end,
          case when p_ok then 'El fichero cumple el diseño de registro de Hacienda (' || p_diseno || '): medidas, tipos, constantes y sumas.'
               else 'El fichero no cumple el diseño de registro: ' || coalesce((select string_agg(x, ' ') from jsonb_array_elements_text(p_fallos) x), 'sin detalle') end,
          jsonb_build_object('fallos', coalesce(p_fallos, '[]'), 'huella', p_huella, 'diseno', p_diseno))
  on conflict (tax_return_id, check_key) do update set result = excluded.result, title = excluded.title, detail = excluded.detail, checked_at = now();
end $$;
comment on function public.conta_impuesto_envio_fichero(uuid, boolean, jsonb, text, text) is
  'Apunta si el fichero que se va a mandar a Hacienda cumple su diseño de registro, y cuál. La llama conta-hacienda.';
revoke all on function public.conta_impuesto_envio_fichero(uuid, boolean, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.conta_impuesto_envio_fichero(uuid, boolean, jsonb, text, text) to service_role;
