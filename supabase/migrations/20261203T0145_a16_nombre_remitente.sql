-- supabase/migrations/20261203T0145_a16_nombre_remitente.sql
--
-- A16 (03/12) · EL NOMBRE DEL REMITENTE DE LAS FACTURAS POR CORREO, EDITABLE POR EMPRESA. Al enviar por el Gmail de la
-- empresa, en «De» salía siempre el nombre de la empresa. Ahora cada empresa puede poner otro nombre visible (p. ej. el de
-- la gestoría que lleva el correo). Vacío: el de la empresa, como hasta hoy. Solo cambia el nombre visible del remitente:
-- el texto del correo y la factura siguen con el nombre de la empresa (el emisor legal).
--
--   1. AÑADE en conta_envio_gmail (donde vive la dirección desde la que sale) tres columnas que admiten nulos: el nombre
--      (hasta 70 letras, sin saltos de línea ni caracteres de control) y su traza, cuándo y quién.
--   2. AÑADE conta_envio_gmail_nombre(empresa, nombre, quien): lo guarda un administrador o un encargado de la cuenta.
--   3. CAMBIA, con la misma firma y su respaldo, lo que lee la pantalla (conta_envio_facturas_del_mes: el nombre y su traza)
--      y la puerta del envío (conta_envio_factura_empezar: «gmail_nombre»). md5 de prosrc en producción el 03/12, los de
--      la 20261130T2000: 66925b9f… y e8700f8f…. Ninguna de las dos escribe nada nuevo.
--
-- cambia: public.conta_envio_facturas_del_mes(uuid,text) · prueba: supabase/staging/sql/20261203_a16_nombre_remitente_prueba.sql
-- cambia: public.conta_envio_factura_empezar(uuid,boolean,text) · prueba: supabase/staging/sql/20261203_a16_nombre_remitente_prueba.sql
--
-- No escribe en ninguna fila. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261203T0145_a16_nombre_remitente.down.sql

-- 1 · Las columnas ----------------------------------------------------------------------------------------------------------
alter table public.conta_envio_gmail
  add column if not exists nombre_remitente text
    constraint conta_envio_gmail_nombre_remitente_ck check (nombre_remitente is null or (char_length(nombre_remitente) between 1 and 70 and nombre_remitente !~ '[[:cntrl:]]')),
  add column if not exists nombre_remitente_at timestamptz,
  add column if not exists nombre_remitente_por text;
comment on column public.conta_envio_gmail.nombre_remitente is
  'A16 · El nombre que ve el cliente en «De» al recibir las facturas por Gmail. Null: el nombre de la empresa. Solo el nombre visible: el emisor legal sigue siendo la empresa.';

-- 2 · Guardarlo (administrador o encargado) -----------------------------------------------------------------------------------
create or replace function public.conta_envio_gmail_nombre(p_company uuid, p_nombre text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_n text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia el nombre del remitente.' using errcode = '42501';
  end if;
  if coalesce(p_nombre, '') ~ '[\r\n]' then raise exception 'El nombre del remitente va en una sola línea.' using errcode = '22023'; end if;
  v_n := nullif(regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g'), '');
  if v_n ~ '[[:cntrl:]]' then raise exception 'El nombre del remitente lleva caracteres que no se pueden poner en un correo.' using errcode = '22023'; end if;
  if char_length(v_n) > 70 then raise exception 'El nombre del remitente es demasiado largo (70 letras como mucho; lleva %).', char_length(v_n) using errcode = '22023'; end if;
  insert into public.conta_envio_gmail (company_id, account_id, nombre_remitente, nombre_remitente_at, nombre_remitente_por, cambiado_at)
  values (p_company, v_cuenta, v_n, now(), v_quien, now())
  on conflict (company_id) do update set nombre_remitente = excluded.nombre_remitente, nombre_remitente_at = now(),
    nombre_remitente_por = v_quien, cambiado_at = now();
  return jsonb_build_object('nombre', v_n, 'frase', case when v_n is null
    then 'Guardado: las facturas salen con el nombre de la empresa como remitente.'
    else format('Guardado: las facturas salen con «%s» como remitente.', v_n) end);
end $$;
revoke all on function public.conta_envio_gmail_nombre(uuid, text, text) from public, anon;
grant execute on function public.conta_envio_gmail_nombre(uuid, text, text) to authenticated;

-- 3 · Lo que lee la pantalla y la puerta del envío, con su respaldo --------------------------------------------------------------
select public._respaldar_funcion('public.conta_envio_facturas_del_mes(uuid,text)', '20261203T0145_a16_nombre_remitente');
select public._respaldar_funcion('public.conta_envio_factura_empezar(uuid,boolean,text)', '20261203T0145_a16_nombre_remitente');

create or replace function public.conta_envio_facturas_del_mes(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_a public.conta_envio_facturas_ajuste; v_lista jsonb; v_g public.conta_envio_gmail;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into v_g from public.conta_envio_gmail where company_id = p_company;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  select * into v_a from public.conta_envio_facturas_ajuste where company_id = p_company;
  select coalesce(jsonb_agg(x order by x->>'serie', (x->>'numero_n')::int nulls last, x->>'numero'), '[]'::jsonb) into v_lista from (
    select jsonb_build_object(
      'invoice_id', i.id, 'serie', e.serie, 'cliente_codigo', e.cliente, 'prueba', e.prueba,
      'numero', i.number_text, 'numero_n', i.number, 'fecha', i.issue_date, 'total', i.total,
      'party_id', i.party_id, 'cliente', coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), i.customer->>'nombre'),
      'correo', public._conta_envio_correo_ficha(i.party_id), 'correo_vale', public._conta_envio_correo(public._conta_envio_correo_ficha(i.party_id)) is not null,
      'pdf_path', i.pdf_path, 'con_pdf', i.pdf_path is not null and i.pdf_sha256 is not null,
      'envios', (select count(*) from public.conta_factura_envio v where v.invoice_id = i.id),
      'ultimo', (select jsonb_build_object('id', v.id, 'estado', v.estado, 'para', v.para, 'at', coalesce(v.aviso_at, v.resuelto_at, v.creado_at),
                   'enviada_at', v.resuelto_at, 'motivo', v.motivo, 'quien', v.quien_nombre)
                   from public.conta_factura_envio v where v.invoice_id = i.id order by v.creado_at desc limit 1),
      'ya_enviada', exists (select 1 from public.conta_factura_envio v where v.invoice_id = i.id and v.estado in ('enviada', 'entregada', 'retrasada'))) x
      from public.conta_factura_sumied_emitida e
      join public.customer_invoice i on i.id = e.invoice_id
      left join public.party p on p.id = i.party_id
      left join public.customer_fiscal f on f.party_id = i.party_id
     where e.company_id = p_company and e.mes = p_mes and i.status = 'emitida'
  ) s;
  return jsonb_build_object(
    'ajuste', jsonb_build_object('encendido', coalesce(v_a.encendido, false), 'asunto', v_a.asunto, 'cuerpo', v_a.cuerpo, 'remitente', v_a.remitente,
      'responder_a', v_a.responder_a, 'encendido_at', v_a.encendido_at, 'encendido_por', v_a.encendido_por,
      'empresa_correo', (select public._conta_envio_correo(c.email) from public.company c where c.id = p_company),
      'via', coalesce(v_a.via, 'gmail'),
      -- R23s · El Gmail de la empresa: lo público (nunca el permiso).
      'gmail', jsonb_build_object('estado', coalesce(v_g.estado, 'sin_conectar'), 'desde', v_g.desde, 'prueba_para', v_g.prueba_para,
        'prueba_at', v_g.prueba_at, 'comprobado_at', v_g.desde_comprobado_at, 'comprobado_por', v_g.desde_comprobado_por, 'motivo', v_g.motivo,
        'conectado_at', v_g.conectado_at, 'conectado_por', v_g.conectado_por,
        -- A16 · El nombre que ve el cliente como remitente (vacío: el de la empresa) y su traza.
        'nombre_remitente', v_g.nombre_remitente, 'nombre_remitente_at', v_g.nombre_remitente_at, 'nombre_remitente_por', v_g.nombre_remitente_por)),
    'facturas', v_lista);
end $$;

create or replace function public.conta_envio_factura_empezar(p_invoice uuid, p_reenvio boolean default false, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_f public.customer_invoice; v_a public.conta_envio_facturas_ajuste; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_para text; v_ficha text; v_id uuid; v_cliente text; v_emp record; v_mes text; v_g public.conta_envio_gmail; v_via text;
begin
  select * into v_f from public.customer_invoice where id = p_invoice for update;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then raise exception 'Esa factura no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_f.account_id) then
    raise exception 'Solo un administrador o un encargado de la cuenta envía facturas.' using errcode = '42501';
  end if;
  -- El interruptor de la empresa: apagado (o sin poner), no sale nada.
  select * into v_a from public.conta_envio_facturas_ajuste where company_id = v_f.company_id;
  if not coalesce(v_a.encendido, false) then
    raise exception 'El envío de facturas a clientes está apagado en esta empresa: no se ha enviado nada. Se enciende en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  if v_f.status <> 'emitida' then raise exception 'La factura no está emitida: no se envía.' using errcode = '23514'; end if;
  -- R23s · Por el Gmail de la empresa: conectado y con la dirección comprobada. Si no, no sale nada y se dice.
  v_via := coalesce(v_a.via, 'gmail');
  if v_via = 'gmail' then
    select * into v_g from public.conta_envio_gmail where company_id = v_f.company_id;
    if v_g.estado is distinct from 'conectada' and v_g.estado is distinct from 'reconectar' then
      raise exception 'El Gmail de la empresa no está conectado: no se ha enviado nada. Se conecta en Ajustes › Ejercicio › «Envío de facturas a clientes».' using errcode = '23514';
    end if;
    if v_g.estado = 'reconectar' then
      raise exception 'Google ya no deja a Sumied enviar desde el Gmail de la empresa: no se ha enviado nada. Vuelve a conectar en Ajustes › Ejercicio.' using errcode = '23514';
    end if;
    if v_g.desde is null or v_g.desde_comprobado_at is null then
      raise exception 'Falta comprobar desde qué dirección salen las facturas (el correo de prueba): no se ha enviado nada. Se hace en Ajustes › Ejercicio.' using errcode = '23514';
    end if;
  end if;
  if v_f.pdf_path is null or v_f.pdf_sha256 is null then
    raise exception 'La % aún no tiene su PDF guardado: hazlo en «Emitir las facturas» antes de enviarla.', v_f.number_text using errcode = '23514';
  end if;
  v_ficha := public._conta_envio_correo_ficha(v_f.party_id);
  v_para := public._conta_envio_correo(v_ficha);
  if v_ficha is null then raise exception 'El cliente de la % no tiene correo en su ficha: ponlo allí y vuelve a enviar.', v_f.number_text using errcode = '23514'; end if;
  if v_para is null then raise exception 'El correo de la ficha del cliente de la % no vale («%»): corrígelo en su ficha.', v_f.number_text, left(v_ficha, 80) using errcode = '23514'; end if;
  if exists (select 1 from public.conta_factura_envio where invoice_id = p_invoice and estado = 'enviando' and creado_at > now() - interval '10 minutes') then
    raise exception 'La % ya se está enviando: espera un momento.', v_f.number_text using errcode = '23505';
  end if;
  if not coalesce(p_reenvio, false) and exists (select 1 from public.conta_factura_envio where invoice_id = p_invoice and estado in ('enviada', 'entregada', 'retrasada')) then
    raise exception 'La % ya se envió: para mandarla otra vez, pulsa «Reenviar».', v_f.number_text using errcode = '23505';
  end if;
  -- R23s · Por dónde sale queda apuntado al empezar (lo decide la base, no la función).
  insert into public.conta_factura_envio (account_id, company_id, invoice_id, para, pdf_path, pdf_sha256, reenvio, quien_id, quien_nombre, proveedor)
  values (v_f.account_id, v_f.company_id, p_invoice, v_para, v_f.pdf_path, v_f.pdf_sha256, coalesce(p_reenvio, false), auth.uid(), v_quien, v_via)
  returning id into v_id;
  select coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), v_f.customer->>'nombre', '') into v_cliente
    from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = v_f.party_id;
  select coalesce(nullif(btrim(trade_name), ''), legal_name) nombre, email into v_emp from public.company where id = v_f.company_id;
  select mes into v_mes from public.conta_factura_sumied_emitida where invoice_id = p_invoice;
  return jsonb_build_object('envio', v_id, 'para', v_para, 'pdf_path', v_f.pdf_path, 'numero', v_f.number_text, 'fecha', v_f.issue_date,
    'total', v_f.total, 'cliente', coalesce(v_cliente, ''), 'mes', coalesce(v_mes, to_char(v_f.issue_date, 'YYYY-MM')), 'empresa', coalesce(v_emp.nombre, ''),
    'empresa_correo', v_emp.email, 'asunto', v_a.asunto, 'cuerpo', v_a.cuerpo, 'remitente', v_a.remitente, 'responder_a', v_a.responder_a,
    'account_id', v_f.account_id, 'company_id', v_f.company_id, 'via', v_via, 'gmail_desde', case when v_via = 'gmail' then v_g.desde end,
    -- A16 · El nombre visible del remitente por Gmail (null: el de la empresa). El emisor legal sigue siendo la empresa.
    'gmail_nombre', case when v_via = 'gmail' then v_g.nombre_remitente end);
end $$;
