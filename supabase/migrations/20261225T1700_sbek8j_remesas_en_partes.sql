-- supabase/migrations/20261225T1700_sbek8j_remesas_en_partes.sql
--
-- BAN3 · Revisar el banco de un autónomo en estimación: dos fallos vistos al conciliar el 4T de 2026.
--   1 · Una factura del mes que se cobra en varias remesas de GoCardless solo dejaba casar la primera: las demás se saltaban diciendo que su cobro «no tiene
--       una factura en el libro». Ahora se casan todas mientras los cobros de esa factura no pasen de su total. Con un movimiento que no es una remesa, como antes.
--   2 · La factura mensual de GoCardless se buscaba por el nombre escrito en la factura, y las que se leen del PDF lo llevan en la ficha del proveedor: no se
--       encontraba, y sus comisiones salían «Por aprobar» estando ya en el libro. Aprobarlas las habría contado dos veces.
-- Misma firma y mismos permisos. Ninguna fila.
-- cambia: public.conta_banco_est_remesas_casar · prueba: supabase/staging/sql/20261225_sbek8j_banco_anny_prueba.sql
-- cambia: public._conta_banco_est_factura_gc · prueba: supabase/staging/sql/20261225_sbek8j_banco_anny_prueba.sql
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261225T1700_sbek8j_remesas_en_partes.down.sql

select public._respaldar_funcion('public.conta_banco_est_remesas_casar(uuid,jsonb)', '20261225T1700_sbek8j');
select public._respaldar_funcion('public._conta_banco_est_factura_gc(uuid,date)', '20261225T1700_sbek8j');

create or replace function public.conta_banco_est_remesas_casar(p_company uuid, p_casar jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  x record;
  m public.bank_movement;
  p public.conta_gc_payout;
  v_ids uuid[];
  v_cobros int;
  v_con int;
  v_dia text;
  n_casadas int := 0;
  n_comisiones int := 0;
  v_saltadas jsonb := '[]'::jsonb;
  v_motivo text;
begin
  if p_casar is null or jsonb_typeof(p_casar) <> 'array' then raise exception 'No hay remesas que casar.' using errcode = '22023'; end if;
  for x in select value from jsonb_array_elements(p_casar) loop
    v_motivo := null;
    select * into m from public.bank_movement
     where id = nullif(x.value ->> 'movimiento', '')::uuid and company_id = p_company and account_id = v_account for update;
    select * into p from public.conta_gc_payout where company_id = p_company and account_id = v_account and gc_id = x.value ->> 'payout' for update;
    if m.id is null then v_motivo := 'ese movimiento no es de esta empresa';
    elsif p.gc_id is null then v_motivo := 'esa remesa de GoCardless no es de esta empresa';
    elsif exists (select 1 from public.conta_banco_revision v where v.movement_id = m.id) then v_motivo := 'ya está revisado';
    elsif m.amount <= 0 or m.status = 'posible_repetido' then v_motivo := 'no es un abono que se revise';
    elsif coalesce(p.estado, '') <> 'paid' or coalesce(p.moneda, '') <> 'EUR' or p.llegada is null then v_motivo := 'la remesa no está pagada en euros';
    elsif round(p.importe, 2) <> round(m.amount, 2) then
      v_motivo := format('GoCardless abonó %s y el movimiento es de %s', public._conta_banco_est_eur(p.importe), public._conta_banco_est_eur(m.amount));
    elsif abs(p.llegada - m.op_date) > 4 then v_motivo := format('la remesa llegaba el %s, a más de 4 días', to_char(p.llegada, 'DD/MM'));
    elsif exists (select 1 from public.conta_banco_revision v where v.company_id = p_company and v.gc_payout_id = p.gc_id and v.estado = 'casado') then
      v_motivo := 'esa remesa ya está casada con otro movimiento';
    elsif exists (select 1 from public.bank_match b where b.id = p.match_id and b.status = 'vivo' and b.movement_id <> m.id) then
      v_motivo := 'Bancos ya casó esa remesa con otro movimiento';
    elsif exists (select 1 from public.bank_match b where b.movement_id = m.id and b.status = 'vivo' and b.id is distinct from p.match_id) then
      v_motivo := 'Bancos ya casó este movimiento con otra cosa';
    end if;
    if v_motivo is null then
      -- Las facturas emitidas (en el libro) de sus cobros, sin las que ya estén casadas con otro movimiento.
      select count(distinct g.gc_id), count(distinct g.gc_id) filter (where ci.id is not null), array_agg(distinct ci.id) filter (where ci.id is not null)
        into v_cobros, v_con, v_ids
        from public.conta_gc_cobro g
        left join public.conta_gc_cobro_factura f on f.company_id = g.company_id and f.gc_id = g.gc_id
        left join public.customer_invoice ci on ci.id = f.invoice_id and ci.company_id = p_company and ci.account_id = v_account and ci.status = 'emitida'
             -- BAN3: una factura del mes puede cobrarse en varias remesas. Con otro movimiento que no es una remesa sigue sin valer; con
             -- otra remesa vale mientras los cobros de esa factura en las remesas casadas, y en esta, no pasen de su total.
             and not exists (select 1 from public.conta_banco_revision z where z.company_id = p_company and z.documento = 'emitida' and z.documento_ids @> array[ci.id] and z.estado = 'casado'
                  and (z.gc_payout_id is null
                       or (select coalesce(sum(g2.importe), 0) from public.conta_gc_cobro_factura f2 join public.conta_gc_cobro g2 on g2.company_id = f2.company_id and g2.gc_id = f2.gc_id
                            where f2.company_id = p_company and f2.invoice_id = ci.id and g2.devuelto_el is null and coalesce(g2.estado, '') not in ('charged_back', 'failed', 'cancelled')
                              and (g2.payout_gc_id = p.gc_id or exists (select 1 from public.conta_banco_revision z2 where z2.company_id = p_company and z2.estado = 'casado' and z2.gc_payout_id = g2.payout_gc_id)))
                          > ci.total + 0.005))
       where g.company_id = p_company and g.account_id = v_account and g.payout_gc_id = p.gc_id;
      if coalesce(cardinality(v_ids), 0) = 0 then
        v_motivo := case when coalesce(v_cobros, 0) = 0 then 'la remesa no tiene cobros leídos de GoCardless'
                         when v_cobros = 1 then 'su único cobro no tiene una factura en el libro'
                         else format('ninguno de sus %s cobros tiene una factura en el libro', v_cobros) end;
      end if;
    end if;
    if v_motivo is not null then
      v_saltadas := v_saltadas || jsonb_build_object('movimiento', x.value ->> 'movimiento', 'payout', x.value ->> 'payout', 'porque', v_motivo);
      continue;
    end if;
    v_dia := to_char(p.llegada, 'DD/MM');
    insert into public.conta_banco_revision (movement_id, account_id, company_id, estado, salida, fuente, documento, documento_ids, gc_payout_id, porque, quien_nombre)
    values (m.id, v_account, p_company, 'casado', 'factura', 'sumied', 'emitida', v_ids, p.gc_id,
      format('Remesa de GoCardless del %s · %s %s de facturas que ya están en el libro', v_dia, v_con, case when v_con = 1 then 'cobro' else 'cobros' end), 'Sumied');
    n_casadas := n_casadas + 1;
    if coalesce(p.comision, 0) > 0 then
      insert into public.conta_banco_comision (account_id, company_id, movement_id, gc_payout_id, fecha, importe, grupo, concepto, porque)
      values (v_account, p_company, m.id, p.gc_id, p.llegada, p.comision, '21', 'Comisión GoCardless · remesa ' || v_dia,
        format('GoCardless se quedó %s de la remesa del %s (abonó %s). Comisión del cobro: gasto financiero, grupo 21. No entra en el libro hasta que alguien la apruebe.',
          public._conta_banco_est_eur(p.comision), v_dia, public._conta_banco_est_eur(p.importe)))
      on conflict (movement_id) do nothing;
      if found then n_comisiones := n_comisiones + 1; end if;
    end if;
  end loop;
  return jsonb_build_object('casadas', n_casadas, 'comisiones', n_comisiones, 'saltadas', v_saltadas,
    'texto', format('%s %s de GoCardless %s con sus cobros (las facturas ya están en el libro) y %s %s por aprobar.',
      n_casadas, case when n_casadas = 1 then 'remesa' else 'remesas' end, case when n_casadas = 1 then 'casada' else 'casadas' end,
      n_comisiones, case when n_comisiones = 1 then 'comisión' else 'comisiones' end));
end $$;

create or replace function public._conta_banco_est_factura_gc(p_company uuid, p_mes date)
returns public.supplier_invoice language sql stable security definer set search_path = public as $$
  select s.* from public.supplier_invoice s
   where s.company_id = p_company and s.account_id = (select account_id from public.company where id = p_company)
     and s.discarded_at is null and coalesce(s.status, '') not in ('anulada', 'descartada') and coalesce(s.doc_kind, '') <> 'credit_note'
     -- BAN3: las leídas del PDF traen el nombre en la ficha del proveedor, no en la factura.
     and (upper(coalesce(s.issuer_name, '')) ~ 'GO ?CARDLESS'
          or exists (select 1 from public.supplier p where p.id = s.supplier_id and p.account_id = s.account_id and upper(coalesce(p.name, '')) ~ 'GO ?CARDLESS'))
     and s.invoice_date >= (date_trunc('month', p_mes) + interval '1 month')::date and s.invoice_date < (date_trunc('month', p_mes) + interval '2 month')::date
   order by exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = s.id) desc, s.invoice_date desc, s.id
   limit 1
$$;
