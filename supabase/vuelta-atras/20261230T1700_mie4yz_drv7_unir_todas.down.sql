-- supabase/vuelta-atras/20261230T1700_mie4yz_drv7_unir_todas.down.sql
--
-- DRV7 · Fuera la pasada, y lo unido en las demás sociedades se separa: la traída de Cegid se queda otra vez sin papel y la leída vuelve a «Por revisar», con el suyo.
-- Lo de la primera sociedad es de la DRV5 y se queda. Lo que una persona haya recuperado de «Apartadas» no se toca.
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-unir-a-cegid') then perform cron.unschedule('conta-unir-a-cegid'); end if;
  end if;
end $$;
drop function if exists public._conta_recibidas_unir_a_cegid_todas();
do $$
declare x record;
begin
  for x in
    select a.id as apunte, v.id, v.raw_document_url as ruta, (a.detail ->> 'unida_a')::uuid as otra
      from public.document_activity a join public.supplier_invoice v on v.id = a.supplier_invoice_id
     where a.action = 'descartada' and a.detail ->> 'clase' = 'unida_a_cegid' and v.status = 'descartada' and v.discarded_by_name = 'Sumied (unida a Cegid)'
       and v.company_id <> '65a9ee53-cfea-4df8-84dc-8d92ebcb2b08'
  loop
    begin
      update public.supplier_invoice set raw_document_url = null, updated_at = now() where id = x.otra and raw_document_url = x.ruta;
      update public.supplier_invoice set status = coalesce(status_before_discard, 'en_revision'), status_before_discard = null, discarded_at = null, discarded_by = null,
             discarded_by_name = null, discard_reason = null, updated_at = now() where id = x.id;
      delete from public.document_activity where id = x.apunte or (supplier_invoice_id = x.otra and detail ->> 'documento_de' = x.id::text and detail ->> 'clase' = 'unida_a_cegid');
    exception when others then raise warning 'DRV7 · la % se queda unida: %', x.id, sqlerrm;   -- ha entrado otra igual: no puede volver
    end;
  end loop;
end $$;
