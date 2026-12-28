-- LAB3j · Las nóminas de Cegid de una empresa que lleva su propia cuenta en Sumied (el despacho le hace las nóminas y ella tiene su cuenta: las tres de Piripiri).
-- La conexión y los turnos siguen siendo del despacho (lab_nomina_cegid_empresa y lab_nomina_cegid_mes). La gente se busca en la cuenta de la empresa, y la
-- nómina se guarda en esa cuenta, que es donde está la ficha. Solo cuentas con marca (accounts.product_brand): una cuenta de Folvy sigue fuera.
-- Para las empresas de la cuenta del despacho no cambia nada. No toca ninguna fila.
-- cambia: _lab_nominas_cegid_cola · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_cuenta_propia_prueba.sql
-- cambia: _lab_nominas_cegid_pedir · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_cuenta_propia_prueba.sql
-- cambia: _lab_nominas_cegid_indice · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_cuenta_propia_prueba.sql
-- cambia: _lab_nominas_cegid_guardar · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_cuenta_propia_prueba.sql
-- cambia: _lab_nominas_cegid_estado · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_cuenta_propia_prueba.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._lab_nominas_cegid_sociedades(timestamptz)') is null then raise exception 'LAB3j necesita antes LAB3i.'; end if;
end $$;
select public._respaldar_funcion('public._lab_nominas_cegid_cola(boolean)', '20261228T1900');
select public._respaldar_funcion('public._lab_nominas_cegid_pedir(uuid,uuid)', '20261228T1900');
select public._respaldar_funcion('public._lab_nominas_cegid_indice(uuid,int,jsonb)', '20261228T1900');
select public._respaldar_funcion('public._lab_nominas_cegid_guardar(uuid,int,int,jsonb)', '20261228T1900');
select public._respaldar_funcion('public._lab_nominas_cegid_estado(uuid)', '20261228T1900');

-- En qué cuenta está la gente de una empresa que lleva el despacho: la de la empresa. Si no es la del despacho, solo si tiene marca; si no, ninguna.
-- Tampoco si ya la lee otro despacho que la sigue llevando: el laboral de cada uno tiene sus meses, y uno vaciaría los del otro.
create or replace function public._lab_nominas_cegid_cuenta(p_company uuid, p_despacho uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select c.account_id from public.company c join public.accounts a on a.id = c.account_id
   where c.id = p_company and (c.account_id = p_despacho or a.product_brand is not null)
     and not exists (select 1 from public.lab_nomina_cegid_empresa x join public.conta_despacho_empresa o on o.company_id = x.company_id and o.account_id = x.account_id
                      where x.company_id = p_company and x.account_id <> p_despacho)
$$;
revoke all on function public._lab_nominas_cegid_cuenta(uuid, uuid) from public, anon, authenticated;
grant execute on function public._lab_nominas_cegid_cuenta(uuid, uuid) to service_role;

-- El índice, entero: el mes es del despacho; la gente y las nóminas, de la cuenta de la empresa.
create or replace function public._lab_nominas_cegid_indice(p_company uuid, p_trabajadores int, p_meses jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_suya uuid; v_n int; v_corte int := to_char((now() at time zone 'Europe/Madrid') - interval '1 month', 'YYYYMM')::int;
begin
  select x.account_id into strict v_cuenta from public.lab_nomina_cegid_empresa x where x.company_id = p_company;
  v_suya := public._lab_nominas_cegid_cuenta(p_company, v_cuenta);
  -- Una lista vacía donde ya había nóminas es un fallo de Cegid, no que se hayan borrado todas.
  if jsonb_array_length(p_meses) = 0 and exists (select 1 from public.lab_nomina_cegid_mes m where m.company_id = p_company and m.guardadas > 0) then
    raise exception 'LAB3g: Cegid no da ningún mes de una empresa que tenía.' using errcode = 'P0001';
  end if;
  insert into public.lab_nomina_cegid_mes as m (company_id, anio, mes, account_id, en_cegid)
  select p_company, (j ->> 'anio')::smallint, (j ->> 'mes')::smallint, v_cuenta, (j ->> 'nominas')::int from jsonb_array_elements(p_meses) j
  on conflict (company_id, anio, mes) do update set
    pendiente = m.pendiente or m.en_cegid <> excluded.en_cegid or m.anio * 100 + m.mes >= v_corte
      or (coalesce(m.sin_persona, 0) + coalesce(m.sin_nif, 0) > 0 and (
            exists (select 1 from public.employees e where e.account_id = v_suya and e.company_id = p_company and greatest(e.created_at, e.updated_at) > m.leido_en)
            or exists (select 1 from public.lab_persona p where p.account_id = v_suya and p.company_id = p_company and p.updated_at > m.leido_en))),
    en_cegid = excluded.en_cegid, intentos = 0, fallo = null, no_esta_desde = null;
  -- Un mes que ya no sale en la lista solo se vuelve a leer, para vaciarlo, si otro día tampoco salía.
  update public.lab_nomina_cegid_mes m set no_esta_desde = coalesce(m.no_esta_desde, current_date), pendiente = coalesce(m.no_esta_desde < current_date, false),
         en_cegid = case when m.no_esta_desde < current_date then 0 else m.en_cegid end, intentos = 0
   where m.company_id = p_company and coalesce(m.leidas, 0) > 0
     and not exists (select 1 from jsonb_array_elements(p_meses) j where (j ->> 'anio')::int = m.anio and (j ->> 'mes')::int = m.mes);
  update public.lab_nomina_cegid_empresa set indice_en = now(), trabajadores = p_trabajadores where company_id = p_company;
  -- Si la empresa ha cambiado de cuenta, sus nóminas van con ella: la ficha y el PDF las buscan allí.
  update public.lab_nomina_cegid n set account_id = v_suya where n.company_id = p_company and n.account_id <> v_suya;
  select count(*) into v_n from public.lab_nomina_cegid_mes where company_id = p_company and pendiente;
  return v_n;
end $$;

-- En las otras cuatro, solo el trozo que se nombra, sobre lo que hay puesto.
do $parches$
declare p record; v_def text; v_n int;
begin
  for p in select * from (values
      ('public._lab_nominas_cegid_cola(boolean)', 'where e.account_id = d.account_id and e.company_id = d.company_id',
       'where e.account_id = public._lab_nominas_cegid_cuenta(d.company_id, d.account_id) and e.company_id = d.company_id'),
      ('public._lab_nominas_cegid_pedir(uuid,uuid)', 'where e.account_id = d.account_id and e.company_id = d.company_id',
       'where e.account_id = public._lab_nominas_cegid_cuenta(d.company_id, d.account_id) and e.company_id = d.company_id'),
      ('public._lab_nominas_cegid_guardar(uuid,int,int,jsonb)', '    contrato = excluded.contrato, liquidacion = excluded.liquidacion,', '    account_id = excluded.account_id, contrato = excluded.contrato, liquidacion = excluded.liquidacion,'),
      ('public._lab_nominas_cegid_guardar(uuid,int,int,jsonb)', $t$  select x.account_id into strict v_cuenta from public.lab_nomina_cegid_empresa x where x.company_id = p_company;$t$,
       $t$  select public._lab_nominas_cegid_cuenta(x.company_id, x.account_id) into strict v_cuenta from public.lab_nomina_cegid_empresa x where x.company_id = p_company;
  if v_cuenta is null then raise exception 'LAB3j: esa empresa es de una cuenta sin marca. No se guarda.' using errcode = 'P0001'; end if;$t$),
      ('public._lab_nominas_cegid_estado(uuid)', 'from public.lab_nomina_cegid n where n.account_id = p_account',
       'from public.lab_nomina_cegid n where n.company_id in (select x.company_id from public.lab_nomina_cegid_empresa x where x.account_id = p_account)')
    ) as t(firma, viejo, nuevo)
  loop
    v_def := pg_get_functiondef(p.firma::regprocedure);
    -- Pasada dos veces, la segunda no hace nada.
    continue when position(p.nuevo in v_def) > 0;
    v_n := (length(v_def) - length(replace(v_def, p.viejo, ''))) / length(p.viejo);
    if v_n <> 1 then raise exception 'LAB3j: % tiene % veces el trozo que se cambia y se esperaba una: no se toca nada.', p.firma, v_n using errcode = 'P0001'; end if;
    execute replace(v_def, p.viejo, p.nuevo);
  end loop;
end $parches$;
