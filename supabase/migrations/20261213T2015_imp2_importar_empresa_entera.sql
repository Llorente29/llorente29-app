-- supabase/migrations/20261213T2015_imp2_importar_empresa_entera.sql
--
-- IMP2 (13/12) · «IMPORTACIÓN EMPRESA» TRAE LA EMPRESA ENTERA: los libros de estimación de un autónomo (actividades,
-- recibidas, otros gastos, emitidas, otros ingresos) del .zip de «Exportación empresa» de ERP10, guardados (ya los aprobó el
-- despacho en ERP10), con LA MISMA CLAVE que el REC1 (conta_estimacion_erp10: empresa, tipo, ejercicio, actividad y
-- número): lo que llega por fichero y lo que llega por la API («Traer de ERP10») nunca se duplica, en el orden que sea.
-- Las recibidas y los otros gastos van por la función del REC1 (conta_estimacion_traer_erp10, sin tocarla); esta tanda
-- añade lo que faltaba al lado, con la misma forma.
--
--   1. conta_estimacion_erp10.tipo admite también 'emitida' y 'otro_ingreso' (un CHECK que solo amplía).
--   2. conta_estimacion_emitida: las facturas EMITIDAS traídas de ERP10, con su número, su factura y su actividad de ERP10.
--      No son facturas de Sumied: no tocan customer_invoice, su numeración ni Verifactu. El libro de ingresos las lee al lado.
--   3. conta_importar_empresa_erp10_actividades(empresa, actividades): las actividades de ERP10 (002) en company_activity,
--      con su número de ERP10: la que ya tiene ese número se usa; si no, la única viva con su epígrafe, sin número, se ata;
--      si no, se da de alta. Devuelve el mapa {numero → actividad_id} que piden las funciones de traer.
--   4. conta_estimacion_traer_erp10_ingresos(empresa, emitidas, otros ingresos, actividades, ensayo, quién): la hermana de
--      conta_estimacion_traer_erp10 para el lado de los ingresos (mismo ensayo, mismos recuentos, mismos avisos).
--   5. conta_importar_empresa_erp10_comprobar(empresa): lo que hay en Sumied de lo traído de ERP10, por libro, ejercicio y
--      trimestre (número de documentos y total), para compararlo con el fichero (regla 31: la misma vara a los dos lados).
--
-- Lo de 3 y 4 escribe con la sesión de quien importa (un administrador o encargado de la cuenta: _conta_estimacion_empresa).
-- Nada en el camino del pedido. Se puede pasar dos veces seguidas (if not exists, create or replace, drop constraint if exists).
--
-- cambia: public.conta_estimacion_erp10 · prueba: supabase/staging/sql/20261213_imp2_importar_empresa_entera_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261213T2015_imp2_importar_empresa_entera.down.sql

-- ── 1. Los dos tipos nuevos de lo traído ───────────────────────────────────────────────────────────────────────────────
alter table public.conta_estimacion_erp10 drop constraint if exists conta_estimacion_erp10_tipo_check;
alter table public.conta_estimacion_erp10 add constraint conta_estimacion_erp10_tipo_check
  check (tipo in ('recibida', 'otro_gasto', 'emitida', 'otro_ingreso'));
comment on column public.conta_estimacion_erp10.documento_id is
  'supplier_invoice.id (recibida), conta_otro_movimiento.id (otro gasto u otro ingreso), conta_estimacion_emitida.id (emitida nueva) o customer_invoice.id (emitida que ya estaba en Sumied).';

-- ── 2. Las emitidas traídas de ERP10 ───────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_estimacion_emitida (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  -- El número del libro (el de ERP10) y la factura (NUMFAC de ERP10, con su serie si la lleva dentro).
  numero integer not null check (numero > 0),
  factura text,
  fecha date not null,
  actividad_id uuid references public.company_activity(id) on delete set null,
  actividad_erp10 integer not null check (actividad_erp10 between 0 and 9999),
  cliente_nombre text,
  cliente_nif text,
  grupo text not null check (grupo ~ '^[0-9]{2}$'),
  concepto text,
  -- [{base, pct, cuota}] (hasta 8 tipos, como el fichero), en euros.
  tramos jsonb not null default '[]'::jsonb check (jsonb_typeof(tramos) = 'array'),
  base numeric(14, 2) not null default 0,
  iva numeric(14, 2) not null default 0,
  recargo numeric(14, 2) not null default 0,
  retencion_pct numeric(6, 2),
  retencion numeric(14, 2) not null default 0,
  total numeric(14, 2) not null,
  cobro_fecha date,
  cobro_importe numeric(14, 2),
  cobro_datos text,
  creado_en timestamptz not null default now(),
  creado_por uuid,
  creado_por_nombre text,
  unique (company_id, ejercicio, actividad_erp10, numero),
  check (extract(year from fecha)::integer between ejercicio - 1 and ejercicio + 1)
);
create index if not exists conta_estimacion_emitida_empresa on public.conta_estimacion_emitida (company_id, fecha);
comment on table public.conta_estimacion_emitida is
  'IMP2 · Las facturas emitidas de un autónomo en estimación traídas de ERP10 («Importación empresa» o la API), ya guardadas en ERP10: su número y su factura de ERP10, su grupo y su actividad. No son facturas de Sumied (ni customer_invoice, ni numeración, ni Verifactu). El libro de ingresos las lee junto a las de Sumied. Las escribe conta_estimacion_traer_erp10_ingresos.';
alter table public.conta_estimacion_emitida enable row level security;
drop policy if exists conta_estimacion_emitida_leer on public.conta_estimacion_emitida;
create policy conta_estimacion_emitida_leer on public.conta_estimacion_emitida for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_emitida from anon, authenticated;
grant select on public.conta_estimacion_emitida to authenticated;
grant all on public.conta_estimacion_emitida to service_role;

-- ── 3. Las actividades de ERP10 en Sumied ──────────────────────────────────────────────────────────────────────────────
-- p_actividades: [{numero, seccion ('1','2','3' o null), epigrafe (solo cifras), nombre, inicio, fin, grupo_ingresos, grupo_gastos}]
create or replace function public.conta_importar_empresa_erp10_actividades(p_company uuid, p_actividades jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  r jsonb; v_ca public.company_activity; v_iae text; v_id uuid; v_num int; v_como text; v_desc text;
  v_ini date; v_fin date; v_gi text; v_gg text; v_kind text;
  v_cand uuid[];
  v_mapa jsonb := '[]'::jsonb; v_avisos jsonb := '[]'::jsonb;
  n_ya int := 0; n_atadas int := 0; n_nuevas int := 0;
begin
  if p_actividades is null or jsonb_typeof(p_actividades) <> 'array' then
    raise exception 'Las actividades van en una lista.' using errcode = '22023';
  end if;
  perform 1 from public.company where id = p_company for update;
  for r in select value from jsonb_array_elements(p_actividades) order by (value->>'numero')::int loop
    v_num := nullif(r->>'numero', '')::int;
    if v_num is null or v_num < 1 or v_num > 9999 then
      v_avisos := v_avisos || to_jsonb(format('Una actividad de ERP10 sin número válido (%s): no se da de alta.', coalesce(r->>'numero', '')));
      continue;
    end if;
    v_iae := case when r->>'seccion' in ('1', '2', '3') and nullif(r->>'epigrafe', '') is not null then (r->>'seccion') || '_' || (r->>'epigrafe') end;
    if v_iae is not null and not exists (select 1 from public.iae_heading where code = v_iae) then v_iae := null; end if;
    v_ini := nullif(r->>'inicio', '')::date;
    v_fin := nullif(r->>'fin', '')::date;
    v_gi := case when exists (select 1 from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = r->>'grupo_ingresos') then r->>'grupo_ingresos' end;
    v_gg := case when exists (select 1 from public.conta_grupo_estimacion where tipo = 'gastos' and codigo = r->>'grupo_gastos') then r->>'grupo_gastos' end;
    v_id := null; v_como := null;
    -- 1) La que ya tiene ese número de ERP10.
    select id into v_id from public.company_activity where company_id = p_company and account_id = v_account and erp10_number = v_num
      order by ended_on nulls first, created_at limit 1;
    if v_id is not null then v_como := 'ya'; n_ya := n_ya + 1; end if;
    -- 2) La única viva con su epígrafe y sin número de ERP10.
    if v_id is null and v_iae is not null then
      select array_agg(id) into v_cand from public.company_activity
       where company_id = p_company and account_id = v_account and ended_on is null and erp10_number is null and iae_code = v_iae;
      if coalesce(cardinality(v_cand), 0) = 1 then
        v_id := v_cand[1];
        update public.company_activity set erp10_number = v_num,
          income_group = coalesce(income_group, v_gi), expense_group = coalesce(expense_group, v_gg) where id = v_id;
        v_como := 'atada'; n_atadas := n_atadas + 1;
      elsif coalesce(cardinality(v_cand), 0) > 1 then
        v_avisos := v_avisos || to_jsonb(format('Actividad %s de ERP10: hay %s actividades vivas en Sumied con el epígrafe %s; no se ata a ninguna y lo suyo no entra.', v_num, cardinality(v_cand), v_iae));
        continue;
      end if;
    end if;
    -- 3) Nueva, con lo de ERP10. La principal: la primera viva, si la empresa no tiene ninguna.
    if v_id is null then
      select title into v_desc from public.iae_heading where code = v_iae;
      v_desc := left(coalesce(nullif(btrim(r->>'nombre'), ''), nullif(btrim(v_desc), ''), format('Actividad %s de ERP10', v_num)), 200);
      v_kind := case r->>'seccion' when '1' then 'business' when '2' then 'professional' else 'other' end;
      insert into public.company_activity (account_id, company_id, kind, iae_code, description, started_on, ended_on, is_main,
        erp10_number, income_group, expense_group, created_by)
      values (v_account, p_company, v_kind, v_iae, v_desc, v_ini, case when v_fin is not null and (v_ini is null or v_fin >= v_ini) then v_fin end,
        v_fin is null and not exists (select 1 from public.company_activity where company_id = p_company and is_main and ended_on is null),
        v_num, v_gi, v_gg, auth.uid())
      returning id into v_id;
      v_como := 'nueva'; n_nuevas := n_nuevas + 1;
    end if;
    v_mapa := v_mapa || jsonb_build_object('numero', v_num, 'actividad_id', v_id, 'como', v_como);
  end loop;
  return jsonb_build_object('actividades', v_mapa, 'ya', n_ya, 'atadas', n_atadas, 'nuevas', n_nuevas, 'avisos', v_avisos,
    'texto', format('Actividades de ERP10: %s nuevas, %s atadas a las de Sumied por su epígrafe, %s que ya lo estaban.', n_nuevas, n_atadas, n_ya));
end $$;
revoke all on function public.conta_importar_empresa_erp10_actividades(uuid, jsonb) from public, anon;
grant execute on function public.conta_importar_empresa_erp10_actividades(uuid, jsonb) to authenticated, service_role;
comment on function public.conta_importar_empresa_erp10_actividades(uuid, jsonb) is
  'IMP2 · Las actividades de ERP10 (002 de la exportación) en company_activity con su número de ERP10: la que ya lo tiene, la única viva con su epígrafe (se ata) o una nueva. Devuelve el mapa para conta_estimacion_traer_erp10 y conta_estimacion_traer_erp10_ingresos.';

-- ── 4. Traer el lado de los ingresos ───────────────────────────────────────────────────────────────────────────────────
-- p_emitidas: [{ejercicio, actividad, numero, fecha, cliente, nif, factura, grupo, concepto, tramos:[{base,pct,cuota}], recargo,
--               retencion:{base,pct,cuota}|null, total, cobrada, importe_cobrado}]
-- p_otros:    [{ejercicio, actividad, numero, fecha, cliente, nif, grupo, concepto, importe, cobrada}]
-- p_actividades: [{numero, actividad_id}] (las de conta_importar_empresa_erp10_actividades o las atadas por la API).
create or replace function public.conta_estimacion_traer_erp10_ingresos(
  p_company uuid, p_emitidas jsonb, p_otros jsonb, p_actividades jsonb, p_ensayo boolean default true, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  v_mapa jsonb := '{}'::jsonb; v_sin jsonb := '{}'::jsonb; v_por jsonb := '{}'::jsonb; v_avisos jsonb := '[]'::jsonb;
  v_ca public.company_activity;
  r jsonb; v_act uuid; v_grupo text; v_fecha date; v_total numeric; v_num text; v_ya uuid; v_id uuid; v_numero int; v_imp numeric; v_conc text;
  e_nuevas int := 0; e_casadas int := 0; e_ya int := 0; e_mal int := 0; n_sin int := 0;
  o_nuevos int := 0; o_casados int := 0; o_ya int := 0; o_mal int := 0; o_renum int := 0;
begin
  if not exists (select 1 from public.company_tax_profile where company_id = p_company and account_id = v_account
                  and tax_regime in ('directa_normal', 'directa_simplificada')) then
    raise exception 'Esta empresa no lleva estimación directa: lo de ERP10 que se trae aquí son los libros de un autónomo.' using errcode = '22023';
  end if;
  if p_emitidas is not null and jsonb_typeof(p_emitidas) <> 'array' or p_otros is not null and jsonb_typeof(p_otros) <> 'array'
     or p_actividades is not null and jsonb_typeof(p_actividades) <> 'array' then
    raise exception 'Las emitidas, los otros ingresos y las actividades van en listas.' using errcode = '22023';
  end if;

  begin
    -- Las actividades atadas: de esta empresa y vivas (o de baja con su número: lo de años pasados también es suyo).
    for r in select value from jsonb_array_elements(coalesce(p_actividades, '[]'::jsonb)) loop
      select * into v_ca from public.company_activity where id = nullif(r->>'actividad_id', '')::uuid and company_id = p_company and account_id = v_account;
      if v_ca.id is null or (v_ca.erp10_number is not null and v_ca.erp10_number <> (r->>'numero')::int) then
        v_avisos := v_avisos || to_jsonb(format('Actividad %s de ERP10: la de Sumied a la que se ataba no es de esta empresa o ya es otra actividad de ERP10; no se ata.', r->>'numero'));
        continue;
      end if;
      v_mapa := v_mapa || jsonb_build_object(r->>'numero', v_ca.id);
    end loop;

    -- ── Las emitidas ──
    for r in select value from jsonb_array_elements(coalesce(p_emitidas, '[]'::jsonb)) loop
      v_num := format('n.º %s del %s (actividad %s)', r->>'numero', r->>'ejercicio', r->>'actividad');
      if exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = 'emitida'
                  and k.ejercicio = (r->>'ejercicio')::int and k.actividad = (r->>'actividad')::int and k.numero = (r->>'numero')::int) then
        e_ya := e_ya + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_ya'); continue;
      end if;
      v_fecha := nullif(r->>'fecha', '')::date;
      v_total := nullif(r->>'total', '')::numeric;
      v_grupo := r->>'grupo';
      if v_fecha is null or v_total is null or extract(year from v_fecha)::int not between (r->>'ejercicio')::int - 1 and (r->>'ejercicio')::int + 1 then
        e_mal := e_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Emitida %s: sin fecha o sin total en ERP10; no entra.', v_num)); continue;
      end if;
      if v_grupo is null or not exists (select 1 from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = v_grupo) then
        e_mal := e_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Emitida %s: el grupo de ingresos «%s» no existe; no entra.', v_num, coalesce(v_grupo, ''))); continue;
      end if;
      v_act := nullif(v_mapa->>(r->>'actividad'), '')::uuid;
      if v_act is null then
        n_sin := n_sin + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_sin_actividad');
        v_sin := v_sin || jsonb_build_object(r->>'actividad', coalesce((v_sin->>(r->>'actividad'))::int, 0) + 1); continue;
      end if;
      -- ¿Ya está en Sumied como factura suya (emitida en Facturación)? El mismo número y el mismo total: es ésa, no se duplica.
      select ci.id into v_ya from public.customer_invoice ci
       where ci.account_id = v_account and ci.company_id = p_company and ci.status = 'emitida'
         and nullif(btrim(coalesce(r->>'factura', '')), '') is not null
         and public.conta_clave_numero(ci.number_text) = public.conta_clave_numero(r->>'factura')
         and round(ci.total * 100) = round(v_total * 100)
       order by ci.created_at limit 1;
      if v_ya is not null then
        insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
        values (v_account, p_company, 'emitida', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_ya, 'ya_guardada', v_quien);
        e_casadas := e_casadas + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_casadas'); continue;
      end if;
      insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_id, actividad_erp10,
        cliente_nombre, cliente_nif, grupo, concepto, tramos, base, iva, recargo, retencion_pct, retencion, total,
        cobro_fecha, cobro_importe, cobro_datos, creado_por, creado_por_nombre)
      values (v_account, p_company, (r->>'ejercicio')::int, (r->>'numero')::int, nullif(btrim(coalesce(r->>'factura', '')), ''), v_fecha, v_act, (r->>'actividad')::int,
        nullif(left(btrim(coalesce(r->>'cliente', '')), 120), ''), nullif(left(upper(btrim(coalesce(r->>'nif', ''))), 20), ''), v_grupo,
        nullif(left(btrim(coalesce(r->>'concepto', '')), 200), ''), coalesce(r->'tramos', '[]'::jsonb),
        (select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x),
        (select coalesce(sum((x->>'cuota')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x),
        coalesce(nullif(r->>'recargo', '')::numeric, 0), nullif(r->'retencion'->>'pct', '')::numeric, coalesce(nullif(r->'retencion'->>'cuota', '')::numeric, 0), v_total,
        nullif(r->>'cobrada', '')::date, case when nullif(r->>'cobrada', '') is not null then coalesce(nullif(r->>'importe_cobrado', '')::numeric, v_total) end,
        case when nullif(r->>'cobrada', '') is not null then 'Cobrada en ERP10' end, auth.uid(), coalesce(v_quien, 'ERP10'))
      returning id into v_id;
      insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
      values (v_account, p_company, 'emitida', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_id, 'nueva', v_quien);
      e_nuevas := e_nuevas + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_nuevas');
    end loop;

    -- ── Los otros ingresos (como los otros gastos del REC1) ──
    for r in select value from jsonb_array_elements(coalesce(p_otros, '[]'::jsonb)) loop
      v_num := format('n.º %s del %s (actividad %s)', r->>'numero', r->>'ejercicio', r->>'actividad');
      if exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = 'otro_ingreso'
                  and k.ejercicio = (r->>'ejercicio')::int and k.actividad = (r->>'actividad')::int and k.numero = (r->>'numero')::int) then
        o_ya := o_ya + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_ya'); continue;
      end if;
      v_fecha := nullif(r->>'fecha', '')::date;
      v_imp := nullif(r->>'importe', '')::numeric;
      v_grupo := r->>'grupo';
      if v_fecha is null or coalesce(v_imp, 0) = 0 or extract(year from v_fecha)::int <> (r->>'ejercicio')::int then
        o_mal := o_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Otro ingreso %s: sin fecha del año, o sin importe, en ERP10; no entra.', v_num)); continue;
      end if;
      if v_grupo is null or not exists (select 1 from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = v_grupo) then
        o_mal := o_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Otro ingreso %s: el grupo de ingresos «%s» no existe; no entra.', v_num, coalesce(v_grupo, ''))); continue;
      end if;
      v_act := nullif(v_mapa->>(r->>'actividad'), '')::uuid;
      if v_act is null then
        n_sin := n_sin + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_sin_actividad');
        v_sin := v_sin || jsonb_build_object(r->>'actividad', coalesce((v_sin->>(r->>'actividad'))::int, 0) + 1); continue;
      end if;
      select m.id into v_ya from public.conta_otro_movimiento m
       where m.company_id = p_company and m.account_id = v_account and m.tipo = 'ingreso' and m.fecha = v_fecha
         and not exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = m.id)
         and (select coalesce(sum(l.importe), 0) from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id) = v_imp
         and exists (select 1 from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id and l.grupo = v_grupo)
       order by m.numero limit 1;
      if v_ya is not null then
        insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
        values (v_account, p_company, 'otro_ingreso', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_ya, 'ya_guardada', v_quien);
        o_casados := o_casados + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_casados'); continue;
      end if;
      v_numero := (r->>'numero')::int;
      perform 1 from public.company where id = p_company for update;
      if exists (select 1 from public.conta_otro_movimiento m where m.company_id = p_company and m.tipo = 'ingreso'
                  and m.ejercicio = (r->>'ejercicio')::int and m.numero = v_numero) then
        select coalesce(max(m.numero), 0) + 1 into v_numero from public.conta_otro_movimiento m
         where m.company_id = p_company and m.tipo = 'ingreso' and m.ejercicio = (r->>'ejercicio')::int;
        o_renum := o_renum + 1;
        v_avisos := v_avisos || to_jsonb(format('Otro ingreso %s: entra con el número %s de Sumied (el %s ya lo tiene otro ingreso de este año).', v_num, v_numero, r->>'numero'));
      end if;
      v_conc := left(btrim(coalesce(nullif(btrim(r->>'concepto'), ''), nullif(btrim(r->>'cliente'), ''), 'Otro ingreso de ERP10')), 40);
      insert into public.conta_otro_movimiento (account_id, company_id, tipo, ejercicio, numero, fecha, actividad_id, tercero_nombre, tercero_nif,
        cobro_fecha, cobro_datos, creado_por, creado_por_nombre, cambiado_por_nombre)
      values (v_account, p_company, 'ingreso', (r->>'ejercicio')::int, v_numero, v_fecha, v_act,
        nullif(left(btrim(coalesce(r->>'cliente', '')), 40), ''), nullif(left(upper(btrim(coalesce(r->>'nif', ''))), 15), ''),
        nullif(r->>'cobrada', '')::date, case when nullif(r->>'cobrada', '') is not null then 'Cobrado en ERP10' end,
        auth.uid(), coalesce(v_quien, 'ERP10'), coalesce(v_quien, 'ERP10'))
      returning id into v_id;
      insert into public.conta_otro_movimiento_linea (movimiento_id, account_id, posicion, grupo, concepto, importe)
      values (v_id, v_account, 1, v_grupo, v_conc, v_imp);
      insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
      values (v_account, p_company, 'otro_ingreso', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_id, 'nueva', v_quien);
      o_nuevos := o_nuevos + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_nuevos');
    end loop;

    if coalesce(p_ensayo, true) then
      raise exception 'imp2: ensayo, se deshace' using errcode = 'RE001';
    end if;
  exception when sqlstate 'RE001' then
    null;
  end;

  select v_avisos || coalesce(jsonb_agg(to_jsonb(format('Actividad %s de ERP10: %s %s no %s porque esa actividad no está atada a ninguna de Sumied.',
           k, v, case when v::int = 1 then 'documento' else 'documentos' end, case when v::int = 1 then 'entra' else 'entran' end)) order by k), '[]'::jsonb)
    into v_avisos from jsonb_each_text(v_sin) as x(k, v);
  return jsonb_build_object('ensayo', coalesce(p_ensayo, true), 'por_ejercicio', v_por,
    'emitidas', jsonb_build_object('nuevas', e_nuevas, 'casadas', e_casadas, 'ya', e_ya, 'no_entran', e_mal),
    'otros', jsonb_build_object('nuevos', o_nuevos, 'casados', o_casados, 'ya', o_ya, 'renumerados', o_renum, 'no_entran', o_mal),
    'documentos_sin_atar', n_sin, 'avisos', v_avisos,
    'texto', format('%s %s %s y %s %s.%s%s',
      case when coalesce(p_ensayo, true) then 'Entrarían' else 'Traídas' end,
      e_nuevas + e_casadas, case when e_nuevas + e_casadas = 1 then 'factura emitida' else 'facturas emitidas' end,
      o_nuevos + o_casados, case when o_nuevos + o_casados = 1 then 'otro ingreso' else 'otros ingresos' end,
      case when e_ya + o_ya > 0 then format(' Ya traído antes: %s.', e_ya + o_ya) else '' end,
      case when e_mal + o_mal + n_sin > 0 then format(' No %s: %s (abajo, por qué).', case when e_mal + o_mal + n_sin = 1 then 'entra' else 'entran' end, e_mal + o_mal + n_sin) else '' end));
end $$;
revoke all on function public.conta_estimacion_traer_erp10_ingresos(uuid, jsonb, jsonb, jsonb, boolean, text) from public, anon;
grant execute on function public.conta_estimacion_traer_erp10_ingresos(uuid, jsonb, jsonb, jsonb, boolean, text) to authenticated, service_role;
comment on function public.conta_estimacion_traer_erp10_ingresos(uuid, jsonb, jsonb, jsonb, boolean, text) is
  'IMP2 · La hermana de conta_estimacion_traer_erp10 para los ingresos: las emitidas (conta_estimacion_emitida, o casadas con la customer_invoice del mismo número y total) y los otros ingresos (conta_otro_movimiento), guardados, una sola vez (conta_estimacion_erp10), con ensayo.';

-- ── 5. Lo que hay en Sumied de lo traído, para compararlo con el fichero ───────────────────────────────────────────────
-- Documento a documento, con su clave de ERP10: la pantalla lo cruza con el fichero (lo que falta, con su porqué; lo que
-- está con otro total) y lo suma por libro, ejercicio y trimestre.
create or replace function public.conta_importar_empresa_erp10_comprobar(p_company uuid)
returns table (tipo text, ejercicio integer, actividad integer, numero integer, fecha date, total numeric)
language sql stable security invoker set search_path = public as $$
  with k as (
    select k.tipo, k.ejercicio, k.actividad, k.numero, k.documento_id from public.conta_estimacion_erp10 k
     join public.company c on c.id = k.company_id and c.account_id = k.account_id
     where k.company_id = p_company
  )
  select k.tipo, k.ejercicio, k.actividad, k.numero, si.invoice_date,
         case when si.doc_kind = 'credit_note' then -si.grand_total else si.grand_total end
    from k join public.supplier_invoice si on si.id = k.documento_id where k.tipo = 'recibida'
  union all
  select k.tipo, k.ejercicio, k.actividad, k.numero, m.fecha,
         (select coalesce(sum(l.importe), 0) from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id)
    from k join public.conta_otro_movimiento m on m.id = k.documento_id where k.tipo in ('otro_gasto', 'otro_ingreso')
  union all
  select k.tipo, k.ejercicio, k.actividad, k.numero, e.fecha, e.total
    from k join public.conta_estimacion_emitida e on e.id = k.documento_id where k.tipo = 'emitida'
  union all
  select k.tipo, k.ejercicio, k.actividad, k.numero, ci.issue_date, ci.total
    from k join public.customer_invoice ci on ci.id = k.documento_id where k.tipo = 'emitida'
$$;
revoke all on function public.conta_importar_empresa_erp10_comprobar(uuid) from public, anon;
grant execute on function public.conta_importar_empresa_erp10_comprobar(uuid) to authenticated, service_role;
comment on function public.conta_importar_empresa_erp10_comprobar(uuid) is
  'IMP2 · Lo traído de ERP10 que hay en Sumied, documento a documento con su clave de ERP10 (tipo, ejercicio, actividad, número), su fecha y su total. «Importación empresa» lo cruza con el fichero.';
