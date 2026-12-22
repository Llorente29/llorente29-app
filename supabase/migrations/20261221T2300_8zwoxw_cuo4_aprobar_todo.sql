-- supabase/migrations/20261221T2300_8zwoxw_cuo4_aprobar_todo.sql
--
-- cambia: public._conta_cuota_aprobar(uuid,text,uuid,text,integer,bigint,jsonb,jsonb) · prueba: supabase/staging/sql/20261221_8zwoxw_cuo4_aprobar_todo_prueba.sql
-- cambia: public._conta_cuota_frenan(uuid,text) · prueba: supabase/staging/sql/20261221_8zwoxw_cuo4_aprobar_todo_prueba.sql
-- cambia: public.conta_cuota_aprobacion_estado(uuid,text) · prueba: supabase/staging/sql/20261221_8zwoxw_cuo4_aprobar_todo_prueba.sql
-- cambia: public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb) · prueba: supabase/staging/sql/20261221_8zwoxw_cuo4_aprobar_todo_prueba.sql
-- cambia: public.conta_extra_nota_emitir(uuid,integer) · prueba: supabase/staging/sql/20261221_8zwoxw_cuo4_aprobar_todo_prueba.sql
-- cambia: public.conta_extra_nota_candado(uuid,integer,date,boolean) · prueba: supabase/staging/sql/20261221_8zwoxw_cuo4_aprobar_todo_prueba.sql
-- cambia: public.conta_qbo_comprobar(uuid,text,text,jsonb,jsonb,text) · prueba: supabase/staging/sql/20261221_8zwoxw_cuo4_aprobar_todo_prueba.sql
-- cambia: public.conta_previsto_dejar_fuera(uuid,text,uuid,text) · prueba: supabase/staging/sql/20261221_8zwoxw_cuo4_aprobar_todo_prueba.sql
-- cambia: public.conta_cuota_aprobacion · prueba: supabase/staging/sql/20261221_8zwoxw_cuo4_aprobar_todo_prueba.sql
-- cambia: public.conta_gc_cobro_factura · prueba: supabase/staging/sql/20261221_8zwoxw_cuo4_aprobar_todo_prueba.sql
--
-- CUO4 · Aprobar y bloquear TODO lo que se cobra (Julio, 21/12: «tiene que estar todo, las cuotas del mes y lo que no son cuotas, junto o separado, pero
-- todo es a cobrar»; «cada euro que falte o sobre es un problema muy grave»). Hasta hoy, la aprobación (CUO2) solo llevaba las cuotas, y el bloqueo
-- solo regía en las empresas con alguien que aprueba (ninguna) y no llegaba a las facturas.
--   · AÑADE conta_cobro_exige_aprobacion: las empresas (Anny y QBO, desde enero de 2027) donde NADA sale sin aprobar, haya o no quien apruebe.
--     Las demás empresas siguen exactamente como estaban (rige solo si alguien aprueba). Diciembre de 2026 no se bloquea.
--   · AÑADE _conta_gc_del_mes: la única vara de lo que GoCardless cobra en un mes, cargo a cargo: cuota (suscripción), suelto (sin suscripción) y
--     atrasado (otro cargo de una suscripción que se pasa ese mes). Lo que ya es de una nota de Sumied no se repite.
--   · AÑADE conta_cobro_todo_del_mes (solo servidor): esos cargos, los trabajos extra del mes y los clientes dejados fuera. Con ello conta-cobro calcula
--     lo que se aprueba: un total único y su desglose.
--   · CAMBIA _conta_cuota_aprobar: guarda, por cliente, cuotas + sueltos + trabajos extra, y vuelve a comprobar aquí, cargo a cargo, que es lo que hay en
--     GoCardless ahora mismo. Si falta o sobra uno, no se aprueba.
--   · CAMBIA _conta_cuota_frenan (nota, aviso y cargo del mes): también frena un trabajo extra sin aprobar, un cargo suelto nuevo o un importe de
--     GoCardless que ya no es el aprobado.
--   · CAMBIA conta_extra_nota_emitir y conta_extra_nota_candado (el trabajo extra que se cobra aparte): pide estar en lo aprobado.
--   · FACTURAS: un cobro de GoCardless solo se factura si estaba aprobado por ese importe. Lo dice conta_qbo_comprobar (antes de emitir nada) y lo
--     garantiza un disparador al atar la factura a su cobro (la puerta por la que pasan las de Anny, las de los trabajos extra y las de QBO). Lo pagado
--     por banco o tarjeta no es un cargo de GoCardless y no pasa por aquí.
--   · CAMBIA la vigilancia de cada noche (CUO3): total con sueltos y trabajos extra, y también QBO.
-- No cobra, no avisa y no factura a nadie. Filas nuevas: dos (las dos empresas). Vuelta atrás: supabase/vuelta-atras/20261221T2300_8zwoxw_cuo4_aprobar_todo.down.sql

-- ── 1 · Respaldo de lo que se cambia en caliente ────────────────────────────
select public._respaldar_funcion('public._conta_cuota_aprobar(uuid,text,uuid,text,integer,bigint,jsonb,jsonb)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._respaldar_funcion('public._conta_cuota_frenan(uuid,text)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._respaldar_funcion('public.conta_cuota_aprobacion_estado(uuid,text)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._respaldar_funcion('public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._respaldar_funcion('public.conta_extra_nota_emitir(uuid,integer)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._respaldar_funcion('public.conta_extra_nota_candado(uuid,integer,date,boolean)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._respaldar_funcion('public.conta_qbo_comprobar(uuid,text,text,jsonb,jsonb,text)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._respaldar_funcion('public.conta_previsto_dejar_fuera(uuid,text,uuid,text)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');

-- ── 2 · Dónde se exige ──────────────────────────────────────────────────────
create table if not exists public.conta_cobro_exige_aprobacion (
  company_id     uuid primary key references public.company(id) on delete cascade,
  account_id     uuid not null references public.accounts(id) on delete cascade,
  desde_mes      text not null check (desde_mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  vigila_mes     text check (vigila_mes is null or vigila_mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  vigila_desde   date,
  vigila_hasta   date,
  puesto_at      timestamptz not null default now()
);
comment on table public.conta_cobro_exige_aprobacion is
  'CUO4 · Empresas donde, desde desde_mes, no sale ningún aviso, cargo ni factura de un cobro de GoCardless sin aprobar, haya o no personas con el permiso. vigila_*: la vigilancia nocturna de las cuotas en empresas que no están en conta_cobro_vigilancia_config. Solo se escribe por migración.';
alter table public.conta_cobro_exige_aprobacion enable row level security;
drop policy if exists conta_cobro_exige_aprobacion_lee on public.conta_cobro_exige_aprobacion;
create policy conta_cobro_exige_aprobacion_lee on public.conta_cobro_exige_aprobacion for select using (public.belongs_to_account(account_id));
revoke insert, update, delete on public.conta_cobro_exige_aprobacion from anon, authenticated;

-- Anny y QBO (por su id; en una base sin ellas no pone nada). QBO se vigila cada noche desde aquí; Anny ya lo está.
insert into public.conta_cobro_exige_aprobacion (company_id, account_id, desde_mes, vigila_mes, vigila_desde, vigila_hasta)
select c.id, c.account_id, '2027-01', x.m, x.d, x.h
  from (values ('dc43e21d-2992-4eb3-a378-c867f86d6644'::uuid, null::text, null::date, null::date),
               ('58e574ec-012a-4483-9f5b-3501cc023ba4'::uuid, '2027-01', date '2026-12-22', date '2027-01-11')) x(id, m, d, h)
  join public.company c on c.id = x.id
on conflict (company_id) do nothing;

alter table public.conta_cuota_aprobacion add column if not exists desglose jsonb;
comment on column public.conta_cuota_aprobacion.desglose is
  'CUO4 · {cuotas, sueltos, extras: {n, cent}, comparada}. Nulo en una aprobación de antes de CUO4 (solo cuotas). total_cent es el total de todo.';

-- ¿Se exige en esta empresa y mes? (la regla dura, también para las facturas)
create or replace function public._conta_cobro_exige(p_company uuid, p_mes text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conta_cobro_exige_aprobacion x where x.company_id = p_company and p_mes >= x.desde_mes)
$$;
-- ¿Rige el candado de la nota, el aviso y el cargo? Donde se exige, desde su mes; en las demás, si alguien aprueba (CUO2).
create or replace function public._conta_cuota_rige(p_company uuid, p_mes text)
returns boolean language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from public.conta_cobro_exige_aprobacion x where x.company_id = p_company) then public._conta_cobro_exige(p_company, p_mes)
              else exists (select 1 from public.conta_cobro_aprobador ap where ap.company_id = p_company) end
$$;
revoke all on function public._conta_cobro_exige(uuid, text) from public, anon, authenticated;
revoke all on function public._conta_cuota_rige(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cobro_exige(uuid, text), public._conta_cuota_rige(uuid, text) to service_role;

-- El último cargo que ya existía antes del mes (con fecha 10 o más días anterior al día 1). Los ids de GoCardless crecen con la fecha de creación (medido el
-- 21/12 con los 4.946 cargos de suscripción de Anny y QBO: ni un cargo normal queda por debajo; sí los que se vuelven a pasar). Un cargo del mes con un id
-- menor es de un mes anterior que se vuelve a pasar.
create or replace function public._conta_gc_tope_anterior(p_company uuid, p_mes text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(max(o.gc_id collate "C"), '') from public.conta_gc_cobro o where o.company_id = p_company and o.fecha < to_date(p_mes || '-01', 'YYYY-MM-DD') - 10
$$;
revoke all on function public._conta_gc_tope_anterior(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_gc_tope_anterior(uuid, text) to service_role;

-- ── 3 · La vara: lo que GoCardless cobra en el mes, cargo a cargo ───────────
-- cuota: una suscripción activa (o que pausó Sumied para cobrarla él) con cobro en el mes. Si su cargo aún no está creado, lo que dice la suscripción
--   (el próximo cobro o, si el próximo es anterior, los siguientes de su periodo); si ya está creado, el cargo de verdad. o_gc_id = la suscripción.
-- atrasado: otro cargo de una suscripción que también cae en el mes (p. ej. uno devuelto que se vuelve a pasar). suelto: un cargo sin suscripción.
--   o_gc_id = el cargo. Los que ya fallaron no se van a cobrar: no cuentan. Los de una nota de Sumied (del mes o de un trabajo extra), tampoco.
-- Pausada por Sumied: está en pausa y lo último que hizo Sumied con ella fue pausarla (aunque GoCardless no le contestara; una reanudación que falló no cuenta).
-- o_party: la ficha de la línea atada a la suscripción; si no, de las fichas de ese pagador, la que tiene cuotas ese mes.
create or replace function public._conta_gc_del_mes(p_company uuid, p_mes text)
returns table (o_gc_id text, o_tipo text, o_gc_cliente text, o_party uuid, o_cliente text, o_cent bigint, o_fecha date, o_concepto text, o_estado text, o_pausada boolean)
language sql stable security definer set search_path = public as $$
  with m as (select to_date(p_mes || '-01', 'YYYY-MM-DD') ini, (to_date(p_mes || '-01', 'YYYY-MM-DD') + interval '1 month - 1 day')::date fin_mes),
  ult as (
    select distinct on (z.gc_suscripcion_id) z.gc_suscripcion_id, z.accion, z.estado, z.proximo_antes, z.importe_cent
      from public.conta_cobro_pausa z where z.company_id = p_company and z.estado <> 'saltada' and (z.accion = 'pausar' or z.estado = 'hecha') order by z.gc_suscripcion_id, z.creado_at desc),
  subs as (
    select s.gc_id, s.gc_cliente_id, s.nombre, s.estado, s.fin, s.estado = 'paused' as pausada,
           case when s.estado = 'paused' then coalesce(u.proximo_antes, s.proximo_cobro_fecha) else s.proximo_cobro_fecha end ref,
           case when s.estado = 'paused' then coalesce(u.importe_cent, round(s.importe * 100))::bigint else round(coalesce(s.proximo_cobro_importe, s.importe) * 100)::bigint end cent_ref,
           case when s.estado = 'paused' then coalesce(u.importe_cent, round(s.importe * 100))::bigint else round(s.importe * 100)::bigint end cent,
           case s.intervalo when 'monthly' then greatest(coalesce(s.cada, 1), 1) when 'yearly' then 12 * greatest(coalesce(s.cada, 1), 1) end meses
      from public.conta_gc_suscripcion s left join ult u on u.gc_suscripcion_id = s.gc_id
     where s.company_id = p_company and (s.estado = 'active' or (s.estado = 'paused' and u.accion = 'pausar'))),
  proy as (
    select b.gc_id, b.gc_cliente_id, b.nombre, b.estado, b.pausada, (b.ref + make_interval(months => b.dif))::date fecha, case when b.dif = 0 then b.cent_ref else b.cent end cent
      from (select s.*, ((extract(year from m.ini) - extract(year from s.ref)) * 12 + extract(month from m.ini) - extract(month from s.ref))::int dif from subs s, m where s.ref is not null) b, m
     where b.dif >= 0 and (b.dif = 0 or (b.meses is not null and b.dif % b.meses = 0 and (b.fin is null or b.fin >= (b.ref + make_interval(months => b.dif))::date)))),
  tope as materialized (select public._conta_gc_tope_anterior(p_company, p_mes) id),
  pag as (
    select b.gc_id, b.suscripcion_gc_id sub, coalesce(s.gc_cliente_id, d.gc_cliente_id) gc_cliente_id, b.fecha, round(b.importe * 100)::bigint cent, b.estado,
           coalesce(nullif(btrim(b.descripcion), ''), s.nombre) concepto, s.nombre,
           case when b.gc_id collate "C" < tope.id then 0 else row_number() over (partition by b.suscripcion_gc_id order by b.gc_id collate "C" desc) end rn  -- 1: la cuota del mes; 0: viene de un mes anterior
      from public.conta_gc_cobro b join m on b.fecha between m.ini and m.fin_mes cross join tope
      left join public.conta_gc_suscripcion s on s.company_id = b.company_id and s.gc_id = b.suscripcion_gc_id
      left join public.conta_gc_mandato d on d.company_id = b.company_id and d.gc_id = b.mandato_gc_id
     where b.company_id = p_company and coalesce(b.estado, '') not in ('cancelled', 'customer_approval_denied')),
  -- La proyección de una suscripción cuyo cargo del mes ya está creado (la lectura llegó entre medias) no se cuenta dos veces.
  viva as (select p.* from proy p where not exists (select 1 from pag g where g.sub = p.gc_id and g.rn = 1 and abs(g.fecha - p.fecha) <= 5)),
  todo as (
    select v.gc_id, 'cuota'::text tipo, v.gc_id sub, v.gc_cliente_id, v.cent, v.fecha, v.nombre concepto, v.estado, v.pausada from viva v
    union all
    select g.sub, 'cuota', g.sub, g.gc_cliente_id, g.cent, g.fecha, coalesce(g.nombre, g.concepto), g.estado, false
      from pag g where g.sub is not null and g.rn = 1 and not exists (select 1 from viva v where v.gc_id = g.sub)
    union all
    select g.gc_id, 'atrasado', g.sub, g.gc_cliente_id, g.cent, g.fecha, g.concepto, g.estado, false
      from pag g where g.sub is not null and (g.rn <> 1 or exists (select 1 from viva v where v.gc_id = g.sub)) and coalesce(g.estado, '') not in ('failed', 'charged_back')
    union all
    select g.gc_id, 'suelto', null, g.gc_cliente_id, g.cent, g.fecha, g.concepto, g.estado, false
      from pag g where g.sub is null and coalesce(g.estado, '') not in ('failed', 'charged_back')
       and not exists (select 1 from public.conta_recibo r where r.company_id = p_company and r.gc_cobro_id = g.gc_id)
       and not exists (select 1 from public.conta_extra_nota x where x.company_id = p_company and x.gc_cobro_id = g.gc_id)),
  lineas as (
    select l.party_id, l.suscripcion_gc_id from public.conta_linea l
     where l.company_id = p_company and public._conta_cuota_viva(l.desde, l.hasta, l.baja_el, p_mes)),
  fichas as (
    select c.gc_cliente_id gc, c.party_id, false as casada from public.conta_cobro_cliente c where c.company_id = p_company and c.gc_cliente_id is not null
    union all select g.gc_id, g.party_id, true from public.conta_gc_cliente g where g.company_id = p_company and g.party_id is not null)
  select t.gc_id, t.tipo, t.gc_cliente_id, f.party_id, coalesce(p.name, k.nombre, t.gc_cliente_id), t.cent, t.fecha, coalesce(t.concepto, ''), t.estado, t.pausada
    from todo t
    left join lateral (
      select z.party_id from (
        select l.party_id, 0 orden, false casada from lineas l where l.suscripcion_gc_id = t.sub
        union all
        select f.party_id, case when exists (select 1 from lineas l where l.party_id = f.party_id) then 1 else 2 end, f.casada from fichas f where f.gc = t.gc_cliente_id) z
       order by z.orden, z.casada desc, z.party_id limit 1) f on true
    left join public.party p on p.id = f.party_id
    left join public.conta_gc_cliente k on k.company_id = p_company and k.gc_id = t.gc_cliente_id
   where t.cent > 0
$$;
revoke all on function public._conta_gc_del_mes(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_gc_del_mes(uuid, text) to service_role;

-- Los clientes que se dejan fuera del mes (PREV2), o cuya nota está en «este mes no» (CB2).
create or replace function public._conta_cobro_fuera_del_mes(p_company uuid, p_mes text)
returns table (o_party uuid, o_motivo text) language sql stable security definer set search_path = public as $$
  select distinct on (z.party_id) z.party_id, z.motivo from (
    select x.party_id, x.motivo, 0 o from public.conta_cobro_fuera_mes x where x.company_id = p_company and x.mes = p_mes and x.vuelto_at is null
    union all
    select r.party_id, 'su nota está en «este mes no»', 1 from public.conta_recibo r where r.company_id = p_company and r.mes = p_mes and r.decision = 'este_mes_no' and r.anulada_motivo is null) z
  order by z.party_id, z.o
$$;
revoke all on function public._conta_cobro_fuera_del_mes(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cobro_fuera_del_mes(uuid, text) to service_role;

-- ¿Sumied ya pausó suscripciones de esta empresa (C4)? Y ¿se compara con GoCardless? Hasta la primera aprobación, siempre: con lo que cobraban al
-- pausarlas. Después de la pausa y con algo ya aprobado, manda lo aprobado.
create or replace function public._conta_cobro_pausada(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.conta_gc_suscripcion s
      join lateral (select z.accion, z.estado from public.conta_cobro_pausa z where z.company_id = s.company_id and z.gc_suscripcion_id = s.gc_id and z.estado <> 'saltada'
                       and (z.accion = 'pausar' or z.estado = 'hecha') order by z.creado_at desc limit 1) u on true
     where s.company_id = p_company and s.estado = 'paused' and u.accion = 'pausar')
$$;
create or replace function public._conta_cobro_se_compara(p_company uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not public._conta_cobro_pausada(p_company) or not exists (select 1 from public.conta_cuota_aprobacion a where a.company_id = p_company)
$$;
revoke all on function public._conta_cobro_pausada(uuid) from public, anon, authenticated;
revoke all on function public._conta_cobro_se_compara(uuid) from public, anon, authenticated;
grant execute on function public._conta_cobro_pausada(uuid), public._conta_cobro_se_compara(uuid) to service_role;

-- Los clientes de la aprobación vigente cuyas cuotas YA se han cargado por lo aprobado (con la nota de Sumied o con su suscripción, también si GoCardless
-- la ha pasado al mes siguiente). Lo cobrado no cambia porque después el cliente se vaya, se cancele su mandato o se reanude su suscripción: al volver a
-- aprobar a mitad de mes se conserva lo suyo tal como se aprobó. o_por_nota: lo cargó Sumied con su nota (no es el cargo de una suscripción).
create or replace function public._conta_cobro_cerrados(p_company uuid, p_mes text)
returns table (o_party uuid, o_aprobado jsonb, o_por_nota boolean) language sql stable security definer set search_path = public as $$
  with a as (select x.clientes from public.conta_cuota_aprobacion x where x.company_id = p_company and x.mes = p_mes and x.estado = 'vigente' and x.desglose is not null),
  c as (select (z->>'party_id')::uuid party, z from a, jsonb_array_elements(a.clientes) z where (z->>'cobrar_cent')::bigint > 0),
  q as (select c.party, c.z, g->>'gc_id' sub, (g->>'cent')::bigint cent from c, jsonb_array_elements(c.z->'gc') g where g->>'tipo' = 'cuota'),
  b as (select q.party, q.sub,
               exists (select 1 from public.conta_gc_cobro o where o.company_id = p_company and o.suscripcion_gc_id = q.sub and round(o.importe * 100)::bigint = q.cent
                          and coalesce(o.estado, '') not in ('cancelled', 'customer_approval_denied')
                          and not q.z @> jsonb_build_object('gc', jsonb_build_array(jsonb_build_object('gc_id', o.gc_id)))  -- un atrasado aprobado aparte no es la cuota
                          and (to_char(o.fecha, 'YYYY-MM') = p_mes
                               or (to_char(o.fecha - interval '1 month', 'YYYY-MM') = p_mes
                                   and not exists (select 1 from public.conta_gc_cobro w where w.company_id = p_company and w.suscripcion_gc_id = q.sub and to_char(w.fecha, 'YYYY-MM') = p_mes
                                                      and coalesce(w.estado, '') not in ('cancelled', 'customer_approval_denied'))))) hecho
          from q)
  select c.party, c.z, coalesce(n.suya, false) from c
    left join lateral (select b2.suscripcion_gc_id is null suya from public.conta_recibo r left join public.conta_gc_cobro b2 on b2.company_id = p_company and b2.gc_id = r.gc_cobro_id
                        where r.company_id = p_company and r.mes = p_mes and r.party_id = c.party and r.gc_cobro_id is not null and r.anulada_motivo is null limit 1) n on true
   where n.suya is not null
      or coalesce((select bool_and(b.hecho) from b where b.party = c.party), false)
$$;
revoke all on function public._conta_cobro_cerrados(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cobro_cerrados(uuid, text) to service_role;

-- El mes en que se cobra un trabajo extra. Con la cuota o por enlace, el suyo. Aparte por domiciliación, el del día de su cargo: el de su nota ya emitida
-- o, sin emitir, el que tendría emitiéndola hoy (apuntado a final de mes, cae en el siguiente); nunca antes del suyo.
create or replace function public._conta_extra_mes_cobro(p_extra uuid)
returns text language sql stable security definer set search_path = public as $$
  select case when e.forma = 'aparte' and e.medio = 'domiciliacion'
              then greatest(e.mes, to_char(coalesce((select n.cargo_el from public.conta_extra_nota n where n.cargo_extra_id = e.id),
                                                    public._conta_extra_cargo_el((now() at time zone 'Europe/Madrid')::date)), 'YYYY-MM'))
              else e.mes end
    from public.conta_cargo_extra e where e.id = p_extra
$$;
revoke all on function public._conta_extra_mes_cobro(uuid) from public, anon, authenticated;
grant execute on function public._conta_extra_mes_cobro(uuid) to service_role;

-- Los trabajos extra que se cobran en el mes, sin quitar ni pausar y con su visto bueno. «aparte»: los que no van en la nota del mes (con nota propia o por
-- enlace de pago; la misma regla que el disparador que los mete en la nota).
create or replace function public._conta_cobro_extras_del_mes(p_company uuid, p_mes text)
returns table (o_id uuid, o_party uuid, o_concepto text, o_cent bigint, o_forma text) language sql stable security definer set search_path = public as $$
  select e.id, e.party_id, e.concepto, e.total_cent::bigint, case when e.medio = 'domiciliacion' then e.forma else 'aparte' end from public.conta_cargo_extra e
   where e.company_id = p_company and e.mes <= p_mes and (e.mes = p_mes or e.forma = 'aparte') and public._conta_extra_mes_cobro(e.id) = p_mes
     and e.anulado_at is null and e.pausado_at is null and e.estado_aprobacion in ('no_hace_falta', 'aprobado')
$$;
revoke all on function public._conta_cobro_extras_del_mes(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cobro_extras_del_mes(uuid, text) to service_role;

-- Todo lo del mes, para conta-cobro (solo servidor): con esto y sus recibos calcula lo que se aprueba.
create or replace function public.conta_cobro_todo_del_mes(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Lo que se cobra en el mes lo pide el servidor del cobro.' using errcode = '42501'; end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  return jsonb_build_object(
    'pausada', public._conta_cobro_pausada(p_company), 'comparada', public._conta_cobro_se_compara(p_company),
    'gc', coalesce((select jsonb_agg(jsonb_build_object('gc_id', g.o_gc_id, 'tipo', g.o_tipo, 'gc_cliente', g.o_gc_cliente, 'party_id', g.o_party, 'cliente', g.o_cliente, 'cent', g.o_cent,
                                       'fecha', g.o_fecha, 'concepto', g.o_concepto, 'pausada', g.o_pausada) order by g.o_gc_id) from public._conta_gc_del_mes(p_company, p_mes) g), '[]'::jsonb),
    'extras', coalesce((select jsonb_agg(jsonb_build_object('id', e.o_id, 'party_id', e.o_party, 'cliente', p.name, 'concepto', e.o_concepto, 'cent', e.o_cent, 'forma', e.o_forma) order by e.o_id)
                          from public._conta_cobro_extras_del_mes(p_company, p_mes) e left join public.party p on p.id = e.o_party), '[]'::jsonb),
    'extras_esperan', (select count(*) from public.conta_cargo_extra e where e.company_id = p_company and e.mes = p_mes and e.anulado_at is null and e.estado_aprobacion = 'pendiente'),
    'fuera', coalesce((select jsonb_agg(jsonb_build_object('party_id', f.o_party, 'cliente', p.name, 'motivo', f.o_motivo) order by f.o_party)
                         from public._conta_cobro_fuera_del_mes(p_company, p_mes) f left join public.party p on p.id = f.o_party), '[]'::jsonb),
    'cerrados', coalesce((select jsonb_agg(x.o_aprobado || jsonb_build_object('por_nota', x.o_por_nota) order by x.o_party) from public._conta_cobro_cerrados(p_company, p_mes) x), '[]'::jsonb));
end $$;
revoke all on function public.conta_cobro_todo_del_mes(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_cobro_todo_del_mes(uuid, text) to service_role;

-- ── 4 · Aprobar: el total de todo, comprobado aquí cargo a cargo ────────────
-- Misma firma que CUO2. p_clientes, ahora: [{party_id, cliente, cobrar_cent (sus cuotas; 0 si solo tiene sueltos o extras), gc_cent, pausada, lineas,
-- gc:[{gc_id, tipo, cent, fecha, concepto}], extras:[{id, concepto, cent, forma}], sueltos_cent, extras_cent, total_cent}]. p_total_cent: el total de todo.
create or replace function public._conta_cuota_aprobar(p_company uuid, p_mes text, p_user uuid, p_quien text, p_n integer, p_total_cent bigint,
                                                       p_clientes jsonb, p_problemas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_id uuid; v_nombres text; v_k int; v_lista text; v_mes_txt text; v_n int; v_total bigint; v_cuotas int; v_huella jsonb; v_mal text;
        v_todo boolean; v_comparada boolean; v_des jsonb; v_ns int; v_ne int; v_cs bigint; v_ce bigint;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Aprobar las cuotas pasa por el servidor del cobro.' using errcode = '42501'; end if;
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public._conta_cuota_es_aprobador_de(p_company, p_user) then
    raise exception 'No tienes el permiso «Aprobar cuotas» en esta empresa. Pídeselo a un administrador (Personas que aprueban cuotas).' using errcode = '42501';
  end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if jsonb_typeof(p_clientes) <> 'array' or jsonb_typeof(coalesce(p_problemas, '[]'::jsonb)) <> 'array' then raise exception 'Faltan los clientes del mes.' using errcode = '22023'; end if;
  v_mes_txt := public._conta_cobro_mes_texto(p_mes);
  perform pg_advisory_xact_lock(hashtextextended('cobro:' || p_company::text || ':' || p_mes, 0));
  v_k := jsonb_array_length(coalesce(p_problemas, '[]'::jsonb));
  if v_k > 0 then
    select string_agg(coalesce(s.x->>'cliente', '—') || coalesce(' (' || nullif(s.x->>'concepto', '') || ')', '') || ': ' || (s.x->>'motivo'), '; ') into v_lista
      from (select x from jsonb_array_elements(p_problemas) x limit 5) s;
    raise exception 'No se aprueban las cuotas de %: % no cuadra%. % %', v_mes_txt, v_k, case when v_k = 1 then '' else 'n' end, v_lista, case when v_k > 5 then ' …y ' || (v_k - 5) || ' más.' else '' end using errcode = 'P0001';
  end if;
  -- Lo que se guarda tiene que ser coherente por sí mismo: cada cliente con importe, y si GoCardless lo cobra (y no está pausada por Sumied), igual al céntimo.
  select string_agg(coalesce(c->>'cliente', '—'), ', ') into v_mal from jsonb_array_elements(p_clientes) c
   where nullif(c->>'party_id', '') is null or nullif(c->>'cobrar_cent', '') is null
      or (nullif(c->>'gc_cent', '') is not null and coalesce((c->>'pausada')::boolean, false) = false and (c->>'gc_cent')::bigint <> (c->>'cobrar_cent')::bigint);
  if v_mal is not null then raise exception 'No se aprueba: no cuadra con GoCardless o le falta el importe: %.', v_mal using errcode = 'P0001'; end if;
  v_n := jsonb_array_length(p_clientes);
  if v_n = 0 then raise exception 'No hay nada que cobrar en %.', v_mes_txt using errcode = 'P0001'; end if;

  -- CUO4 · Todo lo que se cobra. Sin los cargos de cada cliente (un servidor de antes), no se aprueba donde se exige.
  v_todo := not exists (select 1 from jsonb_array_elements(p_clientes) c where jsonb_typeof(c->'gc') is distinct from 'array' or jsonb_typeof(c->'extras') is distinct from 'array');
  if not v_todo and public._conta_cobro_exige(p_company, p_mes) then
    raise exception 'No se aprueba: falta el detalle de todo lo que se cobra (cuotas, cargos sueltos y trabajos extra). Vuelve a abrir la pantalla.' using errcode = 'P0001';
  end if;
  v_comparada := public._conta_cobro_se_compara(p_company);
  if v_todo then
    if exists (select 1 from jsonb_array_elements(p_clientes) c group by c->>'party_id' having count(*) > 1) then raise exception 'No se aprueba: hay un cliente repetido.' using errcode = 'P0001'; end if;
    select string_agg(distinct z.cliente, ', ') into v_mal from (select c->>'cliente' cliente, count(*) over (partition by g->>'gc_id') n from jsonb_array_elements(p_clientes) c, jsonb_array_elements(c->'gc') g) z where z.n > 1;
    if v_mal is not null then raise exception 'No se aprueba: el mismo cargo de GoCardless está dos veces (%).', v_mal using errcode = 'P0001'; end if;
    -- a) Cada cliente suma lo que dicen sus cargos. Sus cuotas, además, lo que cobra Sumied: siempre que se compare, tras la pausa a quien aún cobra
    --    GoCardless, y nunca a quien ya se le ha cargado lo aprobado (se conserva tal cual se aprobó).
    with cerr as materialized (select x.o_party, x.o_aprobado from public._conta_cobro_cerrados(p_company, p_mes) x),
         viva as materialized (select distinct g.o_party from public._conta_gc_del_mes(p_company, p_mes) g where g.o_tipo = 'cuota' and not g.o_pausada and g.o_party is not null)
    select string_agg(q.cliente, ', ') into v_mal from (
      select coalesce(c->>'cliente', '—') cliente, c->'lineas' lineas, ce.o_aprobado cerrado, (v_comparada or exists (select 1 from viva where viva.o_party = (c->>'party_id')::uuid)) compara, (c->>'cobrar_cent')::bigint cobrar, nullif(c->>'gc_cent', '')::bigint gc_cent, coalesce((c->>'pausada')::boolean, false) pausada,
             coalesce((c->>'sueltos_cent')::bigint, 0) sueltos, coalesce((c->>'extras_cent')::bigint, 0) extras, (c->>'total_cent')::bigint total,
             (select coalesce(sum((g->>'cent')::bigint) filter (where g->>'tipo' = 'cuota'), 0) from jsonb_array_elements(c->'gc') g) g_cuotas,
             (select coalesce(sum((g->>'cent')::bigint) filter (where g->>'tipo' <> 'cuota'), 0) from jsonb_array_elements(c->'gc') g) g_sueltos,
             (select coalesce(sum((e->>'cent')::bigint), 0) from jsonb_array_elements(c->'extras') e) g_extras
        from jsonb_array_elements(p_clientes) c left join cerr ce on ce.o_party = (c->>'party_id')::uuid) q
     where q.total is null or q.total <> q.cobrar + q.sueltos + q.extras or q.total <= 0 or q.g_sueltos <> q.sueltos or q.g_extras <> q.extras
        or (q.compara and q.g_cuotas <> q.cobrar and not coalesce((q.cerrado->>'cobrar_cent')::bigint = q.cobrar and q.cerrado->'lineas' = q.lineas, false));
    if v_mal is not null then raise exception 'No se aprueba: lo que suma no es lo que se cobra a: %.', v_mal using errcode = 'P0001'; end if;
    -- b) Es exactamente lo que hay ahora en GoCardless (menos los clientes dejados fuera): ni un cargo de más ni de menos, por su importe.
    with gc as materialized (select * from public._conta_gc_del_mes(p_company, p_mes)),
         ahora as (select g.o_gc_id id, g.o_tipo tipo, g.o_cent cent, g.o_cliente cliente from gc g
                    where (v_comparada or g.o_tipo <> 'cuota' or not g.o_pausada) and not exists (select 1 from public._conta_cobro_fuera_del_mes(p_company, p_mes) f where f.o_party = g.o_party)),
         dado as (select g->>'gc_id' id, g->>'tipo' tipo, (g->>'cent')::bigint cent, c->>'cliente' cliente, (c->>'party_id')::uuid party from jsonb_array_elements(p_clientes) c, jsonb_array_elements(c->'gc') g
                   where v_comparada or g->>'tipo' <> 'cuota' or (g->>'gc_id') not in (select z.o_gc_id from gc z where z.o_pausada)),
         cerr as materialized (select x.o_party, y->>'gc_id' id, (y->>'cent')::bigint cent from public._conta_cobro_cerrados(p_company, p_mes) x, jsonb_array_elements(x.o_aprobado->'gc') y where y->>'tipo' = 'cuota')
    select count(*), string_agg(q.t, '; ') filter (where q.o <= 5) into v_k, v_mal from (
      select row_number() over (order by coalesce(a.cliente, d.cliente)) o,
             case when d.id is null then format('GoCardless cobra %s a %s y no está en lo que se aprueba', public._conta_cuota_euros(a.cent), coalesce(a.cliente, 'un cliente sin ficha'))
                  when a.id is null then format('%s de %s ya no están en GoCardless', public._conta_cuota_euros(d.cent), d.cliente)
                  else format('%s: GoCardless cobra %s y se aprobaría %s', d.cliente, public._conta_cuota_euros(a.cent), public._conta_cuota_euros(d.cent)) end t
        from ahora a full join dado d on d.id = a.id and d.tipo = a.tipo
       where (a.id is null and not (d.tipo = 'cuota' and exists (select 1 from cerr where cerr.o_party = d.party and cerr.id = d.id and cerr.cent = d.cent))) or d.id is null or a.cent <> d.cent) q;
    if v_k > 0 then raise exception 'No se aprueba el cobro de %: %. Vuelve a abrir la pantalla.', v_mes_txt, v_mal using errcode = 'P0001'; end if;
    -- c) Y los trabajos extra del mes, igual.
    with ahora as (select e.o_id::text id, e.o_cent cent from public._conta_cobro_extras_del_mes(p_company, p_mes) e
                    where not exists (select 1 from public._conta_cobro_fuera_del_mes(p_company, p_mes) f where f.o_party = e.o_party)),
         dado as (select e->>'id' id, (e->>'cent')::bigint cent from jsonb_array_elements(p_clientes) c, jsonb_array_elements(c->'extras') e)
    select count(*) into v_k from ahora a full join dado d on d.id = a.id where a.id is null or d.id is null or a.cent <> d.cent;
    if v_k > 0 then raise exception 'No se aprueba el cobro de %: los trabajos extra han cambiado (%). Vuelve a abrir la pantalla.', v_mes_txt, v_k using errcode = 'P0001'; end if;
  end if;

  select coalesce(sum(case when v_todo then (c->>'total_cent')::bigint else (c->>'cobrar_cent')::bigint end), 0),
         -- Cuántas cuotas: los cargos de suscripción (los mismos que cuenta la pantalla y GoCardless); sin ellos, sus conceptos.
         coalesce(sum(coalesce(nullif((select count(*) from jsonb_array_elements(case when v_todo then c->'gc' else '[]'::jsonb end) g where g->>'tipo' = 'cuota'), 0), jsonb_array_length(coalesce(c->'lineas', '[]'::jsonb)))), 0),
         coalesce(sum((select count(*) from jsonb_array_elements(case when v_todo then c->'gc' else '[]'::jsonb end) g where g->>'tipo' <> 'cuota')), 0),
         coalesce(sum((select count(*) from jsonb_array_elements(case when v_todo then c->'extras' else '[]'::jsonb end) e)), 0),
         coalesce(sum(case when v_todo then (c->>'sueltos_cent')::bigint end), 0), coalesce(sum(case when v_todo then (c->>'extras_cent')::bigint end), 0)
    into v_total, v_cuotas, v_ns, v_ne, v_cs, v_ce from jsonb_array_elements(p_clientes) c;
  if v_n <> p_n or v_total <> p_total_cent then
    raise exception 'Lo que confirmaste ya no es lo que hay: ahora son % clientes por %. Vuelve a abrir la pantalla.', v_n, public._conta_cuota_euros(v_total) using errcode = 'P0001';
  end if;
  if v_todo then
    v_des := jsonb_build_object('cuotas', jsonb_build_object('n', v_cuotas, 'cent', v_total - v_cs - v_ce), 'sueltos', jsonb_build_object('n', v_ns, 'cent', v_cs),
                                'extras', jsonb_build_object('n', v_ne, 'cent', v_ce), 'comparada', v_comparada);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('linea_id', l->>'asignacionId', 'party_id', c->>'party_id')), '[]'::jsonb) into v_huella
    from jsonb_array_elements(p_clientes) c, jsonb_array_elements(coalesce(c->'lineas', '[]'::jsonb)) l where nullif(l->>'asignacionId', '') is not null;
  update public.conta_cuota_aprobacion set estado = 'sustituida' where company_id = p_company and mes = p_mes and estado = 'vigente';
  update public.conta_cuota_cambio_tras_aprobar set resuelta_at = now() where company_id = p_company and mes = p_mes and resuelta_at is null;
  insert into public.conta_cuota_aprobacion (account_id, company_id, mes, aprobada_por, aprobada_por_name, clientes, huella, total_cent, n, n_cuotas, desglose)
  values (v_cuenta, p_company, p_mes, p_user, coalesce(nullif(btrim(p_quien), ''), 'Una persona de la cuenta'), p_clientes, v_huella, v_total, v_n, v_cuotas, v_des) returning id into v_id;
  select string_agg(coalesce(up.display_name, 'una persona'), ', ' order by up.display_name) into v_nombres
    from public.conta_cobro_aprobador ap left join public.user_profiles up on up.user_id = ap.user_id and up.account_id = v_cuenta and up.active where ap.company_id = p_company;
  return jsonb_build_object('id', v_id, 'n', v_n, 'n_cuotas', v_cuotas, 'total_cent', v_total, 'desglose', v_des,
    'frase', format('Aprobado el cobro de %s: %s clientes, %s cuotas%s%s, %s. Solo pueden cambiarlas: %s.', v_mes_txt, v_n, v_cuotas,
      case when v_ns = 0 then '' else format(', %s cargo%s', v_ns, case when v_ns = 1 then ' suelto' else 's sueltos' end) end,
      case when v_ne = 0 then '' else format(', %s trabajo%s extra', v_ne, case when v_ne = 1 then '' else 's' end) end,
      public._conta_cuota_euros(v_total), coalesce(v_nombres, p_quien)));
end $$;
revoke all on function public._conta_cuota_aprobar(uuid, text, uuid, text, integer, bigint, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public._conta_cuota_aprobar(uuid, text, uuid, text, integer, bigint, jsonb, jsonb) to service_role;

-- ── 5 · Quién frena (nota, aviso y cargo del mes) ───────────────────────────
-- Lo de CUO2 y, además, con una aprobación de todo: los trabajos extra de la nota tienen que ser los aprobados, y lo que GoCardless le cobra al cliente
-- (cuotas y cargos sueltos), lo aprobado al céntimo. También dice los clientes sin nota (QBO), para la pantalla y la vigilancia.
create or replace function public._conta_cuota_frenan(p_company uuid, p_mes text)
returns table (o_party uuid, o_motivo text) language plpgsql stable security definer set search_path = public as $$
declare v_a public.conta_cuota_aprobacion; v_r record; v_c jsonb; v_todo boolean;
begin
  if not public._conta_cuota_rige(p_company, p_mes) then return; end if;
  select * into v_a from public.conta_cuota_aprobacion a where a.company_id = p_company and a.mes = p_mes and a.estado = 'vigente';
  v_todo := v_a.desglose is not null;
  for v_r in select r.party_id, public._conta_cuota_cent_sin_extras(coalesce(r.cobrar_cent, r.total_cent), r.lineas) cent, r.lineas,
                    exists (select 1 from jsonb_array_elements(coalesce(r.lineas, '[]'::jsonb)) e where not (e ? 'extraId')) con_cuotas,
                    coalesce((select array_agg((e->>'extraId') || ':' || (e->>'importeCent') order by e->>'extraId') from jsonb_array_elements(coalesce(r.lineas, '[]'::jsonb)) e where e ? 'extraId'), '{}') extras
               from public.conta_recibo r
              where r.company_id = p_company and r.mes = p_mes and r.anulada_motivo is null
  loop
    -- Una nota que solo lleva cargos extra no tiene cuotas que aprobar; sus trabajos extra, sí (con una aprobación de todo o donde se exige).
    continue when not v_r.con_cuotas and not v_todo and not (cardinality(v_r.extras) > 0 and public._conta_cobro_exige(p_company, p_mes));
    if v_a.id is null then
      o_party := v_r.party_id; o_motivo := format('el cobro de %s no está aprobado', public._conta_cobro_mes_texto(p_mes)); return next; continue;
    end if;
    select c into v_c from jsonb_array_elements(v_a.clientes) c where (c->>'party_id')::uuid = v_r.party_id limit 1;
    if v_c is null then
      o_party := v_r.party_id; o_motivo := 'no estaba en lo aprobado: hay que volver a aprobar'; return next;
    elsif v_r.con_cuotas and (v_c->>'cobrar_cent')::bigint is distinct from v_r.cent then
      o_party := v_r.party_id; o_motivo := format('se aprobó %s y la nota es de %s: hay que volver a aprobar', public._conta_cuota_euros((v_c->>'cobrar_cent')::bigint), public._conta_cuota_euros(v_r.cent)); return next;
    elsif v_r.con_cuotas and public._conta_cuota_conceptos(v_c->'lineas') is distinct from public._conta_cuota_conceptos(v_r.lineas) then
      o_party := v_r.party_id; o_motivo := 'sus conceptos no son los aprobados: hay que volver a aprobar'; return next;
    elsif v_todo and v_r.extras is distinct from coalesce((select array_agg((e->>'id') || ':' || (e->>'cent') order by e->>'id') from jsonb_array_elements(v_c->'extras') e where e->>'forma' <> 'aparte'), '{}') then
      o_party := v_r.party_id; o_motivo := 'sus trabajos extra no son los aprobados: hay que volver a aprobar'; return next;
    end if;
    if exists (select 1 from public.conta_cuota_cambio_tras_aprobar c where c.aprobacion_id = v_a.id and c.party_id = v_r.party_id and c.resuelta_at is null) then
      o_party := v_r.party_id; o_motivo := 'una de sus cuotas se cambió después de aprobar: hay que volver a aprobar'; return next;
    end if;
  end loop;
  if not v_todo then return; end if;
  -- GoCardless ahora frente a lo aprobado, cargo a cargo. Un atrasado (otro mes que se vuelve a pasar) no frena la nota: solo su factura.
  -- Una cuota aprobada que ya se cargó no tiene que seguir en GoCardless (se reanudó para el mes siguiente, o el cliente se fue después).
  return query
    with dado as (select g->>'gc_id' id, g->>'tipo' tipo, (g->>'cent')::bigint cent, (c->>'party_id')::uuid party from jsonb_array_elements(v_a.clientes) c, jsonb_array_elements(c->'gc') g),
         ahora as (select g.o_gc_id id, g.o_tipo tipo, g.o_cent cent, g.o_party party from public._conta_gc_del_mes(p_company, p_mes) g),
         q as (select coalesce(d.party, a.party) party, coalesce(a.tipo, d.tipo) tipo, a.cent hay, d.cent aprobado from ahora a full join dado d on d.id = a.id
                where (a.id is null and d.tipo = 'cuota') or (a.id is not null and a.tipo <> 'atrasado' and (d.id is null or d.cent <> a.cent)))
    select q.party, case when q.hay is null then format('GoCardless ya no le cobra %s que se aprobaron: hay que volver a aprobar', public._conta_cuota_euros(q.aprobado))
                         when q.aprobado is null and q.tipo = 'suelto' then format('GoCardless le cobra además un cargo suelto de %s sin aprobar: hay que volver a aprobar', public._conta_cuota_euros(q.hay))
                         when q.aprobado is null then format('GoCardless le cobra %s que no están aprobados: hay que volver a aprobar', public._conta_cuota_euros(q.hay))
                         else format('GoCardless le cobra %s y se aprobó %s: hay que volver a aprobar', public._conta_cuota_euros(q.hay), public._conta_cuota_euros(q.aprobado)) end
      from q where q.party is not null
       and not exists (select 1 from public._conta_cobro_fuera_del_mes(p_company, p_mes) f where f.o_party = q.party)
       and not (q.hay is null and q.party in (select x.o_party from public._conta_cobro_cerrados(p_company, p_mes) x));
  -- Ya se le cobró con la nota de Sumied y su suscripción, reanudada antes de tiempo, le cobraría otra vez el mismo mes.
  return query
    select x.o_party, format('ya se le cobró con su nota y GoCardless le cobra otra vez %s por su suscripción: hay que quitar uno de los dos', public._conta_cuota_euros(sum(g.o_cent)::bigint))
      from public._conta_cobro_cerrados(p_company, p_mes) x join public._conta_gc_del_mes(p_company, p_mes) g on g.o_party = x.o_party and g.o_tipo = 'cuota' and not g.o_pausada
     where x.o_por_nota group by x.o_party;
end $$;
revoke all on function public._conta_cuota_frenan(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cuota_frenan(uuid, text) to service_role;

-- ── 6 · El trabajo extra que se cobra aparte ────────────────────────────────
-- Null si puede salir; si no, por qué. Donde no se exige, siempre null. Se mira el mes en que se carga.
create or replace function public._conta_extra_sin_aprobar(p_extra uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare e public.conta_cargo_extra; v_a public.conta_cuota_aprobacion; v_m text; v_mes text := public._conta_extra_mes_cobro(p_extra);
begin
  select * into e from public.conta_cargo_extra where id = p_extra;
  if e.id is null or not public._conta_cobro_exige(e.company_id, v_mes) then return null; end if;
  select * into v_a from public.conta_cuota_aprobacion a where a.company_id = e.company_id and a.mes = v_mes and a.estado = 'vigente';
  if v_a.id is null then return format('El cobro de %s no está aprobado', public._conta_cobro_mes_texto(v_mes)); end if;
  if not v_a.clientes @> jsonb_build_array(jsonb_build_object('party_id', e.party_id, 'extras', jsonb_build_array(jsonb_build_object('id', e.id, 'cent', e.total_cent)))) then
    return format('Este trabajo extra (%s) no está en lo aprobado de %s: hay que volver a aprobar', public._conta_cuota_euros(e.total_cent), public._conta_cobro_mes_texto(v_mes));
  end if;
  select string_agg(distinct f.o_motivo, '; ') into v_m from public._conta_cuota_frenan(e.company_id, v_mes) f where f.o_party = e.party_id;
  return case when v_m is null then null else 'Este cliente no cuadra con lo aprobado: ' || v_m end;
end $$;
revoke all on function public._conta_extra_sin_aprobar(uuid) from public, anon, authenticated;
grant execute on function public._conta_extra_sin_aprobar(uuid) to service_role;

-- ── 7 · Las facturas: solo de un cobro aprobado, por su importe ─────────────
-- Null si se puede facturar; si no, por qué. Vale cualquier aprobación de ese mes (también una sustituida: ese cargo, por ese importe, lo aprobó una
-- persona). mov:/tpv: (banco y tarjeta) no son cargos de GoCardless.
create or replace function public._conta_cobro_factura_porque(p_company uuid, p_gc text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_id text := split_part(coalesce(p_gc, ''), ':', 1); r public.conta_recibo; e public.conta_cargo_extra; b public.conta_gc_cobro; v_mes text; v_cent bigint; v_busca jsonb; v_sin bigint; v_party uuid; v_mes_antes text; v_mes_ap text; v_viejo boolean; v_cuota boolean := false;
begin
  if v_id in ('mov', 'tpv', '') or not exists (select 1 from public.conta_cobro_exige_aprobacion x where x.company_id = p_company) then return null; end if;
  select * into b from public.conta_gc_cobro where company_id = p_company and gc_id = v_id;
  v_cent := round(b.importe * 100)::bigint;
  -- El cargo de una nota del mes: sus cuotas y sus trabajos extra, tal como se aprobaron.
  select * into r from public.conta_recibo where company_id = p_company and gc_cobro_id = v_id;
  if r.id is not null then
    if not public._conta_cobro_exige(p_company, r.mes) then return null; end if;
    v_sin := public._conta_cuota_cent_sin_extras(coalesce(r.cobrar_cent, r.total_cent), r.lineas);
    if v_cent is not null and v_cent <> coalesce(r.cobrar_cent, r.total_cent) then
      return format('el cargo es de %s y su nota de %s', public._conta_cuota_euros(v_cent), public._conta_cuota_euros(coalesce(r.cobrar_cent, r.total_cent)));
    end if;
    select jsonb_build_array(jsonb_build_object('party_id', r.party_id, 'cobrar_cent', v_sin, 'extras',
             coalesce((select jsonb_agg(jsonb_build_object('id', l->>'extraId', 'cent', (l->>'importeCent')::bigint)) from jsonb_array_elements(coalesce(r.lineas, '[]'::jsonb)) l where l ? 'extraId'), '[]'::jsonb))) into v_busca;
    if exists (select 1 from public.conta_cuota_aprobacion a where a.company_id = p_company and a.mes = r.mes and a.clientes @> v_busca) then return null; end if;
    return format('su nota (%s) no es lo aprobado en %s', public._conta_cuota_euros(coalesce(r.cobrar_cent, r.total_cent)), public._conta_cobro_mes_texto(r.mes));
  end if;
  -- El de un trabajo extra aparte.
  select x.* into e from public.conta_extra_nota n join public.conta_cargo_extra x on x.id = n.cargo_extra_id where n.company_id = p_company and n.gc_cobro_id = v_id;
  if e.id is not null then
    if not public._conta_cobro_exige(p_company, public._conta_extra_mes_cobro(e.id)) then return null; end if;
    if exists (select 1 from public.conta_cuota_aprobacion a where a.company_id = p_company
                and a.clientes @> jsonb_build_array(jsonb_build_object('extras', jsonb_build_array(jsonb_build_object('id', e.id, 'cent', coalesce(v_cent, e.total_cent)))))) then return null; end if;
    return format('su trabajo extra (%s) no está aprobado en %s', public._conta_cuota_euros(e.total_cent), public._conta_cobro_mes_texto(public._conta_extra_mes_cobro(e.id)));
  end if;
  -- El de GoCardless: la suscripción (cuota) o el propio cargo (suelto o atrasado).
  if b.gc_id is null then return format('el cobro %s no está leído de GoCardless', v_id); end if;
  v_mes := to_char(b.fecha, 'YYYY-MM');
  if not public._conta_cobro_exige(p_company, v_mes) then return null; end if;
  -- El propio cargo, aprobado en el mes que fuera (uno suelto devuelto que se vuelve a pasar meses después sigue siendo el que se aprobó).
  select (c->>'party_id')::uuid, a.mes into v_party, v_mes_ap from public.conta_cuota_aprobacion a, jsonb_array_elements(a.clientes) c
   where a.company_id = p_company and c @> jsonb_build_object('gc', jsonb_build_array(jsonb_build_object('gc_id', v_id, 'cent', v_cent))) order by a.mes desc limit 1;
  if v_party is null and b.suscripcion_gc_id is not null then
    v_cuota := true; v_viejo := b.gc_id collate "C" < public._conta_gc_tope_anterior(p_company, v_mes);  -- de un mes anterior que se vuelve a pasar
    v_busca := jsonb_build_object('gc', jsonb_build_array(jsonb_build_object('gc_id', b.suscripcion_gc_id, 'cent', v_cent)));
    if not v_viejo and not exists (select 1 from public.conta_gc_cobro o where o.company_id = p_company and o.suscripcion_gc_id = b.suscripcion_gc_id and o.gc_id > b.gc_id
                    and to_char(o.fecha, 'YYYY-MM') = v_mes and coalesce(o.estado, '') not in ('cancelled', 'customer_approval_denied')) then
      select (c->>'party_id')::uuid, a.mes into v_party, v_mes_ap from public.conta_cuota_aprobacion a, jsonb_array_elements(a.clientes) c where a.company_id = p_company and a.mes = v_mes and c @> v_busca limit 1;
    end if;
    -- La cuota aprobada del mes anterior que GoCardless pasó (o volvió a pasar) ya en este: aquel mes no tiene otro cargo suyo.
    v_mes_antes := to_char(b.fecha - interval '1 month', 'YYYY-MM');
    if v_party is null and not exists (select 1 from public.conta_gc_cobro o where o.company_id = p_company and o.suscripcion_gc_id = b.suscripcion_gc_id
                                        and to_char(o.fecha, 'YYYY-MM') = v_mes_antes and coalesce(o.estado, '') not in ('cancelled', 'customer_approval_denied')) then
      select (c->>'party_id')::uuid, a.mes into v_party, v_mes_ap from public.conta_cuota_aprobacion a, jsonb_array_elements(a.clientes) c where a.company_id = p_company and a.mes = v_mes_antes and c @> v_busca limit 1;
      -- O la de un mes en que no se exigía (diciembre de 2026) que se vuelve a pasar en el primero en que se exige.
      if v_party is null and v_viejo and not public._conta_cobro_exige(p_company, v_mes_antes) then return null; end if;
    end if;
  end if;
  if v_party is null then
    if not exists (select 1 from public.conta_cuota_aprobacion a where a.company_id = p_company and a.mes = v_mes) then return format('el cobro de %s no está aprobado', public._conta_cobro_mes_texto(v_mes)); end if;
    return format('GoCardless cobró %s el %s y no está en lo aprobado de %s: hay que volver a aprobar', public._conta_cuota_euros(v_cent), to_char(b.fecha, 'DD/MM'), public._conta_cobro_mes_texto(v_mes));
  end if;
  -- El cargo de una suscripción a quien ya se le cobró ese mes con la nota de Sumied es un segundo cobro: no se factura.
  if v_cuota and exists (select 1 from public.conta_recibo n left join public.conta_gc_cobro nb on nb.company_id = p_company and nb.gc_id = n.gc_cobro_id
                          where n.company_id = p_company and n.party_id = v_party and n.mes = v_mes_ap and n.gc_cobro_id is not null and n.anulada_motivo is null and nb.suscripcion_gc_id is null) then
    return format('a este cliente ya se le cobró %s con su nota y GoCardless le ha cobrado otra vez %s', public._conta_cobro_mes_texto(v_mes_ap), public._conta_cuota_euros(v_cent));
  end if;
  if exists (select 1 from public.conta_cobro_fuera_mes x where x.company_id = p_company and x.party_id = v_party and x.mes = v_mes_ap and x.vuelto_at is null) then
    return format('el cliente está dejado fuera de %s: vuelve a incluirlo', public._conta_cobro_mes_texto(v_mes_ap));
  end if;
  return null;
end $$;
revoke all on function public._conta_cobro_factura_porque(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cobro_factura_porque(uuid, text) to service_role;

create or replace function public._conta_gc_cobro_factura_cuo4()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_porque text := public._conta_cobro_factura_porque(new.company_id, new.gc_id);
begin
  if v_porque is not null then raise exception 'No se factura: %.', v_porque using errcode = '23514'; end if;
  return new;
end $$;
revoke all on function public._conta_gc_cobro_factura_cuo4() from public, anon, authenticated;
drop trigger if exists trg_conta_gc_cobro_factura_cuo4 on public.conta_gc_cobro_factura;
create trigger trg_conta_gc_cobro_factura_cuo4 before insert on public.conta_gc_cobro_factura for each row execute function public._conta_gc_cobro_factura_cuo4();

-- Los cargos (y suscripciones) de los clientes que no cuadran con lo aprobado del mes: a un cliente que no cuadra no se le factura nada, tampoco lo que sí
-- estaba aprobado. Se calcula una vez por lote.
create or replace function public._conta_cobros_frenados(p_company uuid, p_mes text)
returns table (o_id text, o_motivo text) language sql stable security definer set search_path = public as $$
  with f as materialized (select x.o_party, string_agg(distinct x.o_motivo, '; ') motivo from public._conta_cuota_frenan(p_company, p_mes) x group by x.o_party)
  select g.o_gc_id, f.motivo from f join public._conta_gc_del_mes(p_company, p_mes) g on g.o_party = f.o_party
  union
  select g->>'gc_id', f.motivo from public.conta_cuota_aprobacion a, jsonb_array_elements(a.clientes) c, jsonb_array_elements(case when jsonb_typeof(c->'gc') = 'array' then c->'gc' else '[]'::jsonb end) g, f
   where a.company_id = p_company and a.mes = p_mes and a.estado = 'vigente' and (c->>'party_id')::uuid = f.o_party
$$;
revoke all on function public._conta_cobros_frenados(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_cobros_frenados(uuid, text) to service_role;

-- En QBO se dice antes de emitir nada, cliente a cliente (la emisión sola deja fuera a ese cliente con su motivo; la de la pantalla lo enseña).
create or replace function public.conta_qbo_comprobar(p_company uuid, p_mes text, p_serie text, p_facturas jsonb, p_fuera jsonb default '[]'::jsonb,
                                                      p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_porque text; v_x jsonb; v_fallos jsonb := '[]'::jsonb; v_lote text; v_cuenta uuid; v_frenados jsonb := '{}'::jsonb;
begin
  -- A20a · Si el mes ya no se puede emitir con su fecha, se dice una vez (no una por factura).
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  begin
    perform public._conta_qbo_fecha_emision(p_company, p_mes, p_serie);
  exception when sqlstate '23514' then
    return jsonb_build_object('ok', false, 'fallos', '[]'::jsonb, 'lote', sqlerrm, 'frase', sqlerrm);
  end;
  if jsonb_typeof(p_facturas) <> 'array' or jsonb_array_length(p_facturas) = 0 then raise exception 'No hay ninguna factura que emitir.' using errcode = '22023'; end if;
  if public._conta_cobro_exige(p_company, p_mes) then
    select coalesce(jsonb_object_agg(z.o_id, z.o_motivo), '{}'::jsonb) into v_frenados from public._conta_cobros_frenados(p_company, p_mes) z;
  end if;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    begin
      -- CUO4 · Cada cobro de GoCardless de la factura, aprobado por su importe; si no, este cliente no se factura (al emitir lo garantiza el disparador).
      select string_agg(distinct y.m, '; ') into v_porque from (select public._conta_cobro_factura_porque(p_company, c.gc) m from jsonb_array_elements_text(case when jsonb_typeof(v_x->'cobros') = 'array' then v_x->'cobros' else '[]'::jsonb end) c(gc)) y;
      if v_porque is null and v_frenados <> '{}'::jsonb then
        select 'el cliente no cuadra con lo aprobado: ' || min(coalesce(v_frenados->>q.id, v_frenados->>q.sub)) into v_porque
          from (select split_part(c.gc, ':', 1) id, (select b.suscripcion_gc_id from public.conta_gc_cobro b where b.company_id = p_company and b.gc_id = split_part(c.gc, ':', 1)) sub
                  from jsonb_array_elements_text(case when jsonb_typeof(v_x->'cobros') = 'array' then v_x->'cobros' else '[]'::jsonb end) c(gc)) q;
      end if;
      if v_porque is not null then raise exception 'No se factura: %.', v_porque using errcode = '23514'; end if;
      perform set_config('conta.qbo_en_seco', 'si', true);
      perform public.conta_qbo_emitir(p_company, p_mes, p_serie, jsonb_build_array(v_x), '[]'::jsonb, true, p_quien_nombre);
      perform set_config('conta.qbo_en_seco', '', true);
    exception when others then
      if sqlstate = '42501' or sqlstate = 'P0002' then raise; end if;
      v_fallos := v_fallos || jsonb_build_array(jsonb_build_object('cliente', (v_x->>'cliente')::int, 'porque', sqlerrm));
    end;
  end loop;
  if jsonb_array_length(v_fallos) = 0 then
    begin
      perform set_config('conta.qbo_en_seco', 'si', true);
      perform public.conta_qbo_emitir(p_company, p_mes, p_serie, p_facturas, coalesce(p_fuera, '[]'::jsonb), false, p_quien_nombre);
      perform set_config('conta.qbo_en_seco', '', true);
    exception when others then
      if sqlstate = '42501' or sqlstate = 'P0002' then raise; end if;
      v_lote := sqlerrm;
    end;
  end if;
  return jsonb_build_object('ok', jsonb_array_length(v_fallos) = 0 and v_lote is null, 'fallos', v_fallos, 'lote', v_lote,
    'frase', case when jsonb_array_length(v_fallos) > 0 then format('%s de %s facturas no se pueden emitir.', jsonb_array_length(v_fallos), jsonb_array_length(p_facturas))
                  when v_lote is not null then v_lote
                  else format('Comprobadas las %s facturas: se pueden emitir.', jsonb_array_length(p_facturas)) end);
end $$;
revoke all on function public.conta_qbo_comprobar(uuid, text, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.conta_qbo_comprobar(uuid, text, text, jsonb, jsonb, text) to authenticated, service_role;

-- La frase de «Dejar fuera este mes» dice lo que pasa ahora con su factura (lo demás, igual).
create or replace function public.conta_previsto_dejar_fuera(p_company uuid, p_mes text, p_party uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := public.conta_nombre_actor(); v_motivo text := btrim(coalesce(p_motivo, '')); v_nombre text; v_recibo uuid; v_qbo boolean;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) and public._acc_empresa_ok(p_company)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then raise exception 'Solo un administrador o un encargado deja a un cliente fuera de un mes.' using errcode = '42501'; end if;
  if coalesce(p_mes, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if length(v_motivo) < 3 or length(v_motivo) > 200 then raise exception 'Di por qué se deja fuera este mes (de 3 a 200 letras).' using errcode = '22023'; end if;
  select name into v_nombre from public.party where id = p_party and account_id = v_cuenta;
  if v_nombre is null then raise exception 'Ese cliente no está.' using errcode = 'P0002'; end if;
  if exists (select 1 from public.conta_cobro_fuera_mes x where x.company_id = p_company and x.party_id = p_party and x.mes = p_mes and x.vuelto_at is null) then
    return jsonb_build_object('frase', format('%s ya estaba fuera de %s.', v_nombre, p_mes));
  end if;
  -- Con recibo del mes: la misma decisión «este mes no» de siempre (CB2); si ya tiene número o se ha enviado, ella dice que no y no se apunta nada.
  select id into v_recibo from public.conta_recibo where company_id = p_company and party_id = p_party and mes = p_mes and account_id = v_cuenta;
  if v_recibo is not null then perform public.conta_cobro_dejar_fuera(v_recibo, v_motivo); end if;
  insert into public.conta_cobro_fuera_mes (account_id, company_id, party_id, mes, motivo, por_name) values (v_cuenta, p_company, p_party, p_mes, v_motivo, v_quien);
  v_qbo := exists (select 1 from public.conta_qbo_solo where company_id = p_company);
  return jsonb_build_object('recibo', v_recibo is not null, 'frase', format('%s se queda fuera de %s: %s. %s GoCardless sigue cobrando su suscripción salvo que la pauses.', v_nombre, p_mes, v_motivo,
    case when v_qbo and public._conta_cobro_exige(p_company, p_mes) then 'No se le emitirá la factura de ese mes mientras esté fuera: para facturarle, vuelve a incluirlo y aprueba.'
         when v_qbo then 'No se le emitirá sola la factura de ese mes (a mano, en «Facturar el mes»).'
         when v_recibo is not null then 'Su recibo del mes queda en «este mes no».'
         else 'Cuando se prepare el cobro del mes, su recibo nacerá en «este mes no».' end));
end $$;
revoke all on function public.conta_previsto_dejar_fuera(uuid, text, uuid, text) from public, anon;
grant execute on function public.conta_previsto_dejar_fuera(uuid, text, uuid, text) to authenticated, service_role;

-- ── 8 · Emitir y cargar el trabajo extra aparte (misma firma; una comprobación más) ──
create or replace function public.conta_extra_nota_emitir(p_nota uuid, p_total_cent integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n public.conta_extra_nota; e public.conta_cargo_extra; v_cuenta uuid; v_servidor boolean := coalesce(auth.role(), '') = 'service_role'; v_quien text;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int; v_ultimo int; v_num text; v_cargo_el date;
begin
  select account_id into v_cuenta from public.conta_extra_nota where id = p_nota;
  if v_cuenta is null or not (v_servidor or public.belongs_to_account(v_cuenta)) then raise exception 'Esa nota no está.' using errcode = 'P0002'; end if;
  if not v_servidor and not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado emite la nota de un trabajo extra.' using errcode = '42501';
  end if;
  v_quien := case when v_servidor then 'Sumied' else public.conta_nombre_actor() end;
  if p_total_cent is null then raise exception 'Falta el total que se confirma.' using errcode = '22023'; end if;
  -- Orden de bloqueos: cargo → nota → contador (el mismo que sigue quitar un cargo: el cargo, luego su nota). Una nota del mes y una extra a la vez se esperan en el contador.
  perform 1 from public.conta_cargo_extra where id = (select cargo_extra_id from public.conta_extra_nota where id = p_nota) for update;
  select * into n from public.conta_extra_nota where id = p_nota for update;
  insert into public.conta_nota_cargo_contador (company_id, anio, account_id) values (n.company_id, v_anio, v_cuenta) on conflict do nothing;
  select ultimo into v_ultimo from public.conta_nota_cargo_contador where company_id = n.company_id and anio = v_anio for update;
  if n.estado <> 'preparada' then raise exception 'Esa nota ya no está por emitir (está «%»).', n.estado using errcode = '22023'; end if;
  select * into e from public.conta_cargo_extra where id = n.cargo_extra_id for update;
  if e.anulado_at is not null then raise exception 'Ese trabajo extra está quitado: no se emite.' using errcode = '22023'; end if;
  if e.estado_aprobacion not in ('no_hace_falta', 'aprobado') then raise exception 'Ese trabajo extra espera el visto bueno de un autorizado: no se emite todavía.' using errcode = '22023'; end if;
  if e.pausado_at is not null then raise exception 'Ese trabajo extra está en pausa: no se emite.' using errcode = '22023'; end if;
  if n.total_cent <> e.total_cent then raise exception 'El total de la nota (%) no coincide con el del cargo (%): no se emite.', n.total_cent, e.total_cent using errcode = '22023'; end if;
  -- CUO4 · Donde se exige aprobar, solo lo aprobado y de un cliente que cuadra.
  if public._conta_extra_sin_aprobar(e.id) is not null then raise exception '%. No se emite.', public._conta_extra_sin_aprobar(e.id) using errcode = '22023'; end if;
  if p_total_cent <> n.total_cent then
    raise exception 'No se emite: la nota es de % y se ha confirmado %.', public._conta_gestoria_euros(n.total_cent / 100.0), public._conta_gestoria_euros(p_total_cent / 100.0) using errcode = '22023';
  end if;
  if n.medio = 'domiciliacion' then
    if public._conta_extra_mandato_vivo(n.company_id, n.party_id) is null then
      raise exception 'Este cliente no tiene un mandato de GoCardless vivo: no hay contra qué cargar. No se emite.' using errcode = '22023';
    end if;
    v_cargo_el := public._conta_extra_cargo_el(v_hoy);
  else
    raise exception 'La nota por enlace de pago llega en TE3d: de momento solo se emite por domiciliación.' using errcode = '22023';
  end if;
  if v_ultimo >= 99999 then raise exception 'El contador de notas de % de esta empresa ha llegado a 99999.', v_anio using errcode = '22003'; end if;
  v_ultimo := v_ultimo + 1;
  v_num := 'NC-' || v_anio || '-' || lpad(v_ultimo::text, 5, '0');
  update public.conta_extra_nota set numero = v_num, emitida_at = now(), emitida_por = auth.uid(), emitida_por_name = v_quien, estado = 'emitida', cargo_el = v_cargo_el,
         lineas = jsonb_build_array(jsonb_build_object('concepto', e.concepto, 'cantidad', 1, 'precioCent', e.base_cent, 'ivaPct', e.iva_pct, 'retencionPct', e.retencion_pct)),
         updated_at = now() where id = n.id;
  update public.conta_nota_cargo_contador set ultimo = v_ultimo where company_id = n.company_id and anio = v_anio;
  perform public._conta_extra_nota_evento(n.id, 'emitida', format('Nota %s emitida: %s, que se cargan el %s.', v_num, public._conta_gestoria_euros(n.total_cent / 100.0), to_char(v_cargo_el, 'DD/MM/YYYY')),
    jsonb_build_object('numero', v_num, 'total_cent', n.total_cent, 'cargo_el', v_cargo_el), v_quien);
  return jsonb_build_object('numero', v_num, 'total_cent', n.total_cent, 'cargo_el', v_cargo_el,
    'frase', format('Emitida %s: %s que se cargan el %s.', v_num, public._conta_gestoria_euros(n.total_cent / 100.0), to_char(v_cargo_el, 'DD/MM')));
end $$;
revoke all on function public.conta_extra_nota_emitir(uuid, integer) from public, anon;
grant execute on function public.conta_extra_nota_emitir(uuid, integer) to authenticated, service_role;

create or replace function public.conta_extra_nota_candado(p_nota uuid, p_total_cent integer, p_cargo_el date, p_pruebas boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  n public.conta_extra_nota; e public.conta_cargo_extra; v_mandato text; v_gc text; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_d date; v_n int := 0; v_av record;
begin
  select * into n from public.conta_extra_nota where id = p_nota;
  if n.id is null then return jsonb_build_object('ok', false, 'motivo', 'Esa nota no está.'); end if;
  if n.estado = 'enviada' or n.gc_cobro_id is not null then return jsonb_build_object('ok', false, 'ya_enviada', true, 'motivo', format('La nota %s ya tiene su cargo en GoCardless.', n.numero)); end if;
  if n.estado <> 'avisada' or n.aviso_at is null then return jsonb_build_object('ok', false, 'motivo', format('La nota %s no tiene su aviso de cargo (está «%s»): primero se avisa al cliente.', coalesce(n.numero, 'sin número'), n.estado)); end if;
  if n.medio <> 'domiciliacion' then return jsonb_build_object('ok', false, 'motivo', 'Esta nota se cobra por enlace de pago, no por domiciliación.'); end if;
  select * into e from public.conta_cargo_extra where id = n.cargo_extra_id;
  if e.id is null or e.anulado_at is not null then return jsonb_build_object('ok', false, 'motivo', 'Ese trabajo extra está quitado.'); end if;
  if e.pausado_at is not null then return jsonb_build_object('ok', false, 'motivo', 'Ese trabajo extra está en pausa.'); end if;
  if e.estado_aprobacion not in ('no_hace_falta', 'aprobado') then return jsonb_build_object('ok', false, 'motivo', 'Ese trabajo extra espera el visto bueno de un autorizado.'); end if;
  -- CUO4 · Donde se exige aprobar, solo lo aprobado y de un cliente que cuadra.
  if public._conta_extra_sin_aprobar(e.id) is not null then return jsonb_build_object('ok', false, 'motivo', public._conta_extra_sin_aprobar(e.id) || '.'); end if;
  if p_total_cent is distinct from n.total_cent or p_cargo_el is distinct from n.cargo_el then
    return jsonb_build_object('ok', false, 'motivo', format('Lo confirmado (%s el %s) no es lo que saldría ahora (%s el %s). Vuelve a comprobarlo.',
      public._conta_gestoria_euros(p_total_cent / 100.0), coalesce(to_char(p_cargo_el, 'DD/MM'), '—'), public._conta_gestoria_euros(n.total_cent / 100.0), to_char(n.cargo_el, 'DD/MM')));
  end if;
  select * into v_av from public.conta_extra_nota_evento where nota_id = n.id and tipo = 'avisada' order by at desc limit 1;
  if v_av.id is null or (v_av.datos->>'total_cent')::int is distinct from n.total_cent or (v_av.datos->>'cargo_el')::date is distinct from n.cargo_el then
    return jsonb_build_object('ok', false, 'motivo', 'El aviso que recibió el cliente no es de este importe y este día: se vuelve a avisar antes de cargar.');
  end if;
  if not p_pruebas then
    v_d := v_hoy;
    while v_n < 2 loop v_d := v_d + 1; if public._conta_dia_sepa(v_d) then v_n := v_n + 1; end if; end loop;
    if n.cargo_el < v_d then return jsonb_build_object('ok', false, 'motivo', format('El día de cargo (%s) ya no deja los dos días hábiles de SEPA de margen: se emite otra vez la nota con otro día.', to_char(n.cargo_el, 'DD/MM'))); end if;
  end if;
  v_mandato := public._conta_extra_mandato_vivo(n.company_id, n.party_id);
  if v_mandato is null then return jsonb_build_object('ok', false, 'motivo', 'Este cliente no tiene un mandato de GoCardless vivo: no hay contra qué cargar.'); end if;
  select cc.gc_cliente_id into v_gc from public.conta_cobro_cliente cc where cc.company_id = n.company_id and cc.party_id = n.party_id;
  return jsonb_build_object('ok', true, 'numero', n.numero, 'total_cent', n.total_cent, 'cargo_el', n.cargo_el, 'mandato', v_mandato, 'gc_cliente', v_gc,
    'concepto', e.concepto, 'clave', 'extra:' || n.id::text);
end $$;
revoke all on function public.conta_extra_nota_candado(uuid, integer, date, boolean) from public, anon, authenticated;
grant execute on function public.conta_extra_nota_candado(uuid, integer, date, boolean) to service_role;

-- ── 9 · La pantalla: si se exige aprobar y el desglose de lo aprobado ───────
create or replace function public.conta_cuota_aprobacion_estado(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_a public.conta_cuota_aprobacion; v_est jsonb := '{}'::jsonb; v_x record; v_nombres jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (coalesce(auth.role(), '') = 'service_role' or (public.belongs_to_account(v_cuenta) and public._acc_empresa_ok(p_company))) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  select * into v_a from public.conta_cuota_aprobacion where company_id = p_company and mes = p_mes and estado = 'vigente';
  if v_a.id is not null then
    for v_x in select c->>'party_id' p from jsonb_array_elements(v_a.clientes) c loop v_est := v_est || jsonb_build_object(v_x.p, 'aprobada'); end loop;
    for v_x in select o_party::text p, string_agg(distinct o_motivo, '; ') m from public._conta_cuota_frenan(p_company, p_mes) group by o_party loop
      v_est := v_est || jsonb_build_object(v_x.p, case when v_x.m like '%después de aprobar%' then 'cambiada' else 'sin_aprobar' end);
    end loop;
    -- Un cliente dejado fuera del mes no «ha dejado de coincidir»: está fuera (su nota sigue sin salir).
    for v_x in select o_party::text p from public._conta_cobro_fuera_del_mes(p_company, p_mes) loop v_est := v_est - v_x.p; end loop;
  end if;
  select coalesce(jsonb_agg(coalesce(up.display_name, 'Persona') order by up.display_name), '[]'::jsonb) into v_nombres
    from public.conta_cobro_aprobador ap left join public.user_profiles up on up.user_id = ap.user_id and up.account_id = v_cuenta and up.active
   where ap.company_id = p_company;
  return jsonb_build_object('mes', p_mes,
    'exige', public._conta_cobro_exige(p_company, p_mes), 'hay_aprobadores', jsonb_array_length(v_nombres) > 0, 'soy_aprobador', public._conta_cuota_es_aprobador(p_company), 'aprobadores', v_nombres,
    'aprobacion', case when v_a.id is null then null else jsonb_build_object('id', v_a.id, 'aprobada_at', v_a.aprobada_at, 'por', v_a.aprobada_por_name,
                       'n', v_a.n, 'n_cuotas', v_a.n_cuotas, 'total_cent', v_a.total_cent, 'desglose', v_a.desglose) end,
    'estados', v_est,
    'frenan', (select count(distinct o_party) from public._conta_cuota_frenan(p_company, p_mes) where v_a.id is not null and o_party not in (select x.o_party from public._conta_cobro_fuera_del_mes(p_company, p_mes) x)),
    'cambios', coalesce((select jsonb_agg(jsonb_build_object('cuando', c.cuando, 'quien', c.quien_name, 'origen', c.origen, 'tabla', c.tabla, 'party_id', c.party_id,
                                 'cliente', (select name from public.party where id = c.party_id), 'motivo', c.motivo) order by c.cuando desc)
                          from public.conta_cuota_cambio_tras_aprobar c where v_a.id is not null and c.aprobacion_id = v_a.id and c.resuelta_at is null), '[]'::jsonb));
end $$;
revoke all on function public.conta_cuota_aprobacion_estado(uuid, text) from public, anon;
grant execute on function public.conta_cuota_aprobacion_estado(uuid, text) to authenticated, service_role;

-- ── 10 · La vigilancia de cada noche: también QBO, y el total de todo ───────
-- El despertar de siempre (conta_cuotas_vigilar_despertar) no se toca: las empresas donde se exige aprobar y que no están en su configuración (QBO) las
-- despierta esta función, con su propio cron.
create or replace function public.conta_cobro_exige_vigilar_despertar(p_noche date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_noche date := coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date); k record; v_secreto text; v_n int := 0;
begin
  for k in select x.company_id, x.vigila_mes mes, x.vigila_desde desde from public.conta_cobro_exige_aprobacion x where x.vigila_mes is not null and v_noche between x.vigila_desde and x.vigila_hasta
              and not exists (select 1 from public.conta_cobro_vigilancia_config c where c.company_id = x.company_id) loop
    -- Si anoche (dentro de la ventana) no quedó foto, se dice: el silencio no es «bien».
    if v_noche - 1 >= k.desde
       and not exists (select 1 from public.conta_cuota_vigilancia_foto f where f.company_id = k.company_id and f.mes = k.mes and f.noche = v_noche - 1) then
      perform public.conta_cuotas_vigilar_fallo(k.company_id, k.mes, v_noche - 1, 'sin foto de esa noche');
    end if;
    if v_secreto is null then
      select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
      if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-cobro.' using errcode = '55000'; end if;
    end if;
    perform net.http_post(url := public._project_url() || '/functions/v1/conta-cobro',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
      body := jsonb_build_object('accion', 'vigilar_cuotas', 'empresa', k.company_id, 'mes', k.mes, 'noche', v_noche), timeout_milliseconds := 150000);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('noche', v_noche, 'empresas', v_n);
end $$;
revoke all on function public.conta_cobro_exige_vigilar_despertar(date) from public, anon, authenticated;
grant execute on function public.conta_cobro_exige_vigilar_despertar(date) to service_role;
-- A las 5:10 de Madrid (4:10 UTC), diez minutos después de la de siempre. Fuera de la ventana no hace nada. En una base sin pg_cron, no se programa.
do $$ begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'conta-cobro-exige-vigilar';
  perform cron.schedule('conta-cobro-exige-vigilar', '10 4 * * *', 'select public.conta_cobro_exige_vigilar_despertar()');
end $$;

create or replace function public.conta_cuotas_vigilar_guardar(p_company uuid, p_mes text, p_noche date, p_clientes jsonb, p_problemas jsonb, p_pausada boolean, p_fuera jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  k public.conta_cobro_vigilancia_config; v_empresa text; v_prev date; v_prev_at timestamptz;
  v_n int; v_total bigint; v_a public.conta_cuota_aprobacion; v_r record; v_txt text;
  v_t1 text := ''; v_t2 text := ''; v_t3 text := ''; v_tc text := ''; v_k1 int := 0; v_k2 int := 0; v_k3 int := 0; v_kc int := 0;
  v_avisado bigint; v_hay_aviso boolean := false; v_cent bigint; v_gc bigint; v_msg text; v_asunto text; v_id bigint; v_alertas int;
  v_mes_txt text; v_es_todo boolean; v_todo text := ''; v_tf text := ''; v_kf int := 0; v_tn text := ''; v_kn int := 0; v_gcsub bigint; v_nsub int;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'La vigilancia de cuotas la pasa solo el servidor.' using errcode = '42501'; end if;
  if jsonb_typeof(p_clientes) <> 'array' or jsonb_typeof(coalesce(p_problemas, '[]'::jsonb)) <> 'array' then raise exception 'Faltan los clientes del mes.' using errcode = '22023'; end if;
  select c.* into k from public.conta_cobro_vigilancia_config c
   where c.company_id = p_company and c.activa and c.mes = p_mes and p_noche between c.desde and coalesce((select h.hasta from public.conta_cuota_vigilancia_hasta h where h.company_id = c.company_id), c.hasta);
  -- CUO4 · O una empresa donde se exige aprobar, con su ventana propia (QBO).
  if k.company_id is null then
    select x.company_id, x.account_id, x.vigila_mes, x.vigila_desde, x.vigila_hasta, true into k.company_id, k.account_id, k.mes, k.desde, k.hasta, k.activa
      from public.conta_cobro_exige_aprobacion x where x.company_id = p_company and x.vigila_mes = p_mes and p_noche between x.vigila_desde and x.vigila_hasta
       and not exists (select 1 from public.conta_cobro_vigilancia_config c where c.company_id = x.company_id);
  end if;
  if k.company_id is null then return jsonb_build_object('hace', false, 'motivo', 'fuera de la ventana'); end if;
  perform pg_advisory_xact_lock(hashtextextended('cuotas_vigilar:' || p_company::text || ':' || p_noche::text, 0));
  select coalesce(co.trade_name, co.legal_name) into v_empresa from public.company co where co.id = p_company and co.account_id = k.account_id;
  v_mes_txt := public._conta_cobro_mes_texto(p_mes);
  -- CUO4 · El total de todo lo que se cobra y su desglose (cuotas, cargos sueltos y trabajos extra).
  select format(case when jsonb_array_length(coalesce(p_problemas, '[]'::jsonb)) = 0 then 'Todo lo que se cobra' else 'Lo que cuadra y se podría aprobar' end || E': %s (cuotas %s, cargos sueltos %s, trabajos extra %s).\n', public._conta_cuota_euros(t.cuotas + t.sueltos + t.extras), public._conta_cuota_euros(t.cuotas), public._conta_cuota_euros(t.sueltos), public._conta_cuota_euros(t.extras)) into v_todo
    from (select coalesce(sum((c ->> 'cobrar_cent')::bigint), 0)::bigint cuotas, coalesce(sum((c ->> 'sueltos_cent')::bigint), 0)::bigint sueltos, coalesce(sum((c ->> 'extras_cent')::bigint), 0)::bigint extras from jsonb_array_elements(p_clientes) c) t;

  -- La foto de esta noche (se rehace si se pasa dos veces).
  delete from public.conta_cuota_vigilancia_foto where company_id = p_company and noche = p_noche;
  insert into public.conta_cuota_vigilancia_foto (company_id, account_id, noche, mes, party_id, cliente, cobrar_cent, gc_cent, conceptos, lineas)
  select p_company, k.account_id, p_noche, p_mes, (c ->> 'party_id')::uuid, c ->> 'cliente', (c ->> 'cobrar_cent')::bigint, nullif(c ->> 'gc_cent', '')::bigint,
         (select string_agg(x, ' + ' order by x) from unnest(public._conta_cuota_conceptos(c -> 'lineas')) x),
         coalesce((select array_agg(l ->> 'asignacionId' order by l ->> 'asignacionId') from jsonb_array_elements(coalesce(c -> 'lineas', '[]'::jsonb)) l where nullif(l ->> 'asignacionId', '') is not null), '{}')
    from jsonb_array_elements(p_clientes) c where nullif(c ->> 'party_id', '') is not null and nullif(c ->> 'cobrar_cent', '') is not null
  on conflict do nothing;
  delete from public.conta_cuota_vigilancia_foto where company_id = p_company and noche < p_noche - 40;
  select count(*), coalesce(sum(cobrar_cent), 0) into v_n, v_total from public.conta_cuota_vigilancia_foto where company_id = p_company and noche = p_noche;
  select max(f.noche) into v_prev from public.conta_cuota_vigilancia_foto f where f.company_id = p_company and f.mes = p_mes and f.noche < p_noche;
  if v_prev is not null then select max(foto_at) into v_prev_at from public.conta_cuota_vigilancia_foto where company_id = p_company and mes = p_mes and noche = v_prev; end if;

  -- 1 · Lo que no cuadra (lo calcula conta-cobro con la vara de la aprobación): las cuotas con GoCardless hasta la pausa y, siempre, un cargo sin ficha o un trabajo extra sin nota.
  v_es_todo := exists (select 1 from jsonb_array_elements(p_clientes) c where jsonb_typeof(c -> 'gc') = 'array');
  if v_es_todo or not coalesce(p_pausada, false) then
    select coalesce(string_agg(format('• %s: %s', coalesce(x ->> 'cliente', '—'), x ->> 'motivo'), E'\n'), '') into v_t1
      from (select x from jsonb_array_elements(coalesce(p_problemas, '[]'::jsonb)) x limit 40) s;
    v_k1 := jsonb_array_length(coalesce(p_problemas, '[]'::jsonb));
  end if;

  -- 2 · Tras aprobar: lo calculado hoy = lo aprobado; y todo cambio tras aprobar (aunque sea de quien aprueba).
  select * into v_a from public.conta_cuota_aprobacion a where a.company_id = p_company and a.mes = p_mes and a.estado = 'vigente';
  if v_a.id is not null then
    for v_r in
      select coalesce(n ->> 'cliente', o ->> 'cliente', '—') cliente, o is null as nuevo, n is null as sin_hoy,
             (o ->> 'cobrar_cent')::bigint antes, (n ->> 'cobrar_cent')::bigint despues,
             public._conta_cuota_conceptos(o -> 'lineas') ca, public._conta_cuota_conceptos(n -> 'lineas') cd
        from (select c as n, (c ->> 'party_id') as pid from jsonb_array_elements(p_clientes) c) nn
        full join (select c as o, (c ->> 'party_id') as pid from jsonb_array_elements(v_a.clientes) c) oo on oo.pid = nn.pid
       where o is null or n is null or (o ->> 'cobrar_cent')::bigint is distinct from (n ->> 'cobrar_cent')::bigint
          or public._conta_cuota_conceptos(o -> 'lineas') is distinct from public._conta_cuota_conceptos(n -> 'lineas')
       order by 1
    loop
      v_k2 := v_k2 + 1;
      if v_k2 <= 40 then
        v_t2 := v_t2 || format(E'• %s: %s\n', v_r.cliente,
          case when v_r.nuevo then 'no estaba en lo aprobado (ahora ' || public._conta_cuota_euros(v_r.despues) || ')'
               when v_r.sin_hoy then 'estaba aprobado (' || public._conta_cuota_euros(v_r.antes) || ') y ya no tiene cuota'
               when v_r.antes is distinct from v_r.despues then 'aprobado ' || public._conta_cuota_euros(v_r.antes) || ', ahora ' || public._conta_cuota_euros(v_r.despues)
               else 'cambian sus conceptos: aprobado «' || array_to_string(v_r.ca, ' + ') || '», ahora «' || array_to_string(v_r.cd, ' + ') || '»' end);
      end if;
    end loop;
    for v_r in
      select c.tabla, c.origen, coalesce(c.quien_name, 'sin nombre') quien, c.cuando, left(coalesce(c.antes::text, '—'), 110) antes, left(coalesce(c.despues::text, '—'), 110) despues,
             coalesce((select f.name from public.party f where f.id = c.party_id), 'precio general') cliente
        from public.conta_cuota_cambio_tras_aprobar c where c.aprobacion_id = v_a.id and c.resuelta_at is null order by c.cuando
    loop
      v_kc := v_kc + 1;
      if v_kc <= 40 then
        v_tc := v_tc || format(E'• Cambiada tras aprobar · %s · %s (%s, %s): antes %s → después %s\n', v_r.cliente, v_r.tabla, v_r.origen, v_r.quien, v_r.antes, v_r.despues);
      end if;
    end loop;
  end if;

  -- 2b · Aprobado = nota: la nota guardada de cada cliente frente a lo aprobado (la misma comparación que frena la nota, el aviso y el cargo).
  for v_r in select p.name cliente, f.o_motivo motivo from public._conta_cuota_frenan(p_company, p_mes) f join public.party p on p.id = f.o_party and p.account_id = k.account_id
              where not exists (select 1 from public._conta_cobro_fuera_del_mes(p_company, p_mes) x where x.o_party = f.o_party) order by p.name loop
    v_kn := v_kn + 1;
    if v_kn <= 40 then v_tn := v_tn || format(E'• %s: %s\n', v_r.cliente, v_r.motivo); end if;
  end loop;
  -- 2c · Lo que queda fuera (notas paradas y clientes dejados fuera del mes): antes de la pausa, es un aviso.
  if not coalesce(p_pausada, false) then
    for v_r in select x ->> 'cliente' cliente, x ->> 'motivo' motivo from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) x order by 1 loop
      v_kf := v_kf + 1;
      if v_kf <= 40 then v_tf := v_tf || format(E'• %s: %s\n', coalesce(v_r.cliente, '—'), v_r.motivo); end if;
    end loop;
  end if;

  -- 3 · Tras el aviso (C2): nota = avisado; cargo en GoCardless = avisado; nada reanudado ni cargado fuera de Sumied.
  for v_r in
    select r.id, r.numero, r.party_id, coalesce(r.cobrar_cent, r.total_cent)::bigint cent, r.gc_cobro_id, r.estado, p.name cliente
      from public.conta_recibo r join public.party p on p.id = r.party_id
     where r.company_id = p_company and r.mes = p_mes and r.numero is not null and r.anulada_motivo is null
     order by p.name
  loop
    select nullif(e.detalle ->> 'total_cent', '')::bigint into v_avisado
      from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo = 'aviso_cargo' order by e.cuando desc limit 1;
    if exists (select 1 from public.conta_recibo_evento e where e.recibo_id = v_r.id and e.tipo = 'aviso_cargo') then v_hay_aviso := true; end if;
    if v_avisado is not null and v_avisado <> v_r.cent then
      v_k3 := v_k3 + 1;
      if v_k3 <= 40 then v_t3 := v_t3 || format(E'• %s (%s): se avisó por %s y la nota dice %s\n', v_r.cliente, v_r.numero, public._conta_cuota_euros(v_avisado), public._conta_cuota_euros(v_r.cent)); end if;
    end if;
    if v_r.gc_cobro_id is null and v_avisado is not null and not coalesce(p_pausada, false) then
      -- Cobra la suscripción de GoCardless: lo que cobrará (proximo_cobro_importe, como el candado del cargo) = lo avisado.
      select count(*), coalesce(sum(round(s.proximo_cobro_importe * 100)), 0)::bigint into v_nsub, v_gcsub
        from public.conta_cobro_cliente cc join public.conta_gc_suscripcion s on s.company_id = cc.company_id and s.gc_cliente_id = cc.gc_cliente_id
       where cc.company_id = p_company and cc.party_id = v_r.party_id and cc.gc_cliente_id is not null
         and s.estado = 'active' and s.proximo_cobro_fecha is not null and to_char(s.proximo_cobro_fecha, 'YYYY-MM') = p_mes;
      if v_nsub > 0 and v_gcsub <> v_avisado then
        v_k3 := v_k3 + 1;
        if v_k3 <= 40 then v_t3 := v_t3 || format(E'• %s (%s): se avisó por %s y la suscripción de GoCardless cobrará %s\n', v_r.cliente, v_r.numero, public._conta_cuota_euros(v_avisado), public._conta_cuota_euros(v_gcsub)); end if;
      end if;
    end if;
    if v_r.gc_cobro_id is not null then
      select round(b.importe * 100)::bigint into v_gc from public.conta_gc_cobro b where b.company_id = p_company and b.gc_id = v_r.gc_cobro_id;
      if v_avisado is null then
        v_k3 := v_k3 + 1;
        if v_k3 <= 40 then v_t3 := v_t3 || format(E'• %s (%s): tiene cargo en GoCardless y no consta su aviso con importe\n', v_r.cliente, v_r.numero); end if;
      elsif v_gc is not null and v_gc <> v_avisado then
        v_k3 := v_k3 + 1;
        if v_k3 <= 40 then v_t3 := v_t3 || format(E'• %s (%s): se avisó por %s y el cargo en GoCardless es de %s\n', v_r.cliente, v_r.numero, public._conta_cuota_euros(v_avisado), public._conta_cuota_euros(v_gc)); end if;
      end if;
    end if;
  end loop;
  -- Suscripción reanudada fuera de Sumied: lo último que hizo Sumied fue pausarla y hoy está activa.
  for v_r in
    select s.gc_id, coalesce(s.nombre, s.gc_id) nombre, coalesce(u.cliente, s.gc_cliente_id) cliente
      from public.conta_gc_suscripcion s
      join (select distinct on (gc_suscripcion_id) gc_suscripcion_id, accion, estado, cliente from public.conta_cobro_pausa
             where company_id = p_company and estado <> 'saltada' order by gc_suscripcion_id, creado_at desc) u on u.gc_suscripcion_id = s.gc_id
     where s.company_id = p_company and s.estado = 'active' and u.accion = 'pausar' and u.estado = 'hecha'
     order by 3
  loop
    v_k3 := v_k3 + 1;
    if v_k3 <= 40 then v_t3 := v_t3 || format(E'• %s: la suscripción «%s» la pausó Sumied y hoy está activa en GoCardless (reanudada fuera de Sumied)\n', coalesce(v_r.cliente, '—'), v_r.nombre); end if;
  end loop;
  -- Cargo creado fuera de Sumied: un cobro del mes que no viene de una suscripción ni de un recibo de Sumied (solo cuando Sumied ya avisó o ya cobra él).
  if v_hay_aviso or coalesce(p_pausada, false) then
    for v_r in
      select b.gc_id, round(b.importe * 100)::bigint cent, b.fecha, coalesce(cl.nombre, b.mandato_gc_id) cliente
        from public.conta_gc_cobro b
        left join public.conta_gc_mandato m on m.company_id = b.company_id and m.gc_id = b.mandato_gc_id
        left join public.conta_gc_cliente cl on cl.company_id = b.company_id and cl.gc_id = m.gc_cliente_id
       where b.company_id = p_company and to_char(b.fecha, 'YYYY-MM') = p_mes and b.suscripcion_gc_id is null
         and coalesce(b.estado, '') not in ('cancelled', 'failed', 'customer_approval_denied')
         and not exists (select 1 from public.conta_recibo r where r.company_id = p_company and r.gc_cobro_id = b.gc_id)
         and not exists (select 1 from public.conta_extra_nota x where x.company_id = p_company and x.gc_cobro_id = b.gc_id)
         -- CUO4 · Un cargo suelto aprobado por ese importe no es un aviso.
         and not (v_a.id is not null and v_a.clientes @> jsonb_build_array(jsonb_build_object('gc', jsonb_build_array(jsonb_build_object('gc_id', b.gc_id, 'cent', round(b.importe * 100)::bigint)))))
       order by 4
    loop
      v_k3 := v_k3 + 1;
      if v_k3 <= 40 then v_t3 := v_t3 || format(E'• %s: cargo de %s el %s en GoCardless que no es de ninguna nota de Sumied (creado fuera de Sumied)\n', coalesce(v_r.cliente, '—'), public._conta_cuota_euros(v_r.cent), to_char(v_r.fecha, 'DD/MM')); end if;
    end loop;
  end if;

  -- Lo que ha cambiado desde ayer, con quién (el registro de cambios de conta_gestoria_cambio).
  declare v_cambian int := 0; v_tx text := ''; v_q text;
  begin
    if v_prev is not null then
      for v_r in
        select coalesce(n.cliente, o.cliente, '—') cliente, o.party_id is null as nuevo, n.party_id is null as sin_hoy,
               o.cobrar_cent antes, n.cobrar_cent despues, o.conceptos ca, n.conceptos cd, o.gc_cent gca, n.gc_cent gcd,
               coalesce(o.lineas, '{}') || coalesce(n.lineas, '{}') lns
          from (select * from public.conta_cuota_vigilancia_foto where company_id = p_company and mes = p_mes and noche = p_noche) n
          full join (select * from public.conta_cuota_vigilancia_foto where company_id = p_company and mes = p_mes and noche = v_prev) o on o.party_id = n.party_id
         where o.party_id is null or n.party_id is null or o.cobrar_cent <> n.cobrar_cent or o.conceptos is distinct from n.conceptos or o.gc_cent is distinct from n.gc_cent
         order by 1
      loop
        v_cambian := v_cambian + 1;
        if v_cambian <= 40 then
          select string_agg(distinct coalesce(g.quien_name, 'sin nombre'), ', ') into v_q from public.conta_gestoria_cambio g
           where g.account_id = k.account_id and g.cuando > v_prev_at and g.registro_id::text = any (v_r.lns);
          v_tx := v_tx || format(E'• %s · %s: antes %s, ahora %s · quién: %s\n', v_r.cliente,
            coalesce(nullif(case when v_r.nuevo then v_r.cd when v_r.sin_hoy then v_r.ca else coalesce(v_r.cd, v_r.ca) end, ''), 'sin concepto'),
            case when v_r.nuevo then 'no estaba' else public._conta_cuota_euros(v_r.antes) || case when v_r.gca is not null then ' (GoCardless ' || public._conta_cuota_euros(v_r.gca) || ')' else '' end end,
            case when v_r.sin_hoy then 'ya no está' else public._conta_cuota_euros(v_r.despues) || case when v_r.gcd is not null then ' (GoCardless ' || public._conta_cuota_euros(v_r.gcd) || ')' else '' end end,
            coalesce(v_q, 'no consta en el registro de cambios (cambio de GoCardless, de la tarifa o de otra vía)'));
        end if;
      end loop;
    end if;

    v_alertas := v_k1 + v_k2 + v_k3 + v_kc + v_kn + v_kf;
    v_asunto := case when v_alertas > 0 then format('Cuotas de %s (%s): %s avisos de vigilancia', v_empresa, p_mes, v_alertas)
                     when v_prev is null then format('Cuotas de %s (%s): primera noche de vigilancia, sin avisos', v_empresa, p_mes)
                     when v_cambian > 0 then format('Cuotas de %s (%s): %s cambios desde ayer', v_empresa, p_mes, v_cambian)
                     else format('Cuotas de %s (%s): todo igual que ayer', v_empresa, p_mes) end;
    v_msg := case when v_alertas = 0 and v_cambian = 0 and v_prev is not null then format(E'Todo igual que ayer: %s cuotas, %s.\n', v_n, public._conta_cuota_euros(v_total))
                  else format(E'Vigilancia nocturna de las cuotas de %s para %s (noche del %s): %s clientes, %s.\n', v_empresa, v_mes_txt, to_char(p_noche, 'DD/MM/YYYY'), v_n, public._conta_cuota_euros(v_total)) end
          || v_todo
          || case when v_prev is null then E'(Primera noche: no hay noche anterior con la que comparar.)\n' else '' end
          || case when v_k1 > 0 then format(E'\nNO CUADRAN CON GOCARDLESS (%s):\n', v_k1) || v_t1 else '' end
          || case when coalesce(p_pausada, false) then E'\nSumied ya pausó las suscripciones: desde ahí manda lo aprobado y no se compara con GoCardless.\n' else '' end
          || case when v_k2 > 0 then format(E'\nCAMBIADO RESPECTO A LO APROBADO (%s):\n', v_k2) || v_t2 else '' end
          || case when v_kc > 0 then format(E'\nCAMBIADAS TRAS APROBAR (%s):\n', v_kc) || v_tc else '' end
          || case when v_kn > 0 then format(E'\nLA NOTA NO ES LO APROBADO (%s):\n', v_kn) || v_tn else '' end
          || case when v_kf > 0 then format(case when v_es_todo then E'\nQUEDAN FUERA: NO SE COBRAN NI SE FACTURAN DESDE SUMIED (%s):\n' else E'\nNOTAS PARADAS CON COBRO EN GOCARDLESS (%s):\n' end, v_kf) || v_tf else '' end
          || case when v_k3 > 0 then format(E'\nDESPUÉS DEL AVISO (%s):\n', v_k3) || v_t3 else '' end
          || case when v_cambian > 0 then format(E'\nCAMBIOS DESDE LA NOCHE DEL %s (%s):\n', to_char(v_prev, 'DD/MM/YYYY'), v_cambian) || v_tx else '' end
          || case when v_a.id is null then E'\nEl cobro de este mes aún no está aprobado.\n' else '' end
          || E'\nEste correo es interno: no ha salido nada a clientes.';
    v_id := public.encolar_alerta('cobro_vigilar', v_asunto, v_msg, 'cuotas_vigilar-' || p_company::text || '-' || to_char(p_noche, 'YYYY-MM-DD'),
                                  interval '20 hours', null, null, null, 'critico');
    return jsonb_build_object('hace', true, 'noche', p_noche, 'clientes', v_n, 'total_cent', v_total, 'avisos', v_alertas, 'cambios', v_cambian, 'correo', v_id is not null);
  end;
end $$;
revoke all on function public.conta_cuotas_vigilar_guardar(uuid, text, date, jsonb, jsonb, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.conta_cuotas_vigilar_guardar(uuid, text, date, jsonb, jsonb, boolean, jsonb) to service_role;
