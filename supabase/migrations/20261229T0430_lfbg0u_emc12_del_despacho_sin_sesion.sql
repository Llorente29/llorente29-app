-- supabase/migrations/20261229T0430_lfbg0u_emc12_del_despacho_sin_sesion.sql
-- cambia: public.conta_del_despacho_apuntar_todas · prueba: supabase/staging/sql/20261229_lfbg0u_emc12_del_despacho_sin_sesion_prueba.sql
--
-- EMC12 · La pasada de EMC10 no apuntó ninguna de las 90 facturas (28/12, 23:19Z): «Esa factura no es de tu cuenta.».
-- El cron entra sin sesión, y conta_de_quien_es (la que pregunta si la recibida va a nombre de otro, al validar) solo contesta al servicio
-- o a una persona de la cuenta. La prueba de EMC10 iba como servicio y no lo vio; la de aquí va como el cron.
-- Solo cambia quién dice ser la pasada mientras dura. Ni qué factura es segura ni cómo se apunta.

select public._respaldar_funcion('public.conta_del_despacho_apuntar_todas(integer)', '20261229T0430_lfbg0u_emc12_del_despacho_sin_sesion');
create or replace function public.conta_del_despacho_apuntar_todas(p_limite integer default 200)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; r jsonb; v_si int := 0; v_motivos jsonb := '{}'::jsonb; v_m text; v_claims text := current_setting('request.jwt.claims', true);
begin
  if not pg_try_advisory_xact_lock(hashtextextended('emc10:pasada', 0)) then return jsonb_build_object('ocupada', true); end if;
  -- El cron entra sin sesión, y validar una recibida pregunta de quién es: contesta solo al servicio o a una persona de la cuenta.
  if nullif(v_claims, '') is null then perform set_config('request.jwt.claims', '{"role": "service_role"}', true); end if;
  for v_id in
    select v.id from public.conta_emitida_a_cliente e join public.supplier_invoice v on v.id = e.recibida_id and v.company_id = e.company_id
      join public.company c on c.id = v.company_id and c.is_active join public.customer_invoice i on i.id = e.emitida_id and i.account_id = c.account_id
      left join public.supplier_invoice_auto a on a.invoice_id = v.id
     where e.estado in ('nueva', 'pdf_puesto', 'ya_estaba') and v.status = 'en_revision' and v.discarded_at is null and v.journal_entry_id is null and v.invoice_date >= date '2026-10-01'
       and coalesce(v.source, '') <> 'traida' and not public._conta_303_estimacion(v.company_id)
       and not exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = c.id and z.encendida)
       and coalesce(a.estado, 'no') not in ('deshecha', 'apuntada')
     -- Primero las que no se han mirado y las que hace más que se miraron: las que esperan a una persona no tapan a las demás.
     order by a.at nulls first, v.invoice_date, i.number, v.id
     limit greatest(1, least(coalesce(p_limite, 200), 500))
  loop
    begin
      r := public._conta_del_despacho_apuntar(v_id);
    exception when others then
      r := jsonb_build_object('apuntada', false, 'motivo', 'No ha salido su asiento: ' || left(sqlerrm, 300));
      insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, porque) select v_id, s.account_id, s.company_id, 'no', r->>'motivo' from public.supplier_invoice s where s.id = v_id
      on conflict (invoice_id) do update set porque = excluded.porque, at = now() where supplier_invoice_auto.estado = 'no';
    end;
    if (r->>'apuntada')::boolean then v_si := v_si + 1;
    else v_m := coalesce(r->>'motivo', 'sin motivo'); v_motivos := jsonb_set(v_motivos, array[v_m], to_jsonb(coalesce((v_motivos->>v_m)::int, 0) + 1)); end if;
  end loop;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  return jsonb_build_object('apuntadas', v_si, 'motivos', v_motivos);
end $$;
revoke all on function public.conta_del_despacho_apuntar_todas(integer) from public, anon, authenticated;
grant execute on function public.conta_del_despacho_apuntar_todas(integer) to service_role;
