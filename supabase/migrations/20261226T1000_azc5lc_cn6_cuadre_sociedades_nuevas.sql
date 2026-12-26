-- supabase/migrations/20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas.sql
-- cambia: public.conta_erp10_cuadre_es_sociedad · prueba: supabase/staging/sql/20261226_azc5lc_cn6_cuadre_sociedades_nuevas_prueba.sql
-- cambia: public.conta_erp10_cuadre_sociedades_pendientes · prueba: supabase/staging/sql/20261226_azc5lc_cn6_cuadre_sociedades_nuevas_prueba.sql
-- cambia: public.conta_erp10_cuadre_avisar · prueba: supabase/staging/sql/20261226_azc5lc_cn6_cuadre_sociedades_nuevas_prueba.sql
--
-- CN6 · EL CUADRE DE CADA NOCHE, TAMBIÉN PARA LAS SOCIEDADES DADAS DE ALTA POR LA CONEXIÓN. Hasta hoy conta_erp10_cuadre_es_sociedad solo valía
-- para la que emite desde Sumied con la salida a ERP10 encendida (QBO). Las que entran con SOC (conta_alta_sociedad, «dentro») no se cuadraban nunca.
--
-- AÑADE:
--   1. conta_erp10_cuadre_sociedad_ajuste: lo que se dice a mano de una sociedad: que se cuadre aunque no entrara con SOC, que no se cuadre, y desde
--      qué día se comparan sus facturas una a una (Frango, 1557: sus libros de IVA de antes del 01/10/2026 no están en Sumied; sus asientos, sí).
--   2. conta_erp10_cuadre_es_traida, _sociedad_opciones, _sociedades (las que enseña la pantalla), _traidas_pendientes y _traidas_despertar.
--   3. El cron conta-erp10-cuadre-traidas: de 00:00 a 02:55 de Madrid, antes del de los autónomos (03:00) y nunca a la vez. Una sociedad cada vez.
--      Primero las que llevan más sin cuadrar: con 64, las que no quepan una noche van las primeras la siguiente. Si se está dando de alta una
--      sociedad o un autónomo, espera: ERP10 solo se lee desde un sitio.
-- CAMBIA, con su respaldo:
--   4. conta_erp10_cuadre_es_sociedad: vale también para ellas. Para QBO, lo mismo que antes.
--   5. conta_erp10_cuadre_sociedades_pendientes: la cola de QBO (de 03:00 a 06:50) sigue siendo solo la de QBO.
--   6. conta_erp10_cuadre_avisar: en la última vuelta dice, en una línea, las que llevan más de tres noches sin cuadrar.
-- No toca ninguna factura ni ningún asiento. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas.down.sql

-- ── 1 · Lo que se dice a mano ───────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_erp10_cuadre_sociedad_ajuste (
  company_id uuid primary key references public.company (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  se_cuadra boolean not null default true,
  facturas_desde date,
  motivo text not null check (btrim(motivo) <> ''),
  cambiado_en timestamptz not null default now()
);
create index if not exists conta_erp10_cuadre_sociedad_ajuste_cuenta on public.conta_erp10_cuadre_sociedad_ajuste (account_id);
comment on table public.conta_erp10_cuadre_sociedad_ajuste is
  'CN6 · El cuadre nocturno de una sociedad con ERP10, lo que se dice a mano: si se cuadra (aunque no entrara con SOC) y desde qué día se comparan sus facturas una a una. Sus asientos y saldos se comparan siempre enteros.';
alter table public.conta_erp10_cuadre_sociedad_ajuste enable row level security;
drop policy if exists conta_erp10_cuadre_sociedad_ajuste_leer on public.conta_erp10_cuadre_sociedad_ajuste;
create policy conta_erp10_cuadre_sociedad_ajuste_leer on public.conta_erp10_cuadre_sociedad_ajuste for select to authenticated using (public.belongs_to_account(account_id));
revoke all on table public.conta_erp10_cuadre_sociedad_ajuste from public, anon, authenticated;
grant select on table public.conta_erp10_cuadre_sociedad_ajuste to authenticated;
grant select, insert, update, delete on table public.conta_erp10_cuadre_sociedad_ajuste to service_role;

insert into public.conta_erp10_cuadre_sociedad_ajuste (company_id, account_id, facturas_desde, motivo)
select s.company_id, s.account_id, date '2026-10-01', 'Importada de Cegid sin el registro de facturas: sus libros de IVA hasta el 30/09/2026 están en Cegid.'
  from public.conta_erp10_salida_empresa s where s.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and s.codigo_erp10 = '1557'
on conflict (company_id) do nothing;

-- ── 2 · Cuáles son ──────────────────────────────────────────────────────────────────────────────────────────────────────
-- Una sociedad que no emite desde Sumied y está en los dos lados: la que entró con SOC, o la que se ha dicho a mano.
create or replace function public.conta_erp10_cuadre_es_traida(p_company uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conta_erp10_salida_empresa s
      left join public.conta_erp10_cuadre_sociedad_ajuste a on a.company_id = s.company_id
     where s.company_id = p_company and not coalesce(s.es_pruebas, false) and nullif(btrim(s.codigo_erp10), '') is not null
       and coalesce(a.se_cuadra, true)
       and (a.company_id is not null or exists (select 1 from public.conta_alta_sociedad x where x.company_id = s.company_id and x.estado = 'dentro'))
       -- Las que llevan los libros de un autónomo, o emiten con el plan general (QBO), van por su camino.
       and not exists (select 1 from public.conta_erp10_libro_ingresos l where l.company_id = s.company_id))
$$;
comment on function public.conta_erp10_cuadre_es_traida(uuid) is
  'CN6 · ¿Es una sociedad dada de alta desde ERP10 (SOC), o puesta a mano, que se cuadra de 00:00 a 02:55? Solo lee.';

create or replace function public.conta_erp10_cuadre_sociedad_opciones(p_company uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('traida', public.conta_erp10_cuadre_es_traida(p_company),
                            'facturas_desde', (select a.facturas_desde from public.conta_erp10_cuadre_sociedad_ajuste a where a.company_id = p_company))
$$;
comment on function public.conta_erp10_cuadre_sociedad_opciones(uuid) is 'CN6 · Cómo se cuadra una sociedad: si es de las traídas de ERP10 y desde qué día se comparan sus facturas. Solo lee.';

select public._respaldar_funcion('public.conta_erp10_cuadre_es_sociedad(uuid)', '20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas');
create or replace function public.conta_erp10_cuadre_es_sociedad(p_company uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conta_erp10_salida_empresa s
      join public.conta_erp10_libro_ingresos l on l.company_id = s.company_id and l.account_id = s.account_id and l.modo = 'plan_general'
     where s.company_id = p_company and not coalesce(s.es_pruebas, false) and nullif(btrim(s.codigo_erp10), '') is not null
       and (s.encendida or exists (select 1 from public.conta_erp10_envio v where v.company_id = s.company_id and v.clase = 'emitida' and v.estado = 'en_erp10'
                                                                             and v.creado_en > now() - interval '60 days'))
       and exists (select 1 from public.customer_invoice i where i.company_id = s.company_id and i.account_id = s.account_id
                    and i.status <> 'borrador' and coalesce(i.origin, '') <> 'traida'))
  or public.conta_erp10_cuadre_es_traida(p_company)
$$;

-- Las sociedades que enseña la pantalla «Cuadre con ERP10» de un despacho, además de las que emiten con el plan general.
create or replace function public.conta_erp10_cuadre_sociedades(p_account uuid)
returns table (company_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.belongs_to_account(p_account) then raise exception 'Ese despacho no es de tu cuenta.' using errcode = '42501'; end if;
  return query select s.company_id from public.conta_erp10_salida_empresa s where s.account_id = p_account and public.conta_erp10_cuadre_es_traida(s.company_id);
end $$;
comment on function public.conta_erp10_cuadre_sociedades(uuid) is 'CN6 · Las sociedades traídas de ERP10 de un despacho, que también se cuadran cada noche. Solo lee.';

-- ── 3 · Las colas ───────────────────────────────────────────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_erp10_cuadre_sociedades_pendientes(date)', '20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas');
create or replace function public.conta_erp10_cuadre_sociedades_pendientes(p_noche date default null)
returns table (company_id uuid, account_id uuid, intentos integer)
language sql
stable
security definer
set search_path = public
as $$
  select s.company_id, s.account_id, coalesce(c.intento, 0)::integer
    from public.conta_erp10_salida_empresa s
    left join public.conta_erp10_cuadre c on c.company_id = s.company_id and c.origen = 'noche'
         and c.noche = coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date)
   where (c.id is null or (c.estado = 'no_se_pudo' and c.intento < 12))
     and public.cuenta_puede_salir(s.account_id) and public.conta_erp10_cuadre_es_sociedad(s.company_id)
     -- CN6 · Las traídas tienen su cola, de 00:00 a 02:55: aquí no gastan la hora de los autónomos.
     and not public.conta_erp10_cuadre_es_traida(s.company_id)
   order by coalesce(c.intento, 0), s.company_id
$$;

create or replace function public.conta_erp10_cuadre_traidas_pendientes(p_noche date default null)
returns table (company_id uuid, account_id uuid, intentos integer)
language sql
stable
security definer
set search_path = public
as $$
  select s.company_id, s.account_id, coalesce(c.intento, 0)::integer
    from public.conta_erp10_salida_empresa s
    left join public.conta_erp10_cuadre c on c.company_id = s.company_id and c.origen = 'noche'
         and c.noche = coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date)
   where (c.id is null or (c.estado = 'no_se_pudo' and c.intento < 6 and c.terminado_en < now() - interval '20 minutes'))
     and public.conta_erp10_cuadre_es_traida(s.company_id) and public.cuenta_puede_salir(s.account_id)
   -- La que tiene una lectura a medias de esta noche se acaba antes de empezar otra; después, la que lleva más noches sin cuadrar.
   order by coalesce(c.intento, 0),
            exists (select 1 from public.conta_erp10_cuadre_sociedad_mes m where m.company_id = s.company_id and m.origen = 'noche'
                     and m.noche = coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date)) desc,
            (select max(x.noche) from public.conta_erp10_cuadre x where x.company_id = s.company_id and x.origen = 'noche' and x.estado <> 'no_se_pudo') nulls first,
            s.company_id
$$;
comment on function public.conta_erp10_cuadre_traidas_pendientes(date) is
  'CN6 · Las sociedades traídas de ERP10 que faltan por cuadrar esta noche, por turno: primero la que lleva más sin cuadrar. La que cayó espera 20 minutos. Solo lee.';

-- De 00:00 a 02:55 de Madrid. Con p_ya, a cualquier hora (la primera pasada, o repetir). Dice si ha llamado.
create or replace function public.conta_erp10_cuadre_traidas_despertar(p_ya boolean default false)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secreto text;
  v_hora time := (now() at time zone 'Europe/Madrid')::time;
begin
  if not p_ya and v_hora >= time '02:55' then return false; end if;
  -- Una cada vez: mientras una se lee, no se llama otra vez (una reserva sin soltar deja de contar a los 3 minutos: la función muere a los 150 s).
  if exists (select 1 from public.conta_erp10_cuadre_reserva r where r.desde > now() - interval '3 minutes') then return false; end if;
  -- Ni con un alta leyendo ERP10.
  if exists (select 1 from public.conta_alta_sociedad where estado = 'en_curso' and reservada_en > now() - interval '5 minutes')
     or exists (select 1 from public.conta_alta_bloque_item where estado = 'en_curso' and reservado_desde > now() - interval '10 minutes') then return false; end if;
  if not exists (select 1 from public.conta_erp10_cuadre_traidas_pendientes()) then return false; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-cuadre-sociedad.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-cuadre-sociedad',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{"cola":"traidas"}'::jsonb, timeout_milliseconds := 150000);
  return true;
end $$;
comment on function public.conta_erp10_cuadre_traidas_despertar(boolean) is
  'CN6 · Si falta por cuadrar alguna sociedad traída y nadie está leyendo ERP10, despierta a conta-erp10-cuadre-sociedad para ellas y dice que sí.';

revoke all on function public.conta_erp10_cuadre_es_traida(uuid), public.conta_erp10_cuadre_sociedad_opciones(uuid), public.conta_erp10_cuadre_sociedades(uuid),
  public.conta_erp10_cuadre_traidas_pendientes(date), public.conta_erp10_cuadre_traidas_despertar(boolean) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_es_traida(uuid), public.conta_erp10_cuadre_sociedad_opciones(uuid), public.conta_erp10_cuadre_sociedades(uuid),
  public.conta_erp10_cuadre_traidas_pendientes(date), public.conta_erp10_cuadre_traidas_despertar(boolean) to service_role;
grant execute on function public.conta_erp10_cuadre_sociedades(uuid) to authenticated;

do $$
begin
  if to_regclass('cron.job') is not null and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-erp10-cuadre-traidas') then perform cron.unschedule('conta-erp10-cuadre-traidas'); end if;
      -- pg_cron va en UTC: 22 y 23 son las 00:00 de Madrid en verano y en invierno; la función afina.
      perform cron.schedule('conta-erp10-cuadre-traidas', '* 22,23,0,1 * * *', $cron$select public.conta_erp10_cuadre_traidas_despertar()$cron$);
    end if;
  end if;
end $$;

-- ── 4 · El correo de la noche ───────────────────────────────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_erp10_cuadre_avisar(date, boolean)', '20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas');
create or replace function public.conta_erp10_cuadre_avisar(p_noche date default null, p_final boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_noche date := coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date);
  v_msg text := ''; v_asunto text; v_r record; v_n integer := 0; v_dif integer := 0; v_caidas integer := 0; v_id bigint;
  v_soc integer := 0; v_soc_msg text := ''; v_x record; v_que text;
begin
  perform pg_advisory_xact_lock(hashtext('cuadre_erp10-' || v_noche::text));
  if not p_final and (exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(v_noche))
     or exists (select 1 from public.conta_erp10_cuadre_sociedades_pendientes(v_noche))
     or exists (select 1 from public.conta_erp10_cuadre_reserva r where r.noche = v_noche and r.desde >= now() - interval '10 minutes')) then
    return jsonb_build_object('enviado', false, 'motivo', 'faltan empresas por cuadrar');
  end if;
  for v_r in
    select c.company_id, coalesce(co.trade_name, co.legal_name) as empresa, c.estado, c.motivo, c.ejercicios,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios)) as abiertas,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios) and d.gravedad = 1) as g1,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios) and d.gravedad = 2) as g2,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en is null and d.ejercicio = any (c.ejercicios) and d.gravedad = 3) as g3,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.vista_desde = v_noche and d.resuelta_en is null) as nuevas,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.vista_desde < v_noche and d.resuelta_en is null and d.ejercicio = any (c.ejercicios)) as siguen,
           (select count(*) from public.conta_erp10_cuadre_diferencia d where d.company_id = c.company_id and d.resuelta_en = v_noche) as resueltas
      from public.conta_erp10_cuadre c join public.company co on co.id = c.company_id
     where c.origen = 'noche' and c.noche = v_noche
     order by coalesce(co.trade_name, co.legal_name)
  loop
    v_n := v_n + 1;
    -- CN5b · Una sociedad: una cifra (sus diferencias), su desglose, que la suma, y sus números; arriba del todo.
    if public.conta_erp10_cuadre_es_sociedad(v_r.company_id) and v_r.estado <> 'no_se_pudo' then
      if v_r.abiertas > 0 then
        v_soc := v_soc + v_r.abiertas::integer;
        select string_agg(format('%s %s', z.n, case z.libro when 'emitida' then case when z.n = 1 then 'factura emitida' else 'facturas emitidas' end
                                                             when 'recibida' then case when z.n = 1 then 'recibida' else 'recibidas' end
                                                             when 'cobro' then case when z.n = 1 then 'cobro o pago' else 'cobros y pagos' end
                                                             else case when z.n = 1 then 'asiento más' else 'asientos más' end end), ', '
                          order by array_position(array['emitida', 'recibida', 'cobro', 'asiento'], z.libro)) into v_que
          from (select d.libro, count(*) as n from public.conta_erp10_cuadre_diferencia d
                 where d.company_id = v_r.company_id and d.resuelta_en is null and d.ejercicio = any (v_r.ejercicios) group by d.libro) z;
        v_soc_msg := v_soc_msg || format(E'• %s: %s con ERP10: %s (nuevas %s, siguen %s; resueltas esta noche %s).\n',
                                         v_r.empresa, case when v_r.abiertas = 1 then '1 diferencia' else v_r.abiertas || ' diferencias' end, v_que, v_r.nuevas, v_r.siguen, v_r.resueltas);
        for v_x in
          select z.que, count(*) as n, string_agg(z.factura, ', ' order by z.factura) filter (where z.k <= 10) as cuales
            from (select case d.libro when 'emitida' then '1 Emitidas' when 'recibida' then '2 Recibidas' when 'cobro' then '3 Cobros y pagos' else '4 Otros asientos' end
                         || case d.campo when 'solo_sumied' then ', no están en ERP10' when 'sin_asiento' then ', sin su asiento validado en Sumied'
                                         when 'solo_erp10' then ', están en ERP10 y no en Sumied' when 'distinta' then ', no coinciden'
                                         when 'sin_libro' then ', con su asiento en Sumied pero fuera del libro'
                                         when 'solo_cegid' then ', están en la facturación de Cegid y ni en ERP10 ni en Sumied'
                                         when 'salto' then ', faltan esos números en los dos lados' else ', de ERP10, sin saber si son emitidas' end as que,
                         coalesce(d.factura, 'sin número') as factura, row_number() over (partition by d.libro, d.campo order by d.factura) as k
                    from public.conta_erp10_cuadre_diferencia d
                   where d.company_id = v_r.company_id and d.resuelta_en is null and d.ejercicio = any (v_r.ejercicios)) z
           group by z.que order by z.que
        loop
          v_soc_msg := v_soc_msg || format(E'    · %s: %s (%s%s)\n', substr(v_x.que, 3), v_x.n, v_x.cuales, case when v_x.n > 10 then format(' y %s más', v_x.n - 10) else '' end);
        end loop;
        for v_x in
          select count(*) as n, string_agg(z.cuenta, ', ' order by z.cuenta) filter (where z.k <= 10) as cuales
            from (select t.cuenta, row_number() over (order by t.cuenta) as k from (select distinct d.cuenta from public.conta_erp10_cuadre_sociedad_detalle d where d.company_id = v_r.company_id and d.tipo = 'saldo') t) z
          having count(*) > 0
        loop
          v_soc_msg := v_soc_msg || format(E'    Por eso no %s (%s%s).\n', case when v_x.n = 1 then 'es igual el saldo de 1 cuenta' else 'son iguales los saldos de ' || v_x.n || ' cuentas' end,
                                           v_x.cuales, case when v_x.n > 10 then format(' y %s más', v_x.n - 10) else '' end);
        end loop;
        for v_x in
          select d.motivo, count(*) as n from public.conta_erp10_cuadre_sociedad_detalle d
           where d.company_id = v_r.company_id and d.tipo = 'espera' group by d.motivo order by count(*) desc, d.motivo
        loop
          v_soc_msg := v_soc_msg || format(E'    Aparte, %s a pasar a ERP10 (no %s): %s\n', case when v_x.n = 1 then '1 espera' else v_x.n || ' esperan' end,
                                           case when v_x.n = 1 then 'es una diferencia' else 'son diferencias' end, v_x.motivo);
        end loop;
      end if;
      continue;
    end if;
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
      select coalesce(co.trade_name, co.legal_name) as empresa
        from (select company_id from public.conta_erp10_cuadre_por_cuadrar(v_noche)
              union select s.company_id from public.conta_erp10_cuadre_sociedades_pendientes(v_noche) s
               -- La que ya cayó esta noche está arriba, con su motivo.
               where not exists (select 1 from public.conta_erp10_cuadre c where c.company_id = s.company_id and c.origen = 'noche' and c.noche = v_noche)) p
        join public.company co on co.id = p.company_id order by coalesce(co.trade_name, co.legal_name)
    loop
      v_n := v_n + 1; v_caidas := v_caidas + 1;
      v_msg := v_msg || format(E'• %s: esta noche no se llegó a cuadrar.\n', v_r.empresa);
    end loop;
    -- CN6 · Las sociedades traídas de ERP10 van por turno: solo se dicen las que llevan más de tres noches sin cuadrar (la que cayó esta noche ya está arriba).
    select count(*) as n, string_agg(z.empresa, ', ' order by z.empresa) filter (where z.k <= 10) as cuales into v_x
      from (select coalesce(co.trade_name, co.legal_name) as empresa, row_number() over (order by coalesce(co.trade_name, co.legal_name)) as k
              from public.conta_erp10_salida_empresa s join public.company co on co.id = s.company_id
             where public.conta_erp10_cuadre_es_traida(s.company_id) and public.cuenta_puede_salir(s.account_id)
               and co.created_at < (v_noche - 3)::timestamp at time zone 'Europe/Madrid'
               and not exists (select 1 from public.conta_erp10_cuadre c where c.company_id = s.company_id and c.origen = 'noche'
                                  and (c.noche = v_noche or (c.noche >= v_noche - 3 and c.estado <> 'no_se_pudo')))) z;
    if v_x.n > 0 then
      v_n := v_n + v_x.n::integer; v_caidas := v_caidas + v_x.n::integer;
      v_msg := v_msg || format(E'• %s de ERP10 %s más de tres noches sin cuadrar: %s%s.\n', case when v_x.n = 1 then '1 sociedad' else v_x.n || ' sociedades' end,
                               case when v_x.n = 1 then 'lleva' else 'llevan' end, v_x.cuales, case when v_x.n > 10 then format(' y %s más', v_x.n - 10) else '' end);
    end if;
  end if;
  if v_dif = 0 and v_caidas = 0 and v_soc = 0 then
    return jsonb_build_object('enviado', false, 'motivo', 'todo cuadra', 'empresas', v_n, 'con_diferencias', 0, 'no_se_pudo', 0, 'facturas_sociedad', 0);
  end if;
  v_asunto := case when v_caidas > 0 and v_dif > 0 then format('Cuadre con ERP10: %s diferencias y %s empresas sin cuadrar', v_dif, v_caidas)
                   when v_dif > 0 then format('Cuadre con ERP10: %s diferencias abiertas', v_dif)
                   else format('Cuadre con ERP10: %s empresas no se han podido cuadrar', v_caidas) end;
  -- Las de una sociedad van delante: en el asunto y en el texto.
  if v_soc > 0 then
    v_asunto := format('Cuadre con ERP10: %s de sociedades', case when v_soc = 1 then '1 diferencia' else v_soc || ' diferencias' end)
      || case when v_dif > 0 then format(' · %s diferencias de autónomos', v_dif) else '' end
      || case when v_caidas > 0 then format(' · %s empresas sin cuadrar', v_caidas) else '' end;
  end if;
  v_id := public.encolar_alerta('cuadre_erp10', v_asunto,
            'Cuadre nocturno Sumied ↔ ERP10 del ' || to_char(v_noche, 'DD/MM/YYYY') || E':\n' || v_soc_msg || v_msg
            || E'\nEl detalle, documento a documento, está en la pantalla «Cuadre con ERP10» (Contabilidad › Libros › Cierre). Sin diferencias no hay correo; una noche que no se pudo cuadrar también avisa.',
            'cuadre_erp10-' || to_char(v_noche, 'YYYY-MM-DD'), interval '20 hours', null, null, null, 'critico');
  return jsonb_build_object('enviado', v_id is not null, 'motivo', case when v_id is null then 'ya avisado esta noche' else 'avisado' end,
                            'empresas', v_n, 'con_diferencias', v_dif, 'no_se_pudo', v_caidas, 'facturas_sociedad', v_soc);
end;
$$;
