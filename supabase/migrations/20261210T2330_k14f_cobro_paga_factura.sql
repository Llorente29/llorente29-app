-- supabase/migrations/20261210T2330_k14f_cobro_paga_factura.sql
--
-- K14f (10/12) · SI EL COBRO YA TIENE FACTURA, PAGA ESA FACTURA. Regla de Julio: se factura lo que se cobra, y un cobro
-- nunca se reparte por recibos para decidir qué se factura. La excepción, rara: la factura se hizo ANTES de cobrar (QBO
-- tiene unas pocas de noviembre así, hechas en ERP10 mientras se montaba el sistema). Entonces el cobro paga esa factura
-- ya hecha y no se hace otra. Lo destapó, medido el 10/12, una transferencia de 537,60 € del 12/11 que K14 repartió entre
-- cuatro cuotas devueltas cuando paga la factura 2026/1/2746 (17/11) de ERP10, que cubre tres de ellas: dio por pagada
-- una cuota de noviembre que no lo está.
--
--   (La columna conta_banco_cobro.paga_facturas la añade la 20261210T2329, antes que esta.)
--   2. CAMBIA conta_banco_cobros_datos (misma firma, con su respaldo): también «facturas» (las ya hechas de los clientes:
--      la lectura de ERP10 y las de Sumied, menos las que nacieron de un cobro) y «pagan» (lo que decidió una persona en
--      «Facturar el mes»: «Paga una factura que ya existe»). El criterio de casar, en el motor (porBanco.ts).
--   3. CAMBIA conta_banco_cobros_guardar (misma firma, con su respaldo): guarda paga_facturas.
--
-- cambia: public.conta_banco_cobros_datos(uuid) · prueba: supabase/staging/sql/20261210_k14f_cobro_paga_factura_prueba.sql
-- cambia: public.conta_banco_cobros_guardar(uuid,jsonb,text) · prueba: supabase/staging/sql/20261210_k14f_cobro_paga_factura_prueba.sql
--
-- No cambia ningún dato al aplicarse (lo de antes lo corrige la 20261210T2331). No toca GoCardless, Cegid, las facturas,
-- el TPV ni el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261210T2330_k14f_cobro_paga_factura.down.sql

-- 2 · Lo que lee el motor: también las facturas ya hechas y lo que decidió una persona ---------------------------------------
select public._respaldar_funcion('public.conta_banco_cobros_datos(uuid)', '20261210T2330_k14f_cobro_paga_factura');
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
        from public.conta_banco_cobro b where b.company_id = v_c.id and b.decidido_en is not null), '[]'::jsonb),
    -- K14f · Las facturas ya hechas de los clientes que un cobro puede pagar, desde 20 días antes de noviembre (el motor solo
    -- las busca para cobros desde el 01/11: DESDE_FACTURA_PREVIA y DIAS_ANTES_FACTURA de porBanco.ts). Fuera las que nacieron
    -- de un cobro (de GoCardless o del banco: conta_gc_cobro_factura), que ya están pagadas por él.
    'facturas', coalesce((
      with cli as (
        select p.id party_id, upper(regexp_replace(coalesce(p.tax_id, ''), '[\s.-]', '', 'g')) nif,
               (select cc.codigo_cliente from public.conta_cobro_cliente cc where cc.company_id = v_c.id and cc.party_id = p.id and cc.codigo_cliente is not null limit 1) codigo
          from public.party p
         where p.account_id = v_c.account_id and p.id in (
           select g.party_id from public.conta_gestoria_cliente g where g.account_id = v_c.account_id and g.emisor_segun_crm = v_c.id
           union select k.party_id from public.conta_cobro_cliente k where k.company_id = v_c.id
           union select k.party_id from public.conta_gc_cliente k where k.company_id = v_c.id and k.party_id is not null)
      ), de_cobro as (
        select ci.fiscal_year, ci.series_code, ci.number, ci.id
          from public.customer_invoice ci
         where ci.company_id = v_c.id and exists (select 1 from public.conta_gc_cobro_factura cf where cf.company_id = v_c.id and cf.invoice_id = ci.id)
      ), erp10 as (
        select f.ejercicio || '/' || f.serie || '/' || f.codigo numero, jsonb_build_array(f.serie || '/' || f.codigo) alias, 'erp10' origen,
               coalesce((select c.party_id from cli c where c.codigo = f.cliente limit 1),
                        (select c.party_id from cli c where c.nif <> '' and c.nif = upper(regexp_replace(coalesce(f.nif, ''), '[\s.-]', '', 'g')) limit 1)) party_id,
               to_date(f.fecha_cegid::text, 'YYYYMMDD') fecha, f.total,
               coalesce((select jsonb_agg(jsonb_build_object(
                   'texto', btrim(coalesce(l->>'tituloConcepto', '') || ' ' || coalesce(l->>'texto', '')),
                   -- El total de la línea con su IVA: el de la línea, o el de la factura si la línea no lo trae.
                   'total', round(coalesce((l->>'total')::numeric, (l->>'importe')::numeric, 0)
                                  * (1 + case when coalesce((l->>'esSuplido')::boolean, false) then 0
                                              else coalesce(nullif((l->>'porcentajeIva')::numeric, 0), round(f.iva / nullif(f.base, 0) * 100), 0) end / 100), 2),
                   'recargo', coalesce(l->>'codigoConcepto', '') in ('0018', '00018')) order by (l->>'linea')::int)
                 from jsonb_array_elements(f.lineas) l), '[]'::jsonb) lineas
          from public.conta_cegid_factura f
         where f.company_id = v_c.id and f.account_id = v_c.account_id and f.fecha_cegid >= 20261012 and f.total > 0
           and not exists (select 1 from de_cobro d where d.fiscal_year = f.ejercicio and d.series_code = f.serie and d.number = f.codigo)
      ), sumied as (
        select coalesce(ci.number_text, ci.fiscal_year || '/' || ci.series_code || '/' || ci.number) numero,
               jsonb_build_array(ci.series_code || '/' || ci.number) alias, 'sumied' origen, ci.party_id, ci.issue_date fecha, ci.total,
               coalesce((select jsonb_agg(jsonb_build_object('texto', coalesce(x.concept, ''), 'total', round(coalesce(x.amount, 0) + coalesce(x.tax_amount, 0), 2),
                   'recargo', x.concept ilike '%recargo%devoluci%' or x.concept ilike '%recargo aplicado%') order by x.position)
                 from public.customer_invoice_line x where x.invoice_id = ci.id), '[]'::jsonb) lineas
          from public.customer_invoice ci
         where ci.company_id = v_c.id and ci.account_id = v_c.account_id and ci.status = 'emitida' and ci.issue_date >= date '2026-10-12' and ci.total > 0
           and ci.party_id in (select c.party_id from cli c)
           and not exists (select 1 from de_cobro d where d.id = ci.id)
           -- Una traída de ERP10 que también está en la lectura de ERP10 va una vez: la de la lectura, con sus líneas.
           and not exists (select 1 from public.conta_cegid_factura f where f.company_id = v_c.id
                            and ((f.ejercicio = ci.fiscal_year and f.serie = ci.series_code and f.codigo = ci.number)
                                 or f.ejercicio || '/' || f.serie || '/' || f.codigo = ci.number_text))
      )
      select jsonb_agg(jsonb_build_object('numero', x.numero, 'alias', x.alias, 'origen', x.origen, 'party_id', x.party_id, 'fecha', x.fecha, 'total', x.total, 'lineas', x.lineas)
               order by x.fecha, x.numero)
        from (select * from erp10 union all select * from sumied) x where x.party_id is not null), '[]'::jsonb),
    -- K14f · Lo que decidió una persona en «Facturar el mes»: este cobro del banco paga estas facturas (las de sus partes, o la suya).
    'pagan', coalesce((
      select jsonb_agg(jsonb_build_object('movement_id', substr(d.clave, 5), 'facturas',
               coalesce((select jsonb_agg(p.factura order by p.factura) from public.conta_banco_decision_parte p
                          where p.company_id = d.company_id and p.clave = d.clave and p.cent > 0), jsonb_build_array(d.factura))))
        from public.conta_banco_decision d
       where d.company_id = v_c.id and d.decision = 'paga_factura' and d.clave like 'mov:%'
         and (d.factura is not null or exists (select 1 from public.conta_banco_decision_parte p where p.company_id = d.company_id and p.clave = d.clave and p.cent > 0))), '[]'::jsonb));
end $$;

-- 3 · Lo que escribe el motor: también qué facturas paga cada entrada -----------------------------------------------------------
select public._respaldar_funcion('public.conta_banco_cobros_guardar(uuid,jsonb,text)', '20261210T2330_k14f_cobro_paga_factura');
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
    insert into public.conta_banco_cobro as b (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, recargo, cobro, mes, motor, calculado_en, ordenante, paga_facturas)
    values (v_mov, v_c.account_id, v_c.id, (f->>'fecha')::date, (f->>'importe')::numeric, f->>'via', f->>'estado', nullif(f->>'party_id', '')::uuid,
            f->>'porque', coalesce((f->>'recargo')::numeric, 0), coalesce((f->>'cobro')::numeric, 0), date_trunc('month', (f->>'fecha')::date)::date, p_motor, now(),
            nullif(btrim(coalesce(f->>'ordenante', '')), ''),
            -- K14f · Las facturas ya hechas que paga (null: ninguna).
            case when jsonb_typeof(f->'facturas') = 'array' and jsonb_array_length(f->'facturas') > 0
                 then array(select jsonb_array_elements_text(f->'facturas')) end)
    on conflict (movement_id) do update set
      fecha = excluded.fecha, importe = excluded.importe, via = excluded.via, estado = excluded.estado, party_id = excluded.party_id,
      porque = excluded.porque, recargo = excluded.recargo, cobro = excluded.cobro, mes = excluded.mes, motor = excluded.motor, calculado_en = now(),
      ordenante = excluded.ordenante, paga_facturas = excluded.paga_facturas;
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
