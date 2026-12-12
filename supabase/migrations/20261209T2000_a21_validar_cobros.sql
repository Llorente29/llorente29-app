-- supabase/migrations/20261209T2000_a21_validar_cobros.sql
--
-- A21 · «Salida a ERP10» de noviembre de QBO (04/12): las 217 facturas ya están en ERP10; faltan los cobros, 282 asientos
-- de GoCardless y 87 por el banco y con tarjeta, preparados «por revisar» (propuestos). Para que salgan hay que validarlos,
-- y hoy solo se puede abriendo cada uno (369 veces). Julio: «hay que dar mil vueltas para hacer algo».
-- conta_x36_cobros_validar(empresa, mes, qué): valida los preparados del mes de esa tarjeta que están listos (con asiento
-- propuesto y nada pendiente), por orden de fecha, con las mismas reglas que validar uno a mano (_journal_entry_validar).
-- Por tandas que caben en el tiempo de una llamada: devuelve cuántos ha validado, cuántos quedan y los que no ha podido,
-- cada uno con su porqué; la pantalla vuelve a llamar hasta que no quede ninguno. Solo un administrador o encargado.
-- Solo añade: una función nueva. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261209T2000_a21_validar_cobros.down.sql

create or replace function public.conta_x36_cobros_validar(p_company uuid, p_mes date, p_que text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company;
  v_ini date := date_trunc('month', p_mes)::date;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month')::date;
  v_quien text;
  v_t0 timestamptz := clock_timestamp();
  v_x record;
  v_msg text;
  v_hechos int := 0;
  v_fallos jsonb := '[]'::jsonb;
  v_quedan int;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if not public.current_user_is_admin_or_manager_of(v_c.account_id) then
    raise exception 'Solo un administrador o un encargado de la cuenta valida asientos.' using errcode = '42501';
  end if;
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  if p_que not in ('gocardless', 'banco') then raise exception 'Qué cobros: gocardless o banco.' using errcode = '22023'; end if;
  v_quien := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');

  for v_x in
    select e.id, e.entry_date, x.concepto
      from (select g.entry_id, g.fecha, g.concepto from public.conta_gc_asiento g
             where p_que = 'gocardless' and g.company_id = v_c.id and g.fecha >= v_ini and g.fecha < v_fin
               and g.entry_id is not null and cardinality(g.pendiente) = 0
            union all
            select a.entry_id, a.fecha, a.concepto from public.conta_erp10_cobro_asiento a
             where p_que = 'banco' and a.company_id = v_c.id and a.fecha >= v_ini and a.fecha < v_fin
               and a.entry_id is not null and cardinality(a.pendiente) = 0) x
      join public.journal_entry e on e.id = x.entry_id and e.company_id = v_c.id and e.status = 'propuesto'
     order by e.entry_date, e.created_at, e.id
  loop
    -- Lo que cabe en una llamada (la pantalla vuelve a llamar).
    exit when clock_timestamp() - v_t0 > interval '5 seconds';
    begin
      perform public._journal_entry_validar(v_x.id, v_quien);
      v_hechos := v_hechos + 1;
    exception when others then
      get stacked diagnostics v_msg = message_text;
      v_fallos := v_fallos || jsonb_build_object('entry_id', v_x.id, 'concepto', v_x.concepto, 'porque', v_msg);
    end;
  end loop;

  select count(*) into v_quedan
    from (select g.entry_id from public.conta_gc_asiento g
           where p_que = 'gocardless' and g.company_id = v_c.id and g.fecha >= v_ini and g.fecha < v_fin
             and g.entry_id is not null and cardinality(g.pendiente) = 0
          union all
          select a.entry_id from public.conta_erp10_cobro_asiento a
           where p_que = 'banco' and a.company_id = v_c.id and a.fecha >= v_ini and a.fecha < v_fin
             and a.entry_id is not null and cardinality(a.pendiente) = 0) x
    join public.journal_entry e on e.id = x.entry_id and e.status = 'propuesto'
   where not exists (select 1 from jsonb_array_elements(v_fallos) f where (f->>'entry_id')::uuid = e.id);
  return jsonb_build_object('validados', v_hechos, 'quedan', v_quedan, 'no_pudo', v_fallos);
end $$;
revoke all on function public.conta_x36_cobros_validar(uuid, date, text, text) from public, anon;
grant execute on function public.conta_x36_cobros_validar(uuid, date, text, text) to authenticated, service_role;
