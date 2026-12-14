-- supabase/migrations/20261214T1720_fp2f_tope_arrastre.sql
-- cambia: public.conta_recobro_envio_empezar · prueba: supabase/staging/sql/20261214_fp2f_tope_arrastre_prueba.sql
-- cambia: public.conta_enlace_pago_recibo · prueba: supabase/staging/sql/20261214_fp2f_tope_arrastre_prueba.sql
--
-- FP2f · El tope de lo que se pide en un aviso (y en su enlace de pago) cuenta lo ARRASTRADO a los recibos siguientes.
-- Julio, 14/12 17:12: «Los avisos de hoy» de Anny paraba con «El importe del aviso (21600) no cuadra con lo que debe el
-- recibo (hasta 10600)». Recibos pone el aviso en el recibo más antiguo que se debe (el principal), y pide lo que debe el
-- cliente: lo devuelto de ese mes y lo que se ha ido arrastrando, con su recargo, a los recibos de los meses siguientes.
-- El tope del servidor miraba solo el recibo principal. Medido en producción (14/12, Anny): a los 9 clientes de «Hoy
-- toca» les pasaba, y lo que enseña Recibos es justo el mayor «devuelto + arrastrado + recargo» de sus recibos vivos.
--
--   1. AÑADE _conta_recobro_tope(uuid): el mayor «devuelto + arrastrado + recargo» entre el recibo y los recibos vivos
--      (ni pagados, ni incobrables, ni anulados) del mismo cliente y la misma empresa de meses posteriores. Sin cliente,
--      el del recibo solo (como antes).
--   2. CAMBIA en caliente, con la misma firma, conta_recobro_envio_empezar y conta_enlace_pago_recibo: solo la línea del
--      tope. Lo demás, byte a byte como estaba. Respaldo: se guardan antes (_respaldar_funcion) y la vuelta atrás las restaura de ahí.
--
-- Nada en el camino del pedido. No cambia ninguna fila al aplicarse ni manda nada a nadie.

-- 1 · El tope ----------------------------------------------------------------------------------------------------------------
create or replace function public._conta_recobro_tope(p_recibo uuid)
returns integer language sql stable security definer set search_path = public as $$
  select greatest(coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0) + coalesce(r.recargo_cent, 0),
                  coalesce((select max(coalesce(o.devuelto_cent, 0) + coalesce(o.arrastrado_cent, 0) + coalesce(o.recargo_cent, 0))
                              from public.conta_recibo_control o
                             where o.account_id = r.account_id and o.company_id = r.company_id and o.party_id = r.party_id
                               and o.mes > r.mes and o.estado not in ('pagado', 'incobrable', 'anulado')), 0))
    from public.conta_recibo_control r where r.id = p_recibo
$$;
revoke all on function public._conta_recobro_tope(uuid) from public, anon, authenticated;
comment on function public._conta_recobro_tope(uuid) is 'FP2f · Lo más que se puede pedir por el recibo de un aviso: lo suyo o lo arrastrado a los recibos vivos posteriores del mismo cliente y empresa.';

-- La de antes de las dos, guardadas tal cual (la vuelta atrás las restaura de aquí, byte a byte).
select public._respaldar_funcion('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)', '20261214T1720_fp2f_tope_arrastre');
select public._respaldar_funcion('public.conta_enlace_pago_recibo(uuid,integer)', '20261214T1720_fp2f_tope_arrastre');

-- 2 · El aviso -----------------------------------------------------------------------------------------------------------------
create or replace function public.conta_recobro_envio_empezar(p_recibo uuid, p_tipo text, p_prueba boolean, p_a_mano boolean,
                                                              p_importe_cent integer, p_referencia text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; g public.conta_envio_gmail;
  v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_de int; v_hechos int; v_n int; v_tope int; v_para text; v_cliente_correo text; v_id uuid; v_tabla text;
  v_parada text; v_cliente text; v_emp text; v_iban text; v_bancos int; v_ref text := nullif(btrim(coalesce(p_referencia, '')), '');
begin
  select * into r from public.conta_recibo_control where id = p_recibo for update;
  if r.id is null or not public.belongs_to_account(r.account_id) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(r.account_id) then
    raise exception 'Solo un administrador o un encargado manda avisos de impagado.' using errcode = '42501';
  end if;
  if p_tipo is null or p_tipo not in ('aviso', 'suspension') then raise exception 'Se manda un «aviso» o la «suspension».' using errcode = '22023'; end if;
  if r.estado in ('pagado', 'incobrable', 'anulado') then raise exception 'Ese recibo ya no se reclama (%).', r.estado using errcode = '23514'; end if;
  select parada into v_parada from public.conta_recobro_parada where recibo_id = p_recibo;
  if v_parada = 'dice_que_ha_pagado' then raise exception 'El cliente dice que ha pagado: se espera a ver el dinero en el banco.' using errcode = '23514'; end if;
  if v_parada = 'pausado' then raise exception 'Los avisos de este recibo están en pausa.' using errcode = '23514'; end if;
  v_tope := public._conta_recobro_tope(r.id);
  if p_importe_cent is null or p_importe_cent <= 0 or p_importe_cent > v_tope then
    raise exception 'El importe del aviso (%) no cuadra con lo que debe el recibo (hasta %).', p_importe_cent, v_tope using errcode = '22023';
  end if;
  if v_ref is not null and v_ref !~ '^REC [0-9]{4}-[0-9]{2}/[0-9]{4}$' then raise exception 'La referencia del pago no tiene la forma «REC AAAA-MM/NNNN».' using errcode = '22023'; end if;

  -- Por dónde sale: el Gmail de la empresa, conectado y con la dirección comprobada.
  select * into g from public.conta_envio_gmail where company_id = r.company_id;
  if g.estado is distinct from 'conectada' then
    raise exception 'El Gmail de la empresa no está conectado%: no ha salido nada. Se conecta en Ajustes › Ejercicio.',
      case when g.estado = 'reconectar' then ' (Google pide volver a conectar)' else '' end using errcode = '23514';
  end if;
  if g.desde is null or g.desde_comprobado_at is null then
    raise exception 'Falta comprobar desde qué dirección sale el correo de la empresa: no ha salido nada. Se hace en Ajustes › Ejercicio.' using errcode = '23514';
  end if;

  -- El calendario: qué aviso toca, nunca dos el mismo día y la suspensión solo tras todos los avisos.
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  v_de := coalesce(a.avisos, 3);
  select count(*) into v_hechos from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviado';
  if exists (select 1 from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviando' and creado_at > now() - interval '10 minutes')
     or exists (select 1 from public.conta_recobro_suspension where recibo_id = p_recibo and estado = 'enviando' and creado_at > now() - interval '10 minutes') then
    raise exception 'Ya se está enviando un aviso de este recibo: espera un momento.' using errcode = '23505';
  end if;
  if p_tipo = 'aviso' then
    if v_hechos >= v_de then raise exception 'Ya salieron los % avisos de este recibo: lo siguiente es la suspensión o lo decidís vosotros.', v_de using errcode = '23514'; end if;
    v_n := v_hechos + 1;
    if not coalesce(p_prueba, false) and exists (select 1 from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviado'
                                                  and (creado_at at time zone 'Europe/Madrid')::date = v_hoy) then
      raise exception 'Hoy ya salió un aviso de este recibo: nunca salen dos el mismo día.' using errcode = '23514';
    end if;
  else
    if a.suspension_dia is null then raise exception 'Esta empresa no tiene día de suspensión: se pone en Ajustes › Pagos y TPV › Los avisos de impagado.' using errcode = '23514'; end if;
    if v_hechos < v_de then raise exception 'Aún no han salido los % avisos (van %): la suspensión va después.', v_de, v_hechos using errcode = '23514'; end if;
    if exists (select 1 from public.conta_recobro_suspension where recibo_id = p_recibo and estado = 'enviado') then
      raise exception 'Este recibo ya tiene el servicio suspendido.' using errcode = '23505';
    end if;
    v_n := v_de;
  end if;

  v_cliente_correo := public._conta_recobro_correo_de(r.party_id, r.company_id)->>'correo';
  if coalesce(p_prueba, false) then
    -- La prueba: al correo de quien pulsa, nunca al cliente. Sirve con «Reclamar solo» apagado.
    select public._conta_recobro_correo(u.email) into v_para from auth.users u where u.id = auth.uid();
    if v_para is null then raise exception 'Tu usuario no tiene un correo válido: la prueba no tiene a dónde ir.' using errcode = '23514'; end if;
    insert into public.conta_recobro_prueba (account_id, company_id, recibo_id, tipo, n, para, para_cliente, quien_id, quien_nombre)
    values (r.account_id, r.company_id, r.id, p_tipo, v_n, v_para, v_cliente_correo, auth.uid(), v_quien) returning id into v_id;
    v_tabla := 'prueba';
  else
    if not coalesce(a.reclamar_solo, false) then
      raise exception '«Reclamar solo» está apagado en esta empresa: no sale ningún aviso a clientes, tampoco confirmándolo. Lo enciende Julio. Puedes mandarte una prueba.' using errcode = '23514';
    end if;
    if v_cliente_correo is null then raise exception 'El cliente no tiene correo ni en su ficha, ni en GoCardless ni en Bitrix24: ponlo en su ficha y vuelve a intentarlo.' using errcode = '23514'; end if;
    v_para := v_cliente_correo;
    if p_tipo = 'aviso' then
      insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, a_mano, quien_id, quien_nombre, forma_pago, devuelto_cent, recargo_cent)
      values (r.account_id, r.company_id, r.id, v_n, v_de, v_para, coalesce(p_a_mano, false), auth.uid(), v_quien, null,
              nullif(coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0), 0), coalesce(r.recargo_cent, 0))
      returning id into v_id;
      v_tabla := 'aviso';
    else
      insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, a_mano, quien_id, quien_nombre, importe_cent)
      values (r.account_id, r.company_id, r.id, v_para, coalesce(p_a_mano, false), auth.uid(), v_quien, p_importe_cent) returning id into v_id;
      v_tabla := 'suspension';
    end if;
  end if;

  select coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), '') into v_cliente
    from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = r.party_id;
  select coalesce(nullif(btrim(trade_name), ''), legal_name) into v_emp from public.company where id = r.company_id;
  -- La cuenta para la transferencia: la misma regla que conta_impagados (la de banco activa; la predeterminada si hay varias).
  select count(*) into v_bancos from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null;
  select iban into v_iban from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null
    and (v_bancos = 1 or is_default) order by is_default desc limit 1;
  return jsonb_build_object('envio', v_id, 'tabla', v_tabla, 'tipo', p_tipo, 'prueba', coalesce(p_prueba, false), 'para', v_para, 'para_cliente', v_cliente_correo,
    'recibo', r.id, 'n', v_n, 'de', v_de, 'cliente', v_cliente, 'empresa', coalesce(v_emp, ''), 'mes', r.mes, 'importe_cent', p_importe_cent,
    'referencia', v_ref, 'iban', v_iban, 'suspension_dia', a.suspension_dia, 'textos', a.textos,
    'gmail_desde', g.desde, 'gmail_nombre', g.nombre_remitente, 'account_id', r.account_id, 'company_id', r.company_id);
end $$;
revoke all on function public.conta_recobro_envio_empezar(uuid, text, boolean, boolean, integer, text, text) from public, anon;
grant execute on function public.conta_recobro_envio_empezar(uuid, text, boolean, boolean, integer, text, text) to authenticated;

-- 3 · El enlace de pago del recibo ---------------------------------------------------------------------------------------------
create or replace function public.conta_enlace_pago_recibo(p_recibo uuid, p_importe_cent integer)
returns text language plpgsql security definer set search_path = public as $$
declare r public.conta_recibo_control; v_tope integer; v_token text; v_viejo public.conta_enlace_pago;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null or not (public.belongs_to_account(r.account_id) or auth.role() = 'service_role') then
    raise exception 'Ese recibo no está.' using errcode = 'P0002';
  end if;
  if r.estado in ('pagado', 'incobrable', 'anulado') then
    raise exception 'Ese recibo ya no se debe (%): no hay enlace que preparar.', r.estado using errcode = '22023';
  end if;
  v_tope := public._conta_recobro_tope(r.id);
  if p_importe_cent is null or p_importe_cent <= 0 or p_importe_cent > v_tope then
    raise exception 'El importe del enlace (%) no cuadra con lo que debe el recibo (hasta %).', p_importe_cent, v_tope using errcode = '22023';
  end if;
  if public._s01_proveedor_enlace(r.company_id) is null then return null; end if;
  select * into v_viejo from public.conta_enlace_pago where recibo_id = p_recibo and status = 'abierto';
  if v_viejo.id is not null then
    if v_viejo.importe_cent = p_importe_cent then return v_viejo.token; end if;
    update public.conta_enlace_pago set status = 'anulado' where id = v_viejo.id;
  end if;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.conta_enlace_pago (account_id, company_id, recibo_id, importe_cent, token) values (r.account_id, r.company_id, r.id, p_importe_cent, v_token);
  return v_token;
end $$;
revoke all on function public.conta_enlace_pago_recibo(uuid, integer) from public, anon;
grant execute on function public.conta_enlace_pago_recibo(uuid, integer) to authenticated, service_role;
