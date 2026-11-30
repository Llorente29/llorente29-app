-- supabase/vuelta-atras/20261130T2111_r23l_cobros_qbo_noviembre.down.sql
--
-- Vuelta atrás de la 2111 (R23l · tanda 1): fuera las 12 decisiones que puso (y sus partes, que se van con ellas), los 12
-- cobros vuelven a «Pendientes» como estaban, y fuera los dos códigos de Cegid (la ficha del 195 vuelve a no tener código;
-- la fila que se creó para la del 726, fuera). Solo toca lo que sigue como lo dejó la 2111: si un cobro ya está mandado
-- (tiene su línea viva), o alguien cambió después un código, PARA diciendo cuál. Las dos fichas vuelven EXACTAMENTE como
-- estaban, fila entera (lo guardó la 2111 en conta_banco_decision.antes). Sin ellas, no hace nada.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'QBO vía Julio (30/11, R23l)';
  r record;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;

  -- La guarda.
  for r in select d.clave from public.conta_banco_decision d where d.company_id = v_e and d.quien = v_quien loop
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = r.clave or gc_cobro_id like r.clave || '%') and estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'R23l · 2111 vuelta atrás: el cobro % ya está mandado (tiene su línea): primero «Deshacer» en «Facturar el mes». PARA.', r.clave;
    end if;
  end loop;
  for r in select a.party_id, a.codigo from public.conta_cegid_atado a where a.company_id = v_e and a.quien = v_quien loop
    if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = r.party_id and codigo_cliente = r.codigo) then
      raise exception 'R23l · 2111 vuelta atrás: la ficha del código % ya no lo tiene como lo dejó la 2111: no se pisa. PARA.', r.codigo;
    end if;
  end loop;

  -- Las fichas, exactamente como estaban (de conta_banco_decision.antes): la fila de antes, o fuera la que se creó.
  for r in select d.antes from public.conta_banco_decision d where d.company_id = v_e and d.quien = v_quien and d.antes ? 'ficha_party' loop
    if jsonb_typeof(r.antes->'ficha_antes') = 'object' then
      update public.conta_cobro_cliente c set (account_id, forma_cobro, gc_cliente_id, gc_casado_por, codigo_cliente, updated_at, updated_by_name, sin_recordatorios)
        = (x.account_id, x.forma_cobro, x.gc_cliente_id, x.gc_casado_por, x.codigo_cliente, x.updated_at, x.updated_by_name, x.sin_recordatorios)
        from jsonb_populate_record(null::public.conta_cobro_cliente, r.antes->'ficha_antes') x
       where c.company_id = v_e and c.party_id = (r.antes->>'ficha_party')::uuid;
    else
      delete from public.conta_cobro_cliente where company_id = v_e and party_id = (r.antes->>'ficha_party')::uuid;
    end if;
  end loop;
  delete from public.conta_cegid_atado where company_id = v_e and quien = v_quien;
  -- Las decisiones (y sus partes, en cascada).
  delete from public.conta_banco_decision where company_id = v_e and quien = v_quien;
  -- A «Pendientes», como estaban.
  update public.conta_factura_pendiente set resuelto_por = null, resuelto_por_id = null, resuelto_at = null, resuelto_mes = null
   where company_id = v_e and resuelto_por = v_quien;
end $vuelta$;
