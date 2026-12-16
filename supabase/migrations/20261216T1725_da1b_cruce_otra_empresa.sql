-- supabase/migrations/20261216T1725_da1b_cruce_otra_empresa.sql
--
-- DA1b · LO QUE UN CLIENTE PAGA AL BANCO DE UNA EMPRESA POR LOS RECIBOS DEVUELTOS DE OTRA (Julio, 16/12 11:31). En una
-- cuenta con dos empresas que cobran por GoCardless, un cliente puede pagar por transferencia al banco de una (A) lo que
-- se le devolvió en la otra (B). K14 casa ese cobro en A como cobro del mes de A (y A lo factura, como hasta hoy), pero en
-- B la cuota seguía devuelta: B se lo reclamaba. Regla de Julio: lo cobrado y facturado en A deja de ser deuda en B; cómo
-- se arreglan A y B con ese dinero no es cosa de Sumied.
--
--   1. AÑADE a conta_gc_cobro_otra_via la columna movement_id (admite vacío): el movimiento del banco de la otra empresa
--      que la paga. Con ella, la fila es del cruce automático; sin ella, la apuntó una persona.
--   2. AÑADE conta_cruce_otra_empresa(p_company): para cada cobro del banco de la empresa casado a un cliente, entero de
--      cobro del mes (no paga recibos propios ni una factura ya hecha), busca las cuotas devueltas de ese cliente en las
--      OTRAS empresas de la cuenta, desde el 01/11/2026, devueltas antes del cobro y sin pagar, de la más antigua a la más
--      nueva; si unas cuantas seguidas suman JUSTO el cobro (solas o con su recargo de 2,00 € cada una), quedan pagadas
--      «por otra vía» en su empresa (conta_gc_cobro_otra_via, con el movimiento). Nunca por aproximación. Lo que deja de
--      encajar (el cobro se descasó o cambió de cliente) se quita; lo apuntado por una persona no se toca. La llama K14 al
--      acabar cada pasada (porBancoBd.ts), en la app y en el servidor. Los disparadores e9f rehacen los recibos de B.
--
-- No cambia ninguna fila al aplicarse ni manda nada a nadie. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T1725_da1b_cruce_otra_empresa.down.sql

alter table public.conta_gc_cobro_otra_via add column if not exists movement_id uuid;
comment on column public.conta_gc_cobro_otra_via.movement_id is 'DA1b (16/12): el cobro del banco de OTRA empresa de la cuenta que paga esta cuota (cruce automático, conta_cruce_otra_empresa). Vacío: lo apuntó una persona.';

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

  -- Lo de este cruce que ya no encaja, fuera (solo lo suyo: con un movimiento de esta empresa).
  with fuera as (
    delete from public.conta_gc_cobro_otra_via ov
     where ov.movement_id is not null and ov.account_id = v_c.account_id and ov.company_id <> p_company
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
