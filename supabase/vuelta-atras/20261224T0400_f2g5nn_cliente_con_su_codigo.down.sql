-- supabase/vuelta-atras/20261224T0400_f2g5nn_cliente_con_su_codigo.down.sql
-- cambia: public.conta_despacho_empresa · prueba: supabase/staging/sql/20261224_f2g5nn_cliente_con_su_codigo_prueba.sql
--
-- EMC3 · Deja cada código de ERP10 colgando de la ficha de antes y la fila sin código como estaba. Lo que ya haya entrado en los libros de un cliente se queda.
do $$
declare r record;
begin
  perform set_config('conta_crm.sin_avisos', '1', true);
  for r in select * from public.conta_union_codigo_mano where deshecho_en is null order by id desc loop
    if not exists (select 1 from public.conta_despacho_empresa where id = r.fila_id and party_id = r.party_ahora) then
      raise exception 'EMC3: el código % ha cambiado de ficha después; se mira a mano', r.codigo;
    end if;
    update public.conta_despacho_empresa set party_id = null where id = (r.fila_suelta->>'id')::uuid;
    update public.conta_despacho_empresa set party_id = r.party_antes, cambiado_en = now() where id = r.fila_id;
    if r.fila_suelta is not null then
      if exists (select 1 from public.conta_despacho_empresa where id = (r.fila_suelta->>'id')::uuid) then
        update public.conta_despacho_empresa set party_id = r.party_ahora, cambiado_en = now() where id = (r.fila_suelta->>'id')::uuid;
      else
        insert into public.conta_despacho_empresa select * from jsonb_populate_record(null::public.conta_despacho_empresa, r.fila_suelta);
      end if;
    end if;
    update public.conta_union_codigo_mano set deshecho_en = now() where id = r.id;
  end loop;
  perform set_config('conta_crm.sin_avisos', '', true);
end $$;
drop table if exists public.conta_union_codigo_mano;
