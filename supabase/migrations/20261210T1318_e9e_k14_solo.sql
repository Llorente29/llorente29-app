-- supabase/migrations/20261210T1318_e9e_k14_solo.sql
--
-- E9e (10/12) · EL CRUCE DEL BANCO (K14) CORRE SOLO, Y CADA RECIBO SABE QUÉ MOVIMIENTO PODRÍA PAGARLO. K14 (20261126T0915)
-- casa lo cobrado por el banco con su cliente y con las cuotas devueltas que paga, pero solo corría desde la app (al subir
-- un extracto o al abrir Bancos una vez al día): medido el 10/12, la última pasada de QBO fue el 06/12, y lo que el banco
-- trajo solo desde entonces (open-banking.io, cada noche) no había pasado por el motor. Desde esta tanda la pasan también
-- la lectura del banco (conta-banco-agregador) y la de cada noche de GoCardless (conta-gocardless-leer), con la clave de
-- servicio y el mismo motor (_shared/cobro/porBancoBd.ts). Las reglas de qué casa y qué no, NO cambian.
--
--   1. AÑADE conta_banco_cobro.ordenante: quién paga según el concepto (lo saca el motor; solo se enseña).
--   2. AÑADE conta_cobro_gocardless.banco_cruzado_at: la hora de la última pasada de K14 de la empresa.
--   3. CAMBIA _conta_banco_cobro_empresa (misma firma, con su respaldo): también el servidor (service_role); una persona,
--      como antes, solo si es administradora de la cuenta.
--   4. CAMBIA conta_banco_cobros_datos (misma firma, con su respaldo): las cuotas sin cobrar que K14 puede dar por pagadas
--      son las que la A19b cuenta como devueltas: failed, charged_back y sus «settled» (late_failure_settled,
--      chargeback_settled). Medido el 10/12: ninguna cuota «settled» en ninguna empresa, así que hoy da lo mismo.
--   5. CAMBIA conta_banco_cobros_guardar (misma firma, con su respaldo): guarda el ordenante y apunta la hora de la pasada.
--   6. CAMBIA conta_recibos_cobros (misma firma, con su respaldo): cada recibo con sus «propuestas» (las entradas del banco
--      por confirmar o sin cliente que podrían pagarlo: fecha, importe, ordenante y por qué) y, arriba, banco_cruzado_at.
--      Es lo que necesita el «Cobrado por otra vía» del E9b (paso 3). Sin pantalla nueva.
--
-- cambia: public._conta_banco_cobro_empresa(uuid) · prueba: supabase/staging/sql/20261210_e9e_k14_solo_prueba.sql
-- cambia: public.conta_banco_cobros_datos(uuid) · prueba: supabase/staging/sql/20261210_e9e_k14_solo_prueba.sql
-- cambia: public.conta_banco_cobros_guardar(uuid,jsonb,text) · prueba: supabase/staging/sql/20261210_e9e_k14_solo_prueba.sql
-- cambia: public.conta_recibos_cobros(uuid,text) · prueba: supabase/staging/sql/20261210_e9e_k14_solo_prueba.sql
--
-- No cambia ningún dato (la primera pasada del servidor los rellena). No toca GoCardless, Bitrix24, Cegid, las facturas,
-- el TPV ni el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261210T1318_e9e_k14_solo.down.sql

-- 1 y 2 · Las dos columnas nuevas ---------------------------------------------------------------------------------------------
alter table public.conta_banco_cobro add column if not exists ordenante text;
comment on column public.conta_banco_cobro.ordenante is 'E9e · Quién paga, según el concepto del banco (transferencia, traspaso o Bizum). Lo saca el motor K14; solo se enseña.';
alter table public.conta_cobro_gocardless add column if not exists banco_cruzado_at timestamptz;
comment on column public.conta_cobro_gocardless.banco_cruzado_at is 'E9e · La hora de la última pasada de K14 (lo cobrado por el banco, casado con su cliente), la haga la app o el servidor.';

-- 3 · La empresa: también el servidor ------------------------------------------------------------------------------------------
select public._respaldar_funcion('public._conta_banco_cobro_empresa(uuid)', '20261210T1318_e9e_k14_solo');
create or replace function public._conta_banco_cobro_empresa(p_company uuid)
returns public.company language plpgsql stable security definer set search_path = public as $$
declare v_c public.company;
begin
  select * into v_c from public.company where id = p_company;
  -- E9e · O el servidor (la clave de servicio): la lectura del banco y la de cada noche de GoCardless pasan K14 solas.
  if v_c.id is null or not (public.belongs_to_account(v_c.account_id) or auth.role() = 'service_role') then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if auth.role() is distinct from 'service_role' and not public.current_user_is_admin_of(v_c.account_id) then
    raise exception 'Solo un administrador de la cuenta casa los cobros del banco.' using errcode = '42501';
  end if;
  return v_c;
end $$;

-- 4 · Lo que lee el motor: las devueltas, como la A19b ------------------------------------------------------------------------
select public._respaldar_funcion('public.conta_banco_cobros_datos(uuid)', '20261210T1318_e9e_k14_solo');
create or replace function public.conta_banco_cobros_datos(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_c public.company;
begin
  v_c := public._conta_banco_cobro_empresa(p_company);
  -- Solo las empresas que cobran a clientes por GoCardless (QBO): en las demás no hay nada que casar aquí.
  if not exists (select 1 from public.conta_gc_cliente k where k.company_id = v_c.id) then
    return jsonb_build_object('aplica', false);
  end if;
  -- E9e · Las cuotas sin cobrar son las mismas que la A19b da por devueltas: failed, charged_back y sus «settled».
  return jsonb_build_object(
    'aplica', true,
    'entradas', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'fecha', m.op_date, 'importe', m.amount, 'concepto', m.bank_concept) order by m.op_date, m.id)
        from public.bank_movement m
       where m.account_id = v_c.account_id and m.company_id = v_c.id and m.amount > 0), '[]'::jsonb),
    'clientes', coalesce((
      with c as (
        select g.party_id from public.conta_gestoria_cliente g where g.account_id = v_c.account_id and g.emisor_segun_crm = v_c.id
        union select k.party_id from public.conta_cobro_cliente k where k.company_id = v_c.id
        union select k.party_id from public.conta_gc_cliente k where k.company_id = v_c.id and k.party_id is not null)
      select jsonb_agg(jsonb_build_object('party_id', p.id, 'nombre', p.name, 'nif', p.tax_id,
               'nombres_gc', coalesce((select jsonb_agg(distinct k.nombre) from public.conta_gc_cliente k
                                        where k.company_id = v_c.id and k.party_id = p.id and k.nombre is not null), '[]'::jsonb)) order by p.id)
        from public.party p join c on c.party_id = p.id
       where p.account_id = v_c.account_id), '[]'::jsonb),
    'recibos', coalesce((
      select jsonb_agg(jsonb_build_object('gc_id', g.gc_id, 'party_id', k.party_id, 'fecha', g.fecha, 'importe', g.importe) order by g.fecha, g.gc_id)
        from public.conta_gc_cobro g
        join public.conta_gc_mandato md on md.company_id = g.company_id and md.gc_id = g.mandato_gc_id
        join public.conta_gc_cliente k on k.company_id = g.company_id and k.gc_id = md.gc_cliente_id
       where g.company_id = v_c.id and g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled') and g.importe > 0 and k.party_id is not null
         and not exists (select 1 from public.conta_gc_cobro_otra_via o where o.company_id = g.company_id and o.gc_id = g.gc_id)), '[]'::jsonb),
    'decisiones', coalesce((
      select jsonb_agg(jsonb_build_object('movement_id', b.movement_id, 'party_id', b.decidido_party, 'ninguno', b.decidido_ninguno))
        from public.conta_banco_cobro b where b.company_id = v_c.id and b.decidido_en is not null), '[]'::jsonb));
end $$;

-- 5 · Lo que escribe el motor: con el ordenante y la hora de la pasada -----------------------------------------------------------
select public._respaldar_funcion('public.conta_banco_cobros_guardar(uuid,jsonb,text)', '20261210T1318_e9e_k14_solo');
create or replace function public.conta_banco_cobros_guardar(p_company uuid, p_filas jsonb, p_motor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company;
  f jsonb; r jsonb;
  v_mov uuid; v_n int := 0;
begin
  v_c := public._conta_banco_cobro_empresa(p_company);
  if jsonb_typeof(p_filas) is distinct from 'array' then raise exception 'Faltan las filas.' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_motor, '')), '') is null then raise exception 'Falta qué motor las calcula.' using errcode = '22023'; end if;
  -- Todas las entradas son de esta empresa.
  if exists (select 1 from jsonb_array_elements(p_filas) x
              where not exists (select 1 from public.bank_movement m where m.id = (x->>'movement_id')::uuid and m.company_id = v_c.id and m.account_id = v_c.account_id)) then
    raise exception 'Alguna entrada no es de esta empresa.' using errcode = '22023';
  end if;
  delete from public.conta_banco_cobro_recibo b
   where b.company_id = v_c.id and b.movement_id in (select (x->>'movement_id')::uuid from jsonb_array_elements(p_filas) x);
  for f in select * from jsonb_array_elements(p_filas) loop
    v_mov := (f->>'movement_id')::uuid;
    insert into public.conta_banco_cobro as b (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, recargo, cobro, mes, motor, calculado_en, ordenante)
    values (v_mov, v_c.account_id, v_c.id, (f->>'fecha')::date, (f->>'importe')::numeric, f->>'via', f->>'estado', nullif(f->>'party_id', '')::uuid,
            f->>'porque', coalesce((f->>'recargo')::numeric, 0), coalesce((f->>'cobro')::numeric, 0), date_trunc('month', (f->>'fecha')::date)::date, p_motor, now(),
            nullif(btrim(coalesce(f->>'ordenante', '')), ''))
    on conflict (movement_id) do update set
      fecha = excluded.fecha, importe = excluded.importe, via = excluded.via, estado = excluded.estado, party_id = excluded.party_id,
      porque = excluded.porque, recargo = excluded.recargo, cobro = excluded.cobro, mes = excluded.mes, motor = excluded.motor, calculado_en = now(),
      ordenante = excluded.ordenante;
    for r in select * from jsonb_array_elements(coalesce(f->'recibos', '[]'::jsonb)) loop
      if exists (select 1 from public.conta_banco_cobro_recibo b where b.company_id = v_c.id and b.gc_id = r->>'gc_id') then
        raise exception 'El recibo % ya lo paga otra entrada del banco.', r->>'gc_id' using errcode = '23505';
      end if;
      insert into public.conta_banco_cobro_recibo (company_id, gc_id, account_id, movement_id, importe)
      values (v_c.id, r->>'gc_id', v_c.account_id, v_mov, (r->>'importe')::numeric);
    end loop;
    v_n := v_n + 1;
  end loop;
  -- E9e · La hora de la pasada, la haga quien la haga (la app o el servidor): «Recibos y cobros» la enseña.
  update public.conta_cobro_gocardless set banco_cruzado_at = now() where company_id = v_c.id;
  return (select jsonb_build_object('guardadas', v_n,
    'casados', count(*) filter (where estado = 'casado'), 'casados_importe', coalesce(sum(importe) filter (where estado = 'casado'), 0),
    'por_confirmar', count(*) filter (where estado in ('por_confirmar', 'sin_cliente')), 'por_confirmar_importe', coalesce(sum(importe) filter (where estado in ('por_confirmar', 'sin_cliente')), 0),
    'tarjeta', count(*) filter (where estado = 'tarjeta'), 'tarjeta_importe', coalesce(sum(importe) filter (where estado = 'tarjeta'), 0),
    'recibos', (select count(*) from public.conta_banco_cobro_recibo x where x.company_id = v_c.id))
    from public.conta_banco_cobro where company_id = v_c.id);
end $$;

-- 6 · Recibos y cobros: lo que podría pagar cada recibo y la hora del cruce ------------------------------------------------------
select public._respaldar_funcion('public.conta_recibos_cobros(uuid,text)', '20261210T1318_e9e_k14_solo');
create or replace function public.conta_recibos_cobros(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $recibos$
declare
  v_cuenta uuid;
  v_ini date;
  v_fin date;
  v_recibos jsonb;
  v_n int;
begin
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) or auth.role() = 'service_role') then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  v_ini := (p_mes || '-01')::date;
  v_fin := (v_ini + interval '1 month')::date;

  -- 1 · Los recibos del mes, numerados por orden de llegada.
  with r as (
    select x.*, (select min(e.cuando) from public.conta_recibo_control_evento e where e.recibo_id = x.id) nacio
      from public.conta_recibo_control x
     where x.company_id = p_company and x.mes = p_mes
  ), rn as (
    select r.*, p.name nombre, p.tax_id nif,
           row_number() over (order by r.nacio nulls last, lower(coalesce(p.name, '')), r.id) numero
      from r left join public.party p on p.id = r.party_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', rn.id, 'numero', rn.numero, 'party_id', rn.party_id, 'nombre', coalesce(nullif(btrim(rn.nombre), ''), 'Cliente sin nombre'),
      'nif', nullif(btrim(rn.nif), ''),
      'codigo', (select cc.codigo_cliente from public.conta_cobro_cliente cc where cc.company_id = p_company and cc.party_id = rn.party_id),
      'correo', public._conta_recobro_correo(f.email), 'movil', nullif(btrim(f.phone), ''),
      'pagador', gcli.nombre, 'estado', rn.estado, 'forma_pago', rn.forma_pago,
      'previsto_cent', rn.previsto_cent, 'mandado_cent', rn.mandado_cent, 'cobrado_cent', rn.cobrado_cent, 'devuelto_cent', rn.devuelto_cent,
      'arrastrado_cent', coalesce(rn.arrastrado_cent, 0), 'recargo_cent', coalesce(rn.recargo_cent, 0), 'sin_cargo', rn.sin_cargo,
      'devuelto_el', rn.devuelto_el, 'cobrado_el', rn.cobrado_el, 'motivo', rn.motivo_devuelto, 'anulado_motivo', rn.anulado_motivo,
      'lineas', rn.lineas,
      'facturas', coalesce((
        select jsonb_agg(distinct jsonb_build_object('id', ci.id, 'numero', coalesce(ci.number_text, ci.number::text), 'fecha', ci.issue_date, 'estado', ci.status))
          from jsonb_array_elements(rn.lineas) l
          join public.conta_gc_cobro_factura cf on cf.company_id = p_company and cf.gc_id = l->>'id'
          join public.customer_invoice ci on ci.id = cf.invoice_id
         where l->>'via' = 'gocardless'), '[]'::jsonb),
      -- E9e · Lo que podría pagarlo: las entradas del banco que K14 deja «por confirmar» o «sin cliente» (y nadie ha
      -- decidido), desde el día de la primera cuota que debe, que son de este cliente según K14 o traen justo lo que debe
      -- (una cuota, una cuota con su recargo, todas, o todas con sus recargos). Primero las de su cliente; luego por fecha.
      -- Solo propone: qué casa y qué no lo sigue decidiendo K14 (o una persona, con «Sí, es este»).
      'propuestas', coalesce((
        -- El recargo, el de K14 (RECARGO_CENT de porBanco.ts): 2 € por cuota devuelta que paga el banco.
        with deuda as (
          select (l->>'cent')::int cent, 200 recargo, (l->>'fecha')::date fecha
            from jsonb_array_elements(rn.lineas) l
           where l->>'via' = 'gocardless' and l->>'clase' in ('devuelto', 'sin_cargo')
        ), importes as (
          select cent from deuda union select cent + recargo from deuda
          union select sum(cent)::int from deuda union select sum(cent + recargo)::int from deuda
        )
        select jsonb_agg(jsonb_build_object('movement_id', b.movement_id, 'fecha', b.fecha, 'cent', round(b.importe * 100)::int,
                 'ordenante', b.ordenante, 'via', b.via, 'estado', b.estado, 'por', case when b.party_id = rn.party_id then 'cliente' else 'importe' end,
                 'porque', case when b.party_id = rn.party_id then 'Sumied cree que es de este cliente: ' || b.porque
                                else 'Trae justo lo que debe: ' || translate(to_char(b.importe, 'FM999G999G990D00'), ',.', '.,') || ' €' end)
                 order by (b.party_id is not distinct from rn.party_id) desc, b.fecha, b.movement_id)
          from public.conta_banco_cobro b
         where b.company_id = p_company and b.estado in ('por_confirmar', 'sin_cliente') and b.decidido_en is null
           and exists (select 1 from deuda) and b.fecha >= (select min(fecha) from deuda)
           and (b.party_id = rn.party_id or round(b.importe * 100)::int in (select cent from importes))), '[]'::jsonb),
      'historial', coalesce((
        select jsonb_agg(jsonb_build_object('de', e.de, 'a', e.a, 'texto', e.texto, 'quien', e.quien, 'cuando', e.cuando) order by e.cuando, e.id)
          from public.conta_recibo_control_evento e where e.recibo_id = rn.id), '[]'::jsonb)
    ) order by rn.numero), '[]'::jsonb), count(*)
    into v_recibos, v_n
    from rn
    left join lateral (select x.email, x.phone from public.customer_fiscal x where x.party_id = rn.party_id and x.account_id = v_cuenta limit 1) f on true
    -- El pagador de GoCardless: el de la primera cuota de GoCardless del recibo.
    left join lateral (
      select c.nombre from jsonb_array_elements(rn.lineas) l
        join public.conta_gc_cobro g on g.company_id = p_company and g.gc_id = l->>'id'
        join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
        join public.conta_gc_cliente c on c.company_id = m.company_id and c.gc_id = m.gc_cliente_id
       where l->>'via' = 'gocardless' limit 1) gcli on true;

  return jsonb_build_object(
    'mes', p_mes,
    'recibos', v_recibos,
    -- 2 · Las cuotas del mes de pagadores de GoCardless sin ficha atada, por pagador, numeradas detrás de los recibos.
    'sin_ficha', coalesce((
      with g as (
        select g.gc_id, g.estado, g.fecha, g.importe, g.motivo_es, g.causa, g.devuelto_el, coalesce(s.nombre, g.descripcion) concepto, m.gc_cliente_id
          from public.conta_gc_cobro g
          left join public.conta_gc_mandato m on m.company_id = g.company_id and m.gc_id = g.mandato_gc_id
          left join public.conta_gc_suscripcion s on s.company_id = g.company_id and s.gc_id = g.suscripcion_gc_id
         where g.company_id = p_company and g.fecha >= v_ini and g.fecha < v_fin
           and not exists (select 1 from public.conta_cobro_cliente x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.party_id is not null)
           and not exists (select 1 from public.conta_gc_enlace x where x.company_id = g.company_id and x.gc_cliente_id = m.gc_cliente_id and x.estado = 'atado' and x.party_id is not null)
      ), p as (
        select g.gc_cliente_id, c.nombre, c.nif,
               jsonb_agg(jsonb_build_object('id', g.gc_id, 'estado_gc', g.estado, 'fecha', g.fecha, 'cent', round(g.importe * 100)::int,
                 'motivo', g.motivo_es, 'causa', g.causa, 'devuelto_el', g.devuelto_el, 'concepto', g.concepto) order by g.fecha, g.gc_id) cuotas
          from g left join public.conta_gc_cliente c on c.company_id = p_company and c.gc_id = g.gc_cliente_id
         group by g.gc_cliente_id, c.nombre, c.nif
      )
      select jsonb_agg(jsonb_build_object('gc_cliente_id', p.gc_cliente_id, 'nombre', coalesce(nullif(btrim(p.nombre), ''), 'Pagador sin nombre'),
               'nif', nullif(btrim(p.nif), ''), 'cuotas', p.cuotas, 'numero', v_n + p.n) order by p.n)
        from (select p.*, row_number() over (order by lower(coalesce(p.nombre, '')), p.gc_cliente_id) n from p) p), '[]'::jsonb),
    -- 3 · Lo leído: la última lectura de GoCardless que acabó bien y hasta qué día llega cada banco de la empresa.
    'gocardless_leido_at', (select max(l.acabada_at) from public.conta_gestoria_lectura l
                             where l.company_id = p_company and l.estado = 'bien' and l.acabada_at is not null),
    -- E9e · La última pasada de K14 (lo cobrado por el banco, casado con su cliente), la haga la app o el servidor.
    'banco_cruzado_at', (select g.banco_cruzado_at from public.conta_cobro_gocardless g where g.company_id = p_company),
    'bancos', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', coalesce(nullif(btrim(t.short_name), ''), t.name), 'hasta',
               (select max(m.op_date) from public.bank_movement m where m.company_id = p_company and m.treasury_account_id = t.id)) order by t.is_default desc, t.name)
        from public.treasury_account t where t.company_id = p_company and t.kind = 'bank' and t.is_active), '[]'::jsonb)
  );
end $recibos$;
