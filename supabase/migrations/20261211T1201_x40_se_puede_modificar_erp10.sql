-- supabase/migrations/20261211T1201_x40_se_puede_modificar_erp10.sql
--
-- X40 · «¿Se puede modificar?» de una recibida contabilizada (la del X26), con tres cosas más ahora que «Modificar» abre
-- la factura entera (20261211T1200):
--   · también para si su asiento ya salió a ERP10 (no solo a Diez): _conta_k10c_en_erp10, la de los pagos;
--   · y si alguna de sus líneas está en un modelo calculado (tax_return_line, como el «Borrar» del S01q): sus líneas se
--     rehacen al modificar;
--   · devuelve lo pagado y el total (la pantalla avisa en ámbar si el total nuevo ya no cuadra con los pagos).
--
-- cambia: public.conta_recibida_se_puede_modificar · prueba: supabase/staging/sql/20261211_x40_modificar_recibida_entera_prueba.sql
--   La MISMA firma; lo que decía, igual. Respaldo antes (_respaldar_funcion), para la vuelta atrás. Va aparte de la 1200
--   porque CAMBIA: desde la rama solo pasa en ROLLBACK. Solo lee: no está en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261211T1201_x40_se_puede_modificar_erp10.down.sql

select public._respaldar_funcion('public.conta_recibida_se_puede_modificar(uuid)', '20261211T1201_x40_se_puede_modificar_erp10');

create or replace function public.conta_recibida_se_puede_modificar(p_invoice uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $function$
declare
  v public.supplier_invoice; e public.journal_entry; y public.fiscal_year; v_p jsonb; v_lock public.fiscal_period_lock;
  v_no text; v_pagado numeric;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null or not public.belongs_to_account(v.account_id) then
    return jsonb_build_object('puede', false, 'porque', 'Esa factura no está.');
  end if;
  select * into e from public.journal_entry where id = v.journal_entry_id;
  if e.id is null or e.status <> 'validado' then
    return jsonb_build_object('puede', false, 'porque', 'No está contabilizada: se cambia en la ficha, sin «Modificar».');
  end if;
  if not public.current_user_is_admin_or_manager_of(v.account_id) then
    v_no := 'Solo un administrador o un encargado de la cuenta modifica una factura contabilizada.';
  end if;
  if v_no is null then
    v_p := public.conta_iva_presentado(e.company_id, coalesce(v.deduct_from, e.entry_date));
    if v_p is null then v_p := public.conta_iva_presentado(e.company_id, e.entry_date); end if;
    if v_p is not null then
      v_no := format('El IVA del %s ya está presentado: esta factura no se puede modificar.',
                     case when v_p->>'periodo' ~ 'T$' then v_p->>'periodo' else 'mes ' || (v_p->>'periodo') end);
    end if;
  end if;
  if v_no is null then
    select * into y from public.fiscal_year where id = e.fiscal_year_id;
    if y.status is distinct from 'open' then v_no := format('El ejercicio %s está cerrado: esta factura no se puede modificar.', coalesce(y.code, '')); end if;
  end if;
  if v_no is null then
    select * into v_lock from public.fiscal_period_lock
     where company_id = e.company_id and month = date_trunc('month', e.entry_date)::date and reopened_at is null limit 1;
    if v_lock.id is not null then
      v_no := format('El mes de %s está cerrado: reábrelo antes de modificar esta factura.', to_char(e.entry_date, 'MM/YYYY'));
    end if;
  end if;
  -- Solo si ya está allí (enviado o enlazado en Diez; en ERP10 o enviándose): un envío pendiente o rechazado aún no ha salido.
  if v_no is null and exists (select 1 from public.external_send x where x.entry_id = e.id and x.status in ('enviado', 'enlazado')) then
    v_no := 'Su asiento ya salió a Diez: se modifica allí, no aquí.';
  end if;
  if v_no is null and public._conta_k10c_en_erp10(e.id) then
    v_no := 'Su asiento ya salió a ERP10: se modifica allí, no aquí.';
  end if;
  if v_no is null and exists (select 1 from public.tax_return_line t join public.journal_line l on l.id = t.journal_line_id where l.entry_id = e.id) then
    v_no := 'Su IVA ya está en un modelo calculado: bórralo o recalcúlalo sin ella antes de modificar esta factura.';
  end if;
  if v_no is null and public._conta_cadena_rota(e.company_id) <> 0 then
    v_no := 'La cadena de huellas de la empresa ya estaba rota: no se modifica nada hasta arreglarla.';
  end if;
  select coalesce(sum(p.amount), 0) into v_pagado from public.supplier_invoice_payment p where p.invoice_id = v.id and p.entry_id is not null;
  return jsonb_build_object('puede', v_no is null, 'porque', v_no, 'numero', e.number, 'serie', e.series, 'asiento', e.id,
                            'pagado', v_pagado, 'total', v.grand_total);
end $function$;
comment on function public.conta_recibida_se_puede_modificar(uuid) is
  'X26 · Si una recibida contabilizada se puede «Modificar» y, si no, por qué (IVA presentado, ejercicio o mes cerrado, ya en Diez o ERP10, en un modelo, cadena rota, sin permiso). X40: también ERP10 y los modelos, y lo pagado.';
revoke all on function public.conta_recibida_se_puede_modificar(uuid) from public, anon;
grant execute on function public.conta_recibida_se_puede_modificar(uuid) to authenticated, service_role;
