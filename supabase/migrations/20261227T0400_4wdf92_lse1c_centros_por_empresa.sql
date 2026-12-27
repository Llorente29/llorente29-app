-- cambia: locations · prueba: supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
-- cambia: employees · prueba: supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
-- cambia: open_shifts · prueba: supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
-- cambia: open_shift_requests · prueba: supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
-- cambia: schedules · prueba: supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
-- cambia: shift_templates · prueba: supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
-- cambia: course_assignment · prueba: supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
-- cambia: release_phase_for_group · prueba: supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
-- cambia: lab_confirmar_centro · prueba: supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
-- cambia: lab_centros_del_lote · prueba: supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
-- cambia: lab_volcar_lote · prueba: supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
-- cambia: conta_impuesto_190_calcular · prueba: supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
-- autorizo: 20261227T0400_4wdf92_lse1c_centros_por_empresa.sql (toca `locations`, camino del pedido; plan laboral aprobado por Julio 26/12 19:53; 19/12 17:58: los hilos aplican solos).
--
-- LSE1c · LABORAL · cada centro de trabajo es de una empresa, y cambiar de empresa no arrastra el pasado
-- (spec: /mnt/project-files/laboral/LAB_especificacion.md).
--   · AÑADE `locations.company_id` (nula, sin relleno). En Folvy se queda nula: «de toda la cuenta», como hoy.
--   · En cuentas con marca (product_brand) el centro nace de una empresa; el trabajador solo va a centros de la suya.
--   · Políticas restrictivas por empresa en locations, turnos abiertos, solicitudes, cuadrantes, plantillas y formación.
--   · Con contratos o nóminas no se cambia de empresa; para un error, `lab_empresa_corregir` (administrador, con motivo).
--   · El 190 solo avisa de reparto imposible si de verdad hay nóminas sin empresa ese año.
--   · FOLVY: sin límites (`_acc_libre()`) y centros sin empresa: nada cambia.
set local lock_timeout = '10s';

-- ═════════════════════════ 1 · La columna ═════════════════════════
alter table public.locations add column if not exists company_id uuid null references public.company(id);
create index if not exists locations_company_idx on public.locations (company_id);
comment on column public.locations.company_id is 'LSE1c · empresa del centro (public.company). Nula = de toda la cuenta (Folvy).';

-- ═════════════════════════ 2 · Quién ve un centro ═════════════════════════
-- Por los datos del centro (para la propia política de locations, que no puede volver a leer la fila que se está escribiendo).
create or replace function public._acc_ve_centro(p_account uuid, p_company uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select public._acc_libre() or public._acc_ve_empresa(p_company)
      or (p_company is null and not exists (select 1 from public.accounts a where a.id = p_account and a.product_brand is not null))
$$;
revoke execute on function public._acc_ve_centro(uuid, uuid) from public, anon;
grant execute on function public._acc_ve_centro(uuid, uuid) to authenticated, service_role;

create or replace function public._acc_ve_empresa_de_centro(p_location uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select p_location is null or public._acc_libre()
      or coalesce((select public._acc_ve_centro(l.account_id, l.company_id) from public.locations l where l.id = p_location), false)
$$;
revoke execute on function public._acc_ve_empresa_de_centro(uuid) from public, anon;
grant execute on function public._acc_ve_empresa_de_centro(uuid) to authenticated, service_role;

-- ═════════════════════════ 3 · La empresa del centro ═════════════════════════
create or replace function public._lse1c_centro_empresa() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  -- Un upsert pasa primero por aquí como INSERT: si el centro ya existe y no dice empresa, es la que tiene.
  if tg_op = 'INSERT' and new.company_id is null and new.id is not null then
    select l.company_id into new.company_id from public.locations l where l.id = new.id;
  end if;
  if new.company_id is null and (tg_op = 'INSERT' or old.company_id is not null)
     and exists (select 1 from public.accounts a where a.id = new.account_id and a.product_brand is not null) then
    new.company_id := public._lab_empresa_unica(new.account_id);
    if new.company_id is null and (select count(*) from public.company c where c.account_id = new.account_id and c.is_active) > 1 then
      raise exception 'Di de qué empresa es este centro.' using errcode = '22023';
    end if;
  end if;
  if new.company_id is not null and not exists (select 1 from public.company c where c.id = new.company_id and c.account_id = new.account_id) then
    raise exception 'Esa empresa no es de esta cuenta.' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' and old.company_id is distinct from new.company_id and exists (
       select 1 from public.employees e
        where (e.location_id = new.id or new.id = any (coalesce(e.assigned_locations, '{}'::uuid[])))
          and (old.company_id is not null or e.company_id is distinct from new.company_id)) then
    raise exception 'Un centro con trabajadores no cambia de empresa.' using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function public._lse1c_centro_empresa() from public, anon, authenticated;
drop trigger if exists trg_lse1c_empresa on public.locations;
create trigger trg_lse1c_empresa before insert or update of company_id, account_id on public.locations
  for each row execute function public._lse1c_centro_empresa();

-- ═════════════════════════ 4 · El trabajador, en centros de su empresa ═════════════════════════
-- Se llama después de trg_lse1a_empresa (orden alfabético): la empresa del trabajador ya está puesta.
create or replace function public._lse1c_centro_del_trabajador() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  -- Al cambiar de empresa, los centros de la anterior dejan de valer: se quitan de la ficha (no se puede quedar en ellos).
  if tg_op = 'UPDATE' and old.company_id is distinct from new.company_id then
    if new.location_id is not distinct from old.location_id and exists (select 1 from public.locations l
         where l.id = new.location_id and l.company_id is not null and l.company_id is distinct from new.company_id) then
      new.location_id := null;
    end if;
    if new.assigned_locations is not distinct from old.assigned_locations and new.assigned_locations is not null then
      new.assigned_locations := array(select x from unnest(new.assigned_locations) x
        where not exists (select 1 from public.locations l where l.id = x and l.company_id is not null and l.company_id is distinct from new.company_id));
    end if;
  end if;
  if exists (select 1 from public.locations l
              where (l.id = new.location_id or l.id = any (coalesce(new.assigned_locations, '{}'::uuid[])))
                and l.company_id is not null and l.company_id is distinct from new.company_id) then
    raise exception 'Ese centro es de otra empresa.' using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function public._lse1c_centro_del_trabajador() from public, anon, authenticated;
drop trigger if exists trg_lse1c_centro on public.employees;
create trigger trg_lse1c_centro before insert or update of location_id, assigned_locations, company_id on public.employees
  for each row execute function public._lse1c_centro_del_trabajador();

-- ═════════════════════════ 5 · Cambiar de empresa no arrastra el pasado ═════════════════════════
create or replace function public._lse1c_cambio_de_empresa() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if old.company_id is not null and coalesce(current_setting('lse1c.corregir', true), '') <> new.id::text
     and (exists (select 1 from public.lab_contrato k where k.employee_id = new.id)
          or exists (select 1 from public.payroll_cost p where p.employee_id = new.id)) then
    raise exception 'Tiene contratos o nóminas en %. Dale de baja allí y de alta en %.',
      coalesce((select c.legal_name from public.company c where c.id = old.company_id), 'su empresa'),
      coalesce((select c.legal_name from public.company c where c.id = new.company_id), 'la otra')
      using errcode = '22023';
  end if;
  return new;
end $$;
revoke execute on function public._lse1c_cambio_de_empresa() from public, anon, authenticated;
drop trigger if exists trg_lse1c_cambio on public.employees;
create trigger trg_lse1c_cambio before update of company_id on public.employees
  for each row when (old.company_id is distinct from new.company_id) execute function public._lse1c_cambio_de_empresa();

-- La única que arrastra con historial: para corregir un error, con motivo, y queda apuntado en lab_cambio.
create or replace function public.lab_empresa_corregir(p_employee uuid, p_company uuid, p_motivo text) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare
  e record; v_contratos int; v_nominas int;
begin
  select id, account_id, company_id, location_id into e from public.employees where id = p_employee for update;
  if e.id is null or not public.current_user_is_admin_of(e.account_id)
     or not public._acc_ve_empresa(e.company_id) or not public._acc_ve_empresa(p_company) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501', hint = 'Solo un administrador que lleve las dos empresas puede corregirlo.';
  end if;
  if not exists (select 1 from public.company c where c.id = p_company and c.account_id = e.account_id) then
    raise exception 'Esa empresa no es de esta cuenta.' using errcode = '22023';
  end if;
  if e.company_id is not distinct from p_company then
    raise exception 'Ya está en esa empresa.' using errcode = '22023';
  end if;
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'Escribe el motivo.' using errcode = '22023';
  end if;
  select count(*) into v_contratos from public.lab_contrato where employee_id = e.id;
  select count(*) into v_nominas from public.payroll_cost where employee_id = e.id;
  perform set_config('lse1c.corregir', e.id::text, true);
  update public.employees set company_id = p_company where id = e.id;
  perform set_config('lse1c.corregir', '', true);
  -- El contrato tampoco puede quedarse en un centro de la empresa anterior (la cuenta de cotización se revisa a mano: la pantalla lo dice).
  update public.lab_contrato_condicion cc set location_id = null
    from public.lab_contrato k
   where k.id = cc.contrato_id and k.employee_id = e.id and exists (select 1 from public.locations l
           where l.id = cc.location_id and l.company_id is not null and l.company_id is distinct from p_company);
  insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
  values (e.account_id, e.id, 'employees', e.id, 'company_id', to_jsonb(e.company_id), to_jsonb(p_company),
          (now() at time zone 'Europe/Madrid')::date, btrim(p_motivo), auth.uid());
  return jsonb_build_object('contratos', v_contratos, 'nominas', v_nominas,
    'sin_centro', e.location_id is not null and (select x.location_id is null from public.employees x where x.id = e.id));
end $$;
revoke all on function public.lab_empresa_corregir(uuid, uuid, text) from public, anon;
grant execute on function public.lab_empresa_corregir(uuid, uuid, text) to authenticated;

-- ═════════════════════════ 6 · Políticas ═════════════════════════
drop policy if exists acc_empresa on public.locations;
create policy acc_empresa on public.locations as restrictive for all to authenticated
  -- locations está en el camino del pedido: un centro sin empresa (todos los de Folvy) pasa sin llamar a ninguna función.
  -- En una cuenta con marca no queda ninguno sin empresa: lo impide el disparador.
  using (company_id is null or (select public._acc_libre()) or public._acc_ve_empresa(company_id))
  with check (company_id is null or (select public._acc_libre()) or public._acc_ve_empresa(company_id));
do $$
declare t text;
begin
  foreach t in array array['open_shifts','schedules','shift_templates'] loop
    execute format('drop policy if exists acc_empresa on public.%I', t);
    execute format($f$create policy acc_empresa on public.%I as restrictive for all to authenticated
      using ((select public._acc_libre()) or public._acc_ve_empresa_de_centro(location_id))
      with check ((select public._acc_libre()) or public._acc_ve_empresa_de_centro(location_id))$f$, t);
  end loop;
end $$;
drop policy if exists acc_empresa on public.open_shift_requests;
create policy acc_empresa on public.open_shift_requests as restrictive for all to authenticated
  using ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id))
  with check ((select public._acc_libre()) or public._acc_ve_empresa_de(employee_id));
-- course_assignment ya tiene acc_empresa (por el trabajador, LSE1a): cuando va por centro, también por el centro.
alter policy acc_empresa on public.course_assignment
  using ((select public._acc_libre()) or (public._acc_ve_empresa_de(employee_id) and public._acc_ve_empresa_de_centro(location_id)))
  with check ((select public._acc_libre()) or (public._acc_ve_empresa_de(employee_id) and public._acc_ve_empresa_de_centro(location_id)));

-- ═════════════════════════ 7 · Funciones: un texto cambiado en cada sitio (mismas firmas) ═════════════════════════
select public._respaldar_funcion(f, '20261227T0400_4wdf92_lse1c_centros_por_empresa')
  from unnest(array['public.release_phase_for_group(uuid,uuid,text,uuid,text)', 'public.lab_confirmar_centro(uuid,text,uuid)',
                    'public.lab_volcar_lote(uuid)', 'public.lab_centros_del_lote(uuid)',
                    'public.conta_impuesto_190_calcular(uuid,integer)']) f;

do $parches$
declare
  p record; v_def text; v_n int;
begin
  for p in
    select * from (values
      -- Liberar una fase: solo a quien ve, y con varias empresas en una cuenta con marca, por centro.
      ('public.release_phase_for_group(uuid,uuid,text,uuid,text)',
       'if p_location_id is null and p_role is null then',
       E'if p_location_id is null and exists (select 1 from public.accounts a where a.id = p_account_id and a.product_brand is not null)\n     and (select count(*) from public.company c where c.account_id = p_account_id and c.is_active) > 1 then\n    raise exception ''Elige un centro: el puesto solo abarcaría a todas las empresas.'' using errcode = ''22023'';\n  end if;\n  if p_location_id is null and p_role is null then', 1),
      ('public.release_phase_for_group(uuid,uuid,text,uuid,text)',
       'and (p_role is null or e.position = p_role)',
       'and (p_role is null or e.position = p_role) and public._acc_ve_empresa(e.company_id)', 1),
      -- El centro de Cegid que se confirma es de la empresa del lote.
      ('public.lab_confirmar_centro(uuid,text,uuid)',
       'if nullif(btrim(p_centro), '''') is null then',
       E'if exists (select 1 from public.locations l where l.id = p_location_id and l.company_id is not null and l.company_id is distinct from v_lote.company_id) then\n    raise exception ''Ese centro es de otra empresa.'' using errcode = ''22023'';\n  end if;\n  if nullif(btrim(p_centro), '''') is null then', 1),
      ('public.lab_volcar_lote(uuid)',
       'cl.centro = v_centro;',
       E'cl.centro = v_centro\n       and exists (select 1 from public.locations x where x.id = cl.location_id and (x.company_id is null or x.company_id is not distinct from v_lote.company_id));', 1),
      -- El centro que se propone al importar, solo de la empresa del lote (es security definer: no lo tapa la política).
      ('public.lab_centros_del_lote(uuid)',
       'where l.account_id = v_lote.account_id and c.centro <> ''__sin_centro__''',
       'where l.account_id = v_lote.account_id and (l.company_id is null or l.company_id is not distinct from v_lote.company_id) and c.centro <> ''__sin_centro__''', 1),
      -- El 190: las nóminas ya se reparten por empresa; solo se avisa si hay alguna sin empresa ese año.
      ('public.conta_impuesto_190_calcular(uuid,integer)',
       'case when not v_una_empresa then ''La cuenta tiene más de una empresa: sus nóminas no se pueden repartir.'' end',
       'case when not v_una_empresa and exists (select 1 from public.payroll_cost x where x.account_id = c.account_id and x.company_id is null and x.period_year = p_year) then ''La cuenta tiene más de una empresa y hay nóminas sin empresa ese año: no entran en ningún 190.'' end', 1)
    ) as t(firma, viejo, nuevo, veces)
  loop
    v_def := pg_get_functiondef(p.firma::regprocedure);
    v_n := (length(v_def) - length(replace(v_def, p.viejo, ''))) / length(p.viejo);
    if v_n <> p.veces then
      raise exception 'LSE1c: % tiene % veces «%» y se esperaban % (producción no es lo que se midió el 27/12): no se toca nada.', p.firma, v_n, p.viejo, p.veces
        using errcode = 'P0001';
    end if;
    execute replace(v_def, p.viejo, p.nuevo);
  end loop;
end $parches$;
