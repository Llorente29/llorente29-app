-- supabase/migrations/20261225T0400_7y1o50_noc1_no_es_compra.sql
-- cambia: public._conta_factura_apuntar(uuid) · prueba: supabase/staging/sql/20261225_7y1o50_noc1_no_es_compra_prueba.sql
-- cambia: public._conta_estimacion_recibidas_solas(uuid) · prueba: supabase/staging/sql/20261225_7y1o50_noc1_no_es_compra_prueba.sql
-- cambia: public._conta_facturas_apuntar_todas() · prueba: supabase/staging/sql/20261225_7y1o50_noc1_no_es_compra_prueba.sql
--
-- NOC1 (Julio, 24/12: «lo de revisar no me gusta y más en esa cantidad»). No todo lo que llega a «Por revisar» es una compra de la empresa. La pasada de cada media
-- hora aparta sola, con su motivo y sin borrarlo (sale en «Apartadas» y se recupera con un botón), solo lo que no lo es:
--   · la nómina o el justificante de su pago;
--   · el justificante del pago de una factura que YA está en Sumied por ese mismo importe;
--   · lo que emite la propia empresa, si va a otro sin número (lo que le pide pagar a un cliente) o si ya está entre sus facturas emitidas;
--   · lo que va a nombre de otro, por su N.I.F. y por su nombre, si no ha salido del banco de la empresa pasado el tiempo de cobrarlo (30 días o su vencimiento).
-- Y deja A LA VISTA, con lo que falta, lo que no se puede dar por resuelto: el justificante o el pedido sin su factura, el suplido, la venta que no está entre las
-- emitidas y lo que va a nombre de otro pero ha pagado la empresa (o el banco aún no llega a esos días).
-- Para todas las empresas con el guardado solo encendido, desde el 01/10/2026. Solo lo que está «Por revisar», sin asiento, sin libro y sin pago casado. Lo que una
-- persona recupera no se vuelve a apartar. Lo que cada documento es lo dice su lectura (document_kind, lecturaFactura.ts); el resto se mira con lo que ya se leía.
-- Crea dos funciones, solo del servicio, y un índice, y cambia tres con su respaldo y la misma firma. No escribe en ninguna fila: lo hace la pasada siguiente.
-- Nada en el camino del pedido; nada va a clientes ni a Cegid.
-- Vuelta atrás: supabase/vuelta-atras/20261225T0400_7y1o50_noc1_no_es_compra.down.sql

-- Si un documento recibido no es una compra de la empresa: null si lo es (o no se sabe), o {clase, apartar, motivo}. Con «falta», lo que falta es su factura. Solo lee.
create or replace function public._conta_no_es_compra(p_invoice uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  desde constant date := date '2026-10-01';   -- lo anterior no se toca (Julio, 23/12)
  v public.supplier_invoice; c public.company; f record;
  v_que text; v_paga text; v_num text; v_nif text; v_prov text[]; v_dest text[]; v_suyas text[]; v_nom text; v_dnif text; v_total numeric; v_fecha date; v_pago date; v_hasta date; v_tope date; v_otra boolean;
  v_no constant jsonb := '{"seguro": false, "segura": false}';   -- para las dos pasadas: lo que sale de aquí no se apunta solo
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  -- Solo lo que está por revisar: la que ha aprobado una persona es una compra porque lo ha dicho ella.
  if v.id is null or v.status <> 'en_revision' or v.discarded_at is not null or coalesce(v.source, '') in ('traida', 'lote', 'liquidacion')
     or not (coalesce(v.reading, '{}'::jsonb) ? 'factura') then return null; end if;
  v_fecha := coalesce(v.invoice_date, (v.created_at at time zone 'Europe/Madrid')::date);
  if v_fecha < desde then return null; end if;
  -- La que una persona ha recuperado de «Apartadas» es una compra: lo ha dicho ella.
  if exists (select 1 from public.document_activity a where a.supplier_invoice_id = v.id and a.action = 'deshecha' and a.detail ? 'vuelve_a') then return null; end if;
  select * into c from public.company where id = v.company_id and account_id = v.account_id;
  if c.id is null then return null; end if;
  v_que := coalesce(v.reading -> 'factura' ->> 'queEs', 'factura');
  v_num := public.conta_clave_numero(v.invoice_number);
  v_total := abs(coalesce(v.grand_total, 0));
  v_nif := public._conta_nif_clave(v.reading -> 'factura' -> 'proveedor' ->> 'nif');
  v_prov := public._conta_palabras_nombre(v.reading -> 'factura' -> 'proveedor' ->> 'nombre');
  v_nom := nullif(btrim(v.reading -> 'factura' -> 'destinatario' ->> 'nombre'), '');
  v_dest := public._conta_palabras_nombre(v_nom);
  v_dnif := public._conta_nif_clave(v.reading -> 'factura' -> 'destinatario' ->> 'nif');
  v_suyas := public._conta_palabras_nombre(concat_ws(' ', c.legal_name, c.trade_name));

  -- 1 · Una nómina, o el justificante de su pago. Con IVA no lo es, se lea lo que se lea; ni con número y N.I.F. de otro (la factura de quien hace las nóminas).
  if v_que = 'nomina' and coalesce(v.tax_total, 0) = 0 and (v_num is null or v_nif is null or v_nif = public._conta_nif_clave(c.tax_id)) then
    return v_no || jsonb_build_object('clase', 'nomina', 'apartar', true, 'motivo', 'Es una nómina o el justificante de su pago: va con las nóminas, no con las compras');
  end if;

  -- 2 · El justificante de un pago: sobra si su factura está; si no está, lo que falta es la factura.
  if v_que = 'justificante_pago' then
    v_paga := nullif(btrim(v.reading -> 'factura' ->> 'pagaLa'), '');
    -- El número que se leyó como suyo suele ser el de la factura que paga («Pago fra. 2026/15»): sirve para encontrarla, no para pedirla.
    if coalesce(public.conta_clave_numero(v_paga), v_num) is not null then
      select o.invoice_number as numero, coalesce(s.name, o.issuer_name, 'su proveedor') as de, abs(coalesce(o.grand_total, 0)) as total into f
        from public.supplier_invoice o left join public.supplier s on s.id = o.supplier_id and s.account_id = o.account_id
       where o.account_id = v.account_id and o.company_id = v.company_id and o.id <> v.id and o.status not in ('anulada', 'descartada') and o.discarded_at is null and o.supplier_id is not null
         and public.conta_clave_numero(o.invoice_number) = coalesce(public.conta_clave_numero(v_paga), v_num)
         -- Que sea la factura de verdad, no otro justificante leído antes de que se preguntara qué es: lo dice su lectura, lleva IVA o ya está en los libros.
         and coalesce(o.reading -> 'factura' ->> 'queEs', 'factura') = 'factura'
         and (o.reading -> 'factura' ->> 'queEs' = 'factura' or coalesce(o.tax_total, 0) <> 0 or o.journal_entry_id is not null or o.source = 'traida'
              or exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = o.id))
       order by abs(abs(coalesce(o.grand_total, 0)) - v_total), o.created_at limit 1;
      if f.numero is not null and abs(f.total - v_total) <= 0.02 and v_total > 0 then
        return v_no || jsonb_build_object('clase', 'justificante_pago', 'apartar', true,
          'motivo', format('Es el justificante del pago de la factura %s de %s, que ya está en Sumied', f.numero, f.de));
      elsif f.numero is not null and public.conta_clave_numero(v_paga) is not null then
        return v_no || jsonb_build_object('clase', 'justificante_pago', 'apartar', false,
          'motivo', format('Es el justificante de un pago de la factura %s, que está en Sumied por otro importe: míralo.', f.numero));
      end if;
    end if;
    if public.conta_clave_numero(v_paga) is not null then
      return v_no || jsonb_build_object('clase', 'justificante_pago', 'apartar', false, 'falta', true,
        'motivo', format('Falta la factura: esto es solo el justificante del pago de la %s, y no la encuentro en Sumied.', v_paga));
    end if;
    return v_no || jsonb_build_object('clase', 'justificante_pago', 'apartar', false, 'falta', true,
      'motivo', 'Falta la factura: esto es solo el justificante de un pago y no dice de cuál es.');
  end if;

  -- 3 · La emite la propia empresa: su N.I.F., o su nombre entero si no se lee el N.I.F.
  if v_nif = public._conta_nif_clave(c.tax_id) or (v_nif is null and cardinality(v_prov) >= 2 and v_prov @> public._conta_palabras_nombre(c.legal_name) and v_prov <@ v_suyas) then
    if v_num is not null and v_total > 0 and exists (select 1 from public.customer_invoice i where i.account_id = v.account_id and i.company_id = v.company_id and i.status = 'emitida'
                 and public.conta_clave_numero(i.number_text) = v_num and abs(abs(i.total) - v_total) <= 0.02) then
      return v_no || jsonb_build_object('clase', 'emitida', 'apartar', true, 'motivo', format('La emite la propia empresa: es su factura %s, que ya está entre las emitidas', v.invoice_number));
    end if;
    -- El N.I.F. de quien compra, leído como si fuera el de quien vende: el nombre no es el suyo entero, o la factura va a la propia empresa.
    if v_dnif = public._conta_nif_clave(c.tax_id) or coalesce(v_dest, '{}') && v_suyas or not coalesce(v_prov @> public._conta_palabras_nombre(c.legal_name) and cardinality(public._conta_palabras_nombre(c.legal_name)) > 0, false) then
      return v_no || jsonb_build_object('clase', 'nif_propio', 'apartar', false,
        'motivo', 'El N.I.F. que se ha leído como el del proveedor es el de la propia empresa: mira en el PDF quién la emite.');
    end if;
    if v_que = 'presupuesto' or (v_num is null and cardinality(v_dest) >= 1) then
      return v_no || jsonb_build_object('clase', 'emitida', 'apartar', true, 'motivo', 'La emite la propia empresa y no es una factura: es lo que le pide pagar a un cliente');
    end if;
    return v_no || jsonb_build_object('clase', 'emitida', 'apartar', false, 'motivo', case when v_num is null
      then 'Parece que la emite la propia empresa, y no se lee a quién: míralo en el PDF.'
      else 'La emite la propia empresa: es una venta, no una compra, y no la encuentro entre sus facturas emitidas.' end);
  end if;

  -- 4 · Un pedido o un presupuesto: lo que falta es su factura.
  if v_que in ('pedido', 'presupuesto') then
    return v_no || jsonb_build_object('clase', v_que, 'apartar', false, 'falta', true,
      'motivo', format('Falta la factura: esto es %s, no una factura.', case v_que when 'pedido' then 'un pedido' else 'un presupuesto' end));
  end if;

  -- 5 · A nombre de otro: ni su N.I.F. ni una sola palabra de su nombre (y que no sea quien la emite, leído dos veces).
  if v.recipient_answer is null and cardinality(v_dest) >= 1 and cardinality(v_suyas) > 0 and not v_dest && v_suyas and not v_dest <@ v_prov
     and (v_dnif is null or v_dnif is distinct from v_nif) and public._conta_recibida_para_quien(v.id) = 'otro'
     and not exists (select 1 from public.supplier_invoice_receipt x where x.supplier_invoice_id = v.id) then
    -- Lo que se paga por un cliente es un suplido, no un gasto: a la vista. Lo dice su carpeta, o que esa persona o empresa es de la cuenta.
    v_otra := public._conta_de_quien(v.id) ->> 'caso' = 'otra_sociedad';
    if exists (select 1 from public.document_inbox i where i.id = v.inbox_id and concat_ws(' ', i.email_subject, i.file_name) ~* 'suplido')
       or (not v_otra and v_dnif is not null and exists (select 1 from public.party p where p.account_id = v.account_id and p.archived_at is null and public._conta_nif_clave(p.tax_id) = v_dnif)) then
      return v_no || jsonb_build_object('clase', 'suplido', 'apartar', false,
        'motivo', format('Va a nombre de %s: si la empresa la ha pagado por su cliente, es un suplido, no un gasto suyo.', v_nom));
    end if;
    -- La de otra sociedad de la cuenta sigue preguntando, como hasta ahora.
    if v_otra then return null; end if;
    -- Solo por el nombre no basta si es un proveedor suyo de siempre (una suscripción a nombre de quien la abrió).
    if v_dnif is null and (cardinality(v_dest) < 2 or exists (select 1 from public.company_account_link k where k.company_id = v.company_id and k.entity = 'supplier' and k.entity_id = v.supplier_id::text and k.role = 'gasto')) then
      return null;
    end if;
    -- ¿La ha pagado la empresa? Se mira en su banco, con tiempo para que la cobren, y en todas sus cuentas. Sin total no hay qué buscar.
    if v_total = 0 then return null; end if;
    v_tope := greatest(coalesce(v.due_date, v_fecha), v_fecha + 30) + 5;
    select b.op_date into v_pago from public.bank_movement b
     where b.company_id = v.company_id and abs(b.amount + v_total) <= 0.005 and b.op_date between v_fecha - 5 and v_tope order by abs(b.op_date - v_fecha) limit 1;
    if v_pago is not null then
      -- A un proveedor suyo de siempre, y pagada por ella: es suya, y sigue su camino.
      if exists (select 1 from public.company_account_link k where k.company_id = v.company_id and k.entity = 'supplier' and k.entity_id = v.supplier_id::text and k.role = 'gasto') then return null; end if;
      return v_no || jsonb_build_object('clase', 'de_otro', 'apartar', false,
        'motivo', format('Va a nombre de %s, pero del banco de la empresa salió ese importe el %s: di si el gasto es suyo.', v_nom, to_char(v_pago, 'DD/MM/YYYY')));
    end if;
    -- Hasta dónde está leída la cuenta que va más atrasada.
    select min(h) into v_hasta from (select max(b.op_date) h from public.bank_movement b left join public.treasury_account t on t.id = b.treasury_account_id
      where b.company_id = v.company_id and coalesce(t.is_active, true) group by b.treasury_account_id) x;
    if v_hasta < v_tope then
      return v_no || jsonb_build_object('clase', 'de_otro', 'apartar', false,
        'motivo', format('Va a nombre de %s. El banco está leído hasta el %s: espero hasta el %s a ver si lo ha pagado la empresa.', v_nom, to_char(v_hasta, 'DD/MM/YYYY'), to_char(v_tope, 'DD/MM/YYYY')));
    end if;
    -- Solo por el nombre no se aparta nunca (puede ser el nombre comercial, o quien hizo la compra): lo dice, y lo decide una persona.
    if v_dnif is null then
      if v_hasta is null then return null; end if;
      return v_no || jsonb_build_object('clase', 'de_otro', 'apartar', false,
        'motivo', format('Va a nombre de %s y no ha salido del banco de la empresa: si no es un gasto suyo, apártala.', v_nom));
    end if;
    return v_no || jsonb_build_object('clase', 'de_otro', 'apartar', true, 'motivo', format('Va a nombre de %s, no de la empresa', v_nom)
      || case when v_hasta is not null then ', y no ha salido de su banco' else '' end);
  end if;
  return null;
end $$;
revoke all on function public._conta_no_es_compra(uuid) from public, anon, authenticated;
grant execute on function public._conta_no_es_compra(uuid) to service_role;

-- La pasada de una empresa: aparta lo que _conta_no_es_compra dice que se aparta. Lo mismo que «No es una factura» (conta_factura_descartar), hecho por Sumied.
create or replace function public._conta_no_compra_apartar(p_company uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v_id uuid; v public.supplier_invoice; r jsonb; n int := 0; v_quien constant text := 'Sumied (apartada sola)';
begin
  if not coalesce((select ps.post_safe_invoices from public.company_purchase_setting ps where ps.company_id = p_company), false) then return 0; end if;
  for v_id in
    select si.id from public.supplier_invoice si
     where si.company_id = p_company and si.status = 'en_revision' and si.discarded_at is null
       and not exists (select 1 from public.supplier_invoice_auto a where a.invoice_id = si.id and a.estado in ('apuntada', 'deshecha', 'ya_contabilizada'))
     order by si.created_at, si.id
  loop
    r := public._conta_no_es_compra(v_id);
    continue when not coalesce((r ->> 'apartar')::boolean, false);
    begin
      select * into v from public.supplier_invoice where id = v_id for update;
      -- Mientras tanto la ha podido contestar una persona: se vuelve a mirar, ya con ella cogida.
      r := public._conta_no_es_compra(v_id);
      continue when not coalesce((r ->> 'apartar')::boolean, false);
      -- Con asiento, en los libros o con un pago casado, no: eso lo deshace una persona.
      continue when v.status <> 'en_revision' or v.discarded_at is not null or v.journal_entry_id is not null
        or exists (select 1 from public.journal_entry e where e.account_id = v.account_id and e.source_type = 'supplier_invoice' and e.source_id = v.id and e.status in ('propuesto', 'borrador', 'validado'))
        or exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id)
        or exists (select 1 from public.bank_match_item i join public.bank_match b on b.id = i.match_id where i.supplier_invoice_id = v.id and b.status = 'vivo');
      update public.supplier_invoice
         set status_before_discard = status, status = 'descartada', discarded_at = now(), discarded_by = null, discarded_by_name = v_quien, discard_reason = r ->> 'motivo', updated_at = now()
       where id = v.id;
      insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text, detail)
      values (v.account_id, v.company_id, v.inbox_id, v.id, 'folvy', v_quien, 'descartada', 'Apartada: ' || (r ->> 'motivo') || '. Se puede recuperar en «Apartadas».',
              jsonb_build_object('antes', v.status, 'clase', r ->> 'clase', 'sola', true));
      n := n + 1;
    exception when others then null;  -- una que no se deja apartar se queda por revisar, con su motivo
    end;
  end loop;
  return n;
end $$;
revoke all on function public._conta_no_compra_apartar(uuid) from public, anon, authenticated;
grant execute on function public._conta_no_compra_apartar(uuid) to service_role;

-- Lo que ha recuperado una persona se mira en cada pasada.
create index if not exists document_activity_deshecha_idx on public.document_activity (supplier_invoice_id) where action = 'deshecha';

-- Las dos pasadas miran primero si es una compra, y la de todas las empresas aparta antes de apuntar. Un cambio de una línea en cada una, sobre la función que corre.
select public._respaldar_funcion('public._conta_factura_apuntar(uuid)', '20261225T0400_7y1o50_noc1_no_es_compra');
select public._respaldar_funcion('public._conta_estimacion_recibidas_solas(uuid)', '20261225T0400_7y1o50_noc1_no_es_compra');
select public._respaldar_funcion('public._conta_facturas_apuntar_todas()', '20261225T0400_7y1o50_noc1_no_es_compra');
do $$
declare r record; v_def text; v_n int;
begin
  for r in select * from (values
    ('public._conta_factura_apuntar(uuid)', '  s := public._conta_factura_segura(v.id);',
     '  -- NOC1 · Lo que no es una compra de la empresa, o le falta su factura, no se apunta: con su porqué.
  s := coalesce(public._conta_no_es_compra(v.id), public._conta_factura_segura(v.id));'),
    ('public._conta_estimacion_recibidas_solas(uuid)', '      s := public._conta_estimacion_recibida_segura(x.id);',
     '      s := coalesce(public._conta_no_es_compra(x.id) /* NOC1 */, public._conta_estimacion_recibida_segura(x.id));'),
    ('public._conta_facturas_apuntar_todas()', '    begin
      if public._conta_303_estimacion(v_e)',
     '    -- NOC1 · Antes, lo que no es una compra sale de «Por revisar», con su motivo. Si falla, las compras se apuntan igual.
    begin perform public._conta_no_compra_apartar(v_e);
    exception when others then v_mal := v_mal || format(''%s (apartar): %s'', v_e, sqlerrm); end;
    begin
      if public._conta_303_estimacion(v_e)')) x(f, antes, ahora) loop
    v_def := pg_get_functiondef(r.f::regprocedure);
    continue when position('NOC1' in v_def) > 0;   -- pasada dos veces
    v_n := (length(v_def) - length(replace(v_def, r.antes, ''))) / length(r.antes);
    if v_n <> 1 then raise exception 'NOC1: % no tiene una sola vez el trozo que se cambia (lo tiene % veces): no se cambia nada.', r.f, v_n; end if;
    execute replace(v_def, r.antes, r.ahora);
  end loop;
end $$;
