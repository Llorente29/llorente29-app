-- supabase/migrations/20261229T0230_lfbg0u_emc10_del_despacho_en_sociedades.sql
--
-- EMC10 (Julio, 28/12: «cada factura/cobro contabilizado en la contabilidad de cada cliente») · La factura que el despacho emite a un cliente que es sociedad entra
-- sola en sus recibidas (EMC1), pero se quedaba en «Por revisar»: las sociedades dadas de alta en diciembre tienen apagado «Apuntar solo lo que Sumied tiene seguro».
-- Medido el 28/12: 87. Esta es la única que no hace falta leer ni adivinar: la ha emitido el propio despacho. Se apunta sola, y solo ella; lo demás de la empresa
-- sigue esperando a una persona.
--
-- CÓMO SE APUNTA: igual que la última de ese emisor en los libros del cliente (su subcuenta, su gasto y su retención, que son los que usa el equipo en Cegid). Si es la
-- primera: la ficha y, sin cuenta de gasto en ella, la única 629 de gestoría o asesoría, o la 623.
-- REGLA DE ORO: antes mira que no esté ya, ni en Sumied ni en el Cegid del cliente (leído bien hace menos de 6 horas): por número y por importe, con y sin la retención.
-- Si se parece a algo que no sea, por su número, otra factura del despacho a ese mismo cliente, no la apunta y dice por qué.
-- NO TOCA nada anterior al 01/10/2026, ni un mes o un trimestre cerrado o presentado, ni a los autónomos, ni a las empresas de otra cuenta, ni a las que ya mandan sus
-- asientos a Cegid (esas siguen su camino, SQB1). No sube nada a Cegid y no manda nada a nadie. Una persona la devuelve a «Por revisar» con el botón de siempre.
--
-- SOLO AÑADE: 5 funciones y 1 cron. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261229T0230_lfbg0u_emc10_del_despacho_en_sociedades.down.sql

-- 1 · Si un concepto nombra una factura: su número entero («2026/1/2755») cuando el concepto lleva uno entero; si no, solo la última parte.
create or replace function public._conta_dice_numero(p_texto text, p_numero_entero text, p_numero bigint)
returns boolean language sql immutable parallel safe set search_path = public as $$
  select case when coalesce(p_texto, '') ~ '[0-9]{4}/[0-9]+/[0-9]+'
              then p_texto ~ ('(^|[^0-9])' || regexp_replace(p_numero_entero, '([^0-9A-Za-z/])', '\\\1', 'g') || '([^0-9]|$)')
              else coalesce(p_texto, '') ~ ('(^|[^0-9])0*' || p_numero::text || '([^0-9]|$)') end
$$;
revoke all on function public._conta_dice_numero(text, text, bigint) from public, anon, authenticated;
grant execute on function public._conta_dice_numero(text, text, bigint) to service_role;

-- 2 · Si un asiento del cliente es de OTRA factura que el mismo emisor le hizo (la de noviembre y la de diciembre llevan a menudo el mismo importe).
create or replace function public._conta_asiento_de_otra_emitida(p_entry uuid, p_emitida uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.journal_entry j
      join public.customer_invoice i on i.id = p_emitida
      join public.customer_invoice o on o.company_id = i.company_id and o.id <> i.id and o.status = 'emitida'
       and (o.party_id = i.party_id or public._conta_nif_clave(o.customer->>'nif') = public._conta_nif_clave(i.customer->>'nif'))
     where j.id = p_entry
       and case when j.source_type = 'supplier_invoice' and exists (select 1 from public.conta_emitida_a_cliente h where h.recibida_id = j.source_id)
                then exists (select 1 from public.conta_emitida_a_cliente h where h.recibida_id = j.source_id and h.emitida_id = o.id)
                else abs(j.entry_date - o.issue_date) <= 31 and public._conta_dice_numero(j.concept, o.number_text, o.number)
                     and not public._conta_dice_numero(j.concept, i.number_text, i.number)
                     and exists (select 1 from public.journal_line l where l.entry_id = j.id
                                  and abs(abs(l.credit - l.debit) - abs(o.total)) <= 0.02) end)
$$;
revoke all on function public._conta_asiento_de_otra_emitida(uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_asiento_de_otra_emitida(uuid, uuid) to service_role;

-- 3 · ¿Se puede apuntar sola? Con sus cuentas y su porqué, o con el motivo de que no.
create or replace function public._conta_del_despacho_segura(p_invoice uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v public.supplier_invoice; i public.customer_invoice; c public.company; v_nif text; v_emisor text; v_n int;
  v_sub text; v_gasto text; v_iva text; v_ret_cta text; v_tipo uuid; v_pct numeric; v_ret_base numeric; v_modelo text; v_ret_pct numeric; v_party uuid;
  v_ult uuid; v_ult_fecha date; v_de text; v_j record; v_t text; v_ret numeric; v_bruto numeric; v_rep jsonb; v_otra boolean := false;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null then return jsonb_build_object('seguro', false, 'motivo', 'No está.'); end if;
  select count(*) into v_n from public.conta_emitida_a_cliente e where e.recibida_id = v.id and e.company_id = v.company_id and e.estado in ('nueva', 'pdf_puesto', 'ya_estaba');
  if v_n <> 1 then return jsonb_build_object('seguro', false, 'motivo', 'No es una factura que el despacho emitió en Sumied.'); end if;
  select f.* into i from public.conta_emitida_a_cliente e join public.customer_invoice f on f.id = e.emitida_id
   where e.recibida_id = v.id and e.company_id = v.company_id and e.estado in ('nueva', 'pdf_puesto', 'ya_estaba');
  select * into c from public.company where id = v.company_id;
  if v.status <> 'en_revision' or v.discarded_at is not null or v.journal_entry_id is not null or coalesce(v.source, '') = 'traida'
     or exists (select 1 from public.journal_entry e where e.account_id = v.account_id and e.source_type = 'supplier_invoice' and e.source_id = v.id and e.status in ('propuesto', 'borrador', 'validado')) then
    return jsonb_build_object('seguro', false, 'motivo', 'Ya no está por revisar.');
  end if;
  if exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = v.id and a.estado in ('deshecha', 'apuntada')) then
    return jsonb_build_object('seguro', false, 'motivo', 'Una persona la devolvió a «Por revisar»: no se apunta sola otra vez.');
  end if;
  -- La empresa: sociedad activa de la cuenta del despacho, con el alta acabada y sin salida a Cegid encendida (con ella, SQB1).
  if c.account_id <> i.account_id or not c.is_active or public._conta_303_estimacion(c.id)
     or exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = c.id and z.encendida) then
    return jsonb_build_object('seguro', false, 'motivo', 'No es una sociedad de las que lleva el despacho en su cuenta.');
  end if;
  if exists (select 1 from public.conta_alta_sociedad s where s.company_id = c.id and s.estado <> 'dentro') then
    return jsonb_build_object('seguro', false, 'motivo', 'El alta de la empresa no ha acabado: espera.');
  end if;
  -- La factura: la misma que emitió el despacho, al céntimo, con un solo tipo de IVA y sin suplidos.
  v_ret := coalesce(i.withholding_amount, 0); v_bruto := i.base + i.tax;
  if i.status <> 'emitida' or public.conta_clave_numero(v.invoice_number) is distinct from public.conta_clave_numero(i.number_text) or v.invoice_date is distinct from i.issue_date
     or v.tax_base_total is distinct from i.base or v.tax_total is distinct from i.tax or v.grand_total is distinct from i.total or coalesce(v.withholding_amount, 0) <> v_ret then
    return jsonb_build_object('seguro', false, 'motivo', 'No es igual que la que emitió el despacho: la mira una persona.');
  end if;
  if i.total = 0 or sign(i.base) <> sign(i.total) or sign(i.tax) <> sign(i.total) or v_ret * sign(i.total) < 0 or abs(v_bruto - v_ret - i.total) > 0.005
     or exists (select 1 from public.customer_invoice_suplido s where s.invoice_id = i.id) then
    return jsonb_build_object('seguro', false, 'motivo', 'Lleva suplidos, va sin IVA o sus cifras no suman: la mira una persona.');
  end if;
  select count(*), (array_agg(r.id))[1], max(r.rate) into v_n, v_tipo, v_pct from public.tax_rate r
   where r.tax_system = 'iva' and r.is_system and r.code like 'iva\_%' and r.valid_to is null and abs(round(i.base * r.rate / 100, 2) - i.tax) <= 0.02;
  if v_n <> 1 then return jsonb_build_object('seguro', false, 'motivo', 'Su IVA no es de un solo tipo: la mira una persona.'); end if;
  -- Su fecha: del 01/10/2026 en adelante y con todo abierto.
  if i.issue_date < date '2026-10-01' or public.conta_mes_cerrado(c.id, i.issue_date) or public._conta_iva_trimestre_cerrado(c.id, i.issue_date) is not null
     or public._conta_traida_libros_presentado(c.id, i.issue_date) is not null or public.conta_primer_dia_iva_abierto(c.id, i.issue_date) is distinct from i.issue_date
     or exists (select 1 from public.fiscal_period_lock l where l.company_id = c.id and l.month = date_trunc('month', i.issue_date)::date and l.reopened_at is null)
     or exists (select 1 from public.vat_reopening o cross join lateral public.conta_impuesto_periodo_fechas(o.fiscal_year, o.period) f
                 where o.company_id = c.id and o.closed_at is null and i.issue_date between f.desde and f.hasta) then
    return jsonb_build_object('seguro', false, 'motivo', 'Es de un mes ya bloqueado (trimestre presentado o cerrado): la mira una persona.');
  end if;
  -- Su IVA se deduce y es suya.
  if coalesce(v.vat_non_deductible, false) or coalesce((public._conta_iva_no_deducible_auto(v.id)->>'no_deducible')::boolean, false)
     or exists (select 1 from public.company_tax_profile t where t.company_id = c.id and t.vat_surcharge) then
    return jsonb_build_object('seguro', false, 'motivo', 'Su IVA no se deduce: la mira una persona.');
  end if;
  if coalesce((public._conta_de_quien(v.id)->>'pregunta')::boolean, false) then
    return jsonb_build_object('seguro', false, 'motivo', public._conta_de_quien(v.id)->>'frase');
  end if;
  if exists (select 1 from public.conta_eje_analitico x where x.company_id = c.id and x.account_id = c.account_id and x.eje = 'local' and x.activo) and v.location_id is null then
    return jsonb_build_object('seguro', false, 'motivo', 'La empresa reparte sus gastos por local: la mira una persona.');
  end if;

  -- LAS CUENTAS. El emisor, por su N.I.F. (hay clientes con otro proveedor de apellidos parecidos). Su última factura en los libros del cliente manda.
  select public._conta_nif_clave(em.tax_id), upper(split_part(regexp_replace(em.legal_name, '[^[:alnum:]]+', ' ', 'g'), ' ', 1)) into v_nif, v_emisor from public.company em where em.id = i.company_id;
  if length(coalesce(v_nif, '')) < 8 or not exists (select 1 from public.supplier s where s.id = v.supplier_id and s.account_id = v.account_id and public._conta_nif_clave(s.tax_id) = v_nif) then
    return jsonb_build_object('seguro', false, 'motivo', 'La ficha del proveedor no lleva el N.I.F. del despacho: la mira una persona.');
  end if;
  select e.id, e.entry_date, a.code into v_ult, v_ult_fecha, v_sub
    from public.journal_entry e join public.journal_line l on l.entry_id = e.id and l.credit > 0 join public.company_account a on a.id = l.company_account_id and a.code ~ '^(400|410)'
    join public.party p on p.id = l.party_id and public._conta_nif_clave(p.tax_id) = v_nif
   where e.company_id = c.id and e.status = 'validado' and e.voided_at is null and e.reverses_entry_id is null and e.source_type not in ('opening', 'closing', 'reversal')
     and e.entry_date between i.issue_date - 400 and i.issue_date + 60
     and exists (select 1 from public.journal_line g join public.company_account ga on ga.id = g.company_account_id where g.entry_id = e.id and g.debit > 0 and ga.code ~ '^62')
   order by e.entry_date desc, e.number desc nulls last limit 1;
  if v_ult is not null then
    select ga.code into v_gasto from public.journal_line g join public.company_account ga on ga.id = g.company_account_id where g.entry_id = v_ult and g.debit > 0 and ga.code ~ '^62' order by g.debit desc, ga.code limit 1;
    select ga.code into v_iva from public.journal_line g join public.company_account ga on ga.id = g.company_account_id where g.entry_id = v_ult and g.debit > 0 and ga.code ~ '^472' and g.tax_rate_id = v_tipo order by g.debit desc limit 1;
    if not exists (select 1 from public.journal_line g join public.company_account ga on ga.id = g.company_account_id where g.entry_id = v_ult and ga.code ~ '^472') then
      return jsonb_build_object('seguro', false, 'motivo', 'La última factura del despacho está en sus libros sin deducir el IVA: la mira una persona.');
    end if;
    v_de := format('como la última en sus libros, del %s', to_char(v_ult_fecha, 'DD/MM/YYYY'));
  else
    select a.code into v_sub from public.company_account_link k join public.company_account a on a.id = k.company_account_id
     where k.account_id = v.account_id and k.company_id = c.id and k.entity = 'supplier' and k.entity_id = v.supplier_id::text and k.role = 'principal' limit 1;
    if v_sub is null then return jsonb_build_object('seguro', false, 'motivo', 'Falta la subcuenta en la ficha del despacho como proveedor.'); end if;
    select a.code into v_gasto from public.company_account_link k join public.company_account a on a.id = k.company_account_id
     where k.account_id = v.account_id and k.company_id = c.id and k.entity = 'supplier' and k.entity_id = v.supplier_id::text and k.role = 'gasto' and a.code ~ '^62' limit 1;
    if v_gasto is not null then v_de := 'la primera en sus libros, con el gasto de su ficha';
    else
      select case when count(*) = 1 then min(a.code) end into v_gasto from public.company_account a where a.company_id = c.id and a.status = 'activa' and a.code ~ '^629' and a.name ~* '(gestor[ií]a|asesor[ií]a)';
      if v_gasto is null then select a.code into v_gasto from public.company_account a where a.company_id = c.id and a.status = 'activa' and a.code ~ '^623' order by a.code limit 1; end if;
      if v_gasto is null then return jsonb_build_object('seguro', false, 'motivo', 'Falta la cuenta de gasto en la ficha del despacho como proveedor.'); end if;
      v_de := 'la primera en sus libros, en la cuenta de asesoría o de profesionales de su plan';
    end if;
  end if;
  if v_iva is null then
    select a.code into v_iva from public.company_account_link k join public.company_account a on a.id = k.company_account_id
     where k.company_id = c.id and k.entity = 'tax_rate' and k.entity_id = v_tipo::text and k.role = 'soportado' limit 1;
    if v_iva is null then return jsonb_build_object('seguro', false, 'motivo', format('La empresa no tiene la cuenta del IVA soportado al %s %%.', v_pct)); end if;
  end if;
  if v_ret <> 0 then
    select w.rate, w.filed_in into v_ret_pct, v_modelo from public.withholding_rate w where w.id = v.withholding_rate_id;
    if coalesce(v_ret_pct, 0) <= 0 or v_modelo is distinct from '111' then return jsonb_build_object('seguro', false, 'motivo', 'No sé el tipo de su retención: la mira una persona.'); end if;
    -- La base de la retención puede ser menor que la de la factura (lo que no la lleva).
    v_ret_base := round(v_ret * 100 / v_ret_pct, 2);
    if abs(v_ret_base - i.base) <= 0.10 then v_ret_base := i.base; end if;
    if abs(v_ret_base) > abs(i.base) then return jsonb_build_object('seguro', false, 'motivo', 'Su retención no sale de su base: la mira una persona.'); end if;
    select a.code into v_ret_cta from public.journal_entry e join public.journal_line g on g.entry_id = e.id and g.credit > 0 and g.withholding_rate_id = v.withholding_rate_id
      join public.company_account a on a.id = g.company_account_id and a.code ~ '^4751'
     where e.company_id = c.id and e.status = 'validado' and e.voided_at is null and e.reverses_entry_id is null and e.entry_date between i.issue_date - 400 and i.issue_date + 60
     order by exists (select 1 from public.journal_line l join public.party p on p.id = l.party_id where l.entry_id = e.id and public._conta_nif_clave(p.tax_id) = v_nif) desc, e.entry_date desc limit 1;
    if v_ret_cta is null then
      select a.code into v_ret_cta from public.company_account_link k join public.company_account a on a.id = k.company_account_id
       where k.company_id = c.id and k.entity = 'withholding_rate' and k.entity_id = v.withholding_rate_id::text and k.role = 'principal' limit 1;
    end if;
    if v_ret_cta is null then return jsonb_build_object('seguro', false, 'motivo', 'La empresa no tiene la cuenta de esa retención: la mira una persona.'); end if;
  end if;
  select pr.party_id into v_party from public.party_role pr where pr.account_id = v.account_id and pr.role = 'supplier' and pr.supplier_id = v.supplier_id limit 1;
  if v_party is null then return jsonb_build_object('seguro', false, 'motivo', 'El despacho no tiene su ficha de tercero en la cuenta: la mira una persona.'); end if;

  -- REGLA DE ORO. a · En Cegid y sin entrar en Sumied.
  if public._conta_emitida_espera_a_cegid(i.id, c.id) or exists (
       select 1 from public.conta_erp10_traida_sola_doc d
        where d.company_id = c.id and d.estado in ('espera', 'retenido', 'descartado')
          and least(abs(abs(d.importe) - abs(i.total)), abs(abs(d.importe) - abs(v_bruto))) <= 0.02 and abs(coalesce(d.fecha, i.issue_date) - i.issue_date) <= 20
          and not exists (select 1 from public.customer_invoice o where o.company_id = i.company_id and o.id <> i.id and o.status = 'emitida' and o.party_id = i.party_id
                             and o.number = public._conta_numero_final(d.factura) and abs(d.fecha - o.issue_date) <= 3)) then
    return jsonb_build_object('seguro', false, 'motivo', 'Puede estar ya en el Cegid del cliente, sin entrar en Sumied: espera a que entre.');
  end if;
  -- b · Otra recibida de Sumied: el mismo número del despacho, o el mismo total a 20 días o menos sin ser otra de las que le emitió.
  if exists (select 1 from public.supplier_invoice o left join public.supplier os on os.id = o.supplier_id and os.account_id = o.account_id
              where o.company_id = c.id and o.id <> v.id and o.status not in ('anulada', 'descartada') and o.discarded_at is null
                and (o.supplier_id = v.supplier_id or v_nif in (public._conta_nif_clave(os.tax_id), public._conta_nif_clave(o.issuer_tax_id)))
                and (public.conta_clave_numero(o.invoice_number) = public.conta_clave_numero(v.invoice_number)
                     or (public._conta_numero_final(o.invoice_number) = i.number and abs(o.invoice_date - i.issue_date) <= 60 and round(o.grand_total, 2) = round(i.total, 2))
                     or (least(abs(o.grand_total - i.total), abs(o.grand_total - v_bruto)) <= 0.02 and abs(o.invoice_date - i.issue_date) <= 20
                         and not exists (select 1 from public.customer_invoice q where q.company_id = i.company_id and q.id <> i.id and q.status = 'emitida' and q.party_id = i.party_id
                                            and public.conta_clave_numero(q.number_text) = public.conta_clave_numero(o.invoice_number))))) then
    return jsonb_build_object('seguro', false, 'motivo', 'Se parece a otra que ya está: la mira una persona para no apuntarla dos veces.');
  end if;
  -- c · Un asiento de sus libros: con su número en una cuenta del despacho; o con su importe a 20 días o menos (de cualquier proveedor, a 7); o el gasto pagado sin factura.
  for v_j in
    select e.id, e.entry_date, e.concept, x.suyo, x.numero, x.importe, x.directo
      from public.journal_entry e
      cross join lateral (
        select bool_or(n.suyo) as suyo,
               bool_or(n.suyo and sign(n.neto) = sign(i.total)) and (public._conta_dice_numero(e.concept, i.number_text, i.number) or public.conta_clave_numero(e.document_ref) = public.conta_clave_numero(i.number_text)) as numero,
               bool_or(n.cuenta ~ '^4[01]' and least(abs(n.neto - i.total), abs(n.neto - v_bruto)) <= 0.02) as importe,
               not bool_or(n.cuenta ~ '^4[01]') and bool_or(n.cuenta ~ '^57' and abs(n.neto - i.total) <= 0.02) and bool_or(n.cuenta ~ '^62') as directo
          from (select a.code as cuenta, sum(l.credit - l.debit) as neto, bool_or(a.code ~ '^4[01]' and coalesce(public._conta_nif_clave(p.tax_id) = v_nif, a.code = v_sub)) as suyo
                  from public.journal_line l join public.company_account a on a.id = l.company_account_id left join public.party p on p.id = l.party_id
                 where l.entry_id = e.id group by a.code) n) x
     where e.company_id = c.id and e.status in ('validado', 'borrador', 'propuesto') and e.voided_at is null and e.reverses_entry_id is null and e.source_type not in ('opening', 'closing', 'reversal')
       and e.entry_date between i.issue_date - 60 and i.issue_date + 90
       and (x.numero or ((x.importe and (x.suyo or abs(e.entry_date - i.issue_date) <= 7) or x.directo) and abs(e.entry_date - i.issue_date) <= 20))
     order by abs(e.entry_date - i.issue_date)
  loop
    if v_j.numero or not public._conta_asiento_de_otra_emitida(v_j.id, i.id) then
      return jsonb_build_object('seguro', false, 'motivo', format('Puede estar ya en sus libros: el asiento del %s («%s»). La mira una persona.', to_char(v_j.entry_date, 'DD/MM/YYYY'), left(v_j.concept, 60)));
    end if;
  end loop;
  -- d · Y la vara de siempre. Si lo que ve es, por su número, otra factura del despacho, se deja dicho que no es repetida.
  v_rep := public.conta_recibida_repetida(v.id);
  if v_rep is not null then
    if v_rep->>'tipo' = 'asiento' and public._conta_asiento_de_otra_emitida((v_rep->>'id')::uuid, i.id) then v_otra := true;
    else return jsonb_build_object('seguro', false, 'motivo', (v_rep->>'texto') || ' La mira una persona.'); end if;
  end if;
  -- e · Y para saberlo, su Cegid leído bien hace menos de 6 horas.
  if not exists (select 1 from public.conta_erp10_traida_sola t where t.company_id = c.id and t.encendida and t.ultima_bien_en > now() - interval '6 hours') then
    return jsonb_build_object('seguro', false, 'motivo', 'No consta leído el Cegid del cliente en las últimas 6 horas: espera, para no apuntarla dos veces.');
  end if;

  return jsonb_build_object('seguro', true, 'proveedor', v_sub, 'gasto', v_gasto, 'iva', v_iva, 'iva_tipo', v_tipo, 'ret', v_ret_cta, 'ret_tipo', case when v_ret <> 0 then v.withholding_rate_id end,
    'ret_base', v_ret_base, 'modelo', v_modelo, 'tercero', v_party, 'base', i.base, 'cuota', i.tax, 'retencion', v_ret, 'total', i.total, 'emitida', i.id, 'otra', v_otra,
    'porque', format('La emitió el despacho en Sumied y es igual al céntimo; gasto %s, %s. No estaba en sus libros ni en su Cegid.', v_gasto, v_de));
end $$;
comment on function public._conta_del_despacho_segura(uuid) is
  'EMC10 · Si una factura del despacho puede apuntarse sola en los libros de su cliente (una sociedad), con sus cuentas, o por qué no. Solo servicio.';
revoke all on function public._conta_del_despacho_segura(uuid) from public, anon, authenticated;
grant execute on function public._conta_del_despacho_segura(uuid) to service_role;

-- 4 · Apuntarla: el gasto por su base, el IVA soportado, la retención y la subcuenta del despacho por el total. Con su asiento validado, como las que apunta S01o.
create or replace function public._conta_del_despacho_apuntar(p_invoice uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.supplier_invoice; s jsonb; v_quien constant text := 'Sumied (factura del despacho)'; v_abono boolean; v_lineas jsonb; v_res jsonb; v_entry uuid;
begin
  select * into v from public.supplier_invoice where id = p_invoice for update;
  if v.id is null then return jsonb_build_object('apuntada', false, 'motivo', 'No está.'); end if;
  perform pg_advisory_xact_lock(hashtextextended('emc10:' || v.company_id, 0));
  s := public._conta_del_despacho_segura(v.id);
  if not coalesce((s->>'seguro')::boolean, false) then
    if s->>'motivo' not in ('No está.', 'Ya no está por revisar.') then
      insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, porque) values (v.id, v.account_id, v.company_id, 'no', s->>'motivo')
      on conflict (invoice_id) do update set porque = excluded.porque, at = now() where supplier_invoice_auto.estado = 'no' and supplier_invoice_auto.porque is distinct from excluded.porque;
    end if;
    return jsonb_build_object('apuntada', false, 'motivo', s->>'motivo');
  end if;
  v_abono := (s->>'total')::numeric < 0;
  select jsonb_agg(jsonb_build_object('cuenta', x.cuenta, 'debe', case when x.al_debe <> v_abono then abs(x.importe) else 0 end, 'haber', case when x.al_debe <> v_abono then 0 else abs(x.importe) end,
           'concepto', null, 'local_id', null, 'comun', true, 'tercero_id', case when x.o = 4 then s->>'tercero' end, 'documento', case when x.o = 4 then v.invoice_number end,
           'iva', case when x.o = 2 then jsonb_build_object('tipo_id', s->>'iva_tipo', 'base', abs((s->>'base')::numeric), 'libro', 'received', 'deducible', 'yes', 'facturas', 1) end,
           'retencion', case when x.o = 3 then jsonb_build_object('tipo_id', s->>'ret_tipo', 'base', abs((s->>'ret_base')::numeric), 'modelo', s->>'modelo') end) order by x.o)
    into v_lineas
    from (values (1, s->>'gasto', (s->>'base')::numeric, true), (2, s->>'iva', (s->>'cuota')::numeric, true),
                 (3, s->>'ret', (s->>'retencion')::numeric, false), (4, s->>'proveedor', (s->>'total')::numeric, false)) x(o, cuenta, importe, al_debe)
   where x.importe <> 0;
  update public.supplier_invoice set status = 'aprobada', approved_at = now(), approved_by = null, approved_by_name = v_quien, updated_at = now(),
         not_duplicate_confirmed_at = case when (s->>'otra')::boolean then coalesce(not_duplicate_confirmed_at, now()) else not_duplicate_confirmed_at end,
         not_duplicate_confirmed_by_name = case when (s->>'otra')::boolean and not_duplicate_confirmed_at is null then 'Sumied: la parecida es otra factura del despacho' else not_duplicate_confirmed_by_name end
   where id = v.id;
  v_res := public._journal_entry_proponer(v.company_id,
    jsonb_build_object('series', 2, 'fecha', v.invoice_date, 'concepto', format('%s %s · %s', case when v_abono then 'Abono' else 'Factura' end,
                         coalesce((select su.name from public.supplier su where su.id = v.supplier_id), 'del despacho'), v.invoice_number),
                       'source_type', 'supplier_invoice', 'source_id', v.id, 'confianza', 'seguro', 'porque', s->>'porque',
                       'razones', jsonb_build_array(jsonb_build_object('decision', 'Apuntada sola', 'porque', s->>'porque')), 'party_id', s->>'tercero', 'documento', v.invoice_number),
    v_lineas, null, v_quien, null);
  v_entry := nullif(v_res->>'id', '')::uuid;
  if v_entry is null then raise exception 'EMC10: no ha salido su asiento (%).', v_res; end if;
  if (select e.entry_date from public.journal_entry e where e.id = v_entry) <> v.invoice_date then raise exception 'EMC10: su asiento iría a otro día.'; end if;
  perform public._journal_entry_validar(v_entry, v_quien);
  insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, regla, porque, entry_id) values (v.id, v.account_id, v.company_id, 'apuntada', 'del_despacho', s->>'porque', v_entry)
  on conflict (invoice_id) do update set estado = 'apuntada', regla = excluded.regla, porque = excluded.porque, entry_id = excluded.entry_id, at = now();
  return jsonb_build_object('apuntada', true, 'porque', s->>'porque', 'asiento', v_entry);
end $$;
comment on function public._conta_del_despacho_apuntar(uuid) is
  'EMC10 · Apunta en los libros de una sociedad la factura que le emitió el despacho, si _conta_del_despacho_segura dice que sí. Solo servicio.';
revoke all on function public._conta_del_despacho_apuntar(uuid) from public, anon, authenticated;
grant execute on function public._conta_del_despacho_apuntar(uuid) to service_role;

-- 5 · La pasada: cada una en su propio intento; la que falla se queda en «Por revisar» con su motivo.
create or replace function public.conta_del_despacho_apuntar_todas(p_limite integer default 60)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; r jsonb; v_si int := 0; v_motivos jsonb := '{}'::jsonb; v_m text;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('emc10:pasada', 0)) then return jsonb_build_object('ocupada', true); end if;
  for v_id in
    select v.id from public.conta_emitida_a_cliente e join public.supplier_invoice v on v.id = e.recibida_id and v.company_id = e.company_id
      join public.company c on c.id = v.company_id and c.is_active join public.customer_invoice i on i.id = e.emitida_id and i.account_id = c.account_id
     where e.estado in ('nueva', 'pdf_puesto', 'ya_estaba') and v.status = 'en_revision' and v.discarded_at is null and v.journal_entry_id is null and v.invoice_date >= date '2026-10-01'
       and coalesce(v.source, '') <> 'traida' and not public._conta_303_estimacion(v.company_id)
       and not exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = c.id and z.encendida)
       and not exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = v.id and a.estado in ('deshecha', 'apuntada'))
     order by v.invoice_date, i.number, v.id
     limit greatest(1, least(coalesce(p_limite, 60), 200))
  loop
    begin
      r := public._conta_del_despacho_apuntar(v_id);
    exception when others then
      r := jsonb_build_object('apuntada', false, 'motivo', 'No ha salido su asiento: ' || left(sqlerrm, 300));
      insert into public.supplier_invoice_auto (invoice_id, account_id, company_id, estado, porque) select v_id, s.account_id, s.company_id, 'no', r->>'motivo' from public.supplier_invoice s where s.id = v_id
      on conflict (invoice_id) do update set porque = excluded.porque, at = now() where supplier_invoice_auto.estado = 'no' and supplier_invoice_auto.porque is distinct from excluded.porque;
    end;
    if (r->>'apuntada')::boolean then v_si := v_si + 1;
    else v_m := coalesce(r->>'motivo', 'sin motivo'); v_motivos := jsonb_set(v_motivos, array[v_m], to_jsonb(coalesce((v_motivos->>v_m)::int, 0) + 1)); end if;
  end loop;
  return jsonb_build_object('apuntadas', v_si, 'motivos', v_motivos);
end $$;
comment on function public.conta_del_despacho_apuntar_todas(integer) is
  'EMC10 · Cron: apunta en los libros de cada sociedad las facturas que le emitió el despacho y siguen por revisar. Solo servicio.';
revoke all on function public.conta_del_despacho_apuntar_todas(integer) from public, anon, authenticated;
grant execute on function public.conta_del_despacho_apuntar_todas(integer) to service_role;

-- A los 19 y a los 49 de cada hora: después de la entrada de las nuevas (cada 10 minutos) y lejos de la pasada de siempre (9 y 39).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-del-despacho-apuntar') then perform cron.unschedule('conta-del-despacho-apuntar'); end if;
    perform cron.schedule('conta-del-despacho-apuntar', '19,49 * * * *', $cron$select public.conta_del_despacho_apuntar_todas()$cron$);
  end if;
end $$;
