-- supabase/migrations/20261214T2245_fix2_autonoma.sql
--
-- cambia: public.conta_importar_empresa_erp10_actividades · prueba: supabase/staging/sql/20261214_fix2_autonoma_prueba.sql
--
-- FIX2 (14/12) · DOS ARREGLOS QUE SALIERON AL IMPORTAR A LA AUTÓNOMA. Regla de Julio: «No podemos dejar nada de lo que hay en
-- ERP10 sin traspasar», y lo que viene de ERP10 entra tal cual.
--
--   1. LA TABLA 013 DE ERP10 (ANO, MES, EMP, ACT) NO ENTRABA: la comprobación decía «tabla interna de ERP10». No es el bloqueo
--      de meses: es la CABECERA de la pantalla de personal de ERP10 (un mes de una actividad), cuyas líneas son la 018 (la misma
--      clave más LIN). En el fichero de la autónoma, dos de sus tres filas son justo los dos meses de la 018 (2024/1 y 2024/2 de
--      la actividad 2) y la tercera es ese mismo enero en la actividad 1, sin líneas. No lleva fecha, ni quién, ni marca de
--      cierre, y no cubre los meses que se presentaron. Entra con el personal, en una tabla nueva:
--      conta_estimacion_personal_mes (empresa, actividad, año y mes), con su función para traerla
--      (conta_importar_empresa_erp10_personal_meses: lo que ya está no se duplica) y la de contarla para la comprobación
--      (conta_importar_empresa_erp10_personal_meses_recuento).
--   2. EL EPÍGRAFE «849.5» SALÍA «8495»: company_activity.iae_code es la clave del catálogo del I.A.E. (iae_heading.code, solo
--      cifras: «1_8495»), y la ficha de las actividades de la estimación lo enseñaba quitándole la sección. Ahora la actividad
--      guarda además su epígrafe TAL COMO VIENE DE ERP10 (company_activity.erp10_epigrafe, columna nueva que admite nulos), y
--      conta_importar_empresa_erp10_actividades (misma firma) lo escribe: en la nueva, al darla de alta; en la que ya estaba
--      atada o se ata, solo si no lo tenía (no pisa nada). También entra el de un epígrafe que no está en el catálogo (antes se
--      perdía entero: iae_code se quedaba vacío). El resto de la función, el de producción (medido el 14/12, md5 a97745b4…).
--      Se guarda antes tal cual (_respaldar_funcion) y la vuelta atrás la restaura.
--
-- AÑADE una columna, una tabla y dos funciones; CAMBIA EN CALIENTE una función (declarada arriba, con su prueba de staging).
-- No escribe ninguna fila. Nada en el camino del pedido. Se puede pasar dos veces seguidas. El dato ya importado (la
-- actividad 3 de la autónoma) lo corrige la 2250, aparte, con «autorizo».
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T2245_fix2_autonoma.down.sql

select public._respaldar_funcion('public.conta_importar_empresa_erp10_actividades(uuid,jsonb)', '20261214T2245_fix2_autonoma');

-- ── 1. El epígrafe tal como viene de ERP10 ─────────────────────────────────────────────────────────────────────────────
alter table public.company_activity add column if not exists erp10_epigrafe text;
comment on column public.company_activity.erp10_epigrafe is
  'FIX2 · El epígrafe de la actividad TAL COMO VIENE DE ERP10 («849.5», «722»): se enseña así. iae_code es la clave del catálogo del I.A.E. (solo cifras, «1_8495»), para atarla a su epígrafe. Null: no viene de ERP10 (se enseña el del catálogo).';

-- ── 2. Los meses abiertos en la pantalla de personal de ERP10 (013) ─────────────────────────────────────────────────────
create table if not exists public.conta_estimacion_personal_mes (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  actividad_id uuid not null references public.company_activity(id) on delete cascade,
  ejercicio integer not null check (ejercicio between 1990 and 2100),
  mes smallint not null check (mes between 1 and 12),
  origen text not null default 'erp10' check (origen in ('sumied', 'erp10')),
  creado_en timestamptz not null default now(),
  creado_por_nombre text,
  unique (company_id, actividad_id, ejercicio, mes)
);
comment on table public.conta_estimacion_personal_mes is
  'FIX2 · Los meses abiertos en la pantalla de personal de ERP10, por actividad (tabla 013: ANO, MES, EMP, ACT): la cabecera de la 018 (conta_estimacion_personal son sus líneas). Un mes puede estar sin líneas (abierto sin trabajadores). Se guarda tal cual, con su actividad.';
alter table public.conta_estimacion_personal_mes enable row level security;
drop policy if exists conta_estimacion_personal_mes_leer on public.conta_estimacion_personal_mes;
create policy conta_estimacion_personal_mes_leer on public.conta_estimacion_personal_mes for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_personal_mes from anon, authenticated;
grant select on public.conta_estimacion_personal_mes to authenticated;
grant all on public.conta_estimacion_personal_mes to service_role;

-- p_meses: [{ejercicio, mes, actividad}] (erp10Bienes.ts: bienesDelFichero, mesesPersonal). La actividad, por su número de ERP10.
-- Lo que ya está (la misma actividad, año y mes) no se duplica: se cuenta como «ya». Lo que no se puede atar no entra y se dice.
create or replace function public.conta_importar_empresa_erp10_personal_meses(p_company uuid, p_meses jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  r jsonb; v_act uuid; v_n int; n_nuevos int := 0; n_ya int := 0;
  v_avisos jsonb := '[]'::jsonb;
begin
  if p_meses is not null and jsonb_typeof(p_meses) <> 'array' then
    raise exception 'Los meses de personal van en una lista.' using errcode = '22023';
  end if;
  for r in select value from jsonb_array_elements(coalesce(p_meses, '[]'::jsonb)) loop
    v_act := null;
    select id into v_act from public.company_activity
     where company_id = p_company and account_id = v_account and erp10_number = nullif(r->>'actividad', '')::int
     order by ended_on nulls first, created_at limit 1;
    if v_act is null then
      v_avisos := v_avisos || to_jsonb(format('Mes de personal %s/%s (actividad %s de ERP10): la actividad no está en Sumied; no entra.', r->>'mes', r->>'ejercicio', coalesce(r->>'actividad', '')));
      continue;
    end if;
    insert into public.conta_estimacion_personal_mes (account_id, company_id, actividad_id, ejercicio, mes, origen, creado_por_nombre)
    values (v_account, p_company, v_act, (r->>'ejercicio')::int, (r->>'mes')::smallint, 'erp10', public.conta_nombre_actor())
    on conflict (company_id, actividad_id, ejercicio, mes) do nothing;
    get diagnostics v_n = row_count;
    if v_n = 1 then n_nuevos := n_nuevos + 1; else n_ya := n_ya + 1; end if;
  end loop;
  return jsonb_build_object('nuevos', n_nuevos, 'ya', n_ya, 'avisos', v_avisos);
end $$;
comment on function public.conta_importar_empresa_erp10_personal_meses(uuid, jsonb) is
  'FIX2 · Trae de ERP10 los meses abiertos en la pantalla de personal (013). Lo que ya está no se duplica. Devuelve cuántos ha traído, cuántos ya estaban y los avisos.';
revoke all on function public.conta_importar_empresa_erp10_personal_meses(uuid, jsonb) from public, anon;
grant execute on function public.conta_importar_empresa_erp10_personal_meses(uuid, jsonb) to authenticated, service_role;

-- Para la comprobación: filas y, de cifra de control, cuántos de esos meses tienen alguna línea de personal (018). Con la clave
-- de servicio: la importación ya ha comprobado que la empresa es de quien importa (registroEs).
create or replace function public.conta_importar_empresa_erp10_personal_meses_recuento(p_company uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('013', jsonb_build_object(
    'filas', count(*),
    'importe', count(*) filter (where exists (select 1 from public.conta_estimacion_personal p
                                              where p.company_id = m.company_id and p.actividad_id = m.actividad_id and p.ejercicio = m.ejercicio and p.mes = m.mes))))
    from public.conta_estimacion_personal_mes m where m.company_id = p_company and m.origen = 'erp10'
$$;
comment on function public.conta_importar_empresa_erp10_personal_meses_recuento(uuid) is
  'FIX2 · Para la comprobación de «Importación empresa»: filas de la 013 traídas y cuántas tienen trabajadores (alguna línea de la 018).';
revoke all on function public.conta_importar_empresa_erp10_personal_meses_recuento(uuid) from public, anon, authenticated;
grant execute on function public.conta_importar_empresa_erp10_personal_meses_recuento(uuid) to service_role;

-- ── 3. Las actividades de ERP10 en Sumied, con su epígrafe tal cual ─────────────────────────────────────────────────────
-- p_actividades: [{numero, seccion ('1','2','3' o null), epigrafe (la clave del catálogo, solo cifras), epigrafe_erp10 (tal
-- como viene de ERP10), nombre, inicio, fin, grupo_ingresos, grupo_gastos}]
create or replace function public.conta_importar_empresa_erp10_actividades(p_company uuid, p_actividades jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  r jsonb; v_ca public.company_activity; v_iae text; v_id uuid; v_num int; v_como text; v_desc text;
  v_ini date; v_fin date; v_gi text; v_gg text; v_kind text; v_epi text;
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
    -- FIX2 · El epígrafe tal como viene de ERP10 (con su punto).
    v_epi := left(nullif(btrim(r->>'epigrafe_erp10'), ''), 20);
    v_ini := nullif(r->>'inicio', '')::date;
    v_fin := nullif(r->>'fin', '')::date;
    v_gi := case when exists (select 1 from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = r->>'grupo_ingresos') then r->>'grupo_ingresos' end;
    v_gg := case when exists (select 1 from public.conta_grupo_estimacion where tipo = 'gastos' and codigo = r->>'grupo_gastos') then r->>'grupo_gastos' end;
    v_id := null; v_como := null;
    -- 1) La que ya tiene ese número de ERP10 (FIX2: si no tenía el epígrafe de ERP10, se le pone; no se pisa el que tenga).
    select id into v_id from public.company_activity where company_id = p_company and account_id = v_account and erp10_number = v_num
      order by ended_on nulls first, created_at limit 1;
    if v_id is not null then
      v_como := 'ya'; n_ya := n_ya + 1;
      if v_epi is not null then update public.company_activity set erp10_epigrafe = v_epi where id = v_id and erp10_epigrafe is null; end if;
    end if;
    -- 2) La única viva con su epígrafe y sin número de ERP10.
    if v_id is null and v_iae is not null then
      select array_agg(id) into v_cand from public.company_activity
       where company_id = p_company and account_id = v_account and ended_on is null and erp10_number is null and iae_code = v_iae;
      if coalesce(cardinality(v_cand), 0) = 1 then
        v_id := v_cand[1];
        update public.company_activity set erp10_number = v_num,
          income_group = coalesce(income_group, v_gi), expense_group = coalesce(expense_group, v_gg),
          erp10_epigrafe = coalesce(erp10_epigrafe, v_epi) where id = v_id;
        v_como := 'atada'; n_atadas := n_atadas + 1;
      elsif coalesce(cardinality(v_cand), 0) > 1 then
        v_avisos := v_avisos || to_jsonb(format('Actividad %s de ERP10: hay %s actividades vivas en Sumied con el epígrafe %s; no se ata a ninguna y lo suyo no entra.', v_num, cardinality(v_cand), coalesce(v_epi, v_iae)));
        continue;
      end if;
    end if;
    -- 3) Nueva, con lo de ERP10. La principal: la primera viva, si la empresa no tiene ninguna.
    if v_id is null then
      select title into v_desc from public.iae_heading where code = v_iae;
      v_desc := left(coalesce(nullif(btrim(r->>'nombre'), ''), nullif(btrim(v_desc), ''), format('Actividad %s de ERP10', v_num)), 200);
      v_kind := case r->>'seccion' when '1' then 'business' when '2' then 'professional' else 'other' end;
      insert into public.company_activity (account_id, company_id, kind, iae_code, description, started_on, ended_on, is_main,
        erp10_number, income_group, expense_group, created_by, erp10_epigrafe)
      values (v_account, p_company, v_kind, v_iae, v_desc, v_ini, case when v_fin is not null and (v_ini is null or v_fin >= v_ini) then v_fin end,
        v_fin is null and not exists (select 1 from public.company_activity where company_id = p_company and is_main and ended_on is null),
        v_num, v_gi, v_gg, auth.uid(), v_epi)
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
  'IMP2 · Las actividades de ERP10 (002 de la exportación) en company_activity con su número de ERP10: la que ya lo tiene, la única viva con su epígrafe (se ata) o una nueva. FIX2: con su epígrafe tal como viene de ERP10 (erp10_epigrafe), sin pisar el que tenga. Devuelve el mapa para conta_estimacion_traer_erp10 y conta_estimacion_traer_erp10_ingresos.';
