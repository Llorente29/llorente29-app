-- supabase/vuelta-atras/20261130T2210_r23m_juntar_parejas_qbo.down.sql
--
-- R23m · La vuelta atrás de la 2210: las 10 parejas de QBO vuelven a ser dos fichas, EXACTAMENTE como estaban, con
-- _conta_cliente_juntar_deshacer (de lo que guardó cada junta en conta_cliente_union.antes), de la última a la primera; en
-- los dos de NIE a DNI, antes, fuera el código atado y la dirección de Cegid. Si
-- algo de lo movido ha cambiado después, PARA diciendo qué (no se pisa). Después, fuera lo que dejaron las juntas y no
-- estaba: lo que apuntan solas las líneas, tarifas y solicitudes al cambiar de una de estas fichas a la otra
-- (conta_gestoria_cambio, desde la hora de cada junta: solo ese cambio) y las propias juntas. En una base sin ellas, no hace nada.
do $vuelta$
declare
  v_tanda constant text := '20261130T2210_r23m_juntar_parejas_qbo';
  u record; v_ids uuid[];
begin
  if to_regclass('public.conta_cliente_union') is null then return; end if;
  for u in select * from public.conta_cliente_union where motivo like 'tanda ' || v_tanda || ':%' and deshecho_at is null order by hecho_at desc, id desc loop
    -- Los dos de NIE a DNI: antes de deshacer la junta, fuera su código y la dirección de Cegid (como estaban justo después
    -- de juntar: lo guardado en antes->'_tanda'). Si alguien los ha cambiado después, PARA.
    if u.antes ? '_tanda' then
      if not exists (select 1 from public.conta_cegid_atado where id = (u.antes->'_tanda'->>'atado')::uuid and party_id = u.kept_party_id) then
        raise exception 'R23m · 2210 vuelta atrás: el código atado a % ya no es el de la 2210: no se pisa. PARA.', u.kept_party_id;
      end if;
      delete from public.conta_cegid_atado where id = (u.antes->'_tanda'->>'atado')::uuid;
      delete from public.conta_cobro_cliente where company_id = u.company_id and party_id = u.kept_party_id;
      if jsonb_typeof(u.antes->'_tanda'->'cobro') = 'object' then
        insert into public.conta_cobro_cliente select * from jsonb_populate_record(null::public.conta_cobro_cliente, u.antes->'_tanda'->'cobro');
      end if;
      delete from public.customer_fiscal where party_id = u.kept_party_id;
      if jsonb_typeof(u.antes->'_tanda'->'fiscal') = 'object' then
        insert into public.customer_fiscal select * from jsonb_populate_record(null::public.customer_fiscal, u.antes->'_tanda'->'fiscal');
      end if;
      delete from public.conta_cliente_dato_cambio where lote = u.id and fuente = 'Cegid';
    end if;
    perform public._conta_cliente_juntar_deshacer(u.id, 'Vuelta atrás de la 2210');
  end loop;
  for u in select * from public.conta_cliente_union where motivo like 'tanda ' || v_tanda || ':%' loop
    v_ids := array(select (f->>'id')::uuid from jsonb_array_elements(coalesce(u.antes->'conta_linea', '[]'::jsonb) || coalesce(u.antes->'conta_tarifa', '[]'::jsonb)
                                                                    || coalesce(u.antes->'conta_solicitud', '[]'::jsonb)) f);
    -- Solo los apuntes del cambio de ficha (la junta y su vuelta atrás): de una a otra de estas dos fichas.
    delete from public.conta_gestoria_cambio where registro_id = any (v_ids) and cuando >= u.hecho_at and accion = 'cambio'
       and (antes->>'party_id')::uuid in (u.kept_party_id, u.gone_party_id) and (despues->>'party_id')::uuid in (u.kept_party_id, u.gone_party_id)
       and antes->>'party_id' <> despues->>'party_id';
    delete from public.conta_cliente_union where id = u.id;
    raise notice 'R23m · 2210 vuelta atrás: % y % vuelven a ser dos fichas.', u.kept_party_id, u.gone_party_id;
  end loop;
end $vuelta$;
