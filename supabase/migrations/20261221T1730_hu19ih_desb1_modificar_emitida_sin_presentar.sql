-- supabase/migrations/20261221T1730_hu19ih_desb1_modificar_emitida_sin_presentar.sql
-- cambia: public.conta_venta_se_puede_modificar · prueba: supabase/staging/sql/20261221_desb1_modificar_emitida_prueba.sql
-- cambia: public.conta_venta_modificar_emitida · prueba: supabase/staging/sql/20261221_desb1_modificar_emitida_prueba.sql
--
-- DESB1 · UNA FACTURA EMITIDA SE MODIFICA MIENTRAS SU IVA NO ESTÉ PRESENTADO (Julio, 21/12 17:27 y 17:29: «haz caso a lo que solicita
-- QBO, si quieren eso se les da eso. Modificas en Sumied y en ERP10» · «no me puedes dejar bloqueadas las facturas que no está cerrado
-- el trimestre»). Hasta hoy, conta_venta_se_puede_modificar la paraba también si:
--   · ya se había enviado al cliente (279 facturas con el IVA sin presentar, medido 21/12),
--   · su IVA estaba en un 303 calculado, aunque fuera un borrador (583),
--   · su mes estaba «cerrado» por el corte con Diez (los 242 de octubre de 2026 de QBO, con el 4T sin presentar).
-- Y conta_venta_modificar_emitida, al rehacer los apuntes, borraba los que el 303 en borrador tenía enlazados (tax_return_line se
-- quedaba sin apunte ni libro y fallaba su CHECK): las 2791 y 2988 de QBO se cambiaron hoy con SQL a mano por eso.
--
-- Desde esta:
--   1. Lo que cierra es el IVA del trimestre (o mes) de la factura: presentado en Sumied (conta_iva_presentado) o, si no consta en
--      Sumied, con su plazo de presentación acabado (20 del mes siguiente; 30 de enero el 4T; el mensual, el 30 del siguiente; si
--      cae en sábado o domingo, el lunes): ese ya se presentó fuera (en ERP10). También un mes con candado «tax_filed». Un periodo
--      reabierto (vat_reopening) no cierra. Es _conta_iva_trimestre_cerrado, nueva. Así nada presentado se toca (Julio, 21/12 10:47) y 2025 tampoco.
--   2. Enviada al cliente: ya no para. Se dice en la ficha y, al guardar, «Ya se había enviado al cliente: mándale la nueva».
--   3. Su IVA en un 303 SIN presentar (borrador, pendiente o revisado, el normal): ya no para. Al guardar, se quitan del 303 sus
--      líneas, se rehace el asiento como siempre y se RECALCULA ese 303 (conta_impuesto_303_calcular, el de siempre): queda enlazado a
--      los apuntes nuevos y con la foto nueva (el titular nuevo). Si la fecha cambia de periodo y el nuevo ya tiene 303 en borrador,
--      también se recalcula. Un 303 presentado, complementario o de otro modelo sigue parando, como hasta hoy.
--   4. El mes «cerrado» (fiscal_period_lock) ya no para por sí solo: manda el IVA (1). Lo mismo al validar el asiento rehecho
--      («periodo_cerrado» de conta_motivos_para_validar), para la fecha nueva y para cambiar el
--      cliente de un cobro enlazado: para solo si su IVA está cerrado.
--   5. Sigue parando, como hasta hoy: VeriFactu enviada (0 facturas hoy), anulada, rectificativa, resumen de un cierre, con
--      rectificativa emitida, asiento sin validar, sin permiso, ejercicio cerrado y cadena de huellas ya rota.
--   6. ERP10: como hasta hoy, si ya salió a ERP10 se dice «cámbiala también allí» y queda «Falta cambiarla en ERP10» hasta «Ya está
--      cambiada». La cadena de huellas se rehace con la función de siempre y se comprueba al final (no cambia).
--
-- CAMBIA en caliente, misma firma: conta_venta_se_puede_modificar entera (cuerpo de partida = producción 21/12) y
-- conta_venta_modificar_emitida por sustitución de texto medido (cada trozo medido una vez en producción 21/12), con respaldo. Añade
-- _conta_iva_trimestre_cerrado. Se puede pasar dos veces (marca «DESB1»). Ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261221T1730_hu19ih_desb1_modificar_emitida_sin_presentar.down.sql

-- ── 1 · ¿Está cerrado el IVA del periodo de esta fecha? ─────────────────────────────────────────────────────────────────────────
create or replace function public._conta_iva_trimestre_cerrado(p_company uuid, p_fecha date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
-- DESB1: presentado en Sumied, o (si no consta) con su plazo acabado: se presentó fuera. Reabierto (V04), no cierra.
declare v_p jsonb; v_mensual boolean; v_desde date; v_hasta date; v_plazo date; v_periodo text; v_anio int;
begin
  if p_company is null or p_fecha is null then return null; end if;
  v_p := public.conta_iva_presentado(p_company, p_fecha);
  if v_p is not null then return v_p || jsonb_build_object('por', 'presentado'); end if;
  v_anio := extract(year from p_fecha)::int;
  v_mensual := exists (select 1 from public.tax_obligation o where o.company_id = p_company and o.form_code = '303' and o.valid_to is null
                         and o.active and o.cadence = 'monthly');
  if v_mensual then
    v_desde := date_trunc('month', p_fecha)::date; v_hasta := (v_desde + interval '1 month - 1 day')::date; v_periodo := to_char(p_fecha, 'MM');
    v_plazo := least((v_hasta + 30), (date_trunc('month', v_hasta + 1) + interval '1 month - 1 day')::date);
  else
    v_desde := date_trunc('quarter', p_fecha)::date; v_hasta := (v_desde + interval '3 months - 1 day')::date;
    v_periodo := extract(quarter from p_fecha)::int || 'T';
    v_plazo := v_hasta + case when v_periodo = '4T' then 30 else 20 end;
  end if;
  if exists (select 1 from public.vat_reopening o where o.company_id = p_company and o.fiscal_year = v_anio and o.period = v_periodo and o.closed_at is null) then
    return null;
  end if;
  -- Un mes con su candado «impuesto presentado» (tax_filed) sin reabrir: cerrado.
  if exists (select 1 from public.fiscal_period_lock k where k.company_id = p_company and k.kind = 'tax_filed' and k.reopened_at is null
               and k.month = date_trunc('month', p_fecha)::date) then
    return jsonb_build_object('ejercicio', v_anio, 'periodo', v_periodo, 'desde', v_desde, 'hasta', v_hasta, 'por', 'candado');
  end if;
  -- El plazo que cae en sábado o domingo pasa al lunes; cerrado desde el día siguiente al plazo.
  v_plazo := v_plazo + case extract(isodow from v_plazo)::int when 6 then 2 when 7 then 1 else 0 end;
  if (now() at time zone 'Europe/Madrid')::date > v_plazo then
    return jsonb_build_object('ejercicio', v_anio, 'periodo', v_periodo, 'desde', v_desde, 'hasta', v_hasta, 'plazo', v_plazo, 'por', 'plazo');
  end if;
  return null;
end $$;
-- Como conta_iva_presentado: solo la llaman funciones SECURITY DEFINER (no se expone a authenticated: daría datos de otras empresas).
revoke all on function public._conta_iva_trimestre_cerrado(uuid, date) from public, anon, authenticated;

-- ── 2 · ¿Se puede modificar? Solo para lo de siempre y el IVA cerrado ──────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_venta_se_puede_modificar(uuid)', '20261221T1730_hu19ih_desb1_modificar_emitida_sin_presentar')
 where strpos(pg_get_functiondef('public.conta_venta_se_puede_modificar(uuid)'::regprocedure), 'DESB1') = 0;

create or replace function public.conta_venta_se_puede_modificar(p_id uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_f public.customer_invoice; e public.journal_entry; y public.fiscal_year; v_p jsonb; v_no text; v_motivo text;
  v_vf_cuando timestamptz; v_vf boolean := false; v_env_cuando timestamptz; v_env boolean := false; v_iva_ok boolean := true; v_iva_txt text;
  v_cobros uuid[]; v_erp10 boolean := false; v_diez boolean := false; v_ult record; v_pend boolean := false; v_modelos jsonb := '[]'::jsonb;
begin
  -- DESB1 (Julio, 21/12): para el IVA cerrado (presentado o con su plazo acabado), no el envío al cliente, el 303 en borrador ni el mes.
  select * into v_f from public.customer_invoice where id = p_id;
  if v_f.id is null or not public.belongs_to_account(v_f.account_id) then
    return jsonb_build_object('puede', false, 'porque', 'Esa factura no está.', 'motivo', 'no_esta');
  end if;
  select * into e from public.journal_entry where id = v_f.entry_id;
  v_cobros := public._conta_venta_e8_cobros(p_id);

  -- (1) VeriFactu: su registro (alta) generado o enviado; «no_se_envia» no cuenta.
  select coalesce(r.respondido_at, r.generado_at) into v_vf_cuando from public.verifactu_registro r where r.invoice_id = p_id order by r.generado_at limit 1;
  v_vf := found or exists (select 1 from public.verifactu_factura_estado s where s.invoice_id = p_id and s.estado <> 'no_se_envia');
  if v_vf and v_vf_cuando is null then
    select coalesce(s.respondido_at, s.generado_at) into v_vf_cuando from public.verifactu_factura_estado s where s.invoice_id = p_id;
  end if;
  -- (2) El IVA de su periodo, cerrado: presentado o con su plazo acabado (DESB1).
  if v_f.issue_date is not null then
    v_p := public._conta_iva_trimestre_cerrado(v_f.company_id, v_f.issue_date);
    if v_p is not null then
      v_iva_ok := false;
      v_iva_txt := case when v_p->>'periodo' ~ 'T$' then 'trimestre ' || (v_p->>'periodo') else 'mes ' || (v_p->>'periodo') end
                   || coalesce(' de ' || (v_p->>'ejercicio'), '');
    end if;
  end if;
  -- (3) Enviada al cliente: por Sumied (conta_factura_envio, salvo la que falló) o marcada como enviada. DESB1: se dice, no para.
  select min(x.creado_at) into v_env_cuando from public.conta_factura_envio x where x.invoice_id = p_id and coalesce(x.estado, '') not in ('fallido', 'error', 'rechazado');
  v_env := v_env_cuando is not null or v_f.sent_at is not null;
  v_env_cuando := coalesce(v_env_cuando, v_f.sent_at);
  -- Los 303 que la llevan (los de su asiento y sus cobros).
  if e.id is not null then
    select coalesce(jsonb_agg(distinct jsonb_build_object('id', r.id, 'modelo', r.form_code, 'ejercicio', r.fiscal_year, 'periodo', r.period, 'estado', r.status,
                                                          'secuencia', r.sequence)), '[]'::jsonb)
      into v_modelos
      from public.tax_return r
     where r.id in (select t.tax_return_id from public.tax_return_line t join public.journal_line l on l.id = t.journal_line_id
                     where l.entry_id = e.id or l.entry_id = any (v_cobros)
                    union
                    select t.tax_return_id from public.tax_return_line t join public.vat_book_entry v on v.id = t.vat_book_entry_id
                     where v.entry_id = e.id or v.entry_id = any (v_cobros));
  end if;

  -- Lo que no es de las tres, pero también impide (en este orden).
  if v_f.status <> 'emitida' then
    v_no := case v_f.status when 'anulada' then 'Esta factura está anulada: no se modifica.' else 'Esta factura aún no está emitida: se cambia en su borrador.' end; v_motivo := 'estado';
  elsif v_f.doc_type <> 'factura' then
    v_no := 'Es una rectificativa: no se modifica. Se corrige la factura de origen.'; v_motivo := 'rectificativa';
  elsif v_f.origin = 'cierre_dia' then
    v_no := 'Es la factura resumen de un cierre del día: se corrige en su cierre.'; v_motivo := 'cierre';
  elsif exists (select 1 from public.customer_invoice r where r.corrects_id = p_id and r.status <> 'borrador') then
    v_no := 'Ya tiene una rectificativa emitida: no se modifica.'; v_motivo := 'rectificada';
  elsif e.id is null or e.status <> 'validado' then
    v_no := 'Su asiento no está validado: no se modifica desde aquí.'; v_motivo := 'asiento';
  elsif v_vf then
    v_no := format('Esta factura ya se envió a VeriFactu%s.', coalesce(' el ' || to_char(v_vf_cuando at time zone 'Europe/Madrid', 'DD/MM/YYYY'), '')); v_motivo := 'verifactu';
  elsif not v_iva_ok then
    v_no := case when v_p->>'por' = 'plazo'
                 then format('El IVA del %s ya está presentado (su plazo acabó el %s).', v_iva_txt, to_char((v_p->>'plazo')::date, 'DD/MM/YYYY'))
                 else format('El IVA del %s ya está presentado.', v_iva_txt) end;
    v_motivo := 'trimestre';
  elsif not public.current_user_is_admin_or_manager_of(v_f.account_id) then
    v_no := 'Solo un administrador o un encargado de la cuenta modifica una factura emitida.'; v_motivo := 'permiso';
  else
    select * into y from public.fiscal_year where id = e.fiscal_year_id;
    if y.status is distinct from 'open' then
      v_no := format('El ejercicio %s está cerrado.', coalesce(y.code, '')); v_motivo := 'ejercicio';
    elsif exists (select 1 from jsonb_array_elements(v_modelos) m
                   where m->>'modelo' <> '303' or (m->>'secuencia')::int <> 1 or m->>'estado' not in ('pending', 'draft', 'reviewed')) then
      v_no := 'Su IVA está en un modelo ya presentado (o en una complementaria): se corrige con una rectificativa.'; v_motivo := 'modelo';
    elsif jsonb_array_length(v_modelos) > 0 and not public.conta_impuesto_puede_gestionar(v_f.company_id) then
      v_no := 'Su IVA está en el 303 en borrador y al modificarla se recalcula: solo quien gestiona los impuestos de la empresa puede.'; v_motivo := 'permiso';
    elsif public._conta_cadena_rota(e.company_id) <> 0 then
      v_no := 'La cadena de huellas de la empresa ya estaba rota: no se modifica nada hasta arreglarla.'; v_motivo := 'cadena';
    end if;
  end if;

  if e.id is not null then
    v_erp10 := public._conta_k10c_en_erp10(e.id) or exists (select 1 from unnest(v_cobros) c where public._conta_k10c_en_erp10(c));
    v_diez := exists (select 1 from public.external_send x where (x.entry_id = e.id or x.entry_id = any (v_cobros)) and x.status in ('enviado', 'enlazado'));
  end if;
  select ev.at, ev.by_name into v_ult from public.customer_invoice_event ev where ev.invoice_id = p_id and ev.kind = 'modificada' order by ev.at desc limit 1;
  v_pend := exists (select 1 from public.customer_invoice_event ev where ev.invoice_id = p_id and ev.kind = 'modificada' and coalesce((ev.detail->>'erp10')::boolean, false)
                      and not exists (select 1 from public.customer_invoice_event z where z.invoice_id = p_id and z.kind = 'erp10_cambiada' and z.at >= ev.at));

  return jsonb_build_object(
    'puede', v_no is null, 'porque', v_no, 'motivo', v_motivo,
    'condiciones', jsonb_build_object(
      'verifactu', jsonb_build_object('ok', not v_vf, 'cuando', v_vf_cuando),
      'trimestre', jsonb_build_object('ok', v_iva_ok, 'periodo', v_iva_txt),
      -- DESB1: «enviada» ya no impide; ok = no enviada (la ficha lo dice como aviso).
      'enviada', jsonb_build_object('ok', not v_env, 'cuando', v_env_cuando, 'impide', false)),
    -- DESB1: los 303 sin presentar que la llevan, que se recalculan al guardar.
    'modelos', v_modelos,
    'rectificativa', v_motivo in ('verifactu', 'trimestre', 'ejercicio', 'modelo'),
    'erp10', v_erp10, 'diez', v_diez, 'erp10_por_cambiar', v_pend,
    'modificada', case when v_ult.at is not null then jsonb_build_object('cuando', v_ult.at, 'quien', v_ult.by_name) end,
    'cobros', coalesce(array_length(v_cobros, 1), 0),
    -- Para la ficha: cada cobro enlazado (su asiento, su fecha y lo que paga de la 430) y quién lo pagó en GoCardless.
    'cobros_detalle', (select coalesce(jsonb_agg(jsonb_build_object('asiento', j.id, 'serie', j.series, 'numero', j.number, 'fecha', j.entry_date,
                                       'importe', (select sum(l.credit - l.debit) from public.journal_line l join public.company_account a on a.id = l.company_account_id
                                                    where l.entry_id = j.id and a.code like '43%'))
                                     order by j.entry_date, j.number), '[]'::jsonb)
                         from public.journal_entry j where j.id = any (v_cobros)),
    'pagador', (select coalesce(jsonb_agg(distinct jsonb_build_object('gc', gm.gc_cliente_id, 'nombre', g.nombre)), '[]'::jsonb)
                  from public.conta_gc_cobro_factura cf
                  join public.conta_gc_cobro c on c.company_id = cf.company_id and c.gc_id = cf.gc_id
                  join public.conta_gc_mandato gm on gm.company_id = c.company_id and gm.gc_id = c.mandato_gc_id
                  left join public.conta_gc_cliente g on g.company_id = gm.company_id and g.gc_id = gm.gc_cliente_id
                 where cf.invoice_id = p_id and gm.gc_cliente_id is not null),
    'asiento', jsonb_build_object('id', e.id, 'serie', e.series, 'numero', e.number),
    -- 1700 · Lo que se le cobra cada mes al cliente de la factura (pasa al nuevo si cambia el cliente) y su recibo.
    'cuotas', public._conta_venta_e8_cuotas(v_f.company_id, v_f.party_id, v_f.issue_date),
    'recibo', (select jsonb_build_object('mes', r.mes, 'estado', r.estado) from public.conta_recibo r where r.invoice_id = p_id limit 1));
end $function$;

-- ── 3 · Modificar: el 303 sin presentar sigue enlazado (se recalcula) y el mes no para ────────────────────────────────────────
create or replace function pg_temp.desb1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'DESB1: no está %.', p_firma; end if;
  if strpos(v_def, 'DESB1') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'DESB1: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261221T1730_hu19ih_desb1_modificar_emitida_sin_presentar');
  execute v_def;
end $$;

select pg_temp.desb1_cambiar('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  -- 1 · Las variables.
  array['  v_hash text; v_emisor text;',
        '  v_modelos uuid[] := ''{}''; v_m record; v_env boolean := false;  -- DESB1' || chr(10) || '  v_hash text; v_emisor text;', '1'],
  -- 2 · La fecha nueva: solo si su IVA está cerrado (el mes «cerrado» ya no para por sí solo).
  array['    if public.conta_mes_cerrado(e.company_id, n.issue_date) then' || chr(10) ||
        '      raise exception ''El mes de % está cerrado: la fecha no puede ir ahí.'', to_char(n.issue_date, ''MM/YYYY'') using errcode = ''23514'';' || chr(10) ||
        '    end if;' || chr(10) ||
        '    v_p := public.conta_iva_presentado(e.company_id, n.issue_date);' || chr(10),
        '    v_p := public._conta_iva_trimestre_cerrado(e.company_id, n.issue_date);  -- DESB1: cierra el IVA (presentado o con el plazo acabado)' || chr(10), '1'],
  -- 3 · Antes de rehacer los apuntes: los 303 sin presentar que la llevan sueltan sus líneas (se recalculan al final).
  array['  -- ── El MISMO asiento de la factura, con sus apuntes nuevos ──' || chr(10),
        '  -- DESB1 · Los 303 sin presentar que la llevan (su asiento y sus cobros): sueltan sus líneas de este asiento y se recalculan al final.' || chr(10) ||
        '  -- Uno presentado, complementario o de otro modelo no deja (ya lo dice conta_venta_se_puede_modificar).' || chr(10) ||
        '  v_env := not coalesce((v_se->''condiciones''->''enviada''->>''ok'')::boolean, true);' || chr(10) ||
        '  select coalesce(array_agg(distinct x.id), ''{}'') into v_modelos from (' || chr(10) ||
        '    select t.tax_return_id id from public.tax_return_line t join public.journal_line jl on jl.id = t.journal_line_id where jl.entry_id = any (v_tocados)' || chr(10) ||
        '    union select t.tax_return_id from public.tax_return_line t join public.vat_book_entry vb on vb.id = t.vat_book_entry_id where vb.entry_id = any (v_tocados)) x;' || chr(10) ||
        '  if exists (select 1 from public.tax_return r where r.id = any (v_modelos)' || chr(10) ||
        '               and (r.form_code <> ''303'' or r.sequence <> 1 or r.status not in (''pending'', ''draft'', ''reviewed''))) then' || chr(10) ||
        '    raise exception ''Su IVA está en un modelo ya presentado (o en una complementaria): se corrige con una rectificativa.'' using errcode = ''23514'';' || chr(10) ||
        '  end if;' || chr(10) ||
        '  delete from public.tax_return_line t where t.tax_return_id = any (v_modelos)' || chr(10) ||
        '     and (t.journal_line_id in (select jl.id from public.journal_line jl where jl.entry_id = e.id)' || chr(10) ||
        '          or t.vat_book_entry_id in (select vb.id from public.vat_book_entry vb where vb.entry_id = e.id));' || chr(10) || chr(10) ||
        '  -- ── El MISMO asiento de la factura, con sus apuntes nuevos ──' || chr(10), '1'],
  -- 3b · Validar el asiento rehecho: el «periodo cerrado» (_conta_periodo_admite: el mes del corte con Diez) no para si su IVA no
  --      está cerrado; el resto de motivos, como siempre.
  array['  select m.motivo into v_txt from public.conta_motivos_para_validar(e.id) m order by m.orden limit 1;',
        '  select m.motivo into v_txt from public.conta_motivos_para_validar(e.id) m' || chr(10) ||
        '   where not (m.codigo = ''periodo_cerrado'' and public._conta_iva_trimestre_cerrado(e.company_id, n.issue_date) is null)  -- DESB1' || chr(10) ||
        '   order by m.orden limit 1;', '1'],
  -- 4 · El cobro enlazado que cambia de cliente: para solo si su IVA está cerrado.
  array['      if public.conta_mes_cerrado(rr.company_id, rr.entry_date) then' || chr(10) ||
        '        raise exception ''El cobro del % está en un mes cerrado: reábrelo antes de cambiar el cliente.'', to_char(rr.entry_date, ''DD/MM/YYYY'') using errcode = ''23514'';' || chr(10),
        '      if public._conta_iva_trimestre_cerrado(rr.company_id, rr.entry_date) is not null then  -- DESB1' || chr(10) ||
        '        raise exception ''El cobro del % es de un periodo con el IVA ya presentado: no se le cambia el cliente.'', to_char(rr.entry_date, ''DD/MM/YYYY'') using errcode = ''23514'';' || chr(10), '1'],
  -- 5 · Con todo rehecho: se recalculan esos 303 (y el de la fecha nueva, si ya tenía uno en borrador).
  array['  -- ── La factura: cifras',
        '  -- DESB1 · Los 303 sin presentar, recalculados con la función de siempre: enlazados a los apuntes nuevos y con la foto nueva.' || chr(10) ||
        '  if n.issue_date is distinct from v_f.issue_date then' || chr(10) ||
        '    select coalesce(array_agg(distinct x), ''{}'') into v_modelos from unnest(v_modelos || array(' || chr(10) ||
        '      select r.id from public.tax_return r cross join lateral public.conta_impuesto_periodo_fechas(r.fiscal_year, r.period) pf' || chr(10) ||
        '       where r.company_id = e.company_id and r.form_code = ''303'' and r.sequence = 1 and r.status in (''pending'', ''draft'', ''reviewed'')' || chr(10) ||
        '         and n.issue_date between pf.desde and pf.hasta)) x;' || chr(10) ||
        '  end if;' || chr(10) ||
        '  for v_m in select r.company_id, r.fiscal_year, r.period from public.tax_return r where r.id = any (v_modelos) order by r.fiscal_year, r.period loop' || chr(10) ||
        '    perform public.conta_impuesto_303_calcular(v_m.company_id, v_m.fiscal_year, v_m.period);' || chr(10) ||
        '  end loop;' || chr(10) || chr(10) ||
        '  -- ── La factura: cifras', '1'],
  -- 6 · Lo que dice al guardar.
  array['      || case when v_erp10 then '' Ya salió a ERP10: cámbiala también allí.'' when v_diez then '' Ya salió a Diez: cámbiala también allí.'' else '''' end,' || chr(10) ||
        '    ''cambios''',
        '      || case when cardinality(v_modelos) > 0 then format('' Recalculado %s, %s.'',' || chr(10) ||
        '              (select string_agg(''el 303 del '' || r.period || '' de '' || r.fiscal_year, '' y '' order by r.fiscal_year, r.period) from public.tax_return r where r.id = any (v_modelos)),' || chr(10) ||
        '              case when cardinality(v_modelos) > 1 then ''que siguen sin presentar'' else ''que sigue sin presentar'' end)' || chr(10) ||
        '              else '''' end  -- DESB1' || chr(10) ||
        '      || case when v_env then '' Ya se había enviado al cliente: mándale la nueva.'' else '''' end' || chr(10) ||
        '      || case when v_erp10 then '' Ya salió a ERP10: cámbiala también allí.'' when v_diez then '' Ya salió a Diez: cámbiala también allí.'' else '''' end,' || chr(10) ||
        '    ''modelos'', to_jsonb(v_modelos), ''enviada'', v_env,' || chr(10) ||
        '    ''cambios''', '1']
]);

do $$ begin
  if strpos(pg_get_functiondef('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'DESB1') = 0
     or strpos(pg_get_functiondef('public.conta_venta_se_puede_modificar(uuid)'::regprocedure), 'DESB1') = 0 then
    raise exception 'DESB1: conta_venta_modificar_emitida o conta_venta_se_puede_modificar no han quedado cambiadas.';
  end if;
  if strpos(pg_get_functiondef('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'conta_mes_cerrado') > 0 then
    raise exception 'DESB1: conta_venta_modificar_emitida aún para por el mes cerrado.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
        and proname in ('conta_venta_modificar_emitida', 'conta_venta_se_puede_modificar', '_conta_iva_trimestre_cerrado')) <> 3 then
    raise exception 'DESB1: hay una sobrecarga.';
  end if;
end $$;
