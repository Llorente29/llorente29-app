-- supabase/vuelta-atras/20261230T1500_mie4yz_drv5_unir_a_cegid.down.sql
--
-- DRV5 · Lo unido se separa: la traída de Cegid se queda otra vez sin papel y la leída vuelve a «Por revisar», con el suyo. Y fuera las dos funciones.
-- Lo que una persona haya recuperado de «Apartadas» no se toca.
do $$
declare x record;
begin
  for x in
    select v.id, v.raw_document_url as ruta, (a.detail ->> 'unida_a')::uuid as otra
      from public.document_activity a join public.supplier_invoice v on v.id = a.supplier_invoice_id
     where a.action = 'descartada' and a.detail ->> 'clase' = 'unida_a_cegid' and v.status = 'descartada' and v.discarded_by_name = 'Sumied (unida a Cegid)'
  loop
    begin
      update public.supplier_invoice set raw_document_url = null, updated_at = now() where id = x.otra and raw_document_url = x.ruta;
      update public.supplier_invoice set status = coalesce(status_before_discard, 'en_revision'), status_before_discard = null, discarded_at = null, discarded_by = null,
             discarded_by_name = null, discard_reason = null, updated_at = now() where id = x.id;
    exception when others then raise warning 'DRV5 · la % se queda unida: %', x.id, sqlerrm;   -- ha entrado otra igual: no puede volver
    end;
  end loop;
end $$;
delete from public.document_activity where actor_name = 'Sumied (unida a Cegid)' and detail ->> 'clase' = 'unida_a_cegid';
drop function if exists public._conta_recibidas_unir_a_cegid(uuid);
drop function if exists public._conta_recibida_en_cegid(uuid);
