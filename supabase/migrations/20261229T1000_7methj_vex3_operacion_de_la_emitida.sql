-- supabase/migrations/20261229T1000_7methj_vex3_operacion_de_la_emitida.sql
-- cambia: _conta_traer_seguir, conta_traer_dar_por_bueno, _conta_traer_lo_nuevo, conta_vat_book_desde_asiento, conta_erp10_cambio_igualar, conta_erp10_cuadre_sociedad_emitidas · prueba: supabase/staging/sql/20261229_7methj_vex3_operacion_de_la_emitida_prueba.sql
--
-- VEX3 · LA VENTA SIN I.V.A. TRAÍDA DE ERP10 VA AL LIBRO CON SU OPERACIÓN, Y ASÍ A SU CASILLA DEL 303.
--   · ERP10 dice en cada factura qué es: inversión del sujeto pasivo (su 303 la pone en la [122]) o intracomunitaria ([59]). Hasta ahora, todas entraban como exentas, sin casilla, o se
--     quedaban fuera del libro. Julio, 29/12: «La 122, como está en Cegid».
--   · El programa la manda con la factura («operacionIva»: S2 o E5) y aquí se guarda donde ya se guarda la de una factura hecha en Sumied: verifactu_operacion.
--   · Si el asiento entra y su factura no (repetida, sin número que valga o dejada fuera), su operación no tendría dónde guardarse: su línea de venta se queda fuera del libro, y el
--     cuadre de cada noche la enseña. Nunca en silencio en otra casilla.
--   · Al igualar una factura cambiada en ERP10, su operación pasa a la ficha que se queda. Y el cuadre de cada noche recibe la operación de cada emitida, para compararla con la de ERP10.
--   · Las seis funciones llevan su respaldo y solo cambian en su trozo. Lo que venga sin operación entra como hasta ahora. Esta migración no toca ninguna fila.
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

/* Una emitida con su operación cuya factura no entra: su línea de venta, fuera del libro. Solo antes de validar su asiento. */
create or replace function public._conta_traer_sin_operacion(p_asiento uuid, p_operacion text) returns void language sql security definer set search_path = public as $$
  update public.journal_line l set vat_book = null, tax_rate_id = null, tax_base = null
    from public.journal_entry e, public.tax_rate t
   where p_operacion is not null and e.id = p_asiento and e.status = 'borrador' and e.source_type = 'migrated' and l.entry_id = e.id and l.vat_book = 'issued'
     and t.id = l.tax_rate_id and t.treatment = 'exempt'
$$;
revoke all on function public._conta_traer_sin_operacion(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_traer_sin_operacion(uuid, text) to service_role;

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
    ('public._conta_traer_seguir(uuid,timestamp with time zone)',
     $a$            else format('Ya hay en Sumied una factura emitida %s del %s: la %s de %s no se ha traído.', v_serie || '-' || v_num, left(f->>'fecha', 4), f->>'numero', v_nombre_prog) end);
$a$,
     $b$            else format('Ya hay en Sumied una factura emitida %s del %s: la %s de %s no se ha traído.', v_serie || '-' || v_num, left(f->>'fecha', 4), f->>'numero', v_nombre_prog) end);
          perform public._conta_traer_sin_operacion(v_entry, f->>'operacionIva');   -- VEX3
$b$),
    -- Las dejadas fuera, antes de validar sus asientos.
    ('public.conta_traer_dar_por_bueno(uuid,text)',
     $a$  update public.import_run set status = 'dada_por_buena' where id = p_carga;
$a$,
     $b$  update public.import_run set status = 'dada_por_buena' where id = p_carga;
  perform public._conta_traer_sin_operacion(nullif(y->>'asiento', '')::uuid, y->>'operacion_iva')   -- VEX3
     from jsonb_array_elements(coalesce(v_r.detail->'emitidas', '[]')) y where y->>'marca' = 'fuera' and y->>'operacion_iva' is not null;
$b$),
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
    ('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)',
     $a$su asiento ha entrado, la %s de ERP10 no se ha traído otra vez.', v_serie || '-' || v_num, left(f->>'fecha', 4), f->>'numero') end);
$a$,
     $b$su asiento ha entrado, la %s de ERP10 no se ha traído otra vez.', v_serie || '-' || v_num, left(f->>'fecha', 4), f->>'numero') end);
        perform public._conta_traer_sin_operacion(v_entry, f->>'operacionIva');   -- VEX3
$b$),
    -- La factura cambiada en ERP10: la ficha de siempre, con la operación de la recién traída.
    ('public.conta_erp10_cambio_igualar(uuid,text,jsonb,text)',
     $a$          delete from public.customer_invoice where id = v_emi2.id;
$a$,
     $b$          delete from public.verifactu_operacion where invoice_id = v_emi.id and v_emi.origin = 'traida';   -- VEX3
          update public.verifactu_operacion set invoice_id = v_emi.id where invoice_id = v_emi2.id and v_emi.origin = 'traida';
          delete from public.customer_invoice where id = v_emi2.id;
$b$),
    -- El cuadre de cada noche: la operación de la parte sin I.V.A., la del libro.
    ('public.conta_erp10_cuadre_sociedad_emitidas(uuid,date,date)',
     $a$             'facturaId', i.id, 'origen', case when j.external_number is not null then 'erp10' else 'sumied' end,
$a$,
     $b$             'facturaId', i.id, 'origen', case when j.external_number is not null then 'erp10' else 'sumied' end,
             'operacion', (select min(coalesce(b.qualification, b.exempt_cause)) from public.vat_book_entry b   -- VEX3
                            where b.entry_id = j.id and b.book = 'issued' and b.voided_at is null and b.tax_rate = 0 and b.tax_amount = 0 and b.tax_base <> 0),
$b$),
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
