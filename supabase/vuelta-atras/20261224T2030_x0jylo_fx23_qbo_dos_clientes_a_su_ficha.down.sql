-- supabase/vuelta-atras/20261224T2030_x0jylo_fx23_qbo_dos_clientes_a_su_ficha.down.sql
--
-- Vuelta atrás de la 2030 (FX23): los dos clientes de GoCardless, sin ficha como estaban, con lo que guardó cada enlace en «antes». Si la lectura de esa
-- noche ya les puso sus cuotas, PARA: entonces se dan de baja desde Clientes y cuotas, y no se deshace el enlace a ciegas.
-- sin prueba con datos: staging no tiene a QBO y la vuelta atrás sale sin hacer nada; se ensayó en local con los mismos ids.
set local lock_timeout = '20s';
do $$
declare v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_quien constant text := 'Julio (24/12, FX23)'; e record; v_cc jsonb;
begin
  for e in select * from public.conta_gc_enlace where company_id = v_qbo and quien_name = v_quien and antes ? 'decision' for update loop
    if exists (select 1 from public.conta_linea l where l.company_id = v_qbo and l.party_id = e.party_id) then
      raise exception 'fx23 · vuelta atrás: % ya tiene cuotas en Sumied; no se deshace el enlace.', e.gc_cliente_id; end if;
    update public.conta_gc_cliente set party_id = null, casado_por = e.antes->'gc_cliente'->>'casado_por' where company_id = v_qbo and gc_id = e.gc_cliente_id;
    if (e.antes->>'cobro_cliente_era')::boolean then
      v_cc := e.antes->'cobro_cliente';
      update public.conta_cobro_cliente set gc_cliente_id = v_cc->>'gc_cliente_id', gc_casado_por = v_cc->>'gc_casado_por', forma_cobro = v_cc->>'forma_cobro',
             updated_at = (v_cc->>'updated_at')::timestamptz, updated_by_name = v_cc->>'updated_by_name'
       where company_id = v_qbo and party_id = e.party_id;
    else
      delete from public.conta_cobro_cliente where company_id = v_qbo and party_id = e.party_id and gc_cliente_id = e.gc_cliente_id;
    end if;
    delete from public.conta_gestoria_decision where id = (e.antes->>'decision')::uuid and company_id = v_qbo;
    update public.conta_gestoria_diferencia set vigente = true where company_id = v_qbo and id in (select jsonb_array_elements_text(e.antes->'diferencias')::uuid);
    delete from public.conta_gc_enlace where company_id = v_qbo and gc_cliente_id = e.gc_cliente_id;
  end loop;
end $$;
