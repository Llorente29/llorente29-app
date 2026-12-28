-- supabase/migrations/20261228T1000_3qywnx_qbo_espera_devoluciones.sql
--
-- cambia: public._conta_cobro_en_espera · prueba: supabase/staging/sql/20261228_3qywnx_qbo_espera_devoluciones_prueba.sql
-- cambia: public._conta_cobrado_sin_factura · prueba: supabase/staging/sql/20261228_3qywnx_qbo_espera_devoluciones_prueba.sql
-- cambia: public.conta_qbo_solo_como · prueba: supabase/staging/sql/20261228_3qywnx_qbo_espera_devoluciones_prueba.sql
-- cambia: public._conta_envio_solo_pendientes · prueba: supabase/staging/sql/20261228_3qywnx_qbo_espera_devoluciones_prueba.sql
-- cambia: public.conta_gestoria_ajustes · prueba: supabase/staging/sql/20261228_3qywnx_qbo_espera_devoluciones_prueba.sql
--
-- Julio, 28/12 · QBO espera a las devoluciones antes de facturar, como Anny: 5 días hábiles de SEPA completos desde el cargo.
--
--   Por qué: la emisión sola facturaba en cuanto GoCardless decía «confirmed». Medido con diciembre (cargo el 4/12): de 325 cargos confirmados la
--   noche del 8/12, 44 (3.210,60 €) se devolvieron después; el 12/12, ninguno. Cargo el lunes 4/01/2027: factura el martes 12/01.
--
--   1. PONE factura_espera_dias = 5 en QBO (la misma columna y la misma cuenta de días que Anny: _conta_cobro_factura_dia).
--   2. AÑADE _conta_qbo_solo_salida: de cada cargo, si hoy está cobrado y qué día sale su factura. La vuelta aparta con ella lo que espera.
--      Es también la espera de las notas de cargo y de trabajo extra (conta_cobro_seguir, conta_extra_nota_seguir): QBO no tiene ninguna hoy.
--   3. CAMBIA conta_qbo_solo_como: al «pedir», un cargo que aún espera, o que se volvió a pasar en un mes posterior, no se factura (la base lo impide
--      aunque la vuelta se equivoque). Y AÑADE _conta_qbo_solo_frena: no se pide nada sin la lectura de GoCardless de hoy (podría no saberse una
--      devolución), ni lo del mes en curso mientras el anterior tenga cargos sin factura (hasta el día 15): sus facturas llevan fecha de su mes, y la serie no deja una
--      fecha anterior a la última. _conta_qbo_mes_abierto: si un mes aún se puede facturar con su fecha.
--   4. CAMBIA _conta_cobro_en_espera: cuenta también los cargos de la empresa que emite sola, solo con su llave de emitir encendida y si de verdad
--      van a salir solos, para que «Cobrado sin factura» diga su día y su control diario no avise mientras esperan. _conta_cobrado_sin_factura: el
--      texto de esos cargos. _conta_envio_solo_pendientes: el botón «Envío automático» cuenta también lo del mes anterior que sale del 1 al 15.
--
-- No enciende ninguna llave, no emite ni envía nada y no cambia ningún importe. «Facturar el mes», en pantalla, sigue igual. Nada en el camino del
-- pedido. Vuelta atrás: supabase/vuelta-atras/20261228T1000_3qywnx_qbo_espera_devoluciones.down.sql

-- ── 0. Respaldo de las cuatro funciones ─────────────────────────────────────────────────────────────
select public._respaldar_funcion('public._conta_cobro_en_espera(uuid,date)', '20261228T1000_3qywnx_qbo_espera_devoluciones');
select public._respaldar_funcion('public._conta_cobrado_sin_factura(uuid,date)', '20261228T1000_3qywnx_qbo_espera_devoluciones');
select public._respaldar_funcion('public.conta_qbo_solo_como(uuid,text,jsonb)', '20261228T1000_3qywnx_qbo_espera_devoluciones');
select public._respaldar_funcion('public._conta_envio_solo_pendientes(uuid)', '20261228T1000_3qywnx_qbo_espera_devoluciones');

-- ── 1. Los días de espera de QBO (en staging no existe: no cambia nada) ──────────────────────────────
update public.conta_gestoria_ajustes set factura_espera_dias = 5
 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and factura_espera_dias is null;

-- ── 2. De cada cargo, si está cobrado hoy y qué día sale su factura ─────────────────────────────────
-- Las claves del banco (mov:) y de tarjeta (tpv:) no se devuelven: no esperan. Una clave por partes («<cargo>:l2») es de su cargo.
create or replace function public._conta_qbo_solo_salida(p_company uuid, p_claves text[])
returns table (clave text, cent bigint, estado text, fecha date, cobrado boolean, sale_el date, espera boolean)
language sql stable security definer set search_path = public as $$
  select x.clave, round(x.importe * 100)::bigint, x.estado, x.fecha, coalesce(x.estado in ('confirmed', 'paid_out'), false), x.dia,
         coalesce(x.estado in ('confirmed', 'paid_out') and x.dia > public._conta_qbo_hoy(), false)
    from (select c.clave, g.importe, g.estado, g.fecha,
                 case when a.factura_espera_dias is not null and g.fecha is not null
                      then public._conta_cobro_factura_dia(p_company, g.fecha::timestamp at time zone 'Europe/Madrid', g.fecha) end dia
            from (select distinct u.k clave from unnest(p_claves) u(k)) c
            left join public.conta_gc_cobro g on g.company_id = p_company and g.gc_id = split_part(c.clave, ':', 1)
            left join public.conta_gestoria_ajustes a on a.company_id = p_company
           where c.clave not like 'mov:%' and c.clave not like 'tpv:%') x
$$;
revoke all on function public._conta_qbo_solo_salida(uuid, text[]) from public, anon, authenticated;
grant execute on function public._conta_qbo_solo_salida(uuid, text[]) to service_role;

-- ── 3. Lo que para la emisión sola de hoy ───────────────────────────────────────────────────────────
-- ¿Se puede facturar todavía ese mes con su fecha, en la serie 1? No, desde el 16 del siguiente o con una factura posterior en la serie.
create or replace function public._conta_qbo_mes_abierto(p_company uuid, p_mes text)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  perform public._conta_qbo_fecha_emision(p_company, p_mes, '1');
  return true;
exception when check_violation then return false;
end $$;
revoke all on function public._conta_qbo_mes_abierto(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_qbo_mes_abierto(uuid, text) to service_role;

-- Por qué hoy no se pide nada ({porque, espera}), o null. `espera`: no es un fallo, es que toca esperar.
create or replace function public._conta_qbo_solo_frena(p_company uuid, p_mes text, p_facturas jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_hoy date := public._conta_qbo_hoy(); v_leido date; v_ant text; v_fin date; v_n int; v_esperan int; v_sale date;
begin
  -- Un cargo «cobrado» lo es según la última lectura: sin la de hoy, puede estar devuelto y no saberse.
  if exists (select 1 from jsonb_array_elements(p_facturas) f, jsonb_array_elements_text(coalesce(f->'cobros', '[]'::jsonb)) c(clave) where c.clave not like 'mov:%' and c.clave not like 'tpv:%') then
    select (g.ultima_lectura_at at time zone 'Europe/Madrid')::date into v_leido from public.conta_cobro_gocardless g where g.company_id = p_company;
    if v_leido is distinct from v_hoy then
      return jsonb_build_object('espera', false, 'porque', format('GoCardless no se ha leído hoy (la última lectura es del %s): un cargo podría estar devuelto y no saberse. No se factura nada hasta leerlo.',
        coalesce(to_char(v_leido, 'DD/MM/YYYY'), '—')));
    end if;
  end if;
  -- El mes en curso, detrás del anterior: una factura con fecha de este mes cerraría el anterior en la serie.
  v_fin := date_trunc('month', v_hoy)::date - 1; v_ant := to_char(v_fin, 'YYYY-MM');
  if p_mes = to_char(v_hoy, 'YYYY-MM') and v_ant >= '2027-01' and left(v_ant, 4) = left(p_mes, 4) and public._conta_qbo_mes_abierto(p_company, v_ant) then
    -- Los cargos preparados del mes anterior sin factura, salvo los que una persona ha dejado fuera. También los que no han podido salir en su día: así
    -- hay tiempo de arreglarlos (como mucho, hasta el día 15).
    select count(distinct split_part(s.clave, ':', 1)), count(distinct split_part(s.clave, ':', 1)) filter (where s.espera), max(s.sale_el) filter (where s.espera)
      into v_n, v_esperan, v_sale
      from public._conta_qbo_solo_salida(p_company, array(select i.gc_cobro_id from public.conta_cegid_incidencia i
            where i.company_id = p_company and i.mes = v_ant and i.serie = '1' and i.estado in ('mandando', 'mandada', 'facturada') and i.origen_clave is null
              and not exists (select 1 from public.conta_gc_cobro_factura f where f.company_id = i.company_id and f.gc_id = i.gc_cobro_id)
              and not exists (select 1 from public.conta_factura_correccion c where c.company_id = i.company_id and c.clave = i.gc_cobro_id and c.tipo = 'no_se_factura' and c.deshecho_at is null)
              and not exists (select 1 from public.conta_cobro_fuera_mes x join public.conta_cobro_cliente cc on cc.company_id = x.company_id and cc.party_id = x.party_id
                               where x.company_id = i.company_id and x.mes = i.mes and x.vuelto_at is null and cc.codigo_cliente = i.cliente))) s
     where s.cobrado and s.fecha <= v_fin and (not s.espera or s.sale_el <= v_fin + 15);
    if v_n > 0 then
      return jsonb_build_object('espera', v_esperan = v_n, 'porque', format('Del mes anterior (%s) %s por facturar: %s. Sus facturas llevan fecha de su mes y van delante; lo de este mes sale después (como tarde, el día 16). Hasta entonces, no emitas a mano en la serie 1 con fecha de este mes.',
        v_ant, case when v_n = 1 then 'queda 1 cargo' else 'quedan ' || v_n || ' cargos' end,
        concat_ws(' y ', case when v_esperan > 0 then format('%s por si el banco lo devuelve, hasta el %s', case when v_esperan = 1 then '1 espera' else v_esperan || ' esperan' end, to_char(v_sale, 'DD/MM/YYYY')) end,
          case when v_n > v_esperan then format('%s (el motivo, en el parte de ese mes; se arregla o se hace en «Facturar el mes»)', case when v_n - v_esperan = 1 then '1 no ha podido salir' else (v_n - v_esperan) || ' no han podido salir' end) end)));
    end if;
  end if;
  return null;
end $$;
revoke all on function public._conta_qbo_solo_frena(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public._conta_qbo_solo_frena(uuid, text, jsonb) to service_role;

-- ── 4. Al pedir, un cargo que espera no se factura ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.conta_qbo_solo_como(p_company uuid, p_que text, p_args jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_s public.conta_qbo_solo; v_claims text; v_activa text; v_r jsonb; v_quien constant text := 'Sumied (emisión sola)';
  v_mes text := p_args->>'mes'; v_f jsonb; v_ok jsonb := '[]'::jsonb; v_fuera jsonb := coalesce(p_args->'fuera', '[]'::jsonb);
  v_quitadas jsonb := '[]'::jsonb; v_porque text; v_id uuid; v_inv uuid;
  v_frena jsonb;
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
    v_frena := public._conta_qbo_solo_frena(p_company, v_mes, p_args->'facturas');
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
      -- Un cargo cobrado que aún puede devolver el banco (factura_espera_dias de la empresa): su factura espera a su día.
      if v_porque is null then
        select format('El cargo %s espera por si el banco lo devuelve: su factura sale el %s.', s.clave, to_char(s.sale_el, 'DD/MM/YYYY')) into v_porque
          from public._conta_qbo_solo_salida(p_company, array(select jsonb_array_elements_text(coalesce(v_f->'cobros', '[]'::jsonb)))) s
         where s.espera limit 1;
      end if;
      -- Un cargo que falló y se volvió a pasar en un mes posterior: con la fecha de este mes, su factura sería anterior al cobro.
      if v_porque is null then
        select format('El cargo %s se cobró el %s, después de acabar el mes: no sale solo. Míralo en «Facturar el mes».', c.clave, to_char(g.fecha, 'DD/MM/YYYY')) into v_porque
          from jsonb_array_elements_text(coalesce(v_f->'cobros', '[]'::jsonb)) c(clave)
          join public.conta_gc_cobro g on g.company_id = p_company and g.gc_id = split_part(c.clave, ':', 1)
         where g.fecha >= ((v_mes || '-01')::date + interval '1 month')::date limit 1;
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
    if v_frena is not null and jsonb_array_length(v_ok) > 0 then
      v_r := jsonb_build_object('pedido', false, 'frena', v_frena, 'frase', v_frena->>'porque');
    else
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
end $function$;

-- ── 5. Lo que espera, dicho con su día y sin avisos ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._conta_cobro_en_espera(p_company uuid, p_dia date)
 RETURNS TABLE(gc_id text, nota text, sale_el date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with abierto as materialized (
    -- Los meses de la emisión sola que hoy se pueden facturar con su fecha: el de hoy y, hasta el 15, el anterior.
    select m.mes from (select distinct em.mes from public.conta_cobro_emision em where em.company_id = p_company and em.tipo = 'gc' and em.entra
                         and em.mes >= '2027-01' and em.mes between to_char(p_dia - interval '1 month', 'YYYY-MM') and to_char(p_dia, 'YYYY-MM')
                         and exists (select 1 from public.conta_qbo_solo q where q.company_id = p_company and q.emitir) offset 0) m
     where public._conta_qbo_mes_abierto(p_company, m.mes)
  )
  select x.gc_id, x.numero, x.dia from (
    select b.gc_id, r.numero, public._conta_cobro_factura_dia(p_company, coalesce(r.cobrado_visto_at, b.fecha::timestamp at time zone 'Europe/Madrid'), b.fecha) dia
      from public.conta_recibo r join public.conta_gc_cobro b on b.company_id = r.company_id and b.gc_id = r.gc_cobro_id
     where r.company_id = p_company and r.numero is not null and r.invoice_id is null and b.estado in ('confirmed', 'paid_out')
    union all
    select b.gc_id, n.numero, public._conta_cobro_factura_dia(p_company, coalesce(n.cobrado_visto_at, b.fecha::timestamp at time zone 'Europe/Madrid'), b.fecha)
      from public.conta_extra_nota n join public.conta_gc_cobro b on b.company_id = n.company_id and b.gc_id = n.gc_cobro_id
     where n.company_id = p_company and n.numero is not null and n.invoice_id is null and n.estado not in ('cancelada', 'anulada')
       and b.estado in ('confirmed', 'paid_out')
    union all
    -- La empresa que emite sola su mes (conta_qbo_solo, con la llave de emitir encendida) y espera a las devoluciones: sus cargos ya preparados para
    -- la factura del mes, sin ella todavía. Sin nota: factura el cargo. Solo si va a salir solo: serie 1, cobrado en su mes, con el mes aún abierto ese
    -- día (hasta el 15 del siguiente) y dentro de la ventana de conta_qbo_solo_despertar (hasta el 28/02/2027). Lo demás tiene que avisar.
    select b.gc_id, null::text, public._conta_cobro_factura_dia(p_company, b.fecha::timestamp at time zone 'Europe/Madrid', b.fecha)
      from public.conta_gc_cobro b
      join public.conta_cobro_emision em on em.company_id = b.company_id and em.clave = b.gc_id and em.tipo = 'gc' and em.entra
      join abierto a on a.mes = em.mes
     where b.company_id = p_company and b.estado in ('confirmed', 'paid_out')
       and exists (select 1 from public.conta_gestoria_ajustes aj where aj.company_id = p_company and aj.factura_espera_dias is not null)
       and to_char(b.fecha, 'YYYY-MM') <= em.mes
       and exists (select 1 from public.conta_cegid_incidencia i where i.company_id = b.company_id and i.mes = em.mes and split_part(i.gc_cobro_id, ':', 1) = b.gc_id and i.serie = '1'
                     and i.estado in ('mandando', 'mandada', 'facturada')
                     and not exists (select 1 from public.conta_cobro_fuera_mes f join public.conta_cobro_cliente cc on cc.company_id = f.company_id and cc.party_id = f.party_id
                                      where f.company_id = i.company_id and f.mes = i.mes and f.vuelto_at is null and cc.codigo_cliente = i.cliente))
       and public._conta_cobro_factura_dia(p_company, b.fecha::timestamp at time zone 'Europe/Madrid', b.fecha)
           <= least(((em.mes || '-01')::date + interval '1 month' + interval '14 days')::date, date '2027-02-28')
       and not exists (select 1 from public.conta_gc_cobro_factura f where f.company_id = b.company_id and f.gc_id = b.gc_id)
       and not exists (select 1 from public.conta_recibo r where r.company_id = b.company_id and r.gc_cobro_id = b.gc_id and r.numero is not null)
       and not exists (select 1 from public.conta_extra_nota n where n.company_id = b.company_id and n.gc_cobro_id = b.gc_id and n.numero is not null)) x
   where x.dia >= p_dia
$function$;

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
         case when es.gc_id is not null and es.nota is null then format('Espera por si el banco lo devuelve: su factura sale sola el %s.', to_char(es.sale_el, 'DD/MM/YYYY'))
              when es.gc_id is not null then format('Es de la nota %s: su factura sale sola el %s.', es.nota, to_char(es.sale_el, 'DD/MM/YYYY'))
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
    left join public._conta_cobro_en_espera(p_company, public._conta_qbo_hoy()) es on es.gc_id = t.clave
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

-- ── 6. El botón «Envío automático» cuenta lo mismo que va a salir ────────────────────────────────────
CREATE OR REPLACE FUNCTION public._conta_envio_solo_pendientes(p_company uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
     where e.company_id = p_company and e.plan->>'solo' = 'true' and (e.mes = greatest(to_char(public._conta_qbo_hoy(), 'YYYY-MM'), '2027-01')
            -- Del 1 al 15, también lo del mes anterior: la vuelta aún lo remata (conta_qbo_solo_despertar, hasta el 28/02/2027).
            or (extract(day from public._conta_qbo_hoy()) <= 15 and public._conta_qbo_hoy() <= date '2027-02-28' and e.mes >= '2027-01' and e.mes = to_char(date_trunc('month', public._conta_qbo_hoy()) - interval '1 day', 'YYYY-MM')))
       and exists (select 1 from public.conta_qbo_solo q where q.company_id = p_company and q.emitir)
  ), saldrian as (
    select i.id from notas s join public.customer_invoice i on i.id = s.id and i.company_id = p_company
     where i.status = 'emitida' and i.sent_at is null
       and not exists (select 1 from public.customer_invoice_event v where v.invoice_id = i.id and (v.kind = 'enviada' or (v.kind = 'correo_no'
             and coalesce(v.text, '') !~ 'Las que faltan, se envían más tarde')))
    union
    select i.id from del_mes s join public.customer_invoice i on i.id = s.id and i.company_id = p_company
     where i.status = 'emitida' and not exists (select 1 from public.conta_factura_envio v where v.invoice_id = i.id and v.estado <> 'fallo'))
  select count(*)::int from saldrian
$function$;
