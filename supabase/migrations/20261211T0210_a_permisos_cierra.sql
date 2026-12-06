-- cambia: public._conta_gestoria_puede · prueba: supabase/staging/sql/20261211_a_permisos_prueba.sql
-- cambia: public.conta_impuesto_puede_ver · prueba: supabase/staging/sql/20261211_a_permisos_prueba.sql
-- cambia: public.conta_impuesto_puede_gestionar · prueba: supabase/staging/sql/20261211_a_permisos_prueba.sql
-- cambia: public.user_profiles · prueba: supabase/staging/sql/20261211_a_permisos_prueba.sql
--
-- supabase/migrations/20261211T0210_a_permisos_cierra.sql
--
-- Permisos como en ERP10, segundo fichero: CAMBIA EN CALIENTE. Va con «autorizo».
--
-- Qué cambia, y para quién:
--   1. NO pone ninguna política: deja las piezas para ponerlas TABLA A TABLA, cada una en su transacción, fuera de la
--      tanda (que va en una sola transacción por fichero y no puede confirmar a mitad):
--        · public._acc_politica_poner(tabla) / _acc_politica_quitar(tabla): una tabla, con lock_timeout de 300 ms, sin
--          esperas. Solo tablas de Sumied («propia» en conta_acceso_recurso): nunca una de Folvy ni una común.
--        · los procedimientos public._acc_politicas_poner() / _acc_politicas_quitar(): recorren esas tablas y hacen
--          COMMIT después de cada una; si una tabla está ocupada, la saltan (sin dormir con cerrojos cogidos) y la
--          reintentan en la vuelta siguiente (tres vueltas, con un segundo de espera ENTRE vueltas, sin nada cogido).
--          Se llaman FUERA de una transacción: «call public._acc_politicas_poner();» (staging: ensayo-permisos-staging;
--          producción: después del real, ver aplicar.txt de la tanda).
--      Mientras falte alguna, conta_acceso_guardar no deja dar un perfil con límites (_acc_politicas_completas, 0200).
--      La política «acc_limite» es RESTRICTIVA: para quien no tiene fila en conta_acceso (todos hoy) da sí en su primera
--      parte, que se calcula una vez por consulta («(select …)»). Para quien la tiene: solo las tablas de los módulos
--      que ve y, con «solo estas empresas», solo las filas de esas empresas (company_id). Las demás políticas no cambian.
--   2. _conta_gestoria_puede, conta_impuesto_puede_ver y conta_impuesto_puede_gestionar: además de lo de hoy, «solo
--      estas empresas». Para quien no tiene fila, _acc_empresa_ok es siempre sí: el resultado no cambia (lo comprueba la
--      prueba, antes y después, con el administrador de la cuenta D). Mismas firmas, cuerpo de PRODUCCIÓN + una línea.
--   3. user_profiles, desde la API (con persona; el servidor sin persona, como antes):
--      · account_id y user_id no se cambian (solo un superadministrador de la plataforma);
--      · nadie cambia SU PROPIO papel, ni se activa, ni se suspende;
--      · role, employee_id, active y la suspensión de otro, solo un administrador de esa empresa.
--
-- Vuelta atrás: supabase/vuelta-atras/20261211T0210_a_permisos_cierra.down.sql (antes, «call public._acc_politicas_quitar();»)

select public._respaldar_funcion('public._conta_gestoria_puede(uuid)', '20261211T0210_a_permisos_cierra');
select public._respaldar_funcion('public.conta_impuesto_puede_ver(uuid)', '20261211T0210_a_permisos_cierra');
select public._respaldar_funcion('public.conta_impuesto_puede_gestionar(uuid)', '20261211T0210_a_permisos_cierra');

-- 1. La política restrictiva, de una tabla. Solo una tabla de Sumied clasificada como «propia» y con RLS; si ya la tiene,
-- no hace nada. lock_timeout de 300 ms: si una consulta en marcha tiene la tabla, falla enseguida (lock_not_available)
-- en vez de ponerse en cola delante de nadie.
create or replace function public._acc_politica_poner(p_tabla text)
returns boolean language plpgsql volatile security definer set search_path = public set lock_timeout = '300ms' as $$
declare
  v_expr text;
  v_empresa boolean;
begin
  if not exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.recurso = p_tabla and r.propia) then
    raise exception 'acc_limite solo va en tablas de Sumied («propia»): % no lo es.', p_tabla using errcode = '42501';
  end if;
  if not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = p_tabla
                    and c.relkind in ('r', 'p') and c.relrowsecurity and not c.relispartition) then
    return false;
  end if;
  if exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = p_tabla and p.policyname = 'acc_limite') then
    return false;
  end if;
  select exists (select 1 from pg_attribute a where a.attrelid = ('public.' || quote_ident(p_tabla))::regclass
                   and a.attname = 'company_id' and not a.attisdropped and a.atttypid = 'uuid'::regtype)
    into v_empresa;
  v_expr := format('(select public._acc_libre()) or ((select public._acc_lee_tabla(%L))', p_tabla)
         || case when v_empresa
                 then ' and (company_id is null or (select public._acc_todas()) or (select public._acc_empresas()) @> array[company_id]))'
                 else ')' end;
  execute format('create policy acc_limite on public.%I as restrictive for all to authenticated using (%s) with check (%s)',
                 p_tabla, v_expr, v_expr);
  return true;
end $$;
revoke all on function public._acc_politica_poner(text) from public, anon, authenticated;

create or replace function public._acc_politica_quitar(p_tabla text)
returns boolean language plpgsql volatile security definer set search_path = public set lock_timeout = '300ms' as $$
begin
  if not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = p_tabla and p.policyname = 'acc_limite') then
    return false;
  end if;
  execute format('drop policy acc_limite on public.%I', p_tabla);
  return true;
end $$;
revoke all on function public._acc_politica_quitar(text) from public, anon, authenticated;

-- Tabla a tabla, una transacción cada una. Sin SECURITY DEFINER ni SET (con ellos un procedimiento no puede hacer
-- COMMIT): lo llama el dueño (postgres) fuera de una transacción. Si se llama dentro de una, falla en el primer COMMIT
-- sin haber dejado nada a medias.
create or replace procedure public._acc_politicas_poner()
language plpgsql as $$
declare
  v_tablas text[];
  v_pendientes text[];
  v_t text;
  v_puestas int := 0;
  v_vuelta int;
begin
  select coalesce(array_agg(r.recurso order by r.recurso), '{}') into v_tablas
    from public.conta_acceso_recurso r
   where r.tipo = 'tabla' and r.propia
     and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = r.recurso and p.policyname = 'acc_limite');
  commit;
  for v_vuelta in 1..3 loop
    v_pendientes := '{}';
    foreach v_t in array v_tablas loop
      begin
        if public._acc_politica_poner(v_t) then v_puestas := v_puestas + 1; end if;
      exception when lock_not_available or deadlock_detected then
        v_pendientes := v_pendientes || v_t;
      end;
      commit;
    end loop;
    exit when cardinality(v_pendientes) = 0;
    v_tablas := v_pendientes;
    -- Entre vueltas, sin ningún cerrojo cogido (todo confirmado).
    perform pg_sleep(1);
    commit;
  end loop;
  if cardinality(v_pendientes) > 0 then
    raise warning 'acc_limite: puestas %, OCUPADAS (vuelve a llamarlo): %', v_puestas, array_to_string(v_pendientes, ', ');
  else
    raise notice 'acc_limite: puestas %; completas: %', v_puestas, public._acc_politicas_completas();
  end if;
end $$;
revoke all on procedure public._acc_politicas_poner() from public, anon, authenticated;

create or replace procedure public._acc_politicas_quitar()
language plpgsql as $$
declare
  v_tablas text[];
  v_pendientes text[];
  v_t text;
  v_vuelta int;
begin
  -- Sin las políticas, quien tiene un perfil con límites vería todo lo de Sumied por la RLS de siempre (segunda revisión,
  -- 05/12): antes, que nadie los tenga. Antes de cualquier COMMIT: si para, no ha tocado nada.
  if exists (select 1 from public.conta_acceso a where a.perfil <> 'administrador') then
    raise exception 'Hay % persona(s) con un perfil con límites: sin acc_limite verían todo lo de Sumied. Antes, quítaselos («delete from public.conta_acceso where perfil <> ''administrador'';») y vuelve a llamarlo.',
      (select count(*) from public.conta_acceso a where a.perfil <> 'administrador') using errcode = '55000';
  end if;
  select coalesce(array_agg(p.tablename::text order by p.tablename), '{}') into v_tablas
    from pg_policies p where p.schemaname = 'public' and p.policyname = 'acc_limite';
  commit;
  for v_vuelta in 1..3 loop
    v_pendientes := '{}';
    foreach v_t in array v_tablas loop
      begin
        perform public._acc_politica_quitar(v_t);
      exception when lock_not_available or deadlock_detected then
        v_pendientes := v_pendientes || v_t;
      end;
      commit;
    end loop;
    exit when cardinality(v_pendientes) = 0;
    v_tablas := v_pendientes;
    perform pg_sleep(1);
    commit;
  end loop;
  if cardinality(v_pendientes) > 0 then
    raise warning 'acc_limite: OCUPADAS, sin quitar (vuelve a llamarlo): %', array_to_string(v_pendientes, ', ');
  end if;
end $$;
revoke all on procedure public._acc_politicas_quitar() from public, anon, authenticated;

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

-- 3. Nadie se da permisos a sí mismo, ni se lleva su perfil a otro despacho.
create or replace function public._acc_perfil_guardado()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return new; end if;   -- el servidor (service_role, tareas): como antes
  -- El despacho y la persona de un perfil no se cambian desde la API (solo un superadministrador de la plataforma).
  if (new.account_id is distinct from old.account_id or new.user_id is distinct from old.user_id)
     and not public.current_user_is_admin() then
    raise exception 'El despacho y la persona de un usuario no se cambian así.' using errcode = '42501';
  end if;
  if new.role is not distinct from old.role and new.employee_id is not distinct from old.employee_id
     and new.active is not distinct from old.active and new.suspended_at is not distinct from old.suspended_at
     and new.suspended_by is not distinct from old.suspended_by then
    return new;
  end if;
  -- Nadie cambia su propio papel, ni se activa ni se suspende (tampoco un administrador: lo hace otro).
  if old.user_id = v_uid and (new.role is distinct from old.role or new.active is distinct from old.active
       or new.suspended_at is distinct from old.suspended_at or new.suspended_by is distinct from old.suspended_by) then
    raise exception 'Tu propio papel lo cambia otro administrador.' using errcode = '42501';
  end if;
  if public.current_user_is_admin_of(old.account_id) or public.current_user_is_admin() then return new; end if;
  raise exception 'Solo un administrador de la empresa cambia el permiso de una persona.' using errcode = '42501';
end $$;
-- Ponerlo, SIN parar la API (como la vuelta atrás): «drop trigger»/«create trigger» piden un cerrojo de user_profiles,
-- que lee cada petición; en cola detrás de una consulta larga, pararían a todos detrás de ellos. Por eso lock_timeout de
-- 300 ms y hasta tres intentos (un segundo entre intentos, sin nada de user_profiles cogido: el intento fallido se
-- deshace entero). Si la tabla está ocupada las tres veces, este fichero FALLA LIMPIO: la tanda va en una transacción,
-- no queda nada a medias, y se vuelve a pasar.
do $$
declare
  v_antes text := current_setting('lock_timeout');
  v_puesto boolean := false;
  v_intento int;
begin
  perform set_config('lock_timeout', '300ms', true);
  for v_intento in 1..3 loop
    begin
      drop trigger if exists acc_perfil_guardado on public.user_profiles;
      create trigger acc_perfil_guardado before update on public.user_profiles
        for each row execute function public._acc_perfil_guardado();
      v_puesto := true;
    exception when lock_not_available then
      perform pg_sleep(1);
    end;
    exit when v_puesto;
  end loop;
  perform set_config('lock_timeout', v_antes, true);
  if not v_puesto then
    raise exception 'user_profiles ocupada (tres intentos de 300 ms): el disparador acc_perfil_guardado no se ha puesto y no ha cambiado nada. Vuelve a pasar este fichero.'
      using errcode = '55P03';
  end if;
end $$;
