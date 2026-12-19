-- supabase/migrations/20261219T0930_cal3_ultimo_aviso_es_la_suspension.sql
-- cambia: public._conta_recobro_auto_motivo · prueba: supabase/staging/sql/20261219_cal3_ultimo_aviso_es_la_suspension_prueba.sql
-- cambia: public.conta_recobro_envio_empezar · prueba: supabase/staging/sql/20261219_cal3_ultimo_aviso_es_la_suspension_prueba.sql
-- cambia: public._conta_recobro_auto_pendientes · prueba: supabase/staging/sql/20261219_cal3_ultimo_aviso_es_la_suspension_prueba.sql
--
-- CAL3 · Calendario de impago (Julio 19/12): avisos cada 3 días y el ÚLTIMO es el de la suspensión, el día de la suspensión.
-- Con día de suspensión puesto, de los N avisos los N-1 primeros son avisos (cada cada_dias) y el N-ésimo es la suspensión,
-- que sale el primer día de suspensión (p. ej. el 18) tras el último aviso. Sin día de suspensión, todo igual que antes.
--   CAMBIA en caliente, misma firma, _conta_recobro_auto_motivo y conta_recobro_envio_empezar: el tope de avisos pasa a N-1 con
--   suspensión (v_de / v_ult). Lo demás, byte a byte. Respaldo con _respaldar_funcion. No cambia filas ni manda nada.
-- Vuelta atrás: supabase/vuelta-atras/20261219T0930_cal3_ultimo_aviso_es_la_suspension.down.sql

select public._respaldar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261219T0930_cal3_ultimo_aviso_es_la_suspension');
select public._respaldar_funcion('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)', '20261219T0930_cal3_ultimo_aviso_es_la_suspension');
select public._respaldar_funcion('public._conta_recobro_auto_pendientes()', '20261219T0930_cal3_ultimo_aviso_es_la_suspension');

create or replace function public._conta_recobro_auto_motivo(p_recibo uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_de int; v_hechos int; v_primero timestamptz; v_ultimo timestamptz; v_quien_primero uuid; v_toca date; v_desde date;
  v_parada text; v_fecha date; v_recibos uuid[]; v_nombre_primero text;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null then return 'El recibo no está.'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  if not coalesce(a.avisos_solos, false) then return 'Los avisos automáticos están apagados en esta empresa.'; end if;
  if not coalesce(a.reclamar_solo, false) then return '«Enviar los avisos a clientes» está apagado.'; end if;
  if r.estado in ('pagado', 'incobrable', 'anulado') then return format('El recibo ya no se reclama (%s).', r.estado); end if;

  -- Los recibos del cliente en esta empresa (sin cliente, solo éste).
  select coalesce(array_agg(x.id), array[r.id]) into v_recibos from public.conta_recibo_control x
   where x.company_id = r.company_id and x.party_id = r.party_id;
  if not (r.id = any(v_recibos)) then v_recibos := v_recibos || r.id; end if;

  select p.parada into v_parada from public.conta_recobro_parada p where p.recibo_id = any(v_recibos)
   order by (p.parada = 'dice_que_ha_pagado') desc limit 1;
  if v_parada = 'dice_que_ha_pagado' then return 'El cliente dice que ha pagado: se espera a ver el dinero.'; end if;
  if v_parada is not null then return 'Los avisos de este cliente están en pausa.'; end if;
  v_fecha := public._conta_recobro_promesa(r.account_id, r.party_id);
  if v_fecha is not null then return format('Promete pagar el %s (CRM): se espera hasta esa fecha.', to_char(v_fecha, 'DD/MM')); end if;
  if exists (select 1 from public.conta_recobro_suspension s where s.recibo_id = p_recibo and s.estado = 'enviado') then
    return 'Ya tiene el servicio suspendido.';
  end if;

  -- CAL3 · Con día de suspensión, el último aviso ES la suspensión: los avisos solos llegan hasta el anterior.
  v_de := greatest(coalesce(a.avisos, 3) - case when a.suspension_dia is not null then 1 else 0 end, 0);
  select count(*), min(v.creado_at), max(v.creado_at) into v_hechos, v_primero, v_ultimo
    from public.conta_recobro_aviso v where v.recibo_id = p_recibo and v.estado = 'enviado';
  -- C7b2 · El primer aviso sale solo, si la empresa lo encendió (primer_aviso_desde) y el recibo se devolvió desde entonces.
  if v_hechos = 0 then
    if a.primer_aviso_desde is null then return 'El primer aviso lo manda una persona.'; end if;
    if r.estado <> 'devuelto' then return format('El recibo no está devuelto (%s).', r.estado); end if;
    if r.devuelto_el is null or r.devuelto_el < a.primer_aviso_desde then
      return format('Se devolvió el %s, antes de encender el primer aviso automático (%s): lo manda una persona.', coalesce(to_char(r.devuelto_el, 'DD/MM'), 'sin fecha'), to_char(a.primer_aviso_desde, 'DD/MM'));
    end if;
    -- Otro recobro vivo del mismo cliente (aviso reciente en otro recibo): no se le escribe dos veces; lo mira una persona.
    if exists (select 1 from public.conta_recobro_aviso o where o.recibo_id = any(v_recibos) and o.recibo_id <> r.id
                  and o.estado in ('enviado', 'enviando') and o.creado_at > now() - make_interval(days => coalesce(a.cada_dias, 3))) then
      return 'Este cliente ya tiene otro recobro con un aviso reciente: lo manda una persona.';
    end if;
  end if;
  if v_hechos >= v_de then return 'Ya salieron todos los avisos: la suspensión la confirma una persona.'; end if;
  select v.quien_id, v.quien_nombre into v_quien_primero, v_nombre_primero from public.conta_recobro_aviso v
   where v.recibo_id = p_recibo and v.estado = 'enviado' order by v.creado_at limit 1;
  -- C7b2 · El primero lo manda una persona o, con el primer aviso automático encendido, el propio Sumied.
  if v_hechos > 0 and v_quien_primero is null and not (a.primer_aviso_desde is not null and v_nombre_primero = 'Sumied · aviso automático') then
    return 'El primer aviso no lo mandó una persona.';
  end if;
  if (v_ultimo at time zone 'Europe/Madrid')::date >= v_hoy then return 'Hoy ya salió un aviso de este recibo.'; end if;
  if exists (select 1 from public.conta_recobro_aviso v where v.recibo_id = p_recibo and v.estado = 'enviando' and v.creado_at > now() - interval '10 minutes') then
    return 'Ya se está enviando un aviso de este recibo.';
  end if;

  -- El calendario (recobro.ts): cadaDias después del último y nunca antes de su día desde el devuelto.
  v_toca := greatest((v_ultimo at time zone 'Europe/Madrid')::date + coalesce(a.cada_dias, 3),
                     coalesce(r.devuelto_el + v_hechos * coalesce(a.cada_dias, 3), date '2000-01-01'));
  if v_toca > v_hoy then return format('Aún no toca: el aviso %s sale el %s.', v_hechos + 1, to_char(v_toca, 'DD/MM')); end if;

  -- Un pago del cliente desde la víspera del primer aviso: no sale y lo mira una persona.
  v_desde := coalesce((v_primero at time zone 'Europe/Madrid')::date - 1, r.devuelto_el);
  if r.party_id is not null then
    select max(b.fecha) into v_fecha from public.conta_banco_cobro b
     where b.company_id = r.company_id and coalesce(b.decidido_party, b.party_id) = r.party_id and not coalesce(b.decidido_ninguno, false)
       and b.estado in ('casado', 'tarjeta', 'por_confirmar') and b.fecha >= v_desde;
    if v_fecha is not null then return format('Ha entrado un pago de este cliente por el banco el %s: lo mira una persona.', to_char(v_fecha, 'DD/MM')); end if;
  end if;
  select max((e.pagado_at at time zone 'Europe/Madrid')::date) into v_fecha from public.conta_enlace_pago e
   where e.company_id = r.company_id and e.recibo_id = any(v_recibos) and e.pagado_at is not null and (e.pagado_at at time zone 'Europe/Madrid')::date >= v_desde;
  if v_fecha is not null then return format('Ha pagado con el enlace el %s: lo mira una persona.', to_char(v_fecha, 'DD/MM')); end if;
  select max(x.cobrado_el) into v_fecha from public.conta_recibo_control x
   where x.id = any(v_recibos) and coalesce(x.cobrado_cent, 0) > 0 and x.cobrado_el >= v_desde;
  if v_fecha is not null then return format('GoCardless le ha cobrado algo el %s: lo mira una persona.', to_char(v_fecha, 'DD/MM')); end if;

  if public._conta_recobro_tope(r.id) <= 0 then return 'Ya no debe nada.'; end if;
  if public._conta_recobro_correo_de(r.party_id, r.company_id)->>'correo' is null then
    return 'El cliente no tiene correo ni en su ficha, ni en GoCardless ni en Bitrix24.';
  end if;
  return null;
end $$;
revoke all on function public._conta_recobro_auto_motivo(uuid) from public, anon, authenticated;

create or replace function public.conta_recobro_envio_empezar(p_recibo uuid, p_tipo text, p_prueba boolean, p_a_mano boolean,
                                                              p_importe_cent integer, p_referencia text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; g public.conta_envio_gmail;
  v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_de int; v_ult int; v_hechos int; v_n int; v_tope int; v_para text; v_cliente_correo text; v_id uuid; v_tabla text;
  v_promesa date; v_parada text; v_cliente text; v_emp text; v_iban text; v_bancos int; v_ref text := nullif(btrim(coalesce(p_referencia, '')), '');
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
  v_promesa := public._conta_recobro_promesa(r.account_id, r.party_id);
  if v_promesa is not null then raise exception 'El cliente promete pagar el % (CRM): los avisos se reanudan solos si no cobra.', to_char(v_promesa, 'DD/MM') using errcode = '23514'; end if;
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
  -- CAL3 · Con día de suspensión, el último de los avisos es la suspensión: los avisos normales son uno menos.
  v_ult := greatest(v_de - case when a.suspension_dia is not null then 1 else 0 end, 0);
  select count(*) into v_hechos from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviado';
  if exists (select 1 from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviando' and creado_at > now() - interval '10 minutes')
     or exists (select 1 from public.conta_recobro_suspension where recibo_id = p_recibo and estado = 'enviando' and creado_at > now() - interval '10 minutes') then
    raise exception 'Ya se está enviando un aviso de este recibo: espera un momento.' using errcode = '23505';
  end if;
  if p_tipo = 'aviso' then
    if v_hechos >= v_ult then raise exception 'Ya salieron los % avisos de este recibo: lo siguiente es la suspensión o lo decidís vosotros.', v_ult using errcode = '23514'; end if;
    v_n := v_hechos + 1;
    if not coalesce(p_prueba, false) and exists (select 1 from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviado'
                                                  and (creado_at at time zone 'Europe/Madrid')::date = v_hoy) then
      raise exception 'Hoy ya salió un aviso de este recibo: nunca salen dos el mismo día.' using errcode = '23514';
    end if;
  else
    if a.suspension_dia is null then raise exception 'Esta empresa no tiene día de suspensión: se pone en Ajustes › Pagos y TPV › Los avisos de impagado.' using errcode = '23514'; end if;
    if v_hechos < v_ult then raise exception 'Aún no han salido los % avisos (van %): la suspensión va después.', v_ult, v_hechos using errcode = '23514'; end if;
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

-- CAL3 · La pasada de los avisos solos no lista los recibos que ya tienen todos los avisos normales (el último es la suspensión).
create or replace function public._conta_recobro_auto_pendientes()
returns table (recibo_id uuid, company_id uuid, account_id uuid, cliente text, n integer, motivo text)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  with vivos as (
    select v.recibo_id, count(*)::int hechos from public.conta_recobro_aviso v
      join public.conta_recobro_ajuste a on a.company_id = v.company_id and coalesce(a.avisos_solos, false)
     where v.estado = 'enviado' group by v.recibo_id having count(*) < max(greatest(coalesce(a.avisos, 3) - case when a.suspension_dia is not null then 1 else 0 end, 0))
    union all
    -- C7b2 · Los devueltos sin ningún aviso, en las empresas con el primer aviso automático encendido.
    select c.id, 0 from public.conta_recibo_control c
      join public.conta_recobro_ajuste a on a.company_id = c.company_id and coalesce(a.avisos_solos, false) and a.primer_aviso_desde is not null
     where c.estado = 'devuelto' and c.devuelto_el >= a.primer_aviso_desde
       and not exists (select 1 from public.conta_recobro_aviso v where v.recibo_id = c.id and v.estado = 'enviado')
  )
  select r.id, r.company_id, r.account_id,
         coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), 'Cliente sin nombre'),
         vv.hechos + 1, public._conta_recobro_auto_motivo(r.id)
    from vivos vv join public.conta_recibo_control r on r.id = vv.recibo_id
    left join public.party p on p.id = r.party_id left join public.customer_fiscal f on f.party_id = r.party_id
   where r.estado not in ('pagado', 'incobrable', 'anulado')
   order by r.company_id, 4;
end $$;
revoke all on function public._conta_recobro_auto_pendientes() from public, anon, authenticated;
grant execute on function public._conta_recobro_auto_pendientes() to service_role;
