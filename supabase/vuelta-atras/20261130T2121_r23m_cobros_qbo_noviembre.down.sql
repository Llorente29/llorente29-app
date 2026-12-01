-- supabase/vuelta-atras/20261130T2121_r23m_cobros_qbo_noviembre.down.sql
--
-- Vuelta atrás de la 2121 (R23m · tanda 2): todo EXACTAMENTE como estaba. Fuera las 5 decisiones que puso (con sus líneas y
-- sus partes) y vuelve la del 28/11 del cobro de 730,00 € (de su «antes»); fuera la corrección del suplido de 1.000,00 €,
-- su asiento propuesto y la 555 que se abrió para él; el cliente de GoCardless y la ficha 725 como estaban (de
-- conta_gc_enlace.antes), sin la decisión de enlace; y los 7 cobros otra vez en «Pendientes». Solo toca lo que sigue como lo
-- dejó la 2121: si un cobro ya está mandado, el asiento ya está validado o la 555 ya tiene otros apuntes, PARA diciendo qué.
-- Sin la empresa de QBO, no hace nada.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'QBO vía Julio (30/11, R23m)';
  v_tanda constant text := '20261130T2121_r23m_cobros_qbo_noviembre';
  v_tpv   constant text := 'tpv:2026-11-05T08:37:18Z|1000.00';
  v_gc    constant text := 'CU01K9K6J6H4XA';
  v_725   constant uuid := '7ea5b89a-924c-4c3a-9426-99a4e606f278';
  r record; v_c jsonb; v_cta uuid; v_code text; v_asiento uuid; v_en jsonb; v_d jsonb;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;

  -- La guarda.
  for r in select d.clave from public.conta_banco_decision d where d.company_id = v_e and d.quien = v_quien loop
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = r.clave or gc_cobro_id like r.clave || '%') and estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'R23m · 2121 vuelta atrás: el cobro % ya está mandado (tiene su línea): primero «Deshacer» en «Facturar el mes». PARA.', r.clave;
    end if;
  end loop;
  select datos into v_c from public.conta_factura_correccion where company_id = v_e and mes = date '2026-11-01' and clave = v_tpv and deshecho_at is null and datos->>'tanda' = v_tanda;
  if v_c is not null then
    v_cta := (v_c->>'cuenta_id')::uuid; v_code := v_c->>'cuenta'; v_asiento := nullif(v_c->>'asiento_id', '')::uuid;
    if exists (select 1 from public.journal_line l where l.company_account_id = v_cta and l.entry_id is distinct from v_asiento) then
      raise exception 'R23m · 2121 vuelta atrás: la % ya tiene otros apuntes: no se quita. PARA.', v_code;
    end if;
  end if;
  if exists (select 1 from public.conta_gc_enlace where company_id = v_e and gc_cliente_id = v_gc and (antes->>'tanda') is distinct from v_tanda)
     or not exists (select 1 from public.conta_gc_cliente where company_id = v_e and gc_id = v_gc and party_id = v_725) then
    raise exception 'R23m · 2121 vuelta atrás: el cliente de GoCardless % ya no está como lo dejó la 2121: no se pisa. PARA.', v_gc;
  end if;

  -- 3 · El suplido: la corrección, su asiento propuesto (validado, para) y su 555.
  if v_c is not null then
    delete from public.conta_factura_correccion where company_id = v_e and mes = date '2026-11-01' and clave = v_tpv and datos->>'tanda' = v_tanda;
    perform public._conta_qbo_suplido_asiento_quitar(v_asiento);
    delete from public.company_account_log where company_id = v_e and que = 'subcuenta_creada' and code = v_code;
    delete from public.company_account where id = v_cta and company_id = v_e;
  end if;

  -- 1 y 2 · Las decisiones (sus líneas y partes, en cascada) y la del 28/11 otra vez.
  select antes->'decision' into v_d from public.conta_banco_decision where company_id = v_e and clave = 'mov:f813b716-33c5-482d-b48a-faca4487b379' and quien = v_quien;
  delete from public.conta_banco_decision where company_id = v_e and quien = v_quien;
  if v_d is not null then
    insert into public.conta_banco_decision select (jsonb_populate_record(null::public.conta_banco_decision,
      v_d || jsonb_build_object('company_id', v_e, 'account_id', (select account_id from public.company where id = v_e), 'clave', 'mov:f813b716-33c5-482d-b48a-faca4487b379'))).*;
  end if;

  -- 4 · La ficha 725 y el cliente de GoCardless, como estaban.
  select antes into v_en from public.conta_gc_enlace where company_id = v_e and gc_cliente_id = v_gc;
  update public.conta_gc_enlace e set (party_id, por, estado, candidatas, porque, quien, quien_name, decidido_at, updated_at, antes)
      = (x.party_id, x.por, x.estado, x.candidatas, x.porque, x.quien, x.quien_name, x.decidido_at, x.updated_at, v_en->'antes_de_antes')
    from jsonb_populate_record(null::public.conta_gc_enlace, v_en->'enlace') x
   where e.company_id = v_e and e.gc_cliente_id = v_gc;
  update public.conta_gc_cliente set party_id = nullif(v_en->'gc_cliente'->>'party_id', '')::uuid, casado_por = v_en->'gc_cliente'->>'casado_por'
   where company_id = v_e and gc_id = v_gc;
  update public.conta_cobro_cliente c set (forma_cobro, gc_cliente_id, gc_casado_por, codigo_cliente, updated_at, updated_by_name, sin_recordatorios)
      = (x.forma_cobro, x.gc_cliente_id, x.gc_casado_por, x.codigo_cliente, x.updated_at, x.updated_by_name, x.sin_recordatorios)
    from jsonb_populate_record(null::public.conta_cobro_cliente, v_en->'cobro_cliente') x
   where c.company_id = v_e and c.party_id = v_725;
  delete from public.conta_gestoria_decision where company_id = v_e and gc_cliente_id = v_gc and tipo = 'enlace' and quien_name = v_quien;

  -- 5 · Otra vez en Pendientes.
  update public.conta_factura_pendiente set resuelto_por = null, resuelto_por_id = null, resuelto_at = null, resuelto_mes = null
   where company_id = v_e and resuelto_por = v_quien;
end $vuelta$;
