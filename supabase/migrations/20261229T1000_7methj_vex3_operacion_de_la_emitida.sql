-- supabase/migrations/20261229T1000_7methj_vex3_operacion_de_la_emitida.sql
-- cambia: _conta_traer_seguir, conta_traer_dar_por_bueno, _conta_traer_lo_nuevo, conta_vat_book_desde_asiento · prueba: supabase/staging/sql/20261229_7methj_vex3_operacion_de_la_emitida_prueba.sql
--
-- VEX3 · LA VENTA SIN I.V.A. TRAÍDA DE ERP10 VA AL LIBRO CON SU OPERACIÓN, Y ASÍ A SU CASILLA DEL 303.
--   · ERP10 dice en cada factura qué es: inversión del sujeto pasivo (su 303 la pone en la [122]) o intracomunitaria ([59]). Hasta ahora, todas entraban como exentas, sin casilla, o se
--     quedaban fuera del libro. Julio, 29/12: «La 122, como está en Cegid».
--   · El programa la manda con la factura («operacionIva»: S2 o E5) y aquí se guarda donde ya se guarda la de una factura hecha en Sumied: verifactu_operacion.
--   · Las cuatro funciones llevan su respaldo y solo cambian en un trozo cada una. Lo que venga sin operación entra como hasta ahora. Esta migración no toca ninguna fila.
-- Vuelta atrás: supabase/vuelta-atras/20261229T1000_7methj_vex3_operacion_de_la_emitida.down.sql
set local lock_timeout = '10s';

/* La operación de una emitida traída: la guarda y, si su asiento ya está en el libro como exento (al dar por buena una carga se valida antes de que exista la factura), la pone en él. */
create or replace function public._conta_traer_operacion(p_factura uuid, p_operacion text) returns void language plpgsql security definer set search_path = public as $$
declare v_i public.customer_invoice;
begin
  if p_operacion is null then return; end if;
  if p_operacion not in ('S2', 'E5') then raise exception 'La operación «%» no se conoce.', p_operacion using errcode = '23514'; end if;
  select * into v_i from public.customer_invoice where id = p_factura and origin = 'traida';
  if v_i.id is null then raise exception 'Esa factura no está o no es traída.' using errcode = 'P0002'; end if;
  insert into public.verifactu_operacion (invoice_id, account_id, company_id, calificacion, exenta, clave_regimen, updated_by_name)
  values (v_i.id, v_i.account_id, v_i.company_id, case when p_operacion = 'S2' then 'S2' end, case when p_operacion = 'E5' then 'E5' end, '01', coalesce(v_i.created_by_name, 'ERP10 (traída)'))
  on conflict (invoice_id) do nothing;
  update public.vat_book_entry v set qualification = o.calificacion, exempt_cause = o.exenta, operation_key = o.clave_regimen, updated_at = now()
    from public.verifactu_operacion o
   where o.invoice_id = v_i.id and v.entry_id = v_i.entry_id and v.company_id = v_i.company_id and v.book = 'issued' and v.exempt_cause = 'E1' and v.tax_amount = 0 and v.voided_at is null;
end $$;
revoke all on function public._conta_traer_operacion(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_traer_operacion(uuid, text) to service_role;

do $$
declare r record; v_def text;
begin
  for r in select * from (values
    -- El alta: la emitida se guarda con la carga; ahora, con su operación.
    ('public._conta_traer_seguir(uuid,timestamp with time zone)',
     $a$          'pendiente', (f->>'pendiente')::numeric / 100);
        n_emi := n_emi + 1;$a$,
     $b$          'pendiente', (f->>'pendiente')::numeric / 100, 'operacion_iva', f->>'operacionIva');   -- VEX3
        n_emi := n_emi + 1;$b$),
    -- Al dar por buena la carga: la factura existe ya, y su asiento ya está en el libro.
    ('public.conta_traer_dar_por_bueno(uuid,text)',
     $a$            v_prog || ' (traída)', p_carga, x->>'marca', (x->>'pendiente')::numeric, v_rep);
$a$,
     $b$            v_prog || ' (traída)', p_carga, x->>'marca', (x->>'pendiente')::numeric, v_rep);
    perform public._conta_traer_operacion((x->>'id')::uuid, x->>'operacion_iva');   -- VEX3
$b$),
    -- Lo nuevo de cada día: antes de validar su asiento, que la lee.
    ('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)',
     $a$              v_carga, null, (f->>'pendiente')::numeric / 100, false);
      n_emi := n_emi + 1;$a$,
     $b$              v_carga, null, (f->>'pendiente')::numeric / 100, false)
      returning id into v_fac;
      perform public._conta_traer_operacion(v_fac, f->>'operacionIva');   -- VEX3
      n_emi := n_emi + 1;$b$),
    -- El libro, desde el asiento: la operación de una factura traída, igual que la de una hecha aquí.
    ('public.conta_vat_book_desde_asiento(uuid)',
     $a$    select * into v_op from public.verifactu_operacion where invoice_id = v_e.source_id and account_id = v_e.account_id;
  end if;$a$,
     $b$    select * into v_op from public.verifactu_operacion where invoice_id = v_e.source_id and account_id = v_e.account_id;
  elsif v_e.source_type = 'migrated' then   -- VEX3
    select o.* into v_op from public.customer_invoice ci join public.verifactu_operacion o on o.invoice_id = ci.id
     where ci.entry_id = p_entry and ci.account_id = v_e.account_id and ci.origin = 'traida';
  end if;$b$)) t(firma, antes, despues)
  loop
    perform public._respaldar_funcion(r.firma, '20261229T1000');
    v_def := pg_get_functiondef(r.firma::regprocedure);
    continue when position(r.despues in v_def) > 0;   -- ya puesta
    if (length(v_def) - length(replace(v_def, r.antes, ''))) <> length(r.antes) then raise exception 'VEX3: % no es como se midió.', r.firma; end if;
    execute replace(v_def, r.antes, r.despues);
  end loop;
end $$;
