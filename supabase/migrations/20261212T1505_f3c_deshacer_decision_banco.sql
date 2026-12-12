-- supabase/migrations/20261212T1505_f3c_deshacer_decision_banco.sql
--
-- F3c-1 · «Deshacer» en «Lo que falta decidir» (Facturar el mes, paso 2). Julio: cada decisión se puede deshacer mientras no
-- esté emitida. Hoy conta_banco_decidir apunta y no hay vuelta atrás. AÑADE una función nueva; no cambia nada de lo que existe
-- ni toca filas al aplicarse.
--   · Quita la decisión de un cobro del banco o con tarjeta (facturar, paga una factura o no es un cobro): el cobro vuelve a
--     «Falta decidir» en el paso 1 y en el paso 2 (los dos lo calculan igual).
--   · No se deshace si ya está mandado a Cegid (conta_cegid_incidencia viva) ni si ya está en una factura emitida en Sumied
--     (conta_gc_cobro_factura, por su clave o una de sus líneas): lo dice con su frase.
--   · Lo de antes queda en el historial que ya guarda conta_banco_decision («antes»): si la decisión había pisado otra, vuelve
--     esa; si no, se borra la fila.
--   · La simplificada y el suplido recibido tienen ya su deshacer (conta_banco_simplificada_deshacer y
--     conta_banco_suplido_recibido_deshacer): aquí no se tocan.
create or replace function public.conta_banco_decision_deshacer(p_company uuid, p_clave text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_cuenta uuid := public._conta_gestoria_puede(p_company);
  d public.conta_banco_decision%rowtype;
begin
  select * into d from public.conta_banco_decision where company_id = p_company and account_id = v_cuenta and clave = p_clave;
  if not found then raise exception 'Este cobro no tiene ninguna decisión que deshacer.' using errcode = 'P0002'; end if;
  if d.decision not in ('facturar', 'paga_factura', 'no_es_cobro') then
    raise exception 'Esta decisión se deshace desde su sitio (suplido recibido o factura simplificada).' using errcode = '22023';
  end if;
  if exists (select 1 from public.conta_cegid_incidencia where company_id = p_company and origen_clave = p_clave and estado in ('mandando', 'mandada', 'facturada')) then
    raise exception 'Este cobro ya está mandado a Cegid: no se puede deshacer aquí.' using errcode = '55000';
  end if;
  if exists (select 1 from public.conta_gc_cobro_factura where company_id = p_company and (gc_id = p_clave or gc_id like p_clave || ':%')) then
    raise exception 'Este cobro ya está en una factura emitida: no se puede deshacer.' using errcode = '55000';
  end if;
  if d.antes is not null and d.antes ? 'decision' and d.antes->>'decision' in ('facturar', 'paga_factura', 'no_es_cobro') then
    update public.conta_banco_decision set decision = d.antes->>'decision', concepto = d.antes->>'concepto', cliente = (d.antes->>'cliente')::integer,
      texto = d.antes->>'texto', factura = d.antes->>'factura', quien = public.conta_nombre_actor(), at = now(), antes = null
     where company_id = p_company and clave = p_clave;
    return jsonb_build_object('frase', 'Deshecho: vuelve a la decisión de antes.');
  end if;
  delete from public.conta_banco_decision where company_id = p_company and clave = p_clave;
  return jsonb_build_object('frase', 'Deshecho: vuelve a «Lo que falta decidir».');
end $$;
revoke all on function public.conta_banco_decision_deshacer(uuid, text) from public, anon;
grant execute on function public.conta_banco_decision_deshacer(uuid, text) to authenticated;
