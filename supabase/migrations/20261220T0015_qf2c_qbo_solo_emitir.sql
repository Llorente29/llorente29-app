-- supabase/migrations/20261220T0015_qf2c_qbo_solo_emitir.sql
--
-- cambia: public.conta_qbo_solo_despertar · prueba: supabase/staging/sql/20261220_qf2c_qbo_solo_emitir_prueba.sql
-- (despierta también de 10:00 a 12:00 de Madrid para rematar PDF y envíos, y su cron pasa a 07–11 UTC; con las llaves apagadas el remate no
-- hace nada. También lo prueba tests/unit/modules/conta/qf2c/sqlQf2c.test.ts, y el ensayo en rollback.)
--
-- QF2c · EMITIR, HACER EL PDF Y ENVIAR desde el servidor (qbo_enero/QF2_diseno.md), detrás de las dos llaves de conta_qbo_solo, que siguen
-- APAGADAS. Con las llaves apagadas, nada cambia: la vuelta de las 9:00 sigue dejando su parte en seco (QF2b).
--   conta_qbo_solo.actuar_como   quién firma lo que hace la vuelta (un administrador o encargado activo de la cuenta). Lo pone Julio a mano
--                                al encender, como las llaves. Sin él, la vuelta no hace nada aunque la llave esté encendida.
--   conta_qbo_solo_como          la ÚNICA puerta de la vuelta a lo que hoy exige sesión: apuntar el mes, comprobar, pedir la emisión, leer lo
--                                emitido para su PDF y empezar un envío. Solo la clave de servicio; solo con la llave encendida (la de enviar,
--                                para enviar); actúa como `actuar_como`, igual que conta_qbo_emision_trabajar actúa como quien pidió. Llama a
--                                las MISMAS funciones que la pantalla (no hay otra manera de emitir). Al pedir, quita del lote, con su porqué:
--                                  · un cobro de GoCardless que hoy no está cobrado (devuelto, fallido, cancelado, sin confirmar, sin leer): F15, las
--                                    3121 y 3125 salieron de cargos ya devueltos;
--                                  · un cobro que ya tiene factura (nunca dos veces; además, la clave de conta_gc_cobro_factura y el cerrojo
--                                    del trabajo del mes).
--                                Solo la serie 1 (Contasimple sigue en pantalla).
--   conta_qbo_solo_despertar     también de 10:00 a 12:00 de Madrid, con { rematar: true }: los PDF y envíos de lo que la vuelta emitió.
-- Vuelta atrás: supabase/vuelta-atras/20261220T0015_qf2c_qbo_solo_emitir.down.sql

alter table public.conta_qbo_solo add column if not exists actuar_como uuid references auth.users(id);
comment on column public.conta_qbo_solo.actuar_como is
  'QF2c · Quién firma lo que hace la vuelta sola (administrador o encargado activo de la cuenta). Lo pone Julio al encender. Sin él, no hace nada.';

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
  'QF2c · La puerta de la vuelta sola de QBO a lo que exige sesión (apuntar, comprobar, pedir, PDF, envío): solo servicio, solo con la llave encendida, como actuar_como. Quita del lote lo devuelto (F15) y lo ya facturado.';
revoke all on function public.conta_qbo_solo_como(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.conta_qbo_solo_como(uuid, text, jsonb) to service_role;

-- La de antes, guardada byte a byte para la vuelta atrás.
select public._respaldar_funcion('public.conta_qbo_solo_despertar(timestamptz)', '20261220T0015_qf2c_qbo_solo_emitir');

create or replace function public.conta_qbo_solo_despertar(p_ahora timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_ahora timestamp := (coalesce(p_ahora, now()) at time zone 'Europe/Madrid');
  v_empresa uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_secreto text;
  v_hora int := extract(hour from v_ahora)::int;
begin
  if v_ahora::date < date '2026-12-23' or v_ahora::date > date '2027-02-28' then return jsonb_build_object('hace', false, 'motivo', 'fuera de la ventana'); end if;
  -- 9:00: la vuelta (en seco con las llaves apagadas). QF2c · 10:00 a 12:00: rematar los PDF y envíos de lo emitido por la vuelta (con un
  -- tope por llamada, para no pasarse del tiempo de una función).
  if v_hora not between 9 and 12 then return jsonb_build_object('hace', false, 'motivo', 'no son entre las 9:00 y las 12:00 de Madrid'); end if;
  if not exists (select 1 from public.company where id = v_empresa) then return jsonb_build_object('hace', false, 'motivo', 'sin la empresa'); end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-qbo-emitir-solo.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-qbo-emitir-solo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := jsonb_build_object('company_id', v_empresa, 'noche', true, 'rematar', v_hora > 9), timeout_milliseconds := 150000);
  return jsonb_build_object('hace', true, 'ahora', v_ahora, 'rematar', v_hora > 9);
end $$;
comment on function public.conta_qbo_solo_despertar(timestamptz) is
  'QF2b/QF2c · Cron de las 9:00 a las 12:00 de Madrid (23/12/2026 a 28/02/2027): despierta a conta-qbo-emitir-solo. Con las llaves apagadas, solo el parte en seco.';
revoke all on function public.conta_qbo_solo_despertar(timestamptz) from public, anon, authenticated;
grant execute on function public.conta_qbo_solo_despertar(timestamptz) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-qbo-emitir-solo') then perform cron.unschedule('conta-qbo-emitir-solo'); end if;
    perform cron.schedule('conta-qbo-emitir-solo', '0 7,8,9,10,11 * * *', $cron$select public.conta_qbo_solo_despertar()$cron$);
  end if;
end $$;
