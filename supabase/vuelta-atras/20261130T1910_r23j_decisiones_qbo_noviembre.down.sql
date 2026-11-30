-- supabase/vuelta-atras/20261130T1910_r23j_decisiones_qbo_noviembre.down.sql
--
-- Vuelta atrás de la 1910 (R23j · las decisiones de QBO del 30/11). Deja los cinco clientes de GoCardless y las fichas
-- exactamente como estaban, de lo que la 1910 guardó en conta_gc_enlace.antes (el enlace, los dos enlaces de antes, las
-- dos filas de conta_cobro_cliente y los mandatos de Sumied); quita sus cinco decisiones; y quita los cinco códigos de
-- Cegid que puso (de conta_cegid_atado: el código de antes, o fuera la fila que creó). Solo toca lo que sigue como lo
-- dejó la 1910: si alguien lo cambió después, no se pisa y PARA diciendo cuál. En una base sin ellos, no hace nada.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'QBO vía Julio (30/11)';
  v_tanda constant text := '20261130T1910_r23j_decisiones_qbo_noviembre';
  v_gcs   constant text[] := array['CU01KK31D04CM3', 'CU01KJX7F3K6Z3', 'CU01KVQ6HBY1T8', 'CU01M47QWWDSM1JK2S0BM7MQRJWC', 'CU004F1PF0VZ50'];
  v_codigos constant int[] := array[749, 800, 821, 826, 508];
  r record; a jsonb; c jsonb; e jsonb; v_n int := 0;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;

  -- La guarda: los cinco siguen como los dejó la 1910.
  for r in select en.gc_cliente_id, en.party_id, en.quien_name, en.antes from public.conta_gc_enlace en
            where en.company_id = v_e and en.gc_cliente_id = any (v_gcs) and en.antes->>'tanda' = v_tanda loop
    if r.quien_name is distinct from v_quien
       or not exists (select 1 from public.conta_gc_cliente where company_id = v_e and gc_id = r.gc_cliente_id and party_id = r.party_id and casado_por = 'persona')
       or not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = r.party_id and gc_cliente_id = r.gc_cliente_id) then
      raise exception 'R23j · 1910 vuelta atrás: % ya no es como lo dejó la 1910 (lo ha cambiado alguien después): no se pisa. PARA.', r.gc_cliente_id;
    end if;
  end loop;

  -- 1 · Los casados, de lo guardado.
  for r in select en.gc_cliente_id, en.party_id, en.antes from public.conta_gc_enlace en
            where en.company_id = v_e and en.gc_cliente_id = any (v_gcs) and en.antes->>'tanda' = v_tanda loop
    a := r.antes;

    update public.conta_mandato cm set party_id = (m->>'party_id')::uuid
      from jsonb_array_elements(a->'mandatos') m where cm.id = (m->>'id')::uuid and cm.company_id = v_e;

    -- conta_cobro_cliente de la ficha de antes y de la de ahora, como estaban (la de ahora tenía ya su fila: la 1910 pone
    -- el código antes de casar).
    for c in select x from (values (a->'cobro_cliente_vieja'), (a->'cobro_cliente_nueva')) v(x) where x is not null and x <> 'null'::jsonb loop
      update public.conta_cobro_cliente set gc_cliente_id = c->>'gc_cliente_id', gc_casado_por = c->>'gc_casado_por', forma_cobro = c->>'forma_cobro',
             codigo_cliente = (c->>'codigo_cliente')::int, updated_at = (c->>'updated_at')::timestamptz, updated_by_name = c->>'updated_by_name'
       where company_id = v_e and party_id = (c->>'party_id')::uuid;
    end loop;

    update public.conta_gc_cliente set party_id = (a->'gc_cliente'->>'party_id')::uuid, casado_por = a->'gc_cliente'->>'casado_por'
     where company_id = v_e and gc_id = r.gc_cliente_id;

    delete from public.conta_gestoria_decision where company_id = v_e and gc_cliente_id = r.gc_cliente_id and tipo = 'enlace' and quien_name = v_quien;

    e := a->'enlace';
    if e is null or e = 'null'::jsonb then
      delete from public.conta_gc_enlace where company_id = v_e and gc_cliente_id = r.gc_cliente_id;
    else
      update public.conta_gc_enlace set party_id = (e->>'party_id')::uuid, por = e->>'por', estado = e->>'estado',
             candidatas = coalesce(array(select jsonb_array_elements_text(e->'candidatas'))::uuid[], '{}'), porque = e->>'porque',
             quien = (e->>'quien')::uuid, quien_name = e->>'quien_name', decidido_at = (e->>'decidido_at')::timestamptz,
             updated_at = (e->>'updated_at')::timestamptz, antes = e->'antes'
       where company_id = v_e and gc_cliente_id = r.gc_cliente_id;
    end if;
    v_n := v_n + 1;
  end loop;

  -- 2 · Los códigos de Cegid que puso: el de antes, o fuera la fila que creó «Atar al N» (sin nada más dentro).
  for r in select a.party_id, a.codigo, a.codigo_antes from public.conta_cegid_atado a
            where a.company_id = v_e and a.quien = v_quien and a.codigo = any (v_codigos) loop
    if r.codigo_antes is null and exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = r.party_id and codigo_cliente = r.codigo
                                            and gc_cliente_id is null and forma_cobro is null and updated_by_name = v_quien) then
      delete from public.conta_cobro_cliente where company_id = v_e and party_id = r.party_id and codigo_cliente = r.codigo and updated_by_name = v_quien;
    elsif exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = r.party_id and codigo_cliente = r.codigo) then
      raise exception 'R23j · 1910 vuelta atrás: la ficha del código % tiene más que el código que puso la 1910: no se pisa. PARA.', r.codigo;
    end if;
  end loop;
  delete from public.conta_cegid_atado where company_id = v_e and quien = v_quien and codigo = any (v_codigos);
  raise notice 'R23j · 1910 vuelta atrás: % de 5 casados como estaban; códigos quitados.', v_n;
end $vuelta$;
