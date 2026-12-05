-- cambia: public._conta_gestoria_puede · prueba: supabase/staging/sql/20261211_a_permisos_prueba.sql
-- cambia: public.conta_impuesto_puede_ver · prueba: supabase/staging/sql/20261211_a_permisos_prueba.sql
-- cambia: public.conta_impuesto_puede_gestionar · prueba: supabase/staging/sql/20261211_a_permisos_prueba.sql
-- cambia: public.user_profiles · prueba: supabase/staging/sql/20261211_a_permisos_prueba.sql
--
-- supabase/migrations/20261211T0210_a_permisos_cierra.sql
--
-- Permisos como en ERP10, segundo fichero: CAMBIA EN CALIENTE. Va con «autorizo»: pone una política en cada tabla con
-- RLS y cambia tres funciones que usan más de 70 funciones.
--
-- Qué cambia, y para quién:
--   1. Una política RESTRICTIVA «acc_limite» en cada tabla de public con RLS (para authenticated). Para quien no tiene
--      fila en conta_acceso (todos hoy) da sí en su primera parte, que se calcula una vez por consulta («(select …)»)
--      y una vez por transacción (memo). Para quien la tiene: solo las tablas de los módulos que ve y, con «solo estas
--      empresas», solo las filas de esas empresas (company_id, o id en company). Las demás políticas no cambian.
--      Realtime respeta la RLS: también ahí.
--   2. _conta_gestoria_puede, conta_impuesto_puede_ver y conta_impuesto_puede_gestionar: además de lo de hoy, «solo
--      estas empresas». Para quien no tiene fila, _acc_empresa_ok es siempre sí: el resultado no cambia (lo comprueba la
--      prueba, antes y después, con el administrador de la cuenta D). Mismas firmas, cuerpo de PRODUCCIÓN + una línea.
--   3. Nadie cambia SU PROPIO papel por la API (el disparador del P01f, #909): role, account_id, user_id, employee_id,
--      active y la suspensión solo los cambia un administrador de esa empresa (o el servidor, sin persona). Hasta hoy,
--      user_profiles_update dejaba a cualquiera escribir su fila entera, también role.
--
-- Vuelta atrás: supabase/vuelta-atras/20261211T0210_a_permisos_cierra.down.sql

select public._respaldar_funcion('public._conta_gestoria_puede(uuid)', '20261211T0210_a_permisos_cierra');
select public._respaldar_funcion('public.conta_impuesto_puede_ver(uuid)', '20261211T0210_a_permisos_cierra');
select public._respaldar_funcion('public.conta_impuesto_puede_gestionar(uuid)', '20261211T0210_a_permisos_cierra');

-- 1. La política restrictiva, tabla a tabla. Se puede pasar dos veces (staging la aplica desde la rama y otra al fusionar).
do $$
declare
  t record;
  v_expr text;
  v_vez int;
  v_antes text := current_setting('lock_timeout');
begin
  perform set_config('lock_timeout', '300ms', true);
  for t in
    select c.relname,
           exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'company_id' and not a.attisdropped
                     and a.atttypid = 'uuid'::regtype) as con_empresa
      from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relrowsecurity and not c.relispartition
       -- Las de respaldo e internas (_backup_…, _…): no las lee nadie por la API.
       and c.relname !~ '^_'
       and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.policyname = 'acc_limite')
     order by c.relname
  loop
    v_expr := format('(select public._acc_libre()) or ((select public._acc_lee_tabla(%L))', t.relname);
    if t.relname = 'company' then
      v_expr := v_expr || ' and ((select public._acc_todas()) or (select public._acc_empresas()) @> array[id]))';
    elsif t.con_empresa then
      v_expr := v_expr || ' and (company_id is null or (select public._acc_todas()) or (select public._acc_empresas()) @> array[company_id]))';
    else
      v_expr := v_expr || ')';
    end if;
    -- Cada tabla pide su cerrojo como mucho 300 ms (menos que el deadlock_timeout de 1 s: no llega a haber abrazo
    -- mortal): si una consulta en marcha lo tiene, se suelta solo esa tabla, se espera y se vuelve a intentar, hasta 40
    -- veces; las ya hechas se quedan.
    for v_vez in 1..40 loop
      begin
        execute format('create policy acc_limite on public.%I as restrictive for all to authenticated using (%s) with check (%s)',
                       t.relname, v_expr, v_expr);
        exit;
      exception when deadlock_detected or lock_not_available then
        if v_vez = 40 then raise; end if;
        perform pg_sleep(least(0.2 * v_vez, 2));
      end;
    end loop;
  end loop;
  perform set_config('lock_timeout', v_antes, true);
end $$;

-- 2. Las tres que deciden por empresa: el cuerpo de producción (05/12) y «solo estas empresas».
create or replace function public._conta_gestoria_puede(p_company uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'La empresa no existe.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta cambia lo que se cobra a un cliente.' using errcode = '42501';
  end if;
  -- Permisos (A): «solo estas empresas».
  if not public._acc_empresa_ok(p_company) then
    raise exception 'No tienes permiso para esta empresa. Pídeselo al administrador de tu despacho.' using errcode = '42501';
  end if;
  return v_cuenta;
end $$;

create or replace function public.conta_impuesto_puede_ver(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (exists (select 1 from public.company c where c.id = p_company and public.belongs_to_account(c.account_id))
      or exists (select 1 from public.company_tax_presenter t
                  where t.company_id = p_company and t.mode = 'advisor' and t.consented_at is not null and t.revoked_at is null
                    and t.advisor_account_id = any (public.current_user_account_ids())))
     and public._acc_empresa_ok(p_company)   -- Permisos (A): «solo estas empresas»
$$;

create or replace function public.conta_impuesto_puede_gestionar(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (exists (select 1 from public.company c where c.id = p_company and public.current_user_is_admin_or_manager_of(c.account_id))
      or exists (select 1 from public.company_tax_presenter t
                  where t.company_id = p_company and t.mode = 'advisor' and t.consented_at is not null and t.revoked_at is null
                    and public.current_user_is_admin_or_manager_of(t.advisor_account_id)))
     and public._acc_empresa_ok(p_company)   -- Permisos (A): «solo estas empresas»
$$;

-- 3. Nadie se da permisos a sí mismo.
create or replace function public._acc_perfil_guardado()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;   -- el servidor (service_role, tareas): como antes
  if new.role is not distinct from old.role and new.account_id is not distinct from old.account_id
     and new.user_id is not distinct from old.user_id and new.employee_id is not distinct from old.employee_id
     and new.active is not distinct from old.active and new.suspended_at is not distinct from old.suspended_at
     and new.suspended_by is not distinct from old.suspended_by then
    return new;
  end if;
  if public.current_user_is_admin_of(old.account_id) or public.current_user_is_admin() then return new; end if;
  raise exception 'Solo un administrador de la empresa cambia el permiso de una persona.' using errcode = '42501';
end $$;
drop trigger if exists acc_perfil_guardado on public.user_profiles;
create trigger acc_perfil_guardado before update on public.user_profiles
  for each row execute function public._acc_perfil_guardado();
