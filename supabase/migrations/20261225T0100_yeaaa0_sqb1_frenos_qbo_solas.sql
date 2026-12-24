-- supabase/migrations/20261225T0100_yeaaa0_sqb1_frenos_qbo_solas.sql
-- cambia: public._conta_factura_segura(uuid) · prueba: supabase/staging/sql/20261225_yeaaa0_sqb1_frenos_qbo_solas_prueba.sql
--
-- SQB1 (Julio, 24/12: «Enciéndelo», el guardado solo de las facturas de QBO). Una sociedad con la salida a Cegid encendida manda cada asiento en un minuto, y de
-- Cegid no se puede borrar por la conexión. Antes de encenderlo, lo que no se puede apuntar solo en una empresa así, con lo medido ese día en las de QBO:
--   · la que ya está en Cegid o se le parece, o si Cegid no consta leído ahora mismo (regla de oro, 22/12);
--   · el abono de proveedor (Cegid descuadra su asiento, 22/12), la de IVA no deducible y la que no lleva IVA (Cegid no las admite por la conexión);
--   · la de un proveedor de fuera de España: se autoliquida y puede venir en otra moneda (OpenAI, 20 dólares que se leían como 20 €);
--   · la que no va a una cuenta de gasto corriente, la de un proveedor sin nada contabilizado en un año, y la de un trimestre presentado o anterior a la salida a Cegid.
-- Solo mira empresas con la salida a Cegid encendida: las demás siguen igual. Crea una función, solo del servicio, y cambia otra con su respaldo y la misma firma.
-- No escribe en ninguna fila ni enciende ninguna empresa. Nada en el camino del pedido; nada va a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261225T0100_yeaaa0_sqb1_frenos_qbo_solas.down.sql

create or replace function public._conta_factura_freno_cegid(p_invoice uuid, p_subcuenta text, p_no_deducible boolean)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v public.supplier_invoice; s public.supplier; z public.conta_erp10_salida_empresa;
  v_num text; v_nif text; v_clase text; v_t text;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  select * into z from public.conta_erp10_salida_empresa where company_id = v.company_id and account_id = v.account_id and encendida;
  if v.id is null or z.company_id is null then return null; end if;
  select * into s from public.supplier where id = v.supplier_id and account_id = v.account_id;
  if v.invoice_date < z.desde then
    return format('Es de antes del %s, cuando empezó la salida a Cegid: la mira una persona.', to_char(z.desde, 'DD/MM/YYYY'));
  end if;
  v_t := public._conta_traida_libros_presentado(v.company_id, v.invoice_date);
  if v_t is not null then return v_t || ' La mira una persona.'; end if;
  -- Lo que Cegid no admite por la conexión.
  if v.doc_kind = 'credit_note' or v.grand_total <= 0 then return 'Es un abono, y Cegid no los guarda bien por la conexión: lo mete una persona.'; end if;
  -- De fuera de España, por su ficha, por la operación de la factura o por el NIF de su ficha (el leído ya se ha comparado arriba con él).
  v_nif := public._conta_nif_clave(s.tax_id);
  v_clase := coalesce(public.conta_operacion_clase(v.vat_operation), public.conta_proveedor_iva_clase(s.country_code, s.tax_id_type, s.tax_id, s.tax_id_check_status, s.vat_regime));
  if v_clase is distinct from 'nacional' or not coalesce(public._verifactu_nif_es_valido(v_nif), false) then
    return 'Su proveedor es de fuera de España o su IVA lo declaras tú, y puede venir en otra moneda: la mira una persona.';
  end if;
  if coalesce(p_no_deducible, false) then return 'Su IVA no se deduce, y Cegid no lo admite por la conexión: la mete una persona.'; end if;
  if coalesce(v.tax_total, 0) = 0 then return 'No lleva IVA, y Cegid no la admite así por la conexión: la mira una persona.'; end if;
  -- Un gasto corriente: un bien de inversión (2) o un suplido (4 o 5) los apunta una persona.
  if not exists (select 1 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
                  where k.account_id = v.account_id and k.company_id = v.company_id and k.entity = 'supplier' and k.entity_id = v.supplier_id::text and k.role = 'gasto' and a.code ~ '^6') then
    return 'Su cuenta no es de gasto corriente (un bien de inversión o un suplido): la mira una persona.';
  end if;
  -- Proveedor de siempre: algo suyo en el haber de su subcuenta en el último año.
  if not exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id join public.journal_entry e on e.id = l.entry_id
                  where a.company_id = v.company_id and a.code = p_subcuenta and l.credit > 0 and e.status = 'validado' and e.voided_at is null and e.reverses_entry_id is null
                    and e.source_type not in ('opening', 'closing', 'reversal') and e.entry_date between v.invoice_date - 365 and v.invoice_date + 31) then
    return 'No hay nada contabilizado de este proveedor en el último año: la mira una persona.';
  end if;
  -- Regla de oro: que no esté ya en Cegid ni en Sumied.
  v_t := public.conta_recibida_repetida(v.id) ->> 'texto';
  if v_t is not null then return v_t || ' La mira una persona.'; end if;
  v_num := public.conta_clave_numero(v.invoice_number);
  if v_num is null then return 'No tiene un número de factura de verdad: la mira una persona.'; end if;
  if v.not_duplicate_confirmed_at is null then
    -- El mismo total de este proveedor a 20 días o menos (la de cada mes queda fuera), con la fecha o el número tecleados de otra manera.
    if exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id join public.journal_entry e on e.id = l.entry_id
                where a.company_id = v.company_id and a.code = p_subcuenta and e.status = 'validado' and e.voided_at is null and e.reverses_entry_id is null
                  and e.source_type not in ('opening', 'closing', 'reversal') and abs(l.credit - l.debit - v.grand_total) <= 0.02 and abs(e.entry_date - v.invoice_date) <= 20) then
      return 'Hay otra de este proveedor con el mismo total y casi la misma fecha: la mira una persona para no apuntarla dos veces.';
    end if;
    -- En Cegid se teclean a menudo solo las últimas cifras del número.
    if exists (select 1 from public.supplier_invoice o left join public.supplier os on os.id = o.supplier_id and os.account_id = o.account_id
                cross join lateral (select public.conta_clave_numero(o.invoice_number) as num) q
                where o.account_id = v.account_id and o.company_id = v.company_id and o.id <> v.id and o.status not in ('anulada', 'descartada') and o.discarded_at is null
                  and (o.supplier_id = v.supplier_id or public._conta_nif_clave(os.tax_id) = v_nif) and abs(o.invoice_date - v.invoice_date) <= 60
                  and (q.num = v_num or (length(q.num) >= 3 and right(v_num, length(q.num)) = q.num) or (length(v_num) >= 3 and right(q.num, length(v_num)) = v_num))) then
      return 'Hay otra de este proveedor que acaba en el mismo número: la mira una persona para no apuntarla dos veces.';
    end if;
  end if;
  -- Ni en Cegid sin entrar todavía en Sumied. «No es repetida» no lo salta: habla de las que ya se ven.
  if exists (select 1 from public.conta_erp10_traida_sola_doc t cross join lateral (select public.conta_clave_numero(t.factura) as num) q
              where t.company_id = v.company_id and t.estado in ('espera', 'retenido', 'descartado')
                and (q.num = v_num or (length(q.num) >= 3 and right(v_num, length(q.num)) = q.num)
                     or (abs(abs(t.importe) - v.grand_total) <= 0.02 and abs(coalesce(t.fecha, v.invoice_date) - v.invoice_date) <= 20))) then
    return 'Puede estar ya en Cegid, sin entrar en Sumied: espera a que entre.';
  end if;
  if not exists (select 1 from public.conta_erp10_traida_sola t where t.company_id = v.company_id and t.encendida and t.error is null and t.ultima_bien_en > now() - interval '45 minutes') then
    return 'No consta leído Cegid en los últimos 45 minutos: espera, para no apuntarla dos veces.';
  end if;
  return null;
end $$;
revoke all on function public._conta_factura_freno_cegid(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public._conta_factura_freno_cegid(uuid, text, boolean) to service_role;

select public._respaldar_funcion('public._conta_factura_segura(uuid)', '20261225T0100_yeaaa0_sqb1_frenos_qbo_solas');
CREATE OR REPLACE FUNCTION public._conta_factura_segura(p_invoice uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v public.supplier_invoice; s public.supplier; v_prov text; v_gasto text; v_party uuid; v_local uuid; v_nd boolean; v_nd_r jsonb;
  v_base numeric; v_iva numeric; v_lineas jsonb := '[]'::jsonb; t record; v_tipo uuid; v_472 text; v_falla text; v_casa jsonb;
  v_quien text; v_por text; v_ded text;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null then return jsonb_build_object('seguro', false, 'motivo', 'No está.'); end if;
  if v.status not in ('en_revision', 'aprobada') then return jsonb_build_object('seguro', false, 'motivo', 'Ya no está por revisar.'); end if;
  if exists (select 1 from public.journal_entry e where e.account_id = v.account_id and e.source_type = 'supplier_invoice' and e.source_id = v.id and e.status in ('propuesto', 'borrador', 'validado')) then
    return jsonb_build_object('seguro', false, 'motivo', 'Ya tiene su asiento.');
  end if;
  if public._conta_comision_datos(v.id)->>'canal' is not null then return jsonb_build_object('seguro', false, 'motivo', 'Es de una plataforma.'); end if;
  if v.supplier_id is null then return jsonb_build_object('seguro', false, 'motivo', 'No sé de quién es: falta su proveedor.'); end if;
  select * into s from public.supplier where id = v.supplier_id and account_id = v.account_id;
  v_quien := coalesce(s.name, 'el proveedor');
  if v.invoice_number is null or v.invoice_date is null then return jsonb_build_object('seguro', false, 'motivo', 'Le falta el número o la fecha.'); end if;
  if exists (select 1 from public.supplier_invoice o where o.account_id = v.account_id and o.id <> v.id and o.supplier_id = v.supplier_id
              and o.status not in ('anulada', 'descartada')
              and public.conta_clave_numero(o.invoice_number) = public.conta_clave_numero(v.invoice_number)) then
    return jsonb_build_object('seguro', false, 'motivo', 'Hay otra factura suya con el mismo número.');
  end if;
  -- La ficha.
  select a.code into v_prov from public.company_account_link k join public.company_account a on a.id = k.company_account_id
   where k.account_id = v.account_id and k.company_id = v.company_id and k.entity = 'supplier' and k.entity_id = s.id::text and k.role = 'principal' limit 1;
  if v_prov is null then return jsonb_build_object('seguro', false, 'motivo', format('Falta la subcuenta en la ficha de %s.', v_quien)); end if;
  select a.code into v_gasto from public.company_account_link k join public.company_account a on a.id = k.company_account_id
   where k.account_id = v.account_id and k.company_id = v.company_id and k.entity = 'supplier' and k.entity_id = s.id::text and k.role = 'gasto' limit 1;
  if v_gasto is null then return jsonb_build_object('seguro', false, 'motivo', format('Falta la cuenta de gasto en la ficha de %s.', v_quien)); end if;
  select pr.party_id into v_party from public.party_role pr where pr.account_id = v.account_id and pr.role = 'supplier' and pr.supplier_id = s.id limit 1;
  if v.reading ? 'factura' and public._conta_nif_clave(v.reading->'factura'->'proveedor'->>'nif') is distinct from public._conta_nif_clave(s.tax_id) then
    return jsonb_build_object('seguro', false, 'motivo', format('El NIF de la factura no es el de la ficha de %s.', v_quien));
  end if;
  -- La lectura: si no es segura, qué dudó.
  if coalesce(v.reading_confidence, '') <> 'seguro' then
    select string_agg(c->>'texto', ' ') into v_falla from jsonb_array_elements(coalesce(v.reading->'comprobaciones', '[]'::jsonb)) c
     where not coalesce((c->>'ok')::boolean, true);
    return jsonb_build_object('seguro', false, 'motivo', 'La lectura dudó: ' || coalesce(v_falla,
      case when v.reading->>'confianza' = 'seguro' then 'no conocía al proveedor cuando la leyó; léela otra vez o revísala.' else 'no lo dice; revísala.' end));
  end if;
  -- Sin retención.
  if coalesce(v.withholding_amount, 0) <> 0 or v.withholding_rate_id is not null then
    return jsonb_build_object('seguro', false, 'motivo', 'Lleva retención: la mira una persona.');
  end if;
  -- El IVA: las líneas suman la factura.
  select coalesce(sum(x.base), 0), coalesce(sum(x.vat_amount), 0) into v_base, v_iva from public.supplier_invoice_tax x where x.supplier_invoice_id = v.id;
  if v.grand_total is null or v.tax_base_total is null or v.tax_total is null
     or abs(v_base - v.tax_base_total) > 0.01 or abs(v_iva - v.tax_total) > 0.01 or abs(v.tax_base_total + v.tax_total - v.grand_total) > 0.01 then
    return jsonb_build_object('seguro', false, 'motivo', 'Sus líneas de IVA no suman la base y el IVA de la factura.');
  end if;
  -- ¿Se deduce su IVA? (2212: no a nombre de la empresa, o de la UE sin ROI).
  -- E03 · Si va a nombre de otro y nadie lo ha contestado, la mira una persona.
  if coalesce((public._conta_de_quien(v.id)->>'pregunta')::boolean, false) then
    return jsonb_build_object('seguro', false, 'motivo', public._conta_de_quien(v.id)->>'frase');
  end if;
  v_nd_r := public._conta_iva_no_deducible_auto(v.id);
  if coalesce((v_nd_r->>'falta_roi')::boolean, false) then
    return jsonb_build_object('seguro', false, 'motivo', 'Es de un proveedor de la UE que cobra IVA español: falta saber si estás en el ROI (Ajustes › Tus impuestos).');
  end if;
  v_nd := coalesce(v.vat_non_deductible, false) or coalesce((v_nd_r->>'no_deducible')::boolean, false);
  v_ded := case when v_nd then 'no' else 'yes' end;
  for t in select x.vat_pct, x.base, x.vat_amount from public.supplier_invoice_tax x where x.supplier_invoice_id = v.id order by x.vat_pct loop
    v_tipo := null; v_472 := null;
    if coalesce(t.vat_pct, 0) > 0 then
      select r.id into v_tipo from public.tax_rate r
       where r.tax_system = 'iva' and r.code like 'iva\_%' and r.rate = t.vat_pct and r.valid_to is null and (r.is_system or r.account_id = v.account_id)
       order by (r.account_id = v.account_id) desc nulls last limit 1;
      if v_tipo is null then return jsonb_build_object('seguro', false, 'motivo', format('No tengo el tipo de IVA del %s %%.', t.vat_pct)); end if;
      if not v_nd then
        select a.code into v_472 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
         where k.company_id = v.company_id and k.entity = 'tax_rate' and k.entity_id = v_tipo::text and k.role = 'soportado' limit 1;
        if v_472 is null then return jsonb_build_object('seguro', false, 'motivo', format('La empresa no tiene la cuenta del IVA soportado al %s %%.', t.vat_pct)); end if;
      end if;
    end if;
    v_lineas := v_lineas || jsonb_build_object('pct', t.vat_pct, 'base', t.base, 'cuota', t.vat_amount, 'tipo', v_tipo, 'cuenta_iva', coalesce(v_472, v_gasto));
  end loop;
  -- El local.
  v_local := coalesce(v.location_id,
    (select g.location_id from public.supplier_invoice_receipt r join public.goods_receipt g on g.id = r.goods_receipt_id where r.supplier_invoice_id = v.id and g.location_id is not null limit 1),
    s.default_location_id);
  if v_local is null and not coalesce(s.default_common, false)
     and exists (select 1 from public.conta_eje_analitico x where x.company_id = v.company_id and x.account_id = v.account_id and x.eje = 'local' and x.activo) then
    return jsonb_build_object('seguro', false, 'motivo', format('Falta su local en la ficha de %s.', v_quien));
  end if;
  -- Si entrega mercancía: casada con su albarán, sin diferencias.
  if public._conta_entrega_mercancia(s.id) is not false then
    if not exists (select 1 from public.supplier_invoice_receipt r where r.supplier_invoice_id = v.id) then
      return jsonb_build_object('seguro', false, 'motivo', 'Espera su albarán.');
    end if;
    select da.detail into v_casa from public.document_activity da where da.supplier_invoice_id = v.id and da.action = 'casada' order by da.created_at desc limit 1;
    if v_casa is null or abs(coalesce((v_casa->>'diferencia')::numeric, 1)) >= 0.005 or coalesce((v_casa->>'lineas_sin_leer')::numeric, 0) <> 0 then
      return jsonb_build_object('seguro', false, 'motivo', 'No cuadra con su albarán.');
    end if;
  end if;
  -- SQB1 · La empresa que manda sus asientos a Cegid: lo que allí no se podría deshacer, a una persona.
  v_falla := public._conta_factura_freno_cegid(v.id, v_prov, v_nd);
  if v_falla is not null then return jsonb_build_object('seguro', false, 'motivo', v_falla); end if;
  v_por := format('Factura de %s con todo en su ficha (gasto %s)%s; %s', v_quien, v_gasto,
    case when public._conta_entrega_mercancia(s.id) is not false then ', casada con su albarán al céntimo' else '' end,
    case when v_nd then coalesce((select string_agg(m->>'texto', ' ') from jsonb_array_elements(v_nd_r->'motivos') m), 'su IVA no se deduce y va al gasto.')
         else 'cuadra al céntimo.' end);
  return jsonb_build_object('seguro', true, 'regla', 'factura', 'porque', v_por || case when v_local is null and coalesce(s.default_common, false) then ' Común a todos los locales, como dice su ficha.' else '' end, 'proveedor', v_prov, 'gasto', v_gasto, 'tercero', v_party,
    'local', v_local, 'no_deducible', v_nd, 'deducible', v_ded, 'lineas', v_lineas, 'base', v.tax_base_total, 'iva', v.tax_total, 'total', v.grand_total);
end $function$;
