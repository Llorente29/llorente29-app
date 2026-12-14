-- supabase/migrations/20261213T1940_ban2_comision_en_factura.sql
--
-- BAN2 · 2 (13/12) · La factura mensual de GoCardless manda (decisión de Julio, 13/12 19:37): es el documento legal.
--   · GoCardless factura cada mes, el día 8, las comisiones de las remesas del mes anterior (en producción, la factura del
--     08/07 de una empresa es 318,78 €, y las comisiones de sus remesas de junio suman 318,78 €). La «factura de
--     GoCardless de noviembre» es la recibida de GoCardless con fecha de diciembre.
--   · Si hay una recibida de GoCardless guardada o propuesta (en Sumied, sin descartar ni anular) para el mes de una remesa,
--     su comisión NO entra aparte: queda «en la factura» (estado en_factura, con la factura), sin nada que aprobar. Si las
--     comisiones del mes no suman lo mismo que la factura, la pantalla lo dice con las dos cifras; no se aprueba nada solo.
--   · Si no hay factura de ese mes, la comisión se propone como hasta ahora («Por aprobar»). Si la factura deja de estar
--     (descartada, anulada), la comisión vuelve a «Por aprobar».
--   · Si la factura llega DESPUÉS de aprobar comisiones sueltas de ese mes, no se tocan solas (están en el libro porque las
--     aprobó una persona): la pantalla las enseña como «cuentan dos veces» y ofrece quitarlas
--     (conta_banco_est_comisiones_a_factura: salen del libro y quedan en la factura), con su Deshacer, que las vuelve a
--     meter tal cual.
--
-- SOLO AÑADE contra producción: todo lo que toca lo crea la 1835 de esta misma tanda (conta_banco_comision y las funciones
-- conta_banco_est_*_remesas / _comision_*), que en producción aún no existe. En staging la 1835 ya está de verdad (solo
-- añadía): ahí esto cambia su CHECK de estado (solo amplía) y reemplaza conta_banco_est_deshacer_remesas con la misma
-- firma; la prueba lo ensaya en ROLLBACK.
-- cambia: public.conta_banco_comision · prueba: supabase/staging/sql/20261213_ban2_remesas_gocardless_prueba.sql
-- cambia: public.conta_banco_est_deshacer_remesas · prueba: supabase/staging/sql/20261213_ban2_remesas_gocardless_prueba.sql
-- Se puede pasar dos veces seguidas. Vuelta atrás: supabase/vuelta-atras/20261213T1940_ban2_comision_en_factura.down.sql

-- ── 1. La comisión «en la factura» ─────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_banco_comision add column if not exists factura_id uuid;
alter table public.conta_banco_comision add column if not exists antes jsonb;
comment on column public.conta_banco_comision.factura_id is
  'BAN2 · La factura mensual de GoCardless (supplier_invoice) en la que va esta comisión (estado en_factura). Sin clave ajena a propósito: si la factura se borra, la pasada devuelve la comisión a «Por aprobar».';
comment on column public.conta_banco_comision.antes is
  'BAN2 · Lo que era antes de quitarla del libro por la factura del mes (estado, grupo, concepto), para que Deshacer la vuelva a meter tal cual.';
alter table public.conta_banco_comision drop constraint if exists conta_banco_comision_estado_check;
alter table public.conta_banco_comision add constraint conta_banco_comision_estado_check check (estado in ('por_aprobar', 'aprobado', 'apartado', 'en_factura'));
alter table public.conta_banco_comision drop constraint if exists conta_banco_comision_factura;
alter table public.conta_banco_comision add constraint conta_banco_comision_factura check (estado <> 'en_factura' or (factura_id is not null and otro_id is null));

-- ── 2. La factura de GoCardless de un mes ──────────────────────────────────────────────────────────────────────────────
-- p_mes: el día 1 del mes de las remesas. La factura es de GoCardless, de la empresa y su cuenta, con fecha del mes
-- siguiente, sin descartar ni anular y no rectificativa. Si hay más de una: la que ya está en el libro y la más reciente.
create or replace function public._conta_banco_est_factura_gc(p_company uuid, p_mes date)
returns public.supplier_invoice language sql stable security definer set search_path = public as $$
  select s.* from public.supplier_invoice s
   where s.company_id = p_company and s.account_id = (select account_id from public.company where id = p_company)
     and s.discarded_at is null and coalesce(s.status, '') not in ('anulada', 'descartada') and coalesce(s.doc_kind, '') <> 'credit_note'
     and upper(coalesce(s.issuer_name, '')) ~ 'GO ?CARDLESS'
     and s.invoice_date >= (date_trunc('month', p_mes) + interval '1 month')::date and s.invoice_date < (date_trunc('month', p_mes) + interval '2 month')::date
   order by exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = s.id) desc, s.invoice_date desc, s.id
   limit 1
$$;
revoke all on function public._conta_banco_est_factura_gc(uuid, date) from public, anon, authenticated;

-- Los meses de las comisiones de un periodo, con su factura y lo que suman las comisiones de TODAS las remesas pagadas de
-- ese mes (conta_gc_payout: la factura las cobra todas, también las que no están en este extracto). Lo lee la pantalla.
create or replace function public.conta_banco_est_facturas_gc(p_company uuid, p_desde date, p_hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_account uuid; f public.supplier_invoice; m date; v_suma numeric; v_out jsonb := '[]'::jsonb;
begin
  select account_id into v_account from public.company where id = p_company;
  if v_account is null or not public.belongs_to_account(v_account) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  for m in select distinct date_trunc('month', c.fecha)::date from public.conta_banco_comision c
            where c.company_id = p_company and c.account_id = v_account and c.fecha between p_desde and p_hasta order by 1 loop
    f := public._conta_banco_est_factura_gc(p_company, m);
    select coalesce(sum(p.comision), 0) into v_suma from public.conta_gc_payout p
     where p.company_id = p_company and p.account_id = v_account and p.estado = 'paid'
       and p.llegada >= m and p.llegada < (m + interval '1 month')::date;
    v_out := v_out || jsonb_build_object('mes', to_char(m, 'YYYY-MM'), 'comisiones', v_suma,
      'factura', case when f.id is null then null else jsonb_build_object('id', f.id, 'numero', coalesce(f.invoice_number, f.code, 'sin número'), 'fecha', f.invoice_date,
        'total', f.grand_total, 'en_libro', exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = f.id)) end,
      'cuadra', f.id is not null and abs(coalesce(f.grand_total, 0) - v_suma) < 0.005);
  end loop;
  return v_out;
end $$;
comment on function public.conta_banco_est_facturas_gc(uuid, date, date) is
  'BAN2 · Para cada mes con comisiones de GoCardless en el periodo: su factura mensual de GoCardless (la recibida con fecha del mes siguiente) y lo que suman las comisiones de las remesas de ese mes; cuadra = mismo importe. Solo lee.';
revoke all on function public.conta_banco_est_facturas_gc(uuid, date, date) from public, anon;
grant execute on function public.conta_banco_est_facturas_gc(uuid, date, date) to authenticated, service_role;

-- ── 3. La pasada de las comisiones con su factura ──────────────────────────────────────────────────────────────────────
-- Al abrir «Revisar el banco», después de casar las remesas. Con factura del mes: las por aprobar quedan en la factura.
-- Sin factura (o si dejó de estar): las que estaban en la factura vuelven a «Por aprobar». Las aprobadas o apartadas por una
-- persona no se tocan: si su mes tiene factura, se cuentan (dobles) para que la pantalla lo diga.
create or replace function public.conta_banco_est_comisiones_factura(p_company uuid, p_desde date, p_hasta date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  f public.supplier_invoice; m date; n int;
  n_fact int := 0; n_lib int := 0; n_dob int := 0;
begin
  for m in select distinct date_trunc('month', c.fecha)::date from public.conta_banco_comision c
            where c.company_id = p_company and c.account_id = v_account and c.fecha between p_desde and p_hasta order by 1 loop
    f := public._conta_banco_est_factura_gc(p_company, m);
    if f.id is null then
      update public.conta_banco_comision set estado = 'por_aprobar', factura_id = null
       where company_id = p_company and account_id = v_account and estado = 'en_factura' and fecha >= m and fecha < (m + interval '1 month')::date;
      get diagnostics n = row_count; n_lib := n_lib + n;
    else
      update public.conta_banco_comision set estado = 'en_factura', factura_id = f.id
       where company_id = p_company and account_id = v_account and fecha >= m and fecha < (m + interval '1 month')::date
         and (estado = 'por_aprobar' or (estado = 'en_factura' and factura_id is distinct from f.id));
      get diagnostics n = row_count; n_fact := n_fact + n;
      select count(*) into n from public.conta_banco_comision
       where company_id = p_company and account_id = v_account and estado = 'aprobado' and fecha >= m and fecha < (m + interval '1 month')::date;
      n_dob := n_dob + n;
    end if;
  end loop;
  return jsonb_build_object('en_factura', n_fact, 'liberadas', n_lib, 'dobles', n_dob,
    'texto', concat_ws(' ',
      case when n_fact > 0 then format('%s %s de GoCardless %s en la factura mensual de GoCardless: no %s aparte.', n_fact,
        case when n_fact = 1 then 'comisión' else 'comisiones' end, case when n_fact = 1 then 'va' else 'van' end, case when n_fact = 1 then 'entra' else 'entran' end) end,
      case when n_lib > 0 then format('%s %s otra vez por aprobar: su factura de GoCardless ya no está.', n_lib, case when n_lib = 1 then 'comisión' else 'comisiones' end) end,
      case when n_dob > 0 then format('%s %s aprobada%s suelta%s y la factura del mes ya %s lleva: cuenta%s dos veces.', n_dob,
        case when n_dob = 1 then 'comisión' else 'comisiones' end, case when n_dob = 1 then '' else 's' end, case when n_dob = 1 then '' else 's' end,
        case when n_dob = 1 then 'la' else 'las' end, case when n_dob = 1 then '' else 'n' end) end));
end $$;
comment on function public.conta_banco_est_comisiones_factura(uuid, date, date) is
  'BAN2 · Las comisiones de GoCardless con la factura mensual de GoCardless: con factura del mes, las por aprobar quedan en la factura (no entran aparte); sin ella, vuelven a «Por aprobar». Las aprobadas por una persona no se tocan: se cuentan como dobles. Devuelve los recuentos y la frase.';
revoke all on function public.conta_banco_est_comisiones_factura(uuid, date, date) from public, anon;
grant execute on function public.conta_banco_est_comisiones_factura(uuid, date, date) to authenticated, service_role;

-- ── 4. Quitar del libro las comisiones que ya lleva la factura del mes ─────────────────────────────────────────────────
-- Solo aprobadas, y solo si su mes tiene factura. Salen del libro (su otro gasto) y quedan en la factura. Un lote, para
-- Deshacer.
create or replace function public.conta_banco_est_comisiones_a_factura(p_company uuid, p_comisiones uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := coalesce(nullif(btrim(coalesce(public.conta_nombre_actor(), '')), ''), 'una persona del despacho');
  c public.conta_banco_comision; f public.supplier_invoice; v_lote uuid := gen_random_uuid(); n int := 0; v_imp numeric := 0; v_num text;
begin
  if coalesce(cardinality(p_comisiones), 0) = 0 then raise exception 'No hay ninguna comisión marcada.' using errcode = '22023'; end if;
  for c in select * from public.conta_banco_comision where id = any(p_comisiones) and company_id = p_company and account_id = v_account order by fecha for update loop
    if c.estado <> 'aprobado' then
      raise exception 'La comisión de GoCardless del % no está aprobada en el libro: no hay nada que quitar. No se ha quitado ninguna.', to_char(c.fecha, 'DD/MM/YYYY') using errcode = '22023';
    end if;
    f := public._conta_banco_est_factura_gc(p_company, c.fecha);
    if f.id is null then
      raise exception 'La comisión de GoCardless del % no tiene factura de GoCardless de su mes: se queda en el libro. No se ha quitado ninguna.', to_char(c.fecha, 'DD/MM/YYYY') using errcode = '22023';
    end if;
    update public.conta_banco_comision set estado = 'en_factura', factura_id = f.id, otro_id = null, lote = v_lote, quien = auth.uid(), quien_nombre = v_quien, decidida_en = now(),
           antes = jsonb_build_object('estado', c.estado, 'grupo', c.grupo, 'concepto', c.concepto, 'quien_nombre', c.quien_nombre, 'decidida_en', c.decidida_en)
     where id = c.id;
    if c.otro_id is not null then delete from public.conta_otro_movimiento where id = c.otro_id and company_id = p_company; end if;
    n := n + 1; v_imp := v_imp + c.importe; v_num := coalesce(f.invoice_number, f.code, 'sin número');
  end loop;
  if n = 0 then raise exception 'Esas comisiones no son de esta empresa.' using errcode = 'P0002'; end if;
  return jsonb_build_object('lote', v_lote, 'quitadas', n,
    'texto', format('Quitadas del libro %s %s de GoCardless (%s): ya %s en la factura de GoCardless n.º %s. No cuentan dos veces.', n,
      case when n = 1 then 'comisión' else 'comisiones' end, public._conta_banco_est_eur(v_imp), case when n = 1 then 'va' else 'van' end, v_num));
end $$;
comment on function public.conta_banco_est_comisiones_a_factura(uuid, uuid[]) is
  'BAN2 · Quita del libro las comisiones de GoCardless aprobadas sueltas cuyo mes ya tiene la factura de GoCardless: quedan en la factura (en_factura). Todo o nada; devuelve el lote (Deshacer las vuelve a meter) y la frase.';
revoke all on function public.conta_banco_est_comisiones_a_factura(uuid, uuid[]) from public, anon;
grant execute on function public.conta_banco_est_comisiones_a_factura(uuid, uuid[]) to authenticated, service_role;

-- ── 5. Deshacer, con lo de la factura ──────────────────────────────────────────────────────────────────────────────────
-- Lo de la 1835 y, además: las quitadas por la factura (en_factura con «antes») vuelven a entrar en el libro tal cual
-- (otro gasto nuevo, mismo grupo y concepto). Las que dejó en la factura la pasada (sin «antes») no se deshacen aquí: las
-- mueve la factura.
create or replace function public.conta_banco_est_deshacer_remesas(p_company uuid, p_lote uuid default null, p_movimientos uuid[] default null, p_comisiones uuid[] default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(public.conta_nombre_actor(), '')), '');
  c public.conta_banco_comision;
  r jsonb;
  v_otro jsonb;
  v_act uuid;
  v_remesas uuid[];
  n_com int := 0;
  n_quitadas int := 0;
  n_vuelven int := 0;
  n_mov int := 0;
  v_partes text[] := '{}';
begin
  if p_lote is null and coalesce(cardinality(p_movimientos), 0) = 0 and coalesce(cardinality(p_comisiones), 0) = 0 then
    raise exception 'No hay nada que deshacer.' using errcode = '22023';
  end if;
  -- Las remesas casadas que se deshacen: su comisión se va con ellas.
  select coalesce(array_agg(movement_id), '{}') into v_remesas from public.conta_banco_revision
   where company_id = p_company and account_id = v_account and gc_payout_id is not null and estado = 'casado'
     and ((p_lote is not null and lote = p_lote) or movement_id = any(coalesce(p_movimientos, '{}')));
  for c in select * from public.conta_banco_comision where company_id = p_company and account_id = v_account and movement_id = any(v_remesas) for update loop
    -- Primero la comisión y después su gasto (la clave ajena pondría otro_id a nulo en una aprobada).
    delete from public.conta_banco_comision where id = c.id;
    if c.otro_id is not null then delete from public.conta_otro_movimiento where id = c.otro_id and company_id = p_company; end if;
    n_quitadas := n_quitadas + 1;
  end loop;
  -- Las quitadas del libro por la factura del mes: vuelven a entrar tal cual.
  for c in select * from public.conta_banco_comision where company_id = p_company and account_id = v_account and estado = 'en_factura' and antes is not null
            and ((p_lote is not null and lote = p_lote) or id = any(coalesce(p_comisiones, '{}'))) for update loop
    v_act := (select id from public.company_activity where company_id = p_company and ended_on is null order by is_main desc, started_on limit 1);
    v_otro := public.conta_otro_guardar_entero(p_company, 'gasto', null, c.fecha, v_act,
      jsonb_build_array(jsonb_build_object('grupo', coalesce(c.antes ->> 'grupo', c.grupo), 'concepto', coalesce(c.antes ->> 'concepto', c.concepto), 'importe', c.importe::text)),
      'GoCardless', null, c.fecha, 'Descontado de la remesa', null,
      left(format('Remesa de GoCardless del %s · %s', to_char(c.fecha, 'DD/MM/YYYY'), (select public._conta_banco_est_cuenta(treasury_account_id) from public.bank_movement where id = c.movement_id)), 200),
      v_quien);
    update public.conta_banco_comision set estado = 'aprobado', factura_id = null, otro_id = (v_otro ->> 'id')::uuid, lote = null,
           quien_nombre = c.antes ->> 'quien_nombre', decidida_en = nullif(c.antes ->> 'decidida_en', '')::timestamptz, antes = null
     where id = c.id;
    n_vuelven := n_vuelven + 1;
  end loop;
  -- Las comisiones decididas de ese lote o sueltas: vuelven a «Por aprobar».
  for c in select * from public.conta_banco_comision where company_id = p_company and account_id = v_account and estado in ('aprobado', 'apartado')
            and ((p_lote is not null and lote = p_lote) or id = any(coalesce(p_comisiones, '{}'))) for update loop
    update public.conta_banco_comision set estado = 'por_aprobar', otro_id = null, lote = null, quien = null, quien_nombre = null, decidida_en = null where id = c.id;
    if c.otro_id is not null then delete from public.conta_otro_movimiento where id = c.otro_id and company_id = p_company; end if;
    n_com := n_com + 1;
  end loop;
  -- Lo de BAN1 (y el casado de las remesas), por su función.
  if exists (select 1 from public.conta_banco_revision where company_id = p_company and account_id = v_account and estado <> 'sin_casar'
               and ((p_lote is not null and lote = p_lote) or movement_id = any(coalesce(p_movimientos, '{}')))) then
    r := public.conta_banco_est_deshacer(p_company, p_lote, p_movimientos);
    n_mov := coalesce((r ->> 'deshechos')::int, 0);
  end if;
  update public.conta_banco_revision set gc_payout_id = null where company_id = p_company and movement_id = any(v_remesas) and estado = 'sin_casar';
  if n_mov + n_com + n_quitadas + n_vuelven = 0 then raise exception 'No hay nada que deshacer: ya estaba deshecho.' using errcode = 'P0002'; end if;
  if n_mov > 0 then v_partes := v_partes || format('%s %s como estaba%s', n_mov, case when n_mov = 1 then 'movimiento vuelve' else 'movimientos vuelven' end, case when n_mov = 1 then '' else 'n' end); end if;
  if n_quitadas > 0 then v_partes := v_partes || format('%s %s de esas remesas fuera', n_quitadas, case when n_quitadas = 1 then 'comisión' else 'comisiones' end); end if;
  if n_com > 0 then v_partes := v_partes || format('%s %s de GoCardless otra vez por aprobar', n_com, case when n_com = 1 then 'comisión' else 'comisiones' end); end if;
  if n_vuelven > 0 then
    return jsonb_build_object('deshechos', n_mov, 'comisiones', n_com + n_quitadas + n_vuelven,
      'texto', format('Deshecho: %s %s de GoCardless %s a estar aprobada%s en el libro, como antes%s.', n_vuelven, case when n_vuelven = 1 then 'comisión' else 'comisiones' end,
        case when n_vuelven = 1 then 'vuelve' else 'vuelven' end, case when n_vuelven = 1 then '' else 's' end,
        case when cardinality(v_partes) > 0 then '; ' || array_to_string(v_partes, '; ') else '' end));
  end if;
  return jsonb_build_object('deshechos', n_mov, 'comisiones', n_com + n_quitadas,
    'texto', format('Deshecho: %s; lo que había entrado en el libro ya no está.', array_to_string(v_partes, '; ')));
end $$;
comment on function public.conta_banco_est_deshacer_remesas(uuid, uuid, uuid[], uuid[]) is
  'BAN2 · Deshacer de «Revisar el banco» (estimación) con las remesas y las comisiones de GoCardless: las comisiones decididas vuelven a «Por aprobar» (fuera del libro su gasto); las quitadas por la factura del mes vuelven a entrar en el libro tal cual; el casado de una remesa se lleva su comisión; lo demás por conta_banco_est_deshacer. Devuelve la frase.';
revoke all on function public.conta_banco_est_deshacer_remesas(uuid, uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.conta_banco_est_deshacer_remesas(uuid, uuid, uuid[], uuid[]) to authenticated, service_role;
