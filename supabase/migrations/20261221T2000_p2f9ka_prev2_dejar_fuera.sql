-- supabase/migrations/20261221T2000_p2f9ka_prev2_dejar_fuera.sql
-- cambia: public.conta_qbo_solo_como · prueba: supabase/staging/sql/20261221_prev2_dejar_fuera_prueba.sql
-- cambia: public.conta_recibo · prueba: supabase/staging/sql/20261221_prev2_dejar_fuera_prueba.sql
--
-- PREV2 · «DEJAR FUERA ESTE MES» con motivo desde «Lo previsto del mes» (cobro/previsto/PREV_especificacion.md).
--   1. AÑADE conta_cobro_fuera_mes: un cliente de una empresa y un mes que no entra en el cobro ni en la emisión sola, con quién, cuándo y por qué
--      (y, si se vuelve a incluir, quién y cuándo). Una fila viva por empresa, cliente y mes.
--   2. AÑADE conta_previsto_dejar_fuera(empresa, mes, cliente, motivo) y conta_previsto_volver_incluir(empresa, mes, cliente). Solo una persona
--      administradora o encargada. Si el cliente ya tiene recibo del mes (cobro desde Sumied, Anny) usa la misma conta_cobro_dejar_fuera de CB2
--      (decisión «este mes no», con su motivo en lo que le ha pasado al recibo); un recibo ya numerado o enviado no se toca: se anula.
--   3. AÑADE el disparador conta_recibo_fuera_mes: un recibo que se prepara después (o que «preparar» vuelve a dejar pendiente) de dejar fuera
--      al cliente nace «este mes no». No cambia ninguna fila al aplicarse.
--   4. CAMBIA conta_qbo_solo_como (misma firma; la vuelta sola de QBO, con sus llaves APAGADAS): al pedir, quita del lote la factura de un cliente
--      dejado fuera, con su porqué. GoCardless sigue cobrando salvo que se pause la suscripción: la pantalla lo dice. Respaldo antes de cambiarla.
-- Vuelta atrás: supabase/vuelta-atras/20261221T2000_p2f9ka_prev2_dejar_fuera.down.sql

select public._respaldar_funcion('public.conta_qbo_solo_como(uuid,text,jsonb)', '20261221T2000_p2f9ka_prev2_dejar_fuera');

create table if not exists public.conta_cobro_fuera_mes (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references public.accounts(id) on delete cascade,
  company_id      uuid not null references public.company(id) on delete cascade,
  party_id        uuid not null references public.party(id) on delete cascade,
  mes             text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  motivo          text not null check (length(btrim(motivo)) between 3 and 200),
  por_name        text,
  creada_at       timestamptz not null default now(),
  vuelto_at       timestamptz,
  vuelto_por_name text
);
create unique index if not exists conta_cobro_fuera_mes_viva on public.conta_cobro_fuera_mes (company_id, party_id, mes) where vuelto_at is null;
create index if not exists conta_cobro_fuera_mes_mes on public.conta_cobro_fuera_mes (account_id, company_id, mes);
comment on table public.conta_cobro_fuera_mes is
  'PREV2 · Clientes que una persona deja fuera de un mes desde «Lo previsto del mes», con su motivo. Solo lo escriben conta_previsto_dejar_fuera y conta_previsto_volver_incluir.';
alter table public.conta_cobro_fuera_mes enable row level security;
drop policy if exists conta_cobro_fuera_mes_lee on public.conta_cobro_fuera_mes;
create policy conta_cobro_fuera_mes_lee on public.conta_cobro_fuera_mes for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_cobro_fuera_mes from anon;
revoke insert, update, delete on public.conta_cobro_fuera_mes from authenticated;
grant select on public.conta_cobro_fuera_mes to authenticated;
grant all on public.conta_cobro_fuera_mes to service_role;

create or replace function public._conta_recibo_fuera_mes()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.decision = 'pendiente' and new.numero is null and new.estado = 'preparado'
     and exists (select 1 from public.conta_cobro_fuera_mes x
                  where x.company_id = new.company_id and x.party_id = new.party_id and x.mes = new.mes and x.vuelto_at is null) then
    new.decision := 'este_mes_no'; new.decidido_por_name := 'Lo previsto del mes'; new.decidido_at := now();
  end if;
  return new;
end $$;
drop trigger if exists conta_recibo_fuera_mes on public.conta_recibo;
create trigger conta_recibo_fuera_mes before insert or update of decision on public.conta_recibo
  for each row execute function public._conta_recibo_fuera_mes();

create or replace function public.conta_previsto_dejar_fuera(p_company uuid, p_mes text, p_party uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_motivo text := btrim(coalesce(p_motivo, '')); v_nombre text; v_recibo uuid; v_qbo boolean;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) and public._acc_empresa_ok(p_company)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then raise exception 'Solo un administrador o un encargado deja a un cliente fuera de un mes.' using errcode = '42501'; end if;
  if coalesce(p_mes, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if length(v_motivo) < 3 or length(v_motivo) > 200 then raise exception 'Di por qué se deja fuera este mes (de 3 a 200 letras).' using errcode = '22023'; end if;
  select name into v_nombre from public.party where id = p_party and account_id = v_cuenta;
  if v_nombre is null then raise exception 'Ese cliente no está.' using errcode = 'P0002'; end if;
  if exists (select 1 from public.conta_cobro_fuera_mes x where x.company_id = p_company and x.party_id = p_party and x.mes = p_mes and x.vuelto_at is null) then
    return jsonb_build_object('frase', format('%s ya estaba fuera de %s.', v_nombre, p_mes));
  end if;
  -- Con recibo del mes: la misma decisión «este mes no» de siempre (CB2); si ya tiene número o se ha enviado, ella dice que no y no se apunta nada.
  select id into v_recibo from public.conta_recibo where company_id = p_company and party_id = p_party and mes = p_mes and account_id = v_cuenta;
  if v_recibo is not null then perform public.conta_cobro_dejar_fuera(v_recibo, v_motivo); end if;
  insert into public.conta_cobro_fuera_mes (account_id, company_id, party_id, mes, motivo, por_name) values (v_cuenta, p_company, p_party, p_mes, v_motivo, v_quien);
  v_qbo := exists (select 1 from public.conta_qbo_solo where company_id = p_company);
  return jsonb_build_object('recibo', v_recibo is not null, 'frase', format('%s se queda fuera de %s: %s. %s GoCardless sigue cobrando su suscripción salvo que la pauses.', v_nombre, p_mes, v_motivo,
    case when v_qbo then 'No se le emitirá sola la factura de ese mes (a mano, en «Facturar el mes»).'
         when v_recibo is not null then 'Su recibo del mes queda en «este mes no».'
         else 'Cuando se prepare el cobro del mes, su recibo nacerá en «este mes no».' end));
end $$;

create or replace function public.conta_previsto_volver_incluir(p_company uuid, p_mes text, p_party uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_nombre text; v_recibo uuid; v_n int;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) and public._acc_empresa_ok(p_company)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then raise exception 'Solo un administrador o un encargado vuelve a incluir a un cliente.' using errcode = '42501'; end if;
  if coalesce(p_mes, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  update public.conta_cobro_fuera_mes set vuelto_at = now(), vuelto_por_name = v_quien
   where company_id = p_company and party_id = p_party and mes = p_mes and account_id = v_cuenta and vuelto_at is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Ese cliente no estaba fuera de ese mes.' using errcode = '23514'; end if;
  select name into v_nombre from public.party where id = p_party and account_id = v_cuenta;
  -- Su recibo, si lo dejó fuera esta decisión y aún no tiene número ni se ha enviado, vuelve a pendiente (hay que aprobarlo otra vez).
  update public.conta_recibo set decision = 'pendiente', decidido_por_name = v_quien, decidido_at = now(), updated_at = now()
   where company_id = p_company and party_id = p_party and mes = p_mes and account_id = v_cuenta and decision = 'este_mes_no' and numero is null and estado = 'preparado'
  returning id into v_recibo;
  if v_recibo is not null then perform public._conta_cobro_evento(v_recibo, 'pendiente', 'Vuelve a incluirse este mes: queda pendiente de aprobar.', null, v_quien); end if;
  return jsonb_build_object('recibo', v_recibo is not null, 'frase', format('%s vuelve a entrar en %s.%s', coalesce(v_nombre, 'El cliente'), p_mes,
    case when v_recibo is not null then ' Su recibo queda pendiente: hay que aprobarlo otra vez.' else '' end));
end $$;

revoke all on function public.conta_previsto_dejar_fuera(uuid, text, uuid, text) from public, anon;
grant execute on function public.conta_previsto_dejar_fuera(uuid, text, uuid, text) to authenticated;
revoke all on function public.conta_previsto_volver_incluir(uuid, text, uuid) from public, anon;
grant execute on function public.conta_previsto_volver_incluir(uuid, text, uuid) to authenticated;

create or replace function public.conta_qbo_solo_como(p_company uuid, p_que text, p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_s public.conta_qbo_solo; v_claims text; v_activa text; v_r jsonb; v_quien constant text := 'Sumied (emisión sola)';
  v_mes text := p_args->>'mes'; v_f jsonb; v_ok jsonb := '[]'::jsonb; v_fuera jsonb := coalesce(p_args->'fuera', '[]'::jsonb);
  v_quitadas jsonb := '[]'::jsonb; v_porque text; v_id uuid; v_inv uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Solo la vuelta del servidor entra por aquí.' using errcode = '42501';
  end if;
  if p_que not in ('numerar', 'apuntar', 'comprobar', 'pedir', 'pdf_de_emitidas', 'envio_empezar') then
    raise exception 'No sé hacer «%» por la vuelta sola.', p_que using errcode = '22023';
  end if;
  if p_que in ('apuntar', 'comprobar', 'pedir', 'pdf_de_emitidas') and coalesce(v_mes, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'El mes va como AAAA-MM.' using errcode = '22023';
  end if;
  select * into v_s from public.conta_qbo_solo where company_id = p_company for share;
  if v_s.company_id is null or not v_s.emitir then
    raise exception 'La llave de emitir de esta empresa está apagada: la vuelta sola no hace nada.' using errcode = '42501';
  end if;
  if p_que = 'envio_empezar' and not v_s.enviar then
    raise exception 'La llave de enviar de esta empresa está apagada: la vuelta sola no envía.' using errcode = '42501';
  end if;
  if v_s.actuar_como is null then
    raise exception 'Falta quién firma la vuelta sola (conta_qbo_solo.actuar_como): no se hace nada.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_profiles up where up.user_id = v_s.actuar_como and up.account_id = v_s.account_id and up.active
                   and up.role = any (array['admin', 'manager'])) then
    raise exception 'Quien firma la vuelta sola ya no es administrador ni encargado de la cuenta: no se hace nada.' using errcode = '42501';
  end if;

  -- Como conta_qbo_emision_trabajar: la sesión de quien firma, solo dentro de esta transacción.
  v_claims := current_setting('request.jwt.claims', true); v_activa := current_setting('folvy.cuenta_activa', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_s.actuar_como, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', v_s.actuar_como::text || ':' || v_s.account_id::text, true);

  if p_que = 'numerar' then
    v_r := public.conta_f3_numerar_fichas(p_company, array(select jsonb_array_elements_text(coalesce(p_args->'parties', '[]'::jsonb)))::uuid[]);
  elsif p_que = 'apuntar' then
    v_r := public.conta_f3_apuntar(p_company, v_mes, p_args->'apuntes');
  elsif p_que = 'comprobar' then
    v_r := public.conta_qbo_comprobar(p_company, v_mes, '1', p_args->'facturas', v_fuera, v_quien);
  elsif p_que = 'pdf_de_emitidas' then
    v_r := public.conta_qbo_pdf_de_emitidas(p_company, v_mes);
  elsif p_que = 'pedir' then
    if jsonb_typeof(p_args->'facturas') <> 'array' then raise exception 'Faltan las facturas.' using errcode = '22023'; end if;
    for v_f in select * from jsonb_array_elements(p_args->'facturas') loop
      v_porque := null;
      -- Nunca dos veces: un cobro que ya está en una factura.
      if exists (select 1 from public.conta_gc_cobro_factura cf where cf.company_id = p_company
                   and cf.gc_id in (select jsonb_array_elements_text(coalesce(v_f->'cobros', '[]'::jsonb)))) then
        v_porque := 'Algún cobro ya tiene factura: no se factura dos veces.';
      end if;
      -- F15 · Un cargo de GoCardless que hoy no está cobrado (devuelto, fallido, cancelado o aún sin confirmar) no se factura.
      -- Todo cobro que no es del banco (mov:) ni con tarjeta (tpv:) es un cargo de GoCardless: tiene que estar en conta_gc_cobro y cobrado
      -- HOY (confirmed o paid_out). Sin fila, con el estado vacío, devuelto, fallido, cancelado o sin confirmar: no se factura.
      if v_porque is null then
        select format('El cargo %s de GoCardless está «%s» hoy: no se factura (si lo paga por otra vía, entra con ese pago).', c.clave, coalesce(g.estado, 'sin leer')) into v_porque
          from jsonb_array_elements_text(coalesce(v_f->'cobros', '[]'::jsonb)) c(clave)
          left join public.conta_gc_cobro g on g.company_id = p_company and g.gc_id = c.clave
         where c.clave not like 'mov:%' and c.clave not like 'tpv:%'
           and coalesce(g.estado, '') not in ('confirmed', 'paid_out')
         limit 1;
      end if;
      -- PREV2 · Dejado fuera este mes con su motivo desde «Lo previsto del mes» (conta_cobro_fuera_mes): no sale solo. Se hace a mano en
      -- «Facturar el mes» si hace falta. La ficha se busca por el código de cliente de la empresa (el mismo de la factura).
      if v_porque is null then
        select format('Dejado fuera este mes por %s: %s.', coalesce(x.por_name, 'una persona'), x.motivo) into v_porque
          from public.conta_cobro_fuera_mes x
          join public.conta_cobro_cliente cc on cc.company_id = x.company_id and cc.party_id = x.party_id
         where x.account_id = v_s.account_id and x.company_id = p_company and x.mes = v_mes and x.vuelto_at is null
           and cc.codigo_cliente = (v_f->>'cliente')::int
         limit 1;
      end if;
      if v_porque is null then
        v_ok := v_ok || jsonb_build_array(v_f);
      else
        v_fuera := v_fuera || jsonb_build_array(jsonb_build_object('cliente', (v_f->>'cliente')::int, 'total_cent', coalesce((v_f->>'total_cent')::bigint, 0), 'porque', v_porque));
        v_quitadas := v_quitadas || jsonb_build_array(jsonb_build_object('cliente', (v_f->>'cliente')::int, 'total_cent', coalesce((v_f->>'total_cent')::bigint, 0), 'porque', v_porque));
      end if;
    end loop;
    if jsonb_array_length(v_ok) = 0 then
      v_r := jsonb_build_object('pedido', false, 'frase', 'No queda ninguna factura que emitir.');
    else
      v_r := public.conta_qbo_emision_pedir(p_company, v_mes, jsonb_build_object('facturas', v_ok, 'fuera', v_fuera), false, v_quien);
      -- Lo pedido por la vuelta, marcado: así solo se envía lo que ella emitió. Si ya había un trabajo de una persona en marcha, pedir no
      -- crea nada: no se marca y se dice que no se ha pedido.
      update public.conta_qbo_emision set plan = plan || jsonb_build_object('solo', true)
       where id = (select id from public.conta_qbo_emision where company_id = p_company and mes = v_mes and estado = 'pedido' order by pedido_en desc limit 1)
         and quien_nombre = v_quien and plan->>'solo' is null
      returning id into v_id;
      v_r := v_r || jsonb_build_object('pedido', v_id is not null, 'trabajo', v_id,
        'frase', case when v_id is null then 'Ya había una emisión del mes en marcha: la vuelta sola no ha pedido nada.' else v_r->>'frase' end);
    end if;
    v_r := v_r || jsonb_build_object('quitadas', v_quitadas);
  elsif p_que = 'envio_empezar' then
    v_inv := nullif(p_args->>'factura', '')::uuid;
    -- Solo se envía lo que emitió la vuelta (un trabajo marcado «solo»), de esta empresa.
    if v_inv is null or not exists (
         select 1 from public.conta_qbo_emision e
          cross join lateral jsonb_array_elements(e.plan->'series') s
          cross join lateral jsonb_array_elements(s->'facturas') f
          cross join lateral jsonb_array_elements_text(f->'cobros') c(clave)
          join public.conta_gc_cobro_factura cf on cf.company_id = e.company_id and cf.gc_id = c.clave
         where e.company_id = p_company and e.plan->>'solo' = 'true' and cf.invoice_id = v_inv) then
      raise exception 'Esa factura no la emitió la vuelta sola: no la envía.' using errcode = '42501';
    end if;
    v_r := public.conta_envio_factura_empezar(v_inv, false, v_quien);
  end if;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('folvy.cuenta_activa', coalesce(v_activa, ''), true);
  return v_r;
end $$;
comment on function public.conta_qbo_solo_como(uuid, text, jsonb) is
  'QF2c · La puerta de la vuelta sola de QBO a lo que exige sesión (apuntar, comprobar, pedir, PDF, envío): solo servicio, solo con la llave encendida, como actuar_como. Quita del lote lo devuelto (F15), lo ya facturado y (PREV2) lo dejado fuera este mes.';
