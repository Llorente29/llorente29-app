-- supabase/migrations/20261217T1100_5hctz5_cobro_otra_empresa.sql
--
-- 5hctz5 · «COBRADO POR OTRA VÍA» CON UN MOVIMIENTO DEL BANCO DE OTRA EMPRESA DE LA CUENTA (Julio, 17/12). Un cliente de una
-- empresa (A, la de los recibos de GoCardless) paga por transferencia al banco de otra empresa de la misma cuenta (B). El
-- cruce automático (DA1b, conta_cruce_otra_empresa) solo lo casa si el cobro suma JUSTO lo devuelto; si no (paga también
-- deuda de antes, o de más), la persona no podía casarlo desde la pantalla: la lista solo traía el banco de A.
-- Regla de Julio (16/12 11:31): lo que B cobró (y factura) deja de ser deuda en A; cómo se arreglan A y B con ese dinero no
-- es cosa de Sumied.
--
--   1. AÑADE conta_cobro_otra_empresa(p_company, p_movement, p_party, p_gc_ids): con el movimiento de B ya casado a ese
--      cliente (conta_banco_cobro_decidir + K14 de B, como hoy), da por pagadas «por otra vía» en A las cuotas devueltas
--      elegidas (conta_gc_cobro_otra_via, con el movimiento y la persona). Solo si son de A, de ese cliente, devueltas y
--      sin pagar por otra cosa, y si caben en lo que el movimiento deja como cobro del mes de B (no paga recibos ni
--      facturas de B). Los disparadores e9f rehacen los recibos de A.
--   2. CAMBIA en caliente conta_cruce_otra_empresa (misma firma): lo que casó una persona (movimiento y persona) no lo
--      quita el cruce automático, y un cobro casado por una persona no lo vuelve a repartir.
--
-- cambia: public.conta_cruce_otra_empresa(uuid) · prueba: supabase/staging/sql/20261217_5hctz5_cobro_otra_empresa_prueba.sql
--
-- No cambia ninguna fila al aplicarse ni manda nada a nadie. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261217T1100_5hctz5_cobro_otra_empresa.down.sql

create or replace function public.conta_cobro_otra_empresa(p_company uuid, p_movement uuid, p_party uuid, p_gc_ids text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_a public.company;
  v_b public.company;
  v_m public.conta_banco_cobro;
  v_libre int;
  v_usado int;
  v_suma int := 0;
  v_n int := 0;
  g record;
  v_quien text;
  v_de_b text;
  v_cliente text;
begin
  -- Las dos empresas: la de los recibos y la del banco, de la misma cuenta y con quien casa los cobros del banco.
  v_a := public._conta_banco_cobro_empresa(p_company);
  select * into v_m from public.conta_banco_cobro where movement_id = p_movement;
  if v_m.movement_id is null then raise exception 'Ese movimiento del banco no está.' using errcode = 'P0002'; end if;
  v_b := public._conta_banco_cobro_empresa(v_m.company_id);
  if v_b.account_id <> v_a.account_id then raise exception 'Ese movimiento es de otra cuenta.' using errcode = 'P0002'; end if;
  if v_b.id = v_a.id then raise exception 'Ese movimiento es del banco de esta misma empresa: se casa como siempre.' using errcode = '22023'; end if;
  if coalesce(cardinality(p_gc_ids), 0) = 0 then raise exception 'Di qué cuotas paga.' using errcode = '22023'; end if;
  v_de_b := coalesce(nullif(btrim(v_b.trade_name), ''), nullif(btrim(v_b.legal_name), ''), 'la otra empresa');
  select coalesce(nullif(btrim(p.name), ''), 'este cliente') into v_cliente from public.party p where p.id = p_party and p.account_id = v_a.account_id;
  if v_cliente is null then raise exception 'Ese cliente no está en esta cuenta.' using errcode = 'P0002'; end if;
  if v_m.estado <> 'casado' or v_m.party_id is distinct from p_party then
    raise exception 'El movimiento del % de % no está casado con % en %: no se ha apuntado nada.',
      to_char(v_m.fecha, 'DD/MM'), public._conta_gestoria_euros(v_m.importe), v_cliente, v_de_b using errcode = '22023';
  end if;
  if coalesce(cardinality(v_m.paga_facturas), 0) > 0 then
    raise exception 'El movimiento del % paga facturas ya hechas de % (%): no paga cuotas de aquí.',
      to_char(v_m.fecha, 'DD/MM'), v_de_b, array_to_string(v_m.paga_facturas, ', ') using errcode = '22023';
  end if;
  -- Lo libre: lo que K14 dejó como cobro del mes de B, menos lo que una persona ya casó con él en otras cuotas. Lo que
  -- hubiera puesto el cruce automático con este movimiento no cuenta: decide la persona (se quita abajo).
  v_libre := round(coalesce(v_m.cobro, 0) * 100)::int;
  select coalesce(sum(round(c.importe * 100)), 0)::int into v_usado
    from public.conta_gc_cobro_otra_via o
    join public.conta_gc_cobro c on c.company_id = o.company_id and c.gc_id = o.gc_id
   where o.movement_id = p_movement and o.quien is not null and not (o.company_id = p_company and o.gc_id = any (p_gc_ids));

  for g in
    select i.gc_id, round(c.importe * 100)::int cent, c.estado, c.fecha, k.party_id,
           (select o.movement_id from public.conta_gc_cobro_otra_via o where o.company_id = p_company and o.gc_id = i.gc_id) ov_mov,
           exists (select 1 from public.conta_gc_cobro_otra_via o where o.company_id = p_company and o.gc_id = i.gc_id) ov_hay,
           exists (select 1 from public._conta_cuota_devuelta_pagada(p_company, i.gc_id) x where x.por <> 'otra_via') pagada
      from (select distinct unnest(p_gc_ids) gc_id) i
      left join public.conta_gc_cobro c on c.company_id = p_company and c.gc_id = i.gc_id
      left join public.conta_gc_mandato md on md.company_id = c.company_id and md.gc_id = c.mandato_gc_id
      left join public.conta_gc_cliente k on k.company_id = c.company_id and k.gc_id = md.gc_cliente_id
  loop
    if g.cent is null then raise exception 'La cuota % no es de esta empresa.', g.gc_id using errcode = 'P0002'; end if;
    if g.estado not in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled') then
      raise exception 'La cuota del % de % no está devuelta en GoCardless.', to_char(g.fecha, 'DD/MM'), public._conta_gestoria_euros(g.cent::numeric / 100) using errcode = '22023';
    end if;
    if g.party_id is distinct from p_party then raise exception 'La cuota del % no es de %.', to_char(g.fecha, 'DD/MM'), v_cliente using errcode = '22023'; end if;
    if g.pagada or (g.ov_hay and g.ov_mov is distinct from p_movement) then
      raise exception 'La cuota del % de % ya está pagada por otra vía.', to_char(g.fecha, 'DD/MM'), public._conta_gestoria_euros(g.cent::numeric / 100) using errcode = '22023';
    end if;
    v_suma := v_suma + g.cent; v_n := v_n + 1;
  end loop;
  if v_suma > v_libre - v_usado then
    raise exception 'El movimiento del % (%) deja % libres en % y las cuotas suman %: no se ha apuntado nada.',
      to_char(v_m.fecha, 'DD/MM'), public._conta_gestoria_euros(v_m.importe), public._conta_gestoria_euros(greatest(v_libre - v_usado, 0)::numeric / 100),
      v_de_b, public._conta_gestoria_euros(v_suma::numeric / 100) using errcode = '22023';
  end if;

  v_quien := coalesce(nullif(btrim(public.conta_nombre_actor()), ''), 'Una persona');
  -- Lo que el cruce automático puso con este movimiento en otras cuotas, fuera: el movimiento ya lo ha repartido una persona.
  delete from public.conta_gc_cobro_otra_via o
   where o.movement_id = p_movement and o.quien is null and not (o.company_id = p_company and o.gc_id = any (p_gc_ids));
  -- Si el cruce automático ya la había puesto con este mismo movimiento, pasa a ser de la persona (el cruce ya no la toca).
  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota, quien, quien_name, movement_id)
  select p_company, i.gc_id, v_a.account_id, 'transferencia', v_m.fecha,
         format('Pagado en el banco de %s el %s (%s): lo factura %s. Lo casó %s desde «Cobrado por otra vía».', v_de_b,
                to_char(v_m.fecha, 'DD/MM/YYYY'), public._conta_gestoria_euros(v_m.importe), v_de_b, v_quien),
         auth.uid(), v_quien, p_movement
    from (select distinct unnest(p_gc_ids) gc_id) i
  on conflict (company_id, gc_id) do update set via = excluded.via, fecha = excluded.fecha, nota = excluded.nota, quien = excluded.quien,
         quien_name = excluded.quien_name, movement_id = excluded.movement_id, cuando = now();

  return jsonb_build_object('cuotas', v_n, 'cent', v_suma, 'empresa', v_de_b, 'fecha', v_m.fecha, 'importe_cent', round(v_m.importe * 100)::int,
    'frase', format('%s: %s %s por %s con el movimiento del %s de %s del banco de %s. Lo factura %s; aquí no se hace factura.',
      v_cliente, v_n, case v_n when 1 then 'cuota pagada' else 'cuotas pagadas' end, public._conta_gestoria_euros(v_suma::numeric / 100),
      to_char(v_m.fecha, 'DD/MM'), public._conta_gestoria_euros(v_m.importe), v_de_b, v_de_b));
end $$;
revoke all on function public.conta_cobro_otra_empresa(uuid, uuid, uuid, text[]) from public, anon;
grant execute on function public.conta_cobro_otra_empresa(uuid, uuid, uuid, text[]) to authenticated, service_role;

-- ── 2 · El cruce automático respeta lo que casó una persona (misma firma; la de antes, guardada byte a byte) ────────────
select public._respaldar_funcion('public.conta_cruce_otra_empresa(uuid)', '20261217T1100_5hctz5_cobro_otra_empresa');
create or replace function public.conta_cruce_otra_empresa(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company;
  v_desde constant date := date '2026-11-01';
  v_recargo constant int := 200;
  b record;
  d record;
  v_suma int;
  v_n int;
  v_ids text[];
  v_cias uuid[];
  v_hecho boolean;
  v_quitados int := 0;
  v_puestos int := 0;
  v_quiero jsonb := '[]'::jsonb;
  v_empresa text;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not (auth.role() = 'service_role' or public.belongs_to_account(v_c.account_id)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  v_empresa := coalesce(nullif(btrim(v_c.trade_name), ''), nullif(btrim(v_c.legal_name), ''), 'otra empresa');
  -- Lo que encaja hoy: por cada cobro entero de cobro del mes, el tramo de cuotas devueltas de otra empresa que suma justo.
  for b in
    select x.movement_id, x.fecha, x.party_id, round(x.importe * 100)::int cent
      from public.conta_banco_cobro x
     where x.company_id = p_company and x.estado = 'casado' and x.party_id is not null and x.fecha >= v_desde
       and x.via in ('transferencia', 'traspaso', 'bizum', 'cajero') and coalesce(x.recargo, 0) = 0
       and coalesce(cardinality(x.paga_facturas), 0) = 0
       and not exists (select 1 from public.conta_banco_cobro_recibo r where r.company_id = x.company_id and r.movement_id = x.movement_id)
       -- 5hctz5 (17/12) · Un cobro que una persona ya ha casado con cuotas de otra empresa es suyo: el cruce no lo reparte.
       and not exists (select 1 from public.conta_gc_cobro_otra_via p where p.movement_id = x.movement_id and p.quien is not null)
     order by x.fecha, x.movement_id
  loop
    v_suma := 0; v_n := 0; v_ids := '{}'; v_cias := '{}'; v_hecho := false;
    for d in
      select g.company_id, g.gc_id, round(g.importe * 100)::int cent
        from public.conta_gc_cobro g
        join public.company o on o.id = g.company_id and o.account_id = v_c.account_id and o.id <> p_company
        join public.conta_gc_mandato md on md.company_id = g.company_id and md.gc_id = g.mandato_gc_id
        join public.conta_gc_cliente k on k.company_id = g.company_id and k.gc_id = md.gc_cliente_id and k.party_id = b.party_id
       where g.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled') and g.importe > 0
         and g.fecha >= v_desde and coalesce(g.devuelto_el, g.fecha) <= b.fecha
         -- Sin pagar por otra cosa (lo que puso este mismo cruce con este cobro sí vale: se vuelve a encontrar igual).
         and not exists (select 1 from public.conta_gc_cobro_otra_via ov where ov.company_id = g.company_id and ov.gc_id = g.gc_id
                          and ov.movement_id is distinct from b.movement_id)
         and not exists (select 1 from public.conta_banco_cobro_recibo br where br.company_id = g.company_id and br.gc_id = g.gc_id)
         -- Ni puesta ya por otro cobro de esta pasada.
         and not exists (select 1 from jsonb_array_elements(v_quiero) q where q->>'gc_id' = g.gc_id and (q->>'company_id')::uuid = g.company_id)
       order by coalesce(g.devuelto_el, g.fecha), g.fecha, g.gc_id
    loop
      v_suma := v_suma + d.cent; v_n := v_n + 1; v_ids := v_ids || d.gc_id; v_cias := v_cias || d.company_id;
      if v_suma = b.cent or v_suma + v_n * v_recargo = b.cent then v_hecho := true; exit; end if;
      if v_suma > b.cent then exit; end if;
    end loop;
    if v_hecho then
      for i in 1 .. v_n loop
        v_quiero := v_quiero || jsonb_build_object('company_id', v_cias[i], 'gc_id', v_ids[i], 'movement_id', b.movement_id, 'fecha', b.fecha, 'cent', b.cent);
      end loop;
    end if;
  end loop;

  -- Lo de este cruce que ya no encaja, fuera (solo lo suyo: con un movimiento de esta empresa y sin persona; 5hctz5: lo que
  -- casó una persona desde «Cobrado por otra vía» lleva movimiento y persona, y se queda).
  with fuera as (
    delete from public.conta_gc_cobro_otra_via ov
     where ov.movement_id is not null and ov.quien is null and ov.account_id = v_c.account_id and ov.company_id <> p_company
       and exists (select 1 from public.bank_movement m where m.id = ov.movement_id and m.company_id = p_company)
       and not exists (select 1 from jsonb_array_elements(v_quiero) q
                        where q->>'gc_id' = ov.gc_id and (q->>'company_id')::uuid = ov.company_id and (q->>'movement_id')::uuid = ov.movement_id)
    returning 1)
  select count(*) into v_quitados from fuera;

  -- Lo que encaja, dentro (si una persona ya lo apuntó, se queda lo suyo).
  with dentro as (
    insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota, quien, quien_name, movement_id)
    select (q->>'company_id')::uuid, q->>'gc_id', v_c.account_id, 'transferencia', (q->>'fecha')::date,
           format('Pagado en el banco de %s el %s (%s, con lo de sus otras cuotas y el recargo): lo factura %s.', v_empresa,
                  to_char((q->>'fecha')::date, 'DD/MM/YYYY'), public._conta_gestoria_euros((q->>'cent')::numeric / 100), v_empresa),
           null, 'Cruce del banco', (q->>'movement_id')::uuid
      from jsonb_array_elements(v_quiero) q
    on conflict (company_id, gc_id) do nothing
    returning 1)
  select count(*) into v_puestos from dentro;

  return jsonb_build_object('cuotas', jsonb_array_length(v_quiero), 'nuevas', v_puestos, 'quitadas', v_quitados,
    'frase', format('Cruce con las otras empresas: %s cuotas pagadas en el banco de %s (%s nuevas, %s quitadas).', jsonb_array_length(v_quiero), v_empresa, v_puestos, v_quitados));
end $$;
revoke all on function public.conta_cruce_otra_empresa(uuid) from public, anon;
grant execute on function public.conta_cruce_otra_empresa(uuid) to authenticated, service_role;

