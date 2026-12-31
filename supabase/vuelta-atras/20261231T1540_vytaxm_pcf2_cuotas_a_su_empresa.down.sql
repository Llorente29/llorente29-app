-- supabase/vuelta-atras/20261231T1540_vytaxm_pcf2_cuotas_a_su_empresa.down.sql
--
-- Vuelta atrás de la 1540 (PCF2): las 5 cuotas, los 5 precios y las 5 anotaciones, a la ficha que tenían (del respaldo, fila a fila), y fuera el
-- respaldo. Solo toca las columnas que la tanda escribió.
-- sin prueba con datos: staging no tiene a QBO (la tanda sale sin escribir respaldo) y la vuelta atrás sale sin hacer nada; se ensayó en local con los mismos ids.
set local lock_timeout = '20s';
do $$
begin
  if to_regclass('public.conta_pcf2_respaldo') is null then return; end if;
  if (select count(*) from public.conta_pcf2_respaldo r join public.conta_linea l on r.tabla = 'conta_linea' and l.id = r.clave::uuid
        join public.conta_gc_enlace n on n.company_id = l.company_id and n.party_id = l.party_id
        join public.conta_gc_suscripcion su on su.company_id = l.company_id and su.gc_id = l.suscripcion_gc_id and su.gc_cliente_id = n.gc_cliente_id)
     <> (select count(*) from public.conta_pcf2_respaldo where tabla = 'conta_linea') then
    raise exception 'pcf2: alguna cuota ya no está donde la dejó la tanda; se mira a mano.';
  end if;
  perform set_config('conta.cuota_tanda', 'PCF2 · vuelta atrás', true);
  update public.conta_tarifa t set party_id = (r.fila ->> 'party_id')::uuid
    from public.conta_pcf2_respaldo r where r.tabla = 'conta_tarifa' and t.id = r.clave::uuid;
  update public.conta_linea l set party_id = (r.fila ->> 'party_id')::uuid, updated_at = (r.fila ->> 'updated_at')::timestamptz, updated_by_name = r.fila ->> 'updated_by_name'
    from public.conta_pcf2_respaldo r where r.tabla = 'conta_linea' and l.id = r.clave::uuid;
  update public.conta_gc_importacion i set party_id = (r.fila ->> 'party_id')::uuid
    from public.conta_pcf2_respaldo r where r.tabla = 'conta_gc_importacion' and i.suscripcion_gc_id = r.clave and i.company_id = (r.fila ->> 'company_id')::uuid;
  drop table public.conta_pcf2_respaldo;
end $$;
