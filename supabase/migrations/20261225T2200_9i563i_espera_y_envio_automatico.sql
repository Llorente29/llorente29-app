-- supabase/migrations/20261225T2200_9i563i_espera_y_envio_automatico.sql
--
-- cambia: public.conta_cobro_seguir · prueba: supabase/staging/sql/20261225_9i563i_espera_y_envio_automatico_prueba.sql
-- cambia: public.conta_extra_nota_seguir · prueba: supabase/staging/sql/20261225_9i563i_espera_y_envio_automatico_prueba.sql
-- cambia: public._conta_crm_cobro_marca · prueba: supabase/staging/sql/20261225_9i563i_espera_y_envio_automatico_prueba.sql
-- cambia: public._conta_cobrado_sin_factura · prueba: supabase/staging/sql/20261225_9i563i_espera_y_envio_automatico_prueba.sql
-- cambia: public.conta_cobrado_sin_factura_vigilar · prueba: supabase/staging/sql/20261225_9i563i_espera_y_envio_automatico_prueba.sql
-- cambia: public.conta_envio_factura_nota_empezar · prueba: supabase/staging/sql/20261225_9i563i_espera_y_envio_automatico_prueba.sql
-- cambia: public.conta_envio_factura_extra_empezar · prueba: supabase/staging/sql/20261225_9i563i_espera_y_envio_automatico_prueba.sql
-- cambia: public.conta_gestoria_ajustes · prueba: supabase/staging/sql/20261225_9i563i_espera_y_envio_automatico_prueba.sql
--
-- Julio, 25/12 · Las facturas de las notas de cargo, cuando ya no se esperan devoluciones, y el envío automático con su botón.
--
--   1. AÑADE conta_gestoria_ajustes.factura_espera_dias (vacía: como hasta ahora) y pone 5 en Anny. La factura sale el día hábil de SEPA
--      siguiente a esos días COMPLETOS después del cargo (cargo el lunes 4/01/2027: el martes 12/01), y nunca antes de un día hábil
--      después de verlo cobrado. Medido: las 69 devoluciones de Anny con fecha llegaron en 5 días hábiles o menos.
--   2. AÑADE _conta_cobro_factura_dia (el día en que toca) y _conta_cobro_en_espera (las notas cobradas cuya factura aún no toca).
--   3. CAMBIA conta_cobro_seguir y conta_extra_nota_seguir: usan ese día y, en una empresa con espera, lo devuelto sin factura no la lleva
--      aunque GoCardless ya lo hubiera ingresado (la nota vuelve a deberse). _conta_crm_cobro_marca: no dice «tarde» antes de ese día.
--   4. CAMBIA _conta_cobrado_sin_factura (dice de qué nota es y qué día sale) y conta_cobrado_sin_factura_vigilar (no avisa mientras espera).
--   5. AÑADE conta_envio_solo_cambio: cada vez que se conecta o se desconecta el envío automático de facturas de una empresa, quién y
--      cuándo. Sin ninguna fila (como nace), DESCONECTADO. Solo lo escribe conta_envio_solo_poner, y solo si quien pulsa es un
--      administrador de la plataforma (Julio). Sustituye al secreto FACTURA_NOTA_REAL. En la empresa que emite sola su mes
--      (conta_qbo_solo) mueve también su llave «enviar»; la de «emitir» no la toca.
--   6. CAMBIA conta_envio_factura_nota_empezar y conta_envio_factura_extra_empezar: con el envío automático desconectado, la base no
--      deja empezar el envío (en una cuenta de demostración, como siempre: al buzón de pruebas).
--
-- Al aplicarse no se emite ni se envía nada, y no queda conectada ninguna empresa. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261225T2200_9i563i_espera_y_envio_automatico.down.sql

-- ── 1. Los días de espera ───────────────────────────────────────────────────────────────────────────
alter table public.conta_gestoria_ajustes add column if not exists factura_espera_dias smallint
  constraint conta_gestoria_ajustes_factura_espera_dias check (factura_espera_dias between 0 and 15);
comment on column public.conta_gestoria_ajustes.factura_espera_dias is
  'Días hábiles de SEPA completos que se espera después del cargo antes de hacer la factura de una nota (por si el banco lo devuelve). Vacío: un día hábil después de verlo cobrado.';

-- La empresa de Anny (en staging no existe: no cambia nada).
update public.conta_gestoria_ajustes set factura_espera_dias = 5
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and factura_espera_dias is null;

-- ── 2. El día en que toca la factura ────────────────────────────────────────────────────────────────
create or replace function public._conta_cobro_factura_dia(p_company uuid, p_visto timestamptz, p_cargo date)
returns date language plpgsql stable security definer set search_path = public as $$
declare v_n int; v_el date; d date := p_cargo;
begin
  if p_visto is null then return null; end if;
  v_el := public._conta_cobro_facturable_el(p_visto);
  select factura_espera_dias into v_n from public.conta_gestoria_ajustes where company_id = p_company;
  if v_n is null or p_cargo is null then return v_el; end if;
  -- Los días de espera, completos, y el siguiente.
  for i in 1 .. v_n + 1 loop
    loop d := d + 1; exit when public._conta_dia_sepa(d); end loop;
  end loop;
  return greatest(v_el, d);
end $$;
revoke all on function public._conta_cobro_factura_dia(uuid, timestamptz, date) from public, anon, authenticated;
grant execute on function public._conta_cobro_factura_dia(uuid, timestamptz, date) to service_role;

-- Las notas (del mes y de trabajo extra) cobradas y sin factura cuya factura no toca hasta un día posterior a p_dia, o toca ese mismo día.
-- Si nadie la ha visto cobrada todavía (el seguimiento no pasa), cuenta desde el cargo: así un seguimiento roto acaba avisando.
create or replace function public._conta_cobro_en_espera(p_company uuid, p_dia date)
returns table(gc_id text, nota text, sale_el date) language sql stable security definer set search_path = public as $$
  select x.gc_id, x.numero, x.dia from (
    select b.gc_id, r.numero, public._conta_cobro_factura_dia(p_company, coalesce(r.cobrado_visto_at, b.fecha::timestamp at time zone 'Europe/Madrid'), b.fecha) dia
      from public.conta_recibo r join public.conta_gc_cobro b on b.company_id = r.company_id and b.gc_id = r.gc_cobro_id
     where r.company_id = p_company and r.numero is not null and r.invoice_id is null and b.estado in ('confirmed', 'paid_out')
    union all
    select b.gc_id, n.numero, public._conta_cobro_factura_dia(p_company, coalesce(n.cobrado_visto_at, b.fecha::timestamp at time zone 'Europe/Madrid'), b.fecha)
      from public.conta_extra_nota n join public.conta_gc_cobro b on b.company_id = n.company_id and b.gc_id = n.gc_cobro_id
     where n.company_id = p_company and n.numero is not null and n.invoice_id is null and n.estado not in ('cancelada', 'anulada')
       and b.estado in ('confirmed', 'paid_out')) x
   where x.dia >= p_dia
$$;
revoke all on function public._conta_cobro_en_espera(uuid, date) from public, anon, authenticated;
grant execute on function public._conta_cobro_en_espera(uuid, date) to service_role;

-- ── 3. El envío automático, por empresa ─────────────────────────────────────────────────────────────
create table if not exists public.conta_envio_solo_cambio (
  id          bigint generated always as identity primary key,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  company_id  uuid not null references public.company(id) on delete cascade,
  conectado   boolean not null,
  at          timestamptz not null default now(),
  por_id      uuid not null,
  por_nombre  text not null
);
create index if not exists conta_envio_solo_cambio_empresa on public.conta_envio_solo_cambio (company_id, id desc);
comment on table public.conta_envio_solo_cambio is
  'El envío automático de facturas a clientes, por empresa: cada vez que se conecta o se desconecta, quién y cuándo. Vale la última fila; sin ninguna, desconectado. Solo la escribe conta_envio_solo_poner.';
alter table public.conta_envio_solo_cambio enable row level security;
drop policy if exists conta_envio_solo_cambio_leer on public.conta_envio_solo_cambio;
create policy conta_envio_solo_cambio_leer on public.conta_envio_solo_cambio for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_envio_solo_cambio from anon, authenticated;
grant select on public.conta_envio_solo_cambio to authenticated;
grant all on public.conta_envio_solo_cambio to service_role;

create or replace function public.conta_envio_solo_conectado(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select c.conectado from public.conta_envio_solo_cambio c where c.company_id = p_company order by c.id desc limit 1), false)
$$;
comment on function public.conta_envio_solo_conectado(uuid) is
  'Si las facturas que Sumied emite solo salen solas a los clientes de esta empresa. Solo el servidor.';
revoke all on function public.conta_envio_solo_conectado(uuid) from public, anon, authenticated;
grant execute on function public.conta_envio_solo_conectado(uuid) to service_role;

-- Lo ya emitido solo y sin mandar: lo que saldría en la pasada siguiente al conectarlo, con las mismas reglas que quien envía.
--   · Las de las notas (rematarFacturasDeRecibos, rematarFacturasDeExtras): sin mandar y sin un intento que no fuera pasajero (el mismo
--     texto que FALLO_PASAJERO en _shared/facturaQboEnviar.ts).
--   · Las de la emisión sola (conta-qbo-emitir-solo): solo las del mes en curso y con la emisión encendida, y sin un envío que no sea un fallo.
create or replace function public._conta_envio_solo_pendientes(p_company uuid)
returns integer language sql stable security definer set search_path = public as $$
  with notas as (
    select r.invoice_id id from public.conta_recibo r where r.company_id = p_company and r.numero is not null and r.invoice_id is not null
    union
    select n.invoice_id from public.conta_extra_nota n where n.company_id = p_company and n.numero is not null and n.invoice_id is not null
  ), del_mes as (
    select distinct cf.invoice_id id from public.conta_qbo_emision e
      cross join lateral jsonb_array_elements(e.plan->'series') s
      cross join lateral jsonb_array_elements(s->'facturas') f
      cross join lateral jsonb_array_elements_text(f->'cobros') c(clave)
      join public.conta_gc_cobro_factura cf on cf.company_id = e.company_id and cf.gc_id = c.clave
     where e.company_id = p_company and e.plan->>'solo' = 'true' and e.mes = greatest(to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM'), '2027-01')
       and exists (select 1 from public.conta_qbo_solo q where q.company_id = p_company and q.emitir)
  ), saldrian as (
    select i.id from notas s join public.customer_invoice i on i.id = s.id and i.company_id = p_company
     where i.status = 'emitida' and i.sent_at is null
       and not exists (select 1 from public.customer_invoice_event v where v.invoice_id = i.id and (v.kind = 'enviada' or (v.kind = 'correo_no'
             and coalesce(v.text, '') !~ 'Gmail ha puesto un límite de envíos|Google ya no deja a Sumied enviar|Google no contesta ahora mismo|falta comprobar desde qué dirección|No se ha enviado la [^:]*: los correos de facturas aún están cerrados')))
    union
    select i.id from del_mes s join public.customer_invoice i on i.id = s.id and i.company_id = p_company
     where i.status = 'emitida' and not exists (select 1 from public.conta_factura_envio v where v.invoice_id = i.id and v.estado <> 'fallo'))
  select count(*)::int from saldrian
$$;
revoke all on function public._conta_envio_solo_pendientes(uuid) from public, anon, authenticated;
grant execute on function public._conta_envio_solo_pendientes(uuid) to service_role;

create or replace function public._conta_envio_solo_puede()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.platform_admins p where p.user_id = auth.uid() and p.active)
$$;
revoke all on function public._conta_envio_solo_puede() from public, anon, authenticated;
grant execute on function public._conta_envio_solo_puede() to service_role;

create or replace function public.conta_envio_solo_ver(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_u public.conta_envio_solo_cambio;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into v_u from public.conta_envio_solo_cambio where company_id = p_company order by id desc limit 1;
  return jsonb_build_object('conectado', coalesce(v_u.conectado, false), 'at', v_u.at, 'por', v_u.por_nombre, 'puede', public._conta_envio_solo_puede(),
    'pendientes', public._conta_envio_solo_pendientes(p_company),
    'espera_dias', (select factura_espera_dias from public.conta_gestoria_ajustes where company_id = p_company),
    -- La empresa que emite sola su mes, con esa emisión apagada: conectar el envío no manda nada hasta que se encienda.
    'emision_apagada', exists (select 1 from public.conta_qbo_solo q where q.company_id = p_company and not q.emitir));
end $$;
comment on function public.conta_envio_solo_ver(uuid) is
  'El envío automático de facturas de una empresa: si está conectado, quién y cuándo lo puso, si quien mira puede cambiarlo y cuántas ya emitidas saldrían.';
revoke all on function public.conta_envio_solo_ver(uuid) from public, anon;
grant execute on function public.conta_envio_solo_ver(uuid) to authenticated, service_role;

create or replace function public.conta_envio_solo_poner(p_company uuid, p_conectar boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text; v_n int;
begin
  if not public._conta_envio_solo_puede() then
    raise exception 'Solo el administrador de Sumied conecta o desconecta el envío automático de facturas.' using errcode = '42501';
  end if;
  if p_conectar is null then raise exception 'Falta decir si se conecta o se desconecta.' using errcode = '22023'; end if;
  select account_id into v_cuenta from public.company where id = p_company for update;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  v_quien := coalesce(public.conta_nombre_actor(), 'Administrador de Sumied');
  -- La empresa que emite sola su mes: su llave de enviar es esta misma, y se iguala siempre. La de emitir no se toca.
  update public.conta_qbo_solo set enviar = p_conectar, encendido_por = v_quien, at = now() where company_id = p_company and enviar is distinct from p_conectar;
  if public.conta_envio_solo_conectado(p_company) = p_conectar then
    return jsonb_build_object('conectado', p_conectar, 'frase', case when p_conectar then 'El envío automático ya estaba conectado.' else 'El envío automático ya estaba desconectado.' end);
  end if;
  insert into public.conta_envio_solo_cambio (account_id, company_id, conectado, por_id, por_nombre) values (v_cuenta, p_company, p_conectar, auth.uid(), v_quien);
  v_n := public._conta_envio_solo_pendientes(p_company);
  return jsonb_build_object('conectado', p_conectar, 'frase', case
    when not p_conectar then 'Desconectado: las facturas se siguen haciendo, pero no sale ninguna sola a los clientes.'
    when v_n = 0 then 'Conectado: desde ahora cada factura que haga Sumied sale sola a su cliente. Ahora mismo no hay ninguna esperando.'
    when v_n = 1 then 'Conectado: desde ahora cada factura que haga Sumied sale sola a su cliente. La que ya estaba hecha sale en la próxima pasada.'
    else format('Conectado: desde ahora cada factura que haga Sumied sale sola a su cliente. Las %s que ya estaban hechas salen en la próxima pasada.', v_n) end);
end $$;
comment on function public.conta_envio_solo_poner(uuid, boolean) is
  'Conecta o desconecta el envío automático de facturas de una empresa. Solo un administrador de la plataforma; deja apuntado quién y cuándo.';
revoke all on function public.conta_envio_solo_poner(uuid, boolean) from public, anon;
grant execute on function public.conta_envio_solo_poner(uuid, boolean) to authenticated, service_role;

-- ── 4. Las funciones que cambian: respaldo y texto nuevo ────────────────────────────────────────────
select public._respaldar_funcion('public.conta_cobro_seguir(uuid)', '20261225T2200_9i563i_espera_y_envio_automatico');
select public._respaldar_funcion('public.conta_extra_nota_seguir(uuid)', '20261225T2200_9i563i_espera_y_envio_automatico');
select public._respaldar_funcion('public._conta_crm_cobro_marca(uuid)', '20261225T2200_9i563i_espera_y_envio_automatico');
select public._respaldar_funcion('public._conta_cobrado_sin_factura(uuid,date)', '20261225T2200_9i563i_espera_y_envio_automatico');
select public._respaldar_funcion('public.conta_cobrado_sin_factura_vigilar(date)', '20261225T2200_9i563i_espera_y_envio_automatico');
select public._respaldar_funcion('public.conta_envio_factura_nota_empezar(uuid)', '20261225T2200_9i563i_espera_y_envio_automatico');
select public._respaldar_funcion('public.conta_envio_factura_extra_empezar(uuid)', '20261225T2200_9i563i_espera_y_envio_automatico');

CREATE OR REPLACE FUNCTION public.conta_cobro_seguir(p_company uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_x record; v_nuevo text; v_facturadas int := 0; v_deshechos int := 0; v_cambios int := 0; v_fallos int := 0; v_esperan int := 0;
  v_msg text; v_visto timestamptz; v_el date; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_num text;
  -- La empresa espera a las devoluciones: un cobro devuelto antes de facturarse no se factura nunca, tampoco si GoCardless ya lo había ingresado.
  v_espera boolean := exists (select 1 from public.conta_gestoria_ajustes where company_id = p_company and factura_espera_dias is not null);
begin
  -- Después de cada lectura (que renueva las diferencias), los clientes sin código vuelven a «Pendiente de revisar».
  perform public._conta_cobro_codigos(p_company);
  for v_x in
    select r.id, r.estado, r.gc_estado, r.invoice_id, r.asiento_cobro, r.asiento_devolucion, b.estado as gc, b.fecha,
           r.motivo_devolucion, b.motivo_es as motivo_gc, (b.payout_gc_id is not null) as liquidado,
           r.cobrado_visto_at, r.numero, r.cobrar_cent, r.mes
      from public.conta_recibo r join public.conta_gc_cobro b on b.company_id = r.company_id and b.gc_id = r.gc_cobro_id
     where r.company_id = p_company and r.gc_cobro_id is not null
  loop
    v_visto := v_x.cobrado_visto_at;
    -- C5 · La primera vez que se ve cobrado, se apunta cuándo: la factura sale un día hábil después, o cuando pasan los días de espera de la empresa.
    if v_x.gc in ('confirmed', 'paid_out') and v_visto is null then
      v_visto := now();
      update public.conta_recibo set cobrado_visto_at = v_visto where id = v_x.id;
    end if;
    v_el := public._conta_cobro_factura_dia(p_company, v_visto, v_x.fecha);
    v_num := coalesce(v_x.numero || ' ', '');
    if v_x.gc is distinct from v_x.gc_estado then
      v_nuevo := public._conta_cobro_estado(v_x.gc, v_x.invoice_id is not null);
      update public.conta_recibo set gc_estado = v_x.gc, estado = v_nuevo,
        confirmado_el = case when v_x.gc in ('confirmed', 'paid_out') then coalesce(confirmado_el, v_x.fecha) else confirmado_el end, updated_at = now()
       where id = v_x.id;
      perform public._conta_cobro_evento(v_x.id, v_nuevo, case v_nuevo
        when 'en_el_banco' then 'Cobro en el banco del cliente.'
        when 'cobrado' then 'Cobro confirmado. Si el banco no lo devuelve antes, se factura el ' || to_char(v_el, 'DD/MM/YYYY') || '.'
        when 'devuelto' then case when v_x.asiento_cobro is null then 'Devuelto sin fondos: pasa a «Te deben» y no tiene factura.' else 'Devuelto.' end
        when 'retrocedido' then 'Retrocedido: el cliente lo reclamó a su banco.'
        when 'cancelado' then 'Cancelado en GoCardless: no se ha cobrado.'
        else 'Enviado.' end, jsonb_build_object('gocardless', v_x.gc), null);
      -- C5 · Un cobrado (o facturado) que se devuelve o se reclama REABRE la nota: vuelve a deberse.
      if v_nuevo in ('devuelto', 'retrocedido') and v_x.estado in ('cobrado', 'facturado') then
        perform public._conta_cobro_evento(v_x.id, 'reabierta',
          'La nota ' || v_num || 'vuelve a estar pendiente de cobro: ' || public._conta_qbo_eur(v_x.cobrar_cent) || ' €'
          || case when v_x.invoice_id is not null then '. Su factura se queda; lo cobrado se deshace.' else ', y no tiene factura.' end,
          jsonb_build_object('gocardless', v_x.gc, 'antes', v_x.estado), null);
      end if;
      v_cambios := v_cambios + 1;
    end if;
    -- nº 77 · El motivo del devuelto o el retrocedido, en el recibo (en cuanto la lectura lo trae).
    if v_x.gc in ('failed', 'charged_back', 'customer_approval_denied') and v_x.motivo_gc is not null
       and v_x.motivo_devolucion is distinct from v_x.motivo_gc then
      update public.conta_recibo set motivo_devolucion = v_x.motivo_gc, updated_at = now() where id = v_x.id;
    end if;
    begin
      if v_x.gc in ('confirmed', 'paid_out') and v_x.invoice_id is null then
        -- C5 · El día en que toca (_conta_cobro_factura_dia); antes, espera (lo recoge la lectura siguiente).
        if v_hoy >= v_el then
          perform public._conta_cobro_facturar(v_x.id);
          v_facturadas := v_facturadas + 1;
        else
          v_esperan := v_esperan + 1;
        end if;
      elsif v_x.gc in ('failed', 'charged_back') and v_x.invoice_id is null and v_x.liquidado and not v_espera then
        -- nº 79 · Liquidado y después devuelto o reclamado: su factura y su cobro, y después la devolución.
        perform public._conta_cobro_facturar(v_x.id);
        perform public._conta_cobro_devolver(v_x.id);
        update public.conta_recibo set estado = public._conta_cobro_estado(v_x.gc, true), updated_at = now() where id = v_x.id;
        v_facturadas := v_facturadas + 1;
        v_deshechos := v_deshechos + 1;
      elsif v_x.gc in ('failed', 'charged_back') and v_x.asiento_cobro is not null and v_x.asiento_devolucion is null then
        perform public._conta_cobro_devolver(v_x.id);
        v_deshechos := v_deshechos + 1;
      end if;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      v_fallos := v_fallos + 1;
      perform public._conta_cobro_evento(v_x.id, 'fallo', 'No se ha podido terminar: ' || v_msg, null, null);
    end;
  end loop;
  return jsonb_build_object('cambios', v_cambios, 'facturadas', v_facturadas, 'esperan', v_esperan, 'deshechos', v_deshechos, 'fallos', v_fallos);
end $function$;

CREATE OR REPLACE FUNCTION public.conta_extra_nota_seguir(p_company uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_x record; v_nuevo text; v_facturadas int := 0; v_deshechos int := 0; v_cambios int := 0; v_fallos int := 0; v_esperan int := 0;
  v_msg text; v_visto timestamptz; v_el date; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_motivo text;
  -- La empresa espera a las devoluciones: un cobro devuelto antes de facturarse no se factura nunca, tampoco si GoCardless ya lo había ingresado.
  v_espera boolean := exists (select 1 from public.conta_gestoria_ajustes where company_id = p_company and factura_espera_dias is not null);
begin
  for v_x in
    select n.id, n.estado, n.gc_estado, n.invoice_id, n.asiento_cobro, n.asiento_devolucion, b.estado as gc, b.fecha, n.motivo_devolucion, b.motivo_es as motivo_gc,
           (b.payout_gc_id is not null) as liquidado, n.cobrado_visto_at, n.numero, n.total_cent
      from public.conta_extra_nota n join public.conta_gc_cobro b on b.company_id = n.company_id and b.gc_id = n.gc_cobro_id
     where n.company_id = p_company and n.gc_cobro_id is not null and n.estado not in ('cancelada', 'anulada')
  loop
    -- El estado, el motivo y la tarea van FUERA del bloque de la factura: si facturar falla, lo visto no se deshace.
    begin
      v_visto := v_x.cobrado_visto_at;
      -- La primera vez que se ve cobrado, se apunta cuándo: la factura sale un día hábil de SEPA después, o cuando pasan los días de espera de la empresa.
      if v_x.gc in ('confirmed', 'paid_out') and v_visto is null then
        v_visto := now();
        update public.conta_extra_nota set cobrado_visto_at = v_visto where id = v_x.id;
      end if;
      v_el := public._conta_cobro_factura_dia(p_company, v_visto, v_x.fecha);
      if v_x.gc is distinct from v_x.gc_estado then
        v_nuevo := case public._conta_cobro_estado(v_x.gc, v_x.invoice_id is not null)
          when 'enviado' then 'enviada' when 'en_el_banco' then 'en_el_banco' when 'cobrado' then 'cobrada' when 'facturado' then 'facturada'
          when 'devuelto' then 'devuelta' when 'retrocedido' then 'retrocedida' when 'cancelado' then 'cancelada' else v_x.estado end;
        update public.conta_extra_nota set gc_estado = v_x.gc, estado = v_nuevo,
          confirmado_el = case when v_x.gc in ('confirmed', 'paid_out') then coalesce(confirmado_el, v_x.fecha) else confirmado_el end, updated_at = now()
         where id = v_x.id;
        perform public._conta_extra_nota_evento(v_x.id, v_nuevo, case v_nuevo
          when 'en_el_banco' then 'Cobro en el banco del cliente.'
          when 'cobrada' then 'Cobro confirmado. Si el banco no lo devuelve antes, se factura el ' || to_char(v_el, 'DD/MM/YYYY') || '.'
          when 'devuelta' then case when v_x.asiento_cobro is null then 'Devuelto sin fondos: vuelve a deberse y no tiene factura.' else 'Devuelto.' end
          when 'retrocedida' then 'Retrocedido: el cliente lo reclamó a su banco.'
          when 'cancelada' then 'Cancelado en GoCardless: no se ha cobrado.'
          else 'Enviado.' end, jsonb_build_object('gocardless', v_x.gc), null);
        if v_nuevo in ('devuelta', 'retrocedida') then
          perform public._conta_extra_nota_evento(v_x.id, v_nuevo, 'Vuelve a deberse: ' || public._conta_qbo_eur(v_x.total_cent) || ' €'
            || case when v_x.invoice_id is not null then '. Su factura se queda; lo cobrado se deshace.' else ', y no tiene factura.' end,
            jsonb_build_object('gocardless', v_x.gc, 'antes', v_x.estado), null);
        end if;
        v_cambios := v_cambios + 1;
        -- Entra en devuelto: UNA tarea en el CRM, solo al entrar (si falla, queda dicho y lo demás sigue).
        if v_x.gc in ('failed', 'charged_back', 'customer_approval_denied') then
          begin
            perform public._conta_extra_nota_tarea_devuelta(v_x.id);
          exception when others then
            get stacked diagnostics v_msg = message_text;
            perform public._conta_extra_nota_evento(v_x.id, 'fallo', 'No se ha podido crear la tarea del CRM: ' || v_msg, null, null);
          end;
        end if;
      end if;
      -- El motivo del devuelto o el retrocedido, en la nota, en cuanto la lectura lo trae.
      if v_x.gc in ('failed', 'charged_back', 'customer_approval_denied') and v_x.motivo_gc is not null and v_x.motivo_devolucion is distinct from v_x.motivo_gc then
        update public.conta_extra_nota set motivo_devolucion = v_x.motivo_gc, updated_at = now() where id = v_x.id;
      end if;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      v_fallos := v_fallos + 1;
      perform public._conta_extra_nota_evento(v_x.id, 'fallo', 'No se ha podido terminar: ' || v_msg, null, null);
      continue;
    end;
    -- Solo la factura y la devolución, en su propio bloque.
    begin
      if v_x.gc in ('confirmed', 'paid_out') and v_x.invoice_id is null then
        if v_hoy >= v_el then
          perform public._conta_extra_nota_facturar(v_x.id);
          v_facturadas := v_facturadas + 1;
        else
          v_esperan := v_esperan + 1;
        end if;
      elsif v_x.gc in ('failed', 'charged_back') and v_x.invoice_id is null and v_x.liquidado and not v_espera then
        -- Liquidado y después devuelto o reclamado: su factura y su cobro, y después la devolución.
        perform public._conta_extra_nota_facturar(v_x.id);
        perform public._conta_extra_nota_devolver(v_x.id);
        update public.conta_extra_nota set estado = case when v_x.gc = 'charged_back' then 'retrocedida' else 'devuelta' end, updated_at = now() where id = v_x.id;
        v_facturadas := v_facturadas + 1; v_deshechos := v_deshechos + 1;
      elsif v_x.gc in ('failed', 'charged_back') and v_x.asiento_cobro is not null and v_x.asiento_devolucion is null then
        perform public._conta_extra_nota_devolver(v_x.id);
        v_deshechos := v_deshechos + 1;
      end if;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      v_fallos := v_fallos + 1;
      perform public._conta_extra_nota_evento(v_x.id, 'fallo', 'No se ha podido terminar: ' || v_msg, null, null);
    end;
  end loop;
  return jsonb_build_object('cambios', v_cambios, 'facturadas', v_facturadas, 'esperan', v_esperan, 'deshechos', v_deshechos, 'fallos', v_fallos);
end $function$;

CREATE OR REPLACE FUNCTION public._conta_crm_cobro_marca(p_recibo uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_r public.conta_recibo; v_pend boolean; v_debia date; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  select * into v_r from public.conta_recibo where id = p_recibo;
  v_pend := coalesce(v_r.estado = 'cobrado' and v_r.invoice_id is null, false);
  v_debia := case when v_pend and v_r.cobrado_visto_at is not null
                  then greatest(public._conta_crm_habil_mas((v_r.cobrado_visto_at at time zone 'Europe/Madrid')::date, 1),
                                public._conta_cobro_factura_dia(v_r.company_id, v_r.cobrado_visto_at,
                                  coalesce((select b.fecha from public.conta_gc_cobro b where b.company_id = v_r.company_id and b.gc_id = v_r.gc_cobro_id), v_r.cargo_el))) end;
  return jsonb_build_object('factura_pendiente', v_pend, 'factura_debia_salir', v_debia,
                            'factura_tarde', coalesce(v_debia is not null and public._conta_crm_habiles_entre(v_debia, v_hoy) >= 1, false));
end $function$;

CREATE OR REPLACE FUNCTION public._conta_cobrado_sin_factura(p_company uuid, p_desde date)
 RETURNS TABLE(clave text, via text, fecha date, cent bigint, party_id uuid, nombre text, concepto text, motivo text, puede_ser text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with buena as materialized (
    -- La factura que vale: emitida, no anulada y sin una rectificativa que la anule entera.
    select i.id, round(i.total * 100)::bigint cent from public.customer_invoice i
     where i.company_id = p_company and i.status = 'emitida' and i.doc_type = 'factura'
       and not exists (select 1 from public.customer_invoice z where z.company_id = p_company and z.corrects_id = i.id and z.status = 'emitida' and z.correction_kind = 'anular')
  ), atada as materialized (
    -- Cada clave atada a su factura. Una clave puede ir por partes («<cobro>:recargo», «:l2», «:reparto»): k es la del cobro entero.
    select f.gc_id parte, regexp_replace(f.gc_id, ':(recargo|reparto|suplido|simplificada|l[0-9]+)(:reparto)?$', '') k, b.id, b.cent
      from public.conta_gc_cobro_factura f join buena b on b.id = f.invoice_id where f.company_id = p_company
    union
    select e.clave, e.clave, b.id, b.cent from public.conta_qbo_simplificada_emitida e join buena b on b.id = e.invoice_id where e.company_id = p_company
  ), linea as materialized (
    -- Las líneas preparadas de cada cobro. Una cuota devuelta que luego paga el banco va con su clave de GoCardless y, en origen_clave, la del banco.
    select i.gc_cobro_id parte, coalesce(i.origen_clave, regexp_replace(i.gc_cobro_id, ':(recargo|reparto|suplido|simplificada|l[0-9]+)(:reparto)?$', '')) k, round(i.total * 100)::bigint cent
      from public.conta_cegid_incidencia i where i.company_id = p_company and i.estado in ('mandando', 'mandada', 'facturada')
  ), quitada as materialized (
    -- «No se factura» (ya facturado de otra forma, un suplido…): lo decidió una persona.
    select distinct c.clave parte from public.conta_factura_correccion c where c.company_id = p_company and c.tipo = 'no_se_factura' and c.deshecho_at is null
  ), facturado as materialized (
    select z.k, sum(z.cent)::bigint cent from (
      select a.k, a.id, a.cent from atada a
      union select l.k, a.id, a.cent from linea l join atada a on a.parte = l.parte
      union select 'mov:' || r.movement_id, a.id, a.cent from public.conta_banco_cobro_recibo r join atada a on a.k = r.gc_id where r.company_id = p_company) z
     group by z.k
  ), quitado as materialized (
    -- Lo que no se factura y lo que paga una factura que ya existía, a cuenta («351,61 € de la 1/2515»).
    select y.k, sum(y.cent)::bigint cent from (
      select l.k, l.cent from linea l join quitada q on q.parte = l.parte
      union all select d.clave, d.cent from public.conta_banco_decision_parte d where d.company_id = p_company) y
     group by y.k
  ), suelta as materialized (
    select l.k, sum(l.cent)::bigint cent from linea l
     where not exists (select 1 from atada a where a.parte = l.parte) and not exists (select 1 from quitada q where q.parte = l.parte) group by l.k
  ), gc as (
    select g.gc_id clave, g.gc_id k, 'GoCardless'::text via, g.fecha, round(g.importe * 100)::bigint cent, g.descripcion concepto, null::text estado, null::text decision,
           (select k.party_id from public.conta_gc_mandato m join public.conta_gc_cliente k on k.company_id = m.company_id and k.gc_id = m.gc_cliente_id
             where m.company_id = g.company_id and m.gc_id = g.mandato_gc_id limit 1) party
      from public.conta_gc_cobro g where g.company_id = p_company and g.fecha >= p_desde and g.estado in ('confirmed', 'paid_out')
  ), banco as (
    select 'mov:' || b.movement_id clave, 'mov:' || b.movement_id k, 'Banco'::text via, b.fecha, round(b.importe * 100)::bigint cent, m.bank_concept concepto, b.estado, d.decision,
           case when d.clave is not null and d.cliente is not null then (select c.party_id from public.conta_cobro_cliente c where c.company_id = b.company_id and c.codigo_cliente = d.cliente limit 1)
                else coalesce(b.decidido_party, b.party_id) end party
      from public.conta_banco_cobro b
      join public.bank_movement m on m.id = b.movement_id and m.company_id = b.company_id
      left join public.conta_banco_decision d on d.company_id = b.company_id and d.clave = 'mov:' || b.movement_id
     where b.company_id = p_company and b.fecha >= p_desde and b.estado not in ('tarjeta', 'no_es_cobro') and not coalesce(b.decidido_ninguno, false)
       -- «otra» es lo que no paga un cliente (una compra devuelta, unos intereses), salvo que una persona haya dicho que se factura.
       and (b.via <> 'otra' or d.decision in ('facturar', 'simplificada'))
       and coalesce(d.decision, '') not in ('no_es_cobro', 'paga_factura', 'suplido_recibido') and coalesce(cardinality(b.paga_facturas), 0) = 0
    union all
    -- Una entrada del banco que el cruce no ha mirado: tampoco se calla. Lo de GoCardless es la suma de sus cobros, que ya están arriba.
    select 'mov:' || m.id, 'mov:' || m.id, 'Banco', m.op_date, round(m.amount * 100)::bigint, m.bank_concept, 'sin_cruzar', d.decision, null::uuid
      from public.bank_movement m left join public.conta_banco_decision d on d.company_id = m.company_id and d.clave = 'mov:' || m.id
     where m.company_id = p_company and m.op_date >= p_desde and m.amount > 0 and m.status not in ('ignorado', 'posible_repetido') and m.bank_concept !~* 'gocardless'
       and coalesce(d.decision, '') not in ('no_es_cobro', 'paga_factura', 'suplido_recibido')
       and not exists (select 1 from public.conta_banco_cobro b where b.movement_id = m.id)
  ), tarjeta as (
    select public._conta_qbo_clave_tpv(t.pagado_en, t.importe) clave, public._conta_qbo_clave_tpv(t.pagado_en, t.importe) k, 'Tarjeta'::text via,
           (t.pagado_en at time zone 'Europe/Madrid')::date fecha, round(t.importe * 100)::bigint cent, null::text concepto, t.estado, d.decision,
           coalesce((select c.party_id from public.conta_cobro_cliente c where c.company_id = t.company_id and c.codigo_cliente = d.cliente limit 1), t.party_id) party
      from public.conta_banco_cobro_tarjeta t
      left join public.conta_banco_decision d on d.company_id = t.company_id and d.clave = public._conta_qbo_clave_tpv(t.pagado_en, t.importe)
     where t.company_id = p_company and t.movement_id is not null and (t.pagado_en at time zone 'Europe/Madrid')::date >= p_desde
       -- Ya facturada en el CRM, salvo que una persona haya decidido otra cosa: manda la decisión.
       and (t.etapa is distinct from 'factura_final' or d.decision is not null) and coalesce(d.decision, '') not in ('no_es_cobro', 'paga_factura', 'suplido_recibido')
  ), dia_tpv as (
    -- El banco solo da el total del día del TPV: lo que falta por saber de quién es.
    select 'tpvdia:' || b.movement_id clave, 'mov:' || b.movement_id k, 'Tarjeta'::text via, b.fecha,
           round(b.importe * 100)::bigint - coalesce((select sum(round(t.importe * 100)) from public.conta_banco_cobro_tarjeta t where t.company_id = b.company_id and t.movement_id = b.movement_id), 0)::bigint cent,
           m.bank_concept concepto, 'dia'::text estado, d.decision, null::uuid party
      from public.conta_banco_cobro b
      join public.bank_movement m on m.id = b.movement_id and m.company_id = b.company_id
      left join public.conta_banco_decision d on d.company_id = b.company_id and d.clave = 'mov:' || b.movement_id
     where b.company_id = p_company and b.fecha >= p_desde and b.estado = 'tarjeta' and not coalesce(b.decidido_ninguno, false)
       and coalesce(d.decision, '') not in ('no_es_cobro', 'paga_factura', 'suplido_recibido')
  ), todo as (
    select * from gc union all select * from banco union all select * from tarjeta union all select * from dia_tpv where cent > 0
  ), falta as (
    -- Lo que le falta: el cobro menos sus facturas (la factura del mes puede llevar más cosas y valer más) y menos lo que no se factura o paga otra que ya existía; y, si una
    -- de sus líneas no está en ninguna factura, al menos esa línea. Sin nada, el cobro entero.
    select t.*, t.cent entero, case
             when coalesce(f.cent, 0) = 0 and q.cent is null then case when exists (select 1 from quitada x where x.parte = t.k) then 0 else t.cent end
             else least(t.cent, greatest(t.cent - coalesce(f.cent, 0) - coalesce(q.cent, 0), coalesce(s.cent, 0), 0)) end queda
      from todo t left join facturado f on f.k = t.k left join quitado q on q.k = t.k left join suelta s on s.k = t.k
  )
  select t.clave, t.via, t.fecha, t.queda, t.party, p.name, t.concepto,
         case when es.gc_id is not null then format('Es de la nota %s: su factura sale sola el %s.', es.nota, to_char(es.sale_el, 'DD/MM/YYYY'))
              when t.queda < t.entero then format('Falta por facturar una parte: %s € de %s €.', public._conta_qbo_eur(t.queda), public._conta_qbo_eur(t.entero))
              when em.entra is false and em.motivo ilike 'GoCardless no lo ha cobrado%' then 'Se cobró después de preparar las facturas de su mes.'
              when em.entra is false then em.motivo
              when em.entra or t.decision in ('facturar', 'simplificada') then 'Decidido: falta emitir su factura.'
              when t.estado = 'dia' then 'Pago con tarjeta: el banco no dice quién pagó.'
              when t.estado = 'sin_cruzar' then 'El cruce del banco aún no la ha mirado.'
              when t.estado = 'sin_cliente' then 'No se sabe quién paga.'
              when t.estado = 'por_confirmar' then 'Falta confirmar el cliente.'
              when t.party is null then 'No está atado a la ficha de un cliente.'
              else 'Aún no se ha preparado su factura.' end motivo,
         f.numero puede_ser
    from falta t
    left join public.party p on p.id = t.party
    left join public._conta_cobro_en_espera(p_company, (now() at time zone 'Europe/Madrid')::date) es on es.gc_id = t.clave
    left join public.conta_cobro_emision em on em.company_id = p_company and em.clave = t.k
    left join lateral (
      -- Una factura suya, de esas fechas y sin ningún cobro atado, puede ser la de este cobro: se dice, para no hacerla dos veces.
      select i.number_text numero from public.customer_invoice i join buena b on b.id = i.id
       where i.company_id = p_company and i.party_id = t.party and i.issue_date between t.fecha - 35 and t.fecha + 45 and b.cent >= t.queda
         and not exists (select 1 from public.conta_gc_cobro_factura x where x.company_id = p_company and x.invoice_id = i.id)
         and not exists (select 1 from public.conta_qbo_simplificada_emitida x where x.company_id = p_company and x.invoice_id = i.id)
       order by (b.cent = t.queda) desc, abs(i.issue_date - t.fecha), i.number_text limit 1) f on true
   where t.queda > 0
$function$;

CREATE OR REPLACE FUNCTION public.conta_cobrado_sin_factura_vigilar(p_dia date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_dia date := coalesce(p_dia, (now() at time zone 'Europe/Madrid')::date);
  k record; v_n int; v_cent bigint; v_nuevos int; v_nuevos_cent bigint; v_lista int; v_todos boolean; v_fallos int := 0; v_txt text; v_id bigint;
  v_vigiladas int := 0; v_correos int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('cobrado_sin_factura-' || v_dia::text));
  for k in
    select c.*, coalesce(nullif(btrim(co.trade_name), ''), co.legal_name) empresa
      from public.conta_cobrado_vigilancia_config c join public.company co on co.id = c.company_id and co.account_id = c.account_id
     where c.activa order by c.company_id
  loop
    v_vigiladas := v_vigiladas + 1;
    begin
      drop table if exists _csf2_hoy;
      create temp table _csf2_hoy on commit drop as select * from public._conta_cobrado_sin_factura(k.company_id, k.desde);
      -- Lo que ya tiene factura deja de estar avisado: si volviera a quedarse sin ella, avisa otra vez.
      delete from public.conta_cobrado_vigilancia_visto v where v.company_id = k.company_id and not exists (select 1 from _csf2_hoy h where h.clave = v.clave);
      -- Lo de los tres últimos días aún puede estar entrando en «Facturar el mes»: no se avisa todavía.
      delete from _csf2_hoy where fecha >= v_dia - 3;
      -- Lo de una nota de Sumied que aún está en sus días de espera tampoco: su factura sale sola (se ve en la pantalla, con su día).
      delete from _csf2_hoy h using public._conta_cobro_en_espera(k.company_id, v_dia) e where e.gc_id = h.clave;
      select count(*), coalesce(sum(h.cent), 0), count(*) filter (where v.clave is null), coalesce(sum(h.cent) filter (where v.clave is null), 0)
        into v_n, v_cent, v_nuevos, v_nuevos_cent
        from _csf2_hoy h left join public.conta_cobrado_vigilancia_visto v on v.company_id = k.company_id and v.clave = h.clave;
      -- Un correo solo si hay algo nuevo, o los lunes si algo sigue pendiente.
      if v_n = 0 or (v_nuevos = 0 and (extract(isodow from v_dia) <> 1 or v_dia < k.lunes_desde)) then continue; end if;
      -- La lista es la de los nuevos; el lunes (o sin nuevos), la de todos.
      v_todos := v_nuevos = 0 or (extract(isodow from v_dia) = 1 and v_dia >= k.lunes_desde);
      select string_agg(x.t, E'\n' order by x.o) into v_txt from (
        select row_number() over (order by h.fecha, h.nombre nulls last, h.clave) o,
               format('- %s · %s · %s € · %s · %s%s', to_char(h.fecha, 'DD/MM'), coalesce(h.nombre, left(h.concepto, 60), 'sin cliente'), public._conta_qbo_eur(h.cent), h.via, h.motivo,
                 case when h.puede_ser is not null then format(' Puede ser la factura %s.', h.puede_ser) else '' end) t
          from _csf2_hoy h
         where v_todos or not exists (select 1 from public.conta_cobrado_vigilancia_visto v where v.company_id = k.company_id and v.clave = h.clave)
         order by h.fecha, h.nombre nulls last, h.clave limit 80) x;
      v_lista := case when v_todos then v_n else v_nuevos end;
      v_id := public.encolar_alerta('cobrado_sin_factura',
        case when v_nuevos > 0 then format('%s: %s sin factura (%s €)', k.empresa, case when v_nuevos = 1 then '1 cobro nuevo' else v_nuevos || ' cobros nuevos' end, public._conta_qbo_eur(v_nuevos_cent))
             else format('%s: %s sin factura (%s €)', k.empresa, case when v_n = 1 then 'sigue 1 cobro' else 'siguen ' || v_n || ' cobros' end, public._conta_qbo_eur(v_cent)) end,
        format(E'Control diario de %s (%s). Cobros de hace más de tres días sin factura: %s, %s € (nuevos: %s, %s €; ya avisados: %s, %s €).\n\n', k.empresa, to_char(v_dia, 'DD/MM/YYYY'),
               v_n, public._conta_qbo_eur(v_cent), v_nuevos, public._conta_qbo_eur(v_nuevos_cent), v_n - v_nuevos, public._conta_qbo_eur(v_cent - v_nuevos_cent))
          || case when v_todos then E'Todos:\n' else E'Los nuevos:\n' end || v_txt || case when v_lista > 80 then format(E'\n… y %s más.', v_lista - 80) else '' end
          || E'\n\nSe ven en Facturación › Recibos y cobros › «Cobrado sin factura». Este correo es interno: no ha salido nada a clientes ni se ha hecho ninguna factura.',
        'cobrado_sin_factura-' || k.company_id::text || '-' || to_char(v_dia, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'critico');
      if v_id is not null then
        v_correos := v_correos + 1;
        insert into public.conta_cobrado_vigilancia_visto (company_id, clave, avisado_el)
        select k.company_id, h.clave, v_dia from _csf2_hoy h on conflict (company_id, clave) do nothing;
      end if;
    exception when others then
      -- El silencio no es «bien»: si el control falla, se dice (solo el código del error).
      v_fallos := v_fallos + 1;
      begin
        v_id := public.encolar_alerta('cobrado_sin_factura', format('No se pudo mirar lo cobrado sin factura de %s', k.empresa),
          format('El control diario de %s no ha podido pasar hoy (%s): error %s. Míralo en Recibos y cobros › «Cobrado sin factura».', k.empresa, to_char(v_dia, 'DD/MM/YYYY'), sqlstate),
          'cobrado_sin_factura-' || k.company_id::text || '-' || to_char(v_dia, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'critico');
        if v_id is not null then v_correos := v_correos + 1; end if;
      exception when others then
        -- Ni siquiera se pudo avisar: que no tumbe a las demás empresas; queda en el registro y en lo que devuelve.
        raise warning 'CSF2 · no se pudo avisar del fallo de %: %', k.company_id, sqlstate;
      end;
    end;
  end loop;
  return jsonb_build_object('dia', v_dia, 'empresas', v_vigiladas, 'correos', v_correos, 'fallos', v_fallos);
end $function$;

CREATE OR REPLACE FUNCTION public.conta_envio_factura_nota_empezar(p_invoice uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_r public.conta_recibo; v_antes jsonb; v_e jsonb;
begin
  select * into v_r from public.conta_recibo where invoice_id = p_invoice and numero is not null limit 1;
  if v_r.id is null then raise exception 'Esa factura no es de una nota de cargo.' using errcode = 'P0002'; end if;
  if v_r.enviado_por is null then raise exception 'No se sabe quién mandó el cargo de la nota %: la factura se envía en su nombre.', v_r.numero using errcode = '23514'; end if;
  -- El envío automático de la empresa, desconectado (como nace): no sale nada. Lo conecta el administrador de Sumied (conta_envio_solo_poner).
  if public.cuenta_puede_salir(v_r.account_id) and not public.conta_envio_solo_conectado(v_r.company_id) then
    raise exception 'El envío automático de facturas está desconectado en esta empresa: no se ha enviado nada. Se conecta en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  v_antes := public._conta_cobro_como(v_r.enviado_por, v_r.account_id);
  begin
    v_e := public.conta_envio_factura_empezar(p_invoice, false, 'Sumied (al cobrarse la ' || v_r.numero || ')');
  exception when others then
    perform public._conta_cobro_dejar(v_antes);
    raise;
  end;
  perform public._conta_cobro_dejar(v_antes);
  return v_e || jsonb_build_object('mes', v_r.mes, 'nota', v_r.numero);
end $function$;

CREATE OR REPLACE FUNCTION public.conta_envio_factura_extra_empezar(p_invoice uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n public.conta_extra_nota; v_antes jsonb; v_e jsonb;
begin
  select * into n from public.conta_extra_nota where invoice_id = p_invoice and numero is not null limit 1;
  if n.id is null then raise exception 'Esa factura no es de una nota de trabajo extra.' using errcode = 'P0002'; end if;
  if coalesce(n.enviado_por, case when n.medio = 'enlace' then n.emitida_por end) is null then raise exception 'No se sabe quién mandó el cargo de la nota %: la factura se envía en su nombre.', n.numero using errcode = '23514'; end if;
  -- El envío automático de la empresa, desconectado (como nace): no sale nada. Lo conecta el administrador de Sumied (conta_envio_solo_poner).
  if public.cuenta_puede_salir(n.account_id) and not public.conta_envio_solo_conectado(n.company_id) then
    raise exception 'El envío automático de facturas está desconectado en esta empresa: no se ha enviado nada. Se conecta en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  v_antes := public._conta_cobro_como(coalesce(n.enviado_por, case when n.medio = 'enlace' then n.emitida_por end), n.account_id);
  begin
    v_e := public.conta_envio_factura_empezar(p_invoice, false, 'Sumied (al cobrarse la ' || n.numero || ')');
  exception when others then
    perform public._conta_cobro_dejar(v_antes);
    raise;
  end;
  perform public._conta_cobro_dejar(v_antes);
  return v_e || jsonb_build_object('nota', n.numero);
end $function$;
