-- supabase/migrations/20261230T1700_mie4yz_drv7_unir_todas.sql
--
-- DRV7 (Julio, 30/12: «veo en el resto de clientes facturas sin procesar, y eso me preocupa») · SEGUNDA PARTE DE LA DRV5: LAS DEMÁS SOCIEDADES, Y SOLA DESDE AHORA.
-- La DRV5 unió 12 de 12 en una sociedad. Con la misma regla y sin cambiarla, aquí se pasan las demás sociedades traídas de Cegid (medido el 30/12: 110 en seis) y se
-- deja una pasada cada hora, para que lo que llegue después (el papel, o la compra desde Cegid) se una sin que nadie lo pida.
-- NO crea ni cambia ningún asiento, importe, fecha ni número. Nada va a Cegid ni a ningún cliente. Para sin tocar nada si une otra cosa que lo medido, o si cambia el libro
-- o el total de compras de alguna.
-- Vuelta atrás: supabase/vuelta-atras/20261230T1700_mie4yz_drv7_unir_todas.down.sql

-- Todas las sociedades traídas de Cegid. Una que falla no para a las demás, y se dice al acabar (regla 8).
create or replace function public._conta_recibidas_unir_a_cegid_todas()
returns integer language plpgsql security definer set search_path = public as $$
declare v_e uuid; n int := 0; v_mal text[] := '{}';
begin
  for v_e in
    select distinct s.company_id from public.conta_alta_sociedad s join public.company c on c.id = s.company_id and c.is_active
     where exists (select 1 from public.supplier_invoice i where i.company_id = s.company_id and i.status = 'en_revision' and i.discarded_at is null and i.raw_document_url is not null)
  loop
    begin n := n + public._conta_recibidas_unir_a_cegid(v_e);
    exception when others then v_mal := v_mal || format('%s: %s', v_e, sqlerrm); end;
  end loop;
  if cardinality(v_mal) > 0 then raise exception 'DRV7: la pasada ha fallado en %', array_to_string(v_mal, ' · '); end if;
  return n;
end $$;
revoke all on function public._conta_recibidas_unir_a_cegid_todas() from public, anon, authenticated;
grant execute on function public._conta_recibidas_unir_a_cegid_todas() to service_role;

-- El libro y las compras se comparan en las sociedades que se tocan y en lo que ya estaba a las 11:00: en las demás entra trabajo mientras tanto, y no es de esta tanda.
do $$
declare v_n int; v_e uuid[]; v_antes text; v_despues text; v_c text; v_c2 text; v_corte constant timestamptz := '2026-12-30 11:00:00+00';
begin
  if not exists (select 1 from public.company where id = 'e32eebba-66dd-436d-b4d5-7f7f7b33f914') then raise notice 'DRV7: aquí no están esas sociedades: nada que unir.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  select array_agg(distinct i.company_id) into v_e from public.supplier_invoice i
   where i.company_id in (select s.company_id from public.conta_alta_sociedad s) and i.status = 'en_revision' and i.discarded_at is null and i.raw_document_url is not null
     and i.invoice_date >= date '2026-10-01' and public._conta_recibida_en_cegid(i.id) is not null;
  select count(*) || '·' || coalesce(sum(l.debit), 0) || '·' || coalesce(sum(l.credit), 0) into v_antes from public.journal_line l join public.journal_entry j on j.id = l.entry_id
   where j.company_id = any (v_e) and j.created_at < v_corte;
  select count(*) || '·' || coalesce(sum(i.grand_total), 0) into v_c from public.supplier_invoice i where i.company_id = any (v_e) and i.status in ('aprobada', 'pagada') and i.created_at < v_corte;
  v_n := public._conta_recibidas_unir_a_cegid_todas();
  if v_n < 105 or v_n > 130 then raise exception 'DRV7: se medían 110 y salen %. No se toca nada.', v_n; end if;
  select count(*) || '·' || coalesce(sum(l.debit), 0) || '·' || coalesce(sum(l.credit), 0) into v_despues from public.journal_line l join public.journal_entry j on j.id = l.entry_id
   where j.company_id = any (v_e) and j.created_at < v_corte;
  select count(*) || '·' || coalesce(sum(i.grand_total), 0) into v_c2 from public.supplier_invoice i where i.company_id = any (v_e) and i.status in ('aprobada', 'pagada') and i.created_at < v_corte;
  if v_despues <> v_antes then raise exception 'DRV7: ha cambiado el libro, y no tenía que cambiar: de % a %.', v_antes, v_despues; end if;
  if v_c2 <> v_c then raise exception 'DRV7: han cambiado las compras, y no tenían que cambiar: de % a %.', v_c, v_c2; end if;
  raise notice 'DRV7: % unidas a su asiento de Cegid.', v_n;
end $$;

-- Cada hora, lejos de las demás pasadas.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-unir-a-cegid') then perform cron.unschedule('conta-unir-a-cegid'); end if;
    perform cron.schedule('conta-unir-a-cegid', '53 * * * *', $cron$select public._conta_recibidas_unir_a_cegid_todas()$cron$);
  end if;
end $$;
