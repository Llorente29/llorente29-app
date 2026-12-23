-- supabase/migrations/20261224T0130_fpf90x_emb6_respuesta_presupuesto.sql
--
-- cambia: public.conta_crm_presupuesto · prueba: supabase/staging/sql/20261224_emb6_respuesta_presupuesto_prueba.sql
-- cambia: public.conta_enlace_pago_ver(text) · prueba: supabase/staging/sql/20261224_emb6_respuesta_presupuesto_prueba.sql
-- cambia: public.conta_crm_presupuestos(uuid) · prueba: supabase/staging/sql/20261224_emb6_respuesta_presupuesto_prueba.sql
-- cambia: public.conta_crm_presupuesto_preparar(uuid,uuid,text,integer,text) · prueba: supabase/staging/sql/20261224_emb6_respuesta_presupuesto_prueba.sql
-- cambia: public._emb5_cobrado(uuid,integer,text) · prueba: supabase/staging/sql/20261224_emb6_respuesta_presupuesto_prueba.sql
--
-- EMB6 · EL CLIENTE CONTESTA AL PRESUPUESTO DESDE SU ENLACE (Julio, 23/12: «adelante»): lo ve, lo acepta o dice que no le interesa.
--
--   · AÑADE a conta_crm_presupuesto lo que contesta y cuándo. Aceptado o rechazado, sigue «enviado» hasta que se paga: puede cambiar de idea.
--   · AÑADE conta_crm_presupuesto_responder(token, respuesta, motivo), que llama la página pública con el enlace: queda en el historial, se avisa a
--     quien lleva la ficha y se le pone la tarea que toca (llamarle si dice que no; mirar el banco si acepta y paga por transferencia).
--   · CAMBIA EN CALIENTE (respaldo antes): el presupuesto por transferencia tiene también su enlace (en «enlace»; «token» sigue siendo solo el de tarjeta, para la pantalla de antes); la página recibe la respuesta y, si se paga
--     por transferencia, el IBAN; al cobrar, queda aceptado y se cierran esas tareas; y la ficha enseña lo contestado. Factura, recibo y nota, igual.
-- La ficha no cambia de paso al contestar: eso lo decide una persona. No manda nada a ningún cliente ni cambia ninguna fila.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0130_fpf90x_emb6_respuesta_presupuesto.down.sql

select public._respaldar_funcion('public.conta_enlace_pago_ver(text)', '20261224T0130_fpf90x_emb6_respuesta_presupuesto');
select public._respaldar_funcion('public.conta_crm_presupuestos(uuid)', '20261224T0130_fpf90x_emb6_respuesta_presupuesto');
select public._respaldar_funcion('public.conta_crm_presupuesto_preparar(uuid,uuid,text,integer,text)', '20261224T0130_fpf90x_emb6_respuesta_presupuesto');
select public._respaldar_funcion('public._emb5_cobrado(uuid,integer,text)', '20261224T0130_fpf90x_emb6_respuesta_presupuesto');

alter table public.conta_crm_presupuesto add column if not exists aceptado_at timestamptz;
alter table public.conta_crm_presupuesto add column if not exists rechazado_at timestamptz;
alter table public.conta_crm_presupuesto add column if not exists rechazo_motivo text;
alter table public.conta_crm_presupuesto add column if not exists respuestas smallint not null default 0;
comment on column public.conta_crm_presupuesto.respuestas is 'EMB6 · Cuántas veces ha contestado desde su enlace. Con diez deja de admitir cambios.';

-- El título de la tarea de cada respuesta: con él se encuentra después para cerrarla.
create or replace function public._emb6_tarea(p_presupuesto uuid, p_respuesta text) returns text
language sql stable security definer set search_path = public as $$
  select left(case p_respuesta when 'rechaza' then 'Hablar con ' || g.titulo || ': no le interesa el presupuesto ' || b.referencia
                               else 'Mirar si ha llegado la transferencia de ' || g.titulo || ': ' || public.conta_euros_exactos(b.importe_cent / 100.0) || ', ' || b.referencia end, 200)
    from public.conta_crm_presupuesto b join public.conta_crm_registro g on g.id = b.registro_id where b.id = p_presupuesto
$$;
revoke all on function public._emb6_tarea(uuid, text) from public, anon, authenticated;

create or replace function public.conta_crm_presupuesto_responder(p_token text, p_respuesta text, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e public.conta_enlace_pago; b public.conta_crm_presupuesto; g public.conta_crm_registro; v_quien uuid; v_motivo text := left(nullif(btrim(coalesce(p_motivo, '')), ''), 500);
  v_antes text := current_setting('conta_crm.origen', true); v_que text; v_dias int;
begin
  if p_respuesta is null or p_respuesta not in ('acepta', 'rechaza') then raise exception 'Di si lo aceptas o no.' using errcode = '22023'; end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'Este enlace no está completo. Ábrelo otra vez desde el mensaje.' using errcode = '22023'; end if;
  select * into e from public.conta_enlace_pago where token = p_token and presupuesto_id is not null;
  if e.id is null then raise exception 'Este enlace no existe. Ábrelo otra vez desde el mensaje.' using errcode = 'P0002'; end if;
  select * into b from public.conta_crm_presupuesto where id = e.presupuesto_id for update;
  select * into e from public.conta_enlace_pago where id = e.id;
  if b.estado <> 'enviado' or e.status <> 'abierto' then raise exception 'Este presupuesto ya no se puede contestar.' using errcode = '22023'; end if;
  -- Lo mismo dos veces no repite nada.
  if (p_respuesta = 'acepta' and b.aceptado_at is not null) or (p_respuesta = 'rechaza' and b.rechazado_at is not null) then return public._emb6_dicho(b.id); end if;
  if b.respuestas >= 10 then raise exception 'Ya has cambiado de respuesta varias veces. Contesta al mensaje y lo vemos contigo.' using errcode = '22023'; end if;
  select * into g from public.conta_crm_registro where id = b.registro_id;
  v_quien := coalesce(g.responsable_id, b.creado_por);
  update public.conta_crm_presupuesto set respuestas = respuestas + 1, aceptado_at = case p_respuesta when 'acepta' then now() end, rechazado_at = case p_respuesta when 'rechaza' then now() end,
         rechazo_motivo = case p_respuesta when 'rechaza' then v_motivo end where id = b.id;
  v_que := case p_respuesta when 'acepta' then 'ha aceptado' else 'ha dicho que no le interesa' end;
  perform set_config('conta_crm.origen', 'automatizacion', true);
  insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen)
  values (b.account_id, b.registro_id, 'sistema', jsonb_build_object('presupuesto', b.id, 'respuesta', p_respuesta, 'texto', format('%s el presupuesto %s: %s, %s%s', initcap(split_part(v_que, ' ', 1)) || substr(v_que, 3),
          b.referencia, b.concepto, public.conta_euros_exactos(b.importe_cent / 100.0), coalesce('. Dice: ' || case p_respuesta when 'rechaza' then v_motivo end, ''))), 'presupuesto');
  -- La tarea de la respuesta de antes ya no vale.
  update public.conta_crm_tarea set estado = 'cancelada' where registro_id = b.registro_id and estado not in ('hecha', 'cancelada')
     and titulo = public._emb6_tarea(b.id, case p_respuesta when 'acepta' then 'rechaza' else 'acepta' end);
  if p_respuesta = 'rechaza' or b.forma = 'transferencia' then
    v_dias := case p_respuesta when 'rechaza' then 1 else 3 end;
    insert into public.conta_crm_tarea (account_id, registro_id, titulo, vence_at, responsable_id)
    values (b.account_id, b.registro_id, public._emb6_tarea(b.id, p_respuesta), (((now() at time zone 'Europe/Madrid')::date + v_dias) + time '23:59') at time zone 'Europe/Madrid', v_quien);
  end if;
  if v_quien is not null then
    perform public._conta_crm_avisar(b.account_id, v_quien, format('%s %s el presupuesto de %s: %s.', g.titulo, v_que, public.conta_euros_exactos(b.importe_cent / 100.0), b.concepto), 'registro', g.id, g.id);
  end if;
  perform set_config('conta_crm.origen', coalesce(v_antes, ''), true);
  return public._emb6_dicho(b.id);
end $$;
create or replace function public._emb6_dicho(p_presupuesto uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('aceptado', aceptado_at, 'rechazado', rechazado_at) from public.conta_crm_presupuesto where id = p_presupuesto
$$;
revoke all on function public._emb6_dicho(uuid) from public, anon, authenticated;
revoke all on function public.conta_crm_presupuesto_responder(text, text, text) from public;
-- La llama la página pública: solo vale con el enlace, de 64 cifras al azar.
grant execute on function public.conta_crm_presupuesto_responder(text, text, text) to anon, authenticated, service_role;

-- ── Lo que cambia en caliente ──
create or replace function public.conta_crm_presupuesto_preparar(p_registro uuid, p_empresa uuid, p_concepto text, p_importe_cent integer, p_forma text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  g public.conta_crm_registro; b public.conta_crm_presupuesto; v_ref text; v_token text; v_abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  select * into g from public.conta_crm_registro where id = p_registro and archivado_at is null for update;
  if g.id is null then raise exception 'Esa ficha no está.' using errcode = 'P0002'; end if;
  if not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, true) then raise exception 'No puedes mandar un presupuesto desde esta ficha.' using errcode = '42501'; end if;
  if g.externo_crm = 'bitrix24' then raise exception 'Esta ficha es la copia de Bitrix24: aquí solo se lee.' using errcode = '22023'; end if;
  if not exists (select 1 from public.company c where c.id = p_empresa and c.account_id = g.account_id) then raise exception 'Elige qué empresa lo cobra.' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_concepto, '')), '') is null then raise exception 'Escribe qué se presupuesta.' using errcode = '22023'; end if;
  if p_importe_cent is null or p_importe_cent < 50 or p_importe_cent > 10000000 then raise exception 'El importe va de 0,50 € a 100.000 €.' using errcode = '22023'; end if;
  if p_forma = 'enlace' and public._s01_proveedor_enlace(p_empresa) is null then raise exception 'Esa empresa aún no cobra con enlace de pago.' using errcode = '22023'; end if;
  if p_forma = 'transferencia' and public._emb5_iban(p_empresa) is null then raise exception 'Esa empresa no tiene un banco con IBAN en Sumied.' using errcode = '22023'; end if;

  select * into b from public.conta_crm_presupuesto where registro_id = g.id and estado = 'borrador' for update;
  if b.id is not null then
    update public.conta_crm_presupuesto set company_id = p_empresa, concepto = btrim(p_concepto), importe_cent = p_importe_cent, forma = p_forma, creado_por = auth.uid(), creado_at = now()
     where id = b.id returning * into b;
  else
    loop
      select 'P-' || string_agg(substr(v_abc, 1 + (get_byte(x.b, i) % 32), 1), '') into v_ref from (select uuid_send(gen_random_uuid()) as b) x, generate_series(0, 5) i;
      exit when not exists (select 1 from public.conta_crm_presupuesto where account_id = g.account_id and referencia = v_ref);
    end loop;
    insert into public.conta_crm_presupuesto (account_id, company_id, registro_id, referencia, concepto, importe_cent, forma, creado_por)
    values (g.account_id, p_empresa, g.id, v_ref, btrim(p_concepto), p_importe_cent, p_forma, auth.uid()) returning * into b;
  end if;
  update public.conta_enlace_pago set status = 'anulado' where presupuesto_id = b.id and status = 'abierto'
     and (company_id <> p_empresa or importe_cent <> p_importe_cent);
  -- EMB6 · También por transferencia: en su enlace el cliente lo ve, lo acepta o dice que no, y encuentra el IBAN.
  select token into v_token from public.conta_enlace_pago where presupuesto_id = b.id and status = 'abierto';
  if v_token is null then
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into public.conta_enlace_pago (account_id, company_id, presupuesto_id, importe_cent, token) values (b.account_id, b.company_id, b.id, b.importe_cent, v_token);
  end if;
  return jsonb_build_object('id', b.id, 'referencia', b.referencia, 'token', case when p_forma = 'enlace' then v_token end, 'enlace', v_token, 'iban', case when p_forma = 'transferencia' then public._emb5_iban(p_empresa) end,
                            'titular', (select legal_name from public.company where id = p_empresa));
end $$;

create or replace function public.conta_crm_presupuestos(p_registro uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare g public.conta_crm_registro;
begin
  select * into g from public.conta_crm_registro where id = p_registro;
  if g.id is null or not public._conta_crm_puede(g.account_id, g.responsable_id, g.equipo, false) then raise exception 'Esa ficha no está, o no puedes verla.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'referencia', b.referencia, 'concepto', b.concepto, 'importe_cent', b.importe_cent, 'forma', b.forma, 'estado', b.estado,
           'canales', to_jsonb(b.canales), 'aceptado_at', b.aceptado_at, 'rechazado_at', b.rechazado_at, 'rechazo_motivo', b.rechazo_motivo, 'enviado_at', b.enviado_at, 'pagado_at', b.pagado_at, 'pagado_cent', b.pagado_cent, 'metodo', b.metodo,
           'token', e.token, 'aperturas', coalesce(e.aperturas, 0), 'abierto_at', e.abierto_at) order by b.enviado_at desc)
      from public.conta_crm_presupuesto b
      left join lateral (select * from public.conta_enlace_pago x where x.presupuesto_id = b.id order by (x.status = 'abierto') desc, x.created_at desc limit 1) e on true
     where b.registro_id = g.id and b.enviado_at is not null), '[]'::jsonb);
end $$;

create or replace function public._emb5_cobrado(p_presupuesto uuid, p_importe_cent integer, p_metodo text)
returns void language plpgsql security definer set search_path = public as $$
declare
  b public.conta_crm_presupuesto; g public.conta_crm_registro; v_paso uuid; v_quien uuid; v_con text; v_antes text := current_setting('conta_crm.origen', true); v_quitado boolean;
begin
  select * into b from public.conta_crm_presupuesto where id = p_presupuesto for update;
  if b.estado = 'pagado' then return; end if;
  v_quitado := b.estado = 'anulado';
  select * into g from public.conta_crm_registro where id = b.registro_id for update;
  v_con := case p_metodo when 'bizum' then 'Bizum' when 'efectivo' then 'efectivo' when 'transferencia' then 'transferencia' else 'tarjeta' end;
  v_quien := coalesce(g.responsable_id, b.creado_por);
  update public.conta_crm_presupuesto set estado = 'pagado', aceptado_at = case when v_quitado then aceptado_at else coalesce(aceptado_at, now()) end, rechazado_at = case when v_quitado then rechazado_at end, pagado_at = now(), pagado_cent = p_importe_cent, metodo = p_metodo where id = b.id;
  perform set_config('conta_crm.origen', 'automatizacion', true);
  insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen, autor_id)
  values (b.account_id, b.registro_id, 'pago', jsonb_build_object('texto', format('%s con %s: %s (%s)%s', public.conta_euros_exactos(p_importe_cent / 100.0), v_con, b.concepto, b.referencia,
            case when v_quitado then '. Era un presupuesto ya sustituido: revisa si hay que devolverlo' else '' end),
          'importe', p_importe_cent / 100.0, 'metodo', p_metodo, 'presupuesto', b.id), 'presupuesto', auth.uid());
  insert into public.conta_crm_tarea (account_id, registro_id, titulo, vence_at, responsable_id)
  values (b.account_id, b.registro_id, left(case when v_quitado then 'Revisar el pago de ' else 'Hacer la factura de ' end || g.titulo || ': ' || b.concepto || ', ' || public.conta_euros_exactos(p_importe_cent / 100.0), 200),
          (((now() at time zone 'Europe/Madrid')::date + 1) + time '23:59') at time zone 'Europe/Madrid', v_quien);
  -- EMB6 · Lo que se puso al contestar ya no hace falta.
  if not v_quitado then update public.conta_crm_tarea set estado = 'hecha' where registro_id = b.registro_id and titulo in (public._emb6_tarea(b.id, 'acepta'), public._emb6_tarea(b.id, 'rechaza')) and estado not in ('hecha', 'cancelada'); end if;
  if v_quien is not null and v_quien is distinct from auth.uid() then
    perform public._conta_crm_avisar(b.account_id, v_quien, format('%s ha pagado %s con %s: %s.', g.titulo, public.conta_euros_exactos(p_importe_cent / 100.0), v_con, b.concepto), 'registro', g.id, g.id);
  end if;
  -- La ficha abierta pasa a su paso ganado. El pago ya está hecho: un dato que falte en la ficha no lo para.
  select s.id into v_paso from public.conta_crm_paso s
   where s.embudo_id = g.embudo_id and s.cierre = 'ganado' and s.archivado_at is null
     and exists (select 1 from public.conta_crm_paso a where a.id = g.paso_id and a.cierre is null) order by s.orden limit 1;
  if v_paso is not null and not v_quitado and g.archivado_at is null then
    begin perform public.conta_crm_mover(g.id, v_paso);
    exception when others then
      insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen) values (b.account_id, b.registro_id, 'sistema', jsonb_build_object('texto', 'Ha pagado, pero no se ha podido pasar de paso: ' || sqlerrm), 'presupuesto');
    end;
  end if;
  perform set_config('conta_crm.origen', coalesce(v_antes, ''), true);
end $$;

CREATE OR REPLACE FUNCTION public.conta_enlace_pago_ver(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare e public.conta_enlace_pago; v public.customer_invoice; c record; co public.company; v_prov text; r public.conta_recibo_control; xn public.conta_extra_nota; pr public.conta_crm_presupuesto;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into e from public.conta_enlace_pago where token = p_token;
  if e.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into co from public.company where id = e.company_id;
  v_prov := public._s01_proveedor_enlace(e.company_id);
  if e.status = 'abierto' then
    update public.conta_enlace_pago set aperturas = aperturas + 1, abierto_at = now() where id = e.id;
  end if;
  -- EMB5 · El enlace del PRESUPUESTO de una ficha del CRM: se paga su importe; el «número» es su referencia (P-…).
  if e.presupuesto_id is not null then
    select * into pr from public.conta_crm_presupuesto where id = e.presupuesto_id;
    return jsonb_build_object(
      'estado', case when e.status = 'pagado' then 'pagado' when pr.estado = 'pagado' then 'cobrada' when e.status = 'anulado' or pr.estado = 'anulado' then 'anulado' else 'abierto' end,
      'tipo', 'presupuesto', 'forma', case when pr.forma = 'enlace' and v_prov is not null then 'enlace' else 'transferencia' end,
      'transferencia', case when e.status = 'abierto' and pr.estado = 'enviado' and (pr.forma = 'transferencia' or v_prov is null) and public._emb5_iban(e.company_id) is not null
        then jsonb_build_object('titular', co.legal_name, 'iban', public._emb5_iban(e.company_id)) end,
      'aceptado', pr.aceptado_at, 'rechazado', pr.rechazado_at, 'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
      'factura', pr.referencia, 'concepto', pr.concepto, 'fecha', null, 'vence', null,
      'total', e.importe_cent / 100.0, 'pendiente', e.importe_cent / 100.0,
      'proveedor', coalesce(e.proveedor, v_prov), 'metodos', public._s01_metodos_enlace(e.company_id),
      'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
  end if;
  -- TE3d · El enlace de la NOTA de un trabajo extra: se paga el total de la nota; el «número» es el de la nota (NC-…).
  if e.extra_nota_id is not null then
    select * into xn from public.conta_extra_nota where id = e.extra_nota_id;
    return jsonb_build_object(
      'estado', case when e.status = 'pagado' then 'pagado' when e.status = 'anulado' then 'anulado'
                     when xn.id is null or xn.estado in ('cobrada', 'facturada', 'cancelada', 'anulada') then 'cobrada' when v_prov is null then 'sin_cobro' else 'abierto' end,
      'tipo', 'extra', 'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
      'factura', xn.numero, 'concepto', (select x.concepto from public.conta_cargo_extra x where x.id = xn.cargo_extra_id), 'fecha', null, 'vence', null,
      'total', e.importe_cent / 100.0, 'pendiente', e.importe_cent / 100.0,
      'proveedor', coalesce(e.proveedor, v_prov), 'metodos', public._s01_metodos_enlace(e.company_id),
      'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
  end if;
  -- FP2a · El enlace de un RECIBO impagado: lo que se paga es el importe del enlace; no hay factura ni fechas.
  if e.recibo_id is not null then
    select * into r from public.conta_recibo_control where id = e.recibo_id;
    return jsonb_build_object(
      'estado', case when e.status = 'pagado' then 'pagado' when e.status = 'anulado' then 'anulado'
                     when r.id is null or r.estado in ('pagado', 'incobrable', 'anulado') then 'cobrada' when v_prov is null then 'sin_cobro' else 'abierto' end,
      'tipo', 'recibo', 'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
      'factura', 'Recibo ' || right(r.mes, 2) || '/' || left(r.mes, 4), 'fecha', null, 'vence', null,
      'total', e.importe_cent / 100.0, 'pendiente', e.importe_cent / 100.0,
      'proveedor', coalesce(e.proveedor, v_prov), 'metodos', public._s01_metodos_enlace(e.company_id),
      'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
  end if;
  select * into v from public.customer_invoice where id = e.invoice_id;
  select * into c from public.conta_factura_cobro where invoice_id = e.invoice_id;
  return jsonb_build_object(
    'estado', case when e.status = 'pagado' then 'pagado' when e.status = 'anulado' then 'anulado'
                   when c.pendiente < 0.005 then 'cobrada' when v_prov is null then 'sin_cobro' else 'abierto' end,
    'empresa', coalesce(nullif(trim(co.trade_name), ''), co.legal_name), 'color', co.color,
    'factura', v.number_text, 'fecha', v.issue_date, 'vence', v.due_date, 'total', c.total, 'pendiente', c.pendiente,
    'proveedor', coalesce(e.proveedor, v_prov),
    'metodos', public._s01_metodos_enlace(e.company_id),
    'pagado', case when e.status = 'pagado' then jsonb_build_object('el', e.pagado_at, 'con', e.metodo, 'importe', e.importe) end);
end $function$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
