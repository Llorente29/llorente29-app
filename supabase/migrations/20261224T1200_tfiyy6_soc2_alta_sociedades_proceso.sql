-- supabase/migrations/20261224T1200_tfiyy6_soc2_alta_sociedades_proceso.sql
-- cambia: public.conta_alta_sociedad_traer(uuid,uuid,text,jsonb) · prueba: supabase/staging/sql/20261224_tfiyy6_soc2_alta_sociedades_proceso_prueba.sql
-- cambia: public.conta_traer_cargar · prueba: supabase/staging/sql/20261224_tfiyy6_soc2_alta_sociedades_proceso_prueba.sql
--
-- SOC2 · Dar de alta las SOCIEDADES de ERP10 leyendo por la conexión: EL PROCESO (SOC_especificacion.md, §10 y §12). Lo que hace el trabajo es la función
-- conta-erp10-alta-sociedades; aquí va lo que le falta a la base que dejó SOC1. Con la cola vacía no hace nada, y la cola solo la llena un administrador.
-- En ERP10 solo se lee.
--
-- CAMBIA, con su respaldo, conta_alta_sociedad_traer (no la llama nadie todavía):
--   · «cargar» reparte por el año del ASIENTO, no por la fecha de la factura: una de diciembre apuntada en enero se perdía sin decirlo.
--   · Tiene 55 segundos, como _comprobar y _activar: con los 8 de siempre, el plan y las fichas de una sociedad grande no caben.
-- CAMBIA, con su respaldo, conta_traer_cargar (la carga por ejercicios, también la de la pantalla): un tercero SIN NIF que otra carga de la misma empresa
--   ya dejó en esa cuenta es el mismo. Antes nacía otra ficha igual con cada ejercicio, y la primera se quedaba sin cuenta. Con NIF, como siempre.
-- AÑADE conta_alta_sociedad_despertar() y su cron: cada minuto de las 19:00 (en verano, de las 20:00) a las 02:45 de Madrid, si hay una sociedad esperando y nadie tiene el turno,
--   llama a la función. De día, a mano: select public.conta_alta_sociedad_despertar();
--
-- No escribe en ninguna fila que ya exista. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261224T1200_tfiyy6_soc2_alta_sociedades_proceso.down.sql

-- 1 · Cargar por el año del asiento, y con tiempo ──────────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb)', '20261224T1200_tfiyy6_soc2_alta_sociedades_proceso');
create or replace function public.conta_alta_sociedad_traer(p_item uuid, p_turno uuid, p_que text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = public set statement_timeout = '55s' as $$
declare
  v public.conta_alta_sociedad := public._conta_alta_sociedad_de(p_item, p_turno);
  v_nombre text := 'Alta de sociedades · OK de ' || v.ok_por_nombre || ' ' || to_char(v.ok_en at time zone 'Europe/Madrid', 'DD/MM/YYYY');
  v_carga uuid; v_run public.import_run; v_ej text; v_antes text[]; r jsonb; v_sumas jsonb;
begin
  if v.paso <> 'libros' or v.company_id is null then raise exception 'Esa sociedad no tiene la empresa creada.' using errcode = '55000', hint = 'paso'; end if;
  if p_que is null or p_que not in ('cargar', 'seguir', 'comparar', 'dar_por_bueno', 'avance', 'lo_nuevo') then raise exception 'Eso no se hace desde el alta de sociedades.' using errcode = '22023'; end if;
  if p_que in ('seguir', 'comparar', 'dar_por_bueno', 'avance') then
    v_carga := nullif(p_args->>'carga', '')::uuid;
    select * into v_run from public.import_run where id = v_carga and company_id = v.company_id and kind = 'carga';
    select k into v_ej from jsonb_each_text(v.cargas) e(k, c) where e.c = v_carga::text;
    if v_run.id is null or v_ej is null then raise exception 'Esa carga no es de esta sociedad.' using errcode = '22023'; end if;
  end if;

  if p_que = 'comparar' then
    if v_run.status <> 'en_prueba' then raise exception 'Esa carga no está en prueba.' using errcode = '23514'; end if;
    -- Lo que hay en ERP10 hasta el día de inicio, según las páginas; y lo que ha entrado, en _conta_traer_comparar.
    select jsonb_agg(jsonb_build_object('cuenta', s.cuenta, 'debe', s.debe, 'haber', s.haber) order by s.cuenta) into v_sumas
      from public._conta_alta_sociedad_sumas(p_item, make_date(v_ej::int, 1, 1), least(make_date(v_ej::int, 12, 31), v.inicio - 1)) s;
    if v_sumas is not null then
      update public.import_run set detail = coalesce(detail, '{}') || jsonb_build_object('sumas', v_sumas, 'sumas_de', 'lectura_completa',
             'sumas_puestas', jsonb_build_object('por', v_nombre, 'el', now(), 'cuentas', jsonb_array_length(v_sumas))) where id = v_carga;
    end if;
    return public._conta_traer_comparar(v_carga);
  end if;

  v_antes := public._conta_alta_sociedad_como(v);
  if p_que = 'cargar' then
    v_ej := p_args->>'ejercicio';
    if v_ej is null or not (v_ej = any (v.ejercicios)) or make_date(v_ej::int, 1, 1) >= v.inicio then raise exception 'Ese ejercicio no se carga entero en esta alta.' using errcode = '22023'; end if;
    if exists (select 1 from public.import_run i where i.id::text = v.cargas->>v_ej and i.status <> 'deshecha') then
      raise exception 'El ejercicio % ya está cargado.', v_ej using errcode = '23514', hint = 'ya_cargado';
    end if;
    -- SOC2 · El año lo pone el asiento. conta_traer_cargar, si se le dice el ejercicio, se queda solo con las facturas de esa FECHA, sin decir cuántas
    -- quita: la de diciembre apuntada en enero no entraría en ninguno de los dos. Se mira aquí que todo es del año, y va sin decírselo.
    if exists (select 1 from jsonb_array_elements(p_args->'datos'->'asientos') a where left(a->>'fecha', 4) <> v_ej or (a->>'fecha')::date >= v.inicio)
       or exists (select 1 from jsonb_array_elements(p_args->'datos'->'facturas') f where split_part(f->>'asiento', '|', 2) not like v_ej || '-%') then
      raise exception 'Lo que se carga no es todo de %.', v_ej using errcode = '22023', hint = 'otro_ejercicio';
    end if;
    r := public.conta_traer_cargar(v.company_id, null, p_args->'datos', v_nombre);
    update public.conta_alta_sociedad set cargas = cargas || jsonb_build_object(v_ej, r->>'carga') where id = p_item;
  elsif p_que = 'seguir' then r := public.conta_traer_seguir(v_carga);
  elsif p_que = 'dar_por_bueno' then r := public.conta_traer_dar_por_bueno_pedir(v_carga, v_nombre);
  elsif p_que = 'avance' then r := public.conta_traer_dar_avance(v_carga);
  else r := public.conta_traer_lo_nuevo(v.company_id, (p_args->>'desde')::date, (p_args->>'hasta')::date, p_args->'datos', v_nombre);
  end if;
  perform public._conta_alta_sociedad_como_antes(v_antes);
  -- Los fallos se cuentan seguidos: solo los borra lo que de verdad avanza, no mirar cómo va ni seguir una carga ya acabada.
  if p_que = 'cargar' or (p_que = 'seguir' and v_run.status = 'cargando') or (p_que = 'lo_nuevo' and coalesce((r->>'asientos')::int, 0) > 0) then
    update public.conta_alta_sociedad set intentos = 0 where id = p_item and intentos > 0;
  end if;
  return r;
end $$;

-- 2 · Un tercero sin NIF no se repite en cada ejercicio ───────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_traer_cargar(uuid,text,jsonb,text)', '20261224T1200_tfiyy6_soc2_alta_sociedades_proceso');
do $do$
declare v_def text := pg_get_functiondef('public.conta_traer_cargar(uuid,text,jsonb,text)'::regprocedure); v_viejo text[]; v_nuevo text[]; v_n int;
begin
  if strpos(v_def, 'SOC2') > 0 then return; end if;   -- ya pasada
  v_viejo := array[$v$      if v_sup is not null then
        n_enlazados := n_enlazados + 1;$v$, $v$      if v_party is not null then
        n_enlazados := n_enlazados + 1;$v$];
  v_nuevo := array[$n$      -- SOC2 · Sin NIF: el que otra carga ya dejó en esa cuenta de esta empresa.
      if v_nif is null then
        select s.id into v_sup from public.company_account_link k join public.supplier s on s.id::text = k.entity_id
         where k.company_id = p_company and k.company_account_id = v_cta and k.entity = 'supplier' and k.role = 'principal' and k.source = 'migrated'
           and s.account_id = v_cuenta and s.import_run_id is not null and s.archived_at is null and nullif(public.party_nif(s.tax_id), '') is null limit 1;
      end if;
$n$ || v_viejo[1], $n$      -- SOC2 · Sin NIF: el que otra carga ya dejó en esa cuenta de esta empresa.
      if v_nif is null then
        select p.id into v_party from public.company_account_link k join public.party p on p.id::text = k.entity_id
         where k.company_id = p_company and k.company_account_id = v_cta and k.entity = 'customer' and k.role = 'principal' and k.source = 'migrated'
           and p.account_id = v_cuenta and p.import_run_id is not null and p.archived_at is null and nullif(p.tax_id, '') is null limit 1;
      end if;
$n$ || v_viejo[2]];
  for i in 1 .. 2 loop
    v_n := (length(v_def) - length(replace(v_def, v_viejo[i], ''))) / length(v_viejo[i]);
    if v_n <> 1 then raise exception 'SOC2: conta_traer_cargar no es la medida (el trozo % que cambia está % veces, no una): no se toca.', i, v_n; end if;
    v_def := replace(v_def, v_viejo[i], v_nuevo[i]);
  end loop;
  execute v_def;
end $do$;

-- 3 · Despertar a la función ───────────────────────────────────────────────────────────────────────────────────────────
-- Las mismas condiciones que conta_alta_sociedad_reservar, sin dar el turno: solo ahorra despertarla para nada. Quien decide es reservar.
create or replace function public.conta_alta_sociedad_despertar()
returns boolean language plpgsql security definer set search_path = public as $$
declare v_secreto text; v_ahora timestamptz := now();
begin
  if not public._conta_alta_bloque_en_ventana(v_ahora) then return false; end if;
  if exists (select 1 from public.conta_alta_sociedad where estado = 'en_curso' and reservada_en > v_ahora - interval '5 minutes') then return false; end if;
  if not exists (select 1 from public.conta_alta_sociedad s
                  where (s.estado = 'en_curso' or (s.estado = 'pendiente' and (s.siguiente_intento is null or s.siguiente_intento <= v_ahora)))
                    and public._conta_alta_sociedad_frenada(s.account_id) is null and public.cuenta_puede_salir(s.account_id)) then
    return false;
  end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-alta-sociedades.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-alta-sociedades',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
  return true;
end $$;
comment on function public.conta_alta_sociedad_despertar() is
  'SOC2 · Si hay una sociedad que seguir y nadie tiene el turno, despierta a la edge conta-erp10-alta-sociedades y dice que sí. Con la cola vacía no hace nada.';
revoke all on function public.conta_alta_sociedad_despertar(), public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.conta_alta_sociedad_despertar(), public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb) to service_role;

do $$ begin
  if to_regclass('cron.job') is not null and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-alta-sociedad-despertar') then perform cron.unschedule('conta-alta-sociedad-despertar'); end if;
      perform cron.schedule('conta-alta-sociedad-despertar', '* 18-23,0,1 * * *', $cron$select public.conta_alta_sociedad_despertar()$cron$);
    else raise notice 'SOC2: falta cron_secret en el Vault. No se crea el cron: la cola de sociedades no se despierta sola.';
    end if;
  end if;
end $$;
