-- supabase/migrations/20261218T2230_v3fr3o_cn2_cuadre_noche.sql
--
-- CN2a (cuadre nocturno Sumied ↔ ERP10; REGLA 1 de Julio, 18/12) · LA NOCHE: reservar la pasada, despertar la función y avisar.
-- Especificación §3–4: /mnt/project-files/autonomos/cuadre_erp10/CN_especificacion.md. SOLO AÑADE (una tabla y cuatro funciones nuevas y un
-- cron nuevo; nada de lo que existe cambia; nada en el camino del pedido):
--   1. conta_erp10_cuadre_reserva: quién está cuadrando ahora una empresa (una fila por empresa). Evita que dos despertadas del cron (cada
--      5 minutos) cuadren a la vez la misma empresa, y cuenta los intentos que una pasada cortada (tiempo agotado) deja sin apuntar.
--   2. conta_erp10_cuadre_reservar(p_noche, p_company): reserva la siguiente empresa sin su noche cerrada (o la pedida, para «Cuadrar
--      ahora»). Una reserva dura 10 minutos; si se cortó, la siguiente despertada la recoge como un intento más, y a la tercera la noche
--      queda «no_se_pudo» con su motivo (el silencio no es «cuadrado»).
--   3. conta_erp10_cuadre_liberar(p_company): suelta la reserva (la función lo hace al guardar o al fallar).
--   4. conta_erp10_cuadre_avisar(p_noche, p_final): cuando ya no queda ninguna empresa por cuadrar esta noche, UN correo a Julio con el resumen
--      (nuevas, siguen y resueltas por gravedad; «no se pudo cuadrar» por empresa) por la cola de avisos (encolar_alerta, severidad crítica:
--      por encima del techo diario; una clave por noche). Sin diferencias ni caídas, no sale nada. SOLO recuentos: ningún importe.
--   5. conta_erp10_cuadre_despertar(): el cron lo llama cada 5 minutos entre las 03:00 y las 06:55 de Madrid; despierta a la función
--      conta-erp10-cuadre (x-cron-secret del Vault) solo si queda alguna empresa por cuadrar o el correo de la noche sin mandar.
-- Todo solo para el servicio. Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261218T2230_v3fr3o_cn2_cuadre_noche.down.sql

-- ── 1 · La reserva ──────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_erp10_cuadre_reserva (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  noche date not null,
  desde timestamptz not null default now(),
  -- Reservas de esta noche que no llegaron a guardar (cortadas): a la tercera, «no_se_pudo».
  intentos smallint not null default 1 check (intentos >= 1)
);
comment on table public.conta_erp10_cuadre_reserva is
  'CN2a · La empresa que la función del cuadre está cuadrando ahora (10 minutos). Solo el servicio.';
alter table public.conta_erp10_cuadre_reserva enable row level security;
revoke all on table public.conta_erp10_cuadre_reserva from public, anon, authenticated;
grant all on table public.conta_erp10_cuadre_reserva to service_role;

-- ── 1b · Lo que falta por cuadrar ───────────────────────────────────────────────────────────────────────────────────────
-- Las de conta_erp10_cuadre_pendientes (CN1) que de verdad se pueden cuadrar: cuenta que sale a ERP10 y libro de ingresos con su actividad.
-- Una empresa que nunca podrá (cuenta de demo o pausada, sin modo o sin actividad) no cuenta: si no, «no se pudo» y correo cada noche.
create or replace function public.conta_erp10_cuadre_por_cuadrar(p_noche date default null)
returns table (company_id uuid, account_id uuid, codigo_erp10 text, intentos integer)
language sql
stable
security definer
set search_path = public
as $$
  select p.company_id, p.account_id, p.codigo_erp10, p.intentos
    from public.conta_erp10_cuadre_pendientes(p_noche) p
   where public.cuenta_puede_salir(p.account_id)
     and exists (select 1 from public.conta_erp10_libro_ingresos l where l.company_id = p.company_id and l.modo = 'libro_ingresos' and nullif(btrim(l.actividad), '') is not null)
$$;
revoke all on function public.conta_erp10_cuadre_por_cuadrar(date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_por_cuadrar(date) to service_role;

-- ── 2 · Reservar ────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Devuelve {company_id, account_id, codigo_erp10, noche, intento} o null (nada por cuadrar, o ya reservada por otra despertada).
-- Con p_company (cuadrar ahora): esa empresa, sin mirar si la noche ya está cerrada; no toca los intentos de la noche.
create or replace function public.conta_erp10_cuadre_reservar(p_noche date default null, p_company uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_noche date := coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date);
  v_p record;
  v_r public.conta_erp10_cuadre_reserva;
begin
  if p_company is not null then
    select s.company_id, s.account_id, s.codigo_erp10 into v_p
      from public.conta_erp10_salida_empresa s where s.company_id = p_company and s.encendida and nullif(btrim(s.codigo_erp10), '') is not null;
    if v_p.company_id is null then return null; end if;
    insert into public.conta_erp10_cuadre_reserva as r (company_id, account_id, noche, desde, intentos)
    values (v_p.company_id, v_p.account_id, v_noche, now(), 1)
    on conflict (company_id) do update set desde = now(), intentos = case when r.noche = v_noche then r.intentos else 1 end, noche = v_noche where r.desde < now() - interval '10 minutes'
    returning * into v_r;
    if v_r.company_id is null then return null; end if;
    return jsonb_build_object('company_id', v_p.company_id, 'account_id', v_p.account_id, 'codigo_erp10', v_p.codigo_erp10, 'noche', v_noche, 'intento', 1);
  end if;

  for v_p in
    select p.company_id, p.account_id, p.codigo_erp10, p.intentos
      from public.conta_erp10_cuadre_por_cuadrar(v_noche) p
      left join public.conta_erp10_cuadre_reserva r on r.company_id = p.company_id
     where r.company_id is null or r.desde < now() - interval '10 minutes'
     order by p.company_id
  loop
    select * into v_r from public.conta_erp10_cuadre_reserva where company_id = v_p.company_id;
    -- Una reserva cortada de esta noche (nunca llegó a guardar) cuenta como un intento; a la tercera, la noche queda «no_se_pudo».
    if v_r.company_id is not null and v_r.noche = v_noche and v_r.desde < now() - interval '10 minutes' and v_r.intentos >= 3 then
      perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', v_p.company_id, 'noche', v_noche, 'estado', 'no_se_pudo',
        'motivo', 'La pasada se cortó tres veces seguidas (tiempo agotado o caída de la función).', 'intento', 3));
      delete from public.conta_erp10_cuadre_reserva where company_id = v_p.company_id;
      continue;
    end if;
    insert into public.conta_erp10_cuadre_reserva as r (company_id, account_id, noche, desde, intentos)
    values (v_p.company_id, v_p.account_id, v_noche, now(), 1)
    on conflict (company_id) do update set
      intentos = case when r.noche = v_noche then r.intentos + 1 else 1 end, noche = v_noche, desde = now()
      where r.desde < now() - interval '10 minutes'
    returning * into v_r;
    if v_r.company_id is null then continue; end if;
    return jsonb_build_object('company_id', v_p.company_id, 'account_id', v_p.account_id, 'codigo_erp10', v_p.codigo_erp10, 'noche', v_noche, 'intento', greatest(v_p.intentos, v_r.intentos - 1) + 1);
  end loop;
  return null;
end;
$$;
comment on function public.conta_erp10_cuadre_reservar(date, uuid) is
  'CN2a · Reserva (10 min) la siguiente empresa sin su noche cerrada, o la pedida (cuadrar ahora). Una reserva cortada cuenta como intento; a la tercera, no_se_pudo.';
revoke all on function public.conta_erp10_cuadre_reservar(date, uuid) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_reservar(date, uuid) to service_role;

-- ── 3 · Liberar ─────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_cuadre_liberar(p_company uuid)
returns void
language sql
security definer
set search_path = public
as $$ delete from public.conta_erp10_cuadre_reserva where company_id = p_company $$;
revoke all on function public.conta_erp10_cuadre_liberar(uuid) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_liberar(uuid) to service_role;

-- ── 4 · El correo de la noche ───────────────────────────────────────────────────────────────────────────────────────────
-- Devuelve {enviado, motivo, empresas, con_diferencias, no_se_pudo}. Solo manda si ya no queda ninguna empresa por cuadrar (ni pendiente
-- ni reservada) y hay alguna diferencia abierta o alguna noche «no_se_pudo». Una clave por noche (20 h de ventana).
-- p_final (la última vuelta del cron, a las 06:50): lo que sigue sin cuadrar —no se llegó, o la función no corrió— cuenta como «no se pudo
-- cuadrar» y el correo sale igual: el silencio nunca es «cuadrado». Las diferencias que se cuentan son las de los ejercicios que la pasada
-- comparó (lo que ya nadie compara no se repite cada noche).
create or replace function public.conta_erp10_cuadre_avisar(p_noche date default null, p_final boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_noche date := coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date);
  v_msg text := ''; v_asunto text; v_r record; v_n integer := 0; v_dif integer := 0; v_caidas integer := 0; v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('cuadre_erp10-' || v_noche::text));
  if not p_final and (exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(v_noche))
     or exists (select 1 from public.conta_erp10_cuadre_reserva r where r.noche = v_noche and r.desde >= now() - interval '10 minutes')) then
    return jsonb_build_object('enviado', false, 'motivo', 'faltan empresas por cuadrar');
  end if;
  for v_r in
    select c.company_id, co.name as empresa, c.estado, c.motivo,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios)) as abiertas,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios) and d.gravedad = 1) as g1,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios) and d.gravedad = 2) as g2,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios) and d.gravedad = 3) as g3,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.vista_desde = v_noche and d.resuelta_en is null) as nuevas,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.vista_desde < v_noche and d.resuelta_en is null and d.ejercicio = any (c.ejercicios)) as siguen,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en = v_noche) as resueltas
      from public.conta_erp10_cuadre c join public.company co on co.id = c.company_id
     where c.origen = 'noche' and c.noche = v_noche
     order by co.name
  loop
    v_n := v_n + 1;
    if v_r.estado = 'no_se_pudo' then
      v_caidas := v_caidas + 1;
      v_msg := v_msg || format(E'• %s: esta noche no se pudo cuadrar (%s).\n', v_r.empresa, v_r.motivo);
    elsif v_r.abiertas > 0 then
      v_dif := v_dif + v_r.abiertas::integer;
      v_msg := v_msg || format(E'• %s: no cuadra, %s diferencias abiertas (en trimestre presentado %s, en casillas %s, en documentos %s): nuevas %s, siguen %s, resueltas esta noche %s.\n',
                               v_r.empresa, v_r.abiertas, v_r.g1, v_r.g2, v_r.g3, v_r.nuevas, v_r.siguen, v_r.resueltas);
    end if;
  end loop;
  -- Las que no llegaron a cuadrar esta noche (última vuelta): también se dicen.
  if p_final then
    for v_r in
      select co.name as empresa from public.conta_erp10_cuadre_por_cuadrar(v_noche) p join public.company co on co.id = p.company_id order by co.name
    loop
      v_n := v_n + 1; v_caidas := v_caidas + 1;
      v_msg := v_msg || format(E'• %s: esta noche no se llegó a cuadrar.\n', v_r.empresa);
    end loop;
  end if;
  if v_dif = 0 and v_caidas = 0 then
    return jsonb_build_object('enviado', false, 'motivo', 'todo cuadra', 'empresas', v_n, 'con_diferencias', 0, 'no_se_pudo', 0);
  end if;
  v_asunto := case when v_caidas > 0 and v_dif > 0 then format('Cuadre con ERP10: %s diferencias y %s empresas sin cuadrar', v_dif, v_caidas)
                   when v_dif > 0 then format('Cuadre con ERP10: %s diferencias abiertas', v_dif)
                   else format('Cuadre con ERP10: %s empresas no se han podido cuadrar', v_caidas) end;
  v_id := public.encolar_alerta('cuadre_erp10', v_asunto,
            'Cuadre nocturno Sumied ↔ ERP10 del ' || to_char(v_noche, 'DD/MM/YYYY') || E':\n' || v_msg
            || E'\nEl detalle (documento a documento) irá en la pantalla «Cuadre con ERP10» (Cierre). Sin diferencias no hay correo; una noche que no se pudo cuadrar también avisa.',
            'cuadre_erp10-' || to_char(v_noche, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'critico');
  return jsonb_build_object('enviado', v_id is not null, 'motivo', case when v_id is null then 'ya avisado esta noche' else 'avisado' end,
                            'empresas', v_n, 'con_diferencias', v_dif, 'no_se_pudo', v_caidas);
end;
$$;
comment on function public.conta_erp10_cuadre_avisar(date, boolean) is
  'CN2a · Cuando ya no queda ninguna empresa por cuadrar (o en la última vuelta, p_final), UN correo con el resumen de la noche (recuentos, sin importes) si hay diferencias o una empresa sin cuadrar.';
revoke all on function public.conta_erp10_cuadre_avisar(date, boolean) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_avisar(date, boolean) to service_role;

-- ── 5 · Despertar y cron ────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_cuadre_despertar()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secreto text;
  v_ahora timestamp := now() at time zone 'Europe/Madrid';
  v_noche date := (now() at time zone 'Europe/Madrid')::date;
begin
  -- Solo de 03:00 a 06:55 de Madrid (pg_cron va en UTC: se programa de 01 a 05 UTC y aquí se afina con la hora de Madrid).
  if extract(hour from v_ahora)::int not between 3 and 6 then return; end if;
  -- La última vuelta (06:50 en adelante): el correo sale desde aquí aunque la función no haya corrido (clave mal, caída…): lo que no se
  -- llegó a cuadrar se dice como «no se llegó». Una clave por noche: las dos últimas vueltas no lo repiten.
  if extract(hour from v_ahora)::int = 6 and extract(minute from v_ahora)::int >= 50 then
    perform public.conta_erp10_cuadre_avisar(v_noche, true);
    return;
  end if;
  -- Despierta si queda alguna empresa por cuadrar (o una reserva de esta noche sin cerrar), o si hay algo que decir y el correo de la
  -- noche no ha salido (la función lo manda al acabar; si se cortó antes de mandarlo, esto la vuelve a llamar).
  if not exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(v_noche))
     and not exists (select 1 from public.conta_erp10_cuadre_reserva r where r.noche = v_noche)
     and not (exists (select 1 from public.conta_erp10_cuadre c where c.origen = 'noche' and c.noche = v_noche
                       and (c.estado = 'no_se_pudo' or exists (select 1 from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios))))
              and not exists (select 1 from public.system_alert_queue q where q.debounce_kind = 'cuadre_erp10-' || to_char(v_noche, 'YYYY-MM-DD'))) then
    return;
  end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-cuadre.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-cuadre',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
end $$;
revoke all on function public.conta_erp10_cuadre_despertar() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-erp10-cuadre-despertar') then perform cron.unschedule('conta-erp10-cuadre-despertar'); end if;
      perform cron.schedule('conta-erp10-cuadre-despertar', '*/5 1-5 * * *', $cron$select public.conta_erp10_cuadre_despertar()$cron$);
    end if;
  end if;
end $$;
