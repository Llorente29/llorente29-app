-- supabase/migrations/20261222T1700_jus1_parte_fiscal.sql
--
-- JUS1 · EL PARTE FISCAL DE JUSTO (Julio, 22/12: «hay que hacer todo el trabajo del despacho»). Los impuestos que hay que mover hoy, para
-- aprobarlos en lotes. Hacerlo va por las funciones de siempre (conta_crm_tarea_crear, conta_crm_obligacion_marcar). SOLO LEE, con la sesión
-- de la persona (SECURITY INVOKER: sus permisos). No presenta nada ni calcula cuotas.
--   modelos · cada modelo de cada cliente que vence en 30 días o ya venció y sigue sin presentar, con quien lleva lo fiscal del cliente y con
--   la tarea de Justo que ya lo cubre, si la hay (se reconoce por el título: «Fiscal · … 303 4T 2026»).  notificaciones · las que están por
--   abrir o contestar con el plazo encima (10 días) o pasado, sin tarea abierta.  sin_modelos · clientes a los que no se les ha apuntado
--   ningún modelo: de esos Justo no puede vigilar nada, y se dice.  subiendo · clientes que aún se suben de ERP10.
-- Los plazos se calculan una vez por modelo y periodo, no por cliente: con 500 clientes cuesta lo mismo que con cinco.
-- Solo AÑADE una función. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261222T1700_jus1_parte_fiscal.down.sql

create or replace function public.conta_crm_agente_fiscal_base(p_cuenta uuid) returns jsonb
-- Sin JIT: compilar la consulta tardaba más que hacerla (con 500 clientes, 3,4 s de 4,5).
language plpgsql stable security invoker set search_path = public set jit = off as $$
declare v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  return (
    with clientes as materialized (
      select p.id, btrim(p.name) nombre, p.tax_id from public.party p
       where p.account_id = p_cuenta and p.archived_at is null
         and (exists (select 1 from public.conta_crm_cliente_estado e where e.account_id = p_cuenta and e.party_id = p.id)
              or exists (select 1 from public.party_role r where r.party_id = p.id and r.account_id = p_cuenta and r.role = 'customer'))
    ), suyos as materialized (
      select m.party_id, m.form_code, m.cadence, m.valid_from from public.conta_crm_cliente_modelo m join clientes c on c.id = m.party_id where m.account_id = p_cuenta and m.valid_to is null
    ), calendario as materialized (
      select f.form_code, f.cadence, e.ejercicio, per.periodo, x.presentacion, x.domiciliacion, x.estado plazo,
             (make_date(e.ejercicio, public.conta_impuesto_fin_periodo(f.cadence, per.periodo), 1) + interval '1 month - 1 day')::date acaba,
             f.form_code || ' ' || case when per.periodo = '0A' then 'año' when per.periodo ~ '^\d\d$' then 'mes ' || per.periodo else per.periodo end || ' ' || e.ejercicio clave
        from (select distinct form_code, cadence from suyos) f
        cross join generate_series(extract(year from v_hoy)::int - 1, extract(year from v_hoy + 30)::int) e(ejercicio)
        cross join lateral public._conta_crm_periodos(f.cadence) per(periodo)
        cross join lateral public.conta_crm_plazo(f.form_code, f.cadence, e.ejercicio, per.periodo) x
    ), tareas as materialized (
      select t.party_id, t.titulo, t.hecha_at, t.hecha_at is null and t.estado not in ('hecha', 'cancelada') abierta
        from public.conta_crm_tarea t where t.account_id = p_cuenta and t.archivado_at is null and t.titulo like 'Fiscal · %'
    ), pendientes as (
      select s.party_id, k.*, coalesce(o.estado, 'pendiente') estado,
             (select jsonb_build_object('abierta', bool_or(t.abierta), 'hecha_el', max((t.hecha_at at time zone 'Europe/Madrid')::date)) from tareas t
               -- La clave entera, no el principio de otra: «303 1T 2026» no está en «303 1T 20265».
               where t.party_id = s.party_id and t.titulo ~ ('(^|[ ,])' || k.clave || '($|,)') having count(*) > 0) tarea
        from suyos s join calendario k on k.form_code = s.form_code and k.cadence = s.cadence and k.acaba >= s.valid_from
        left join public.conta_crm_cliente_modelo_periodo o on o.account_id = p_cuenta and o.party_id = s.party_id and o.form_code = k.form_code and o.ejercicio = k.ejercicio and o.periodo = k.periodo
       where k.presentacion <= v_hoy + 30 and coalesce(o.estado, 'pendiente') in ('pendiente', 'preparada')
    ), subida as (
      select upper(regexp_replace(i.nif, '[^A-Za-z0-9]', '', 'g')) nif, bool_or(i.estado = 'importada') hecha, (array_agg(i.estado order by i.creado_en desc))[1] ultima
        from public.conta_erp10_empresa_importada i where i.account_id = p_cuenta and nullif(btrim(i.nif), '') is not null group by 1
    )
    select jsonb_build_object(
      'modelos', coalesce((
        select jsonb_agg(jsonb_build_object('party_id', c.id, 'cliente', c.nombre, 'para', q.user_id, 'para_nombre', public._conta_crm_persona_nombre(p_cuenta, q.user_id), 'modelos', g.modelos) order by g.primero, c.nombre)
          from (select n.party_id, min(n.presentacion) primero,
                       jsonb_agg(jsonb_build_object('clave', n.clave, 'modelo', n.form_code, 'ejercicio', n.ejercicio, 'periodo', n.periodo, 'presentacion', n.presentacion, 'domiciliacion', n.domiciliacion,
                                                    'confirmado', n.plazo = 'confirmado', 'preparada', n.estado = 'preparada', 'tarea', n.tarea) order by n.presentacion, n.form_code) modelos
                  from pendientes n group by n.party_id) g
          join clientes c on c.id = g.party_id
          left join lateral public.conta_crm_responsable_de(p_cuenta, c.id, 'fiscal') q on true), '[]'),
      'notificaciones', coalesce((
        select jsonb_agg(jsonb_build_object('id', n.id, 'party_id', p.id, 'cliente', p.name, 'organismo', n.organismo, 'asunto', n.asunto, 'abierta', n.estado = 'abierta', 'hasta', n.hasta,
                                            'para', coalesce(n.responsable_id, q.user_id), 'para_nombre', public._conta_crm_persona_nombre(p_cuenta, coalesce(n.responsable_id, q.user_id))) order by n.hasta)
          from (select x.*, case when x.estado = 'abierta' then x.plazo_hasta else (x.abrir_hasta at time zone 'Europe/Madrid')::date end hasta
                  from public.conta_cyn_notificacion x where x.account_id = p_cuenta and x.estado in ('sin_abrir', 'abierta')) n
          join public.party p on p.id = n.party_id and p.account_id = p_cuenta
          left join lateral public.conta_crm_responsable_de(p_cuenta, p.id, 'fiscal') q on true
         where n.hasta <= v_hoy + 10
           and not exists (select 1 from public.conta_crm_tarea t where t.id = n.tarea_id and t.account_id = p_cuenta and t.hecha_at is null and t.archivado_at is null and t.estado not in ('hecha', 'cancelada'))
           and not exists (select 1 from tareas t where t.party_id = n.party_id and t.abierta and t.titulo = left('Fiscal · Notificación de ' || n.organismo || ': ' || n.asunto, 200))), '[]'),
      'clientes', (select count(*) from clientes),
      'sin_modelos', coalesce((select jsonb_agg(jsonb_build_object('party_id', c.id, 'cliente', c.nombre) order by c.nombre) from clientes c where not exists (select 1 from suyos s where s.party_id = c.id)), '[]'),
      'subiendo', coalesce((
        select jsonb_agg(c.id) from clientes c join subida s on s.nif = upper(regexp_replace(c.tax_id, '[^A-Za-z0-9]', '', 'g')) where s.ultima = 'importando' or not s.hecha), '[]')));
end $$;
comment on function public.conta_crm_agente_fiscal_base(uuid) is 'JUS1 · Para el parte fiscal de Justo: los modelos que vencen en 30 días o van tarde, las notificaciones con el plazo encima y los clientes sin modelos apuntados. Solo lee, con los permisos de quien mira.';
revoke all on function public.conta_crm_agente_fiscal_base(uuid) from public, anon;
grant execute on function public.conta_crm_agente_fiscal_base(uuid) to authenticated;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
