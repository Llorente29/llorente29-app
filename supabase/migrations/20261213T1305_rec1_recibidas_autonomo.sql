-- supabase/migrations/20261213T1305_rec1_recibidas_autonomo.sql
--
-- REC1 (13/12) · LAS FACTURAS DE COMPRA DE UN AUTÓNOMO EN ESTIMACIÓN, EN SUMIED: lo que ya está en ERP10 (las recibidas y
-- los otros gastos de su contabilidad de estimación) entra en Sumied como GUARDADO (ya lo aprobó el despacho en ERP10),
-- una sola vez aunque se traiga dos veces, y casado con la propuesta que hubiera llegado por un PDF.
--
-- Por qué: la empresa de la autónoma tenía 0 facturas en supplier_invoice (13/12) y «Facturas recibidas» y el libro de
-- gastos salían vacíos. Los PDF entran por lo que ya existe (Importaciones › Documentos: el bucket receipt-uploads, la
-- lectura en modo factura y conta_factura_desde_lectura, que ya descarta el mismo fichero, la misma factura y lo que no es
-- factura). Lo de ERP10 no tenía camino: éste es el suyo, para cualquier autónomo y cualquier despacho.
--
-- SOLO AÑADE (el analizador lo dice «sigue»): una tabla nueva, una columna que admite nulos y una función nueva.
--   1. conta_estimacion_erp10: lo traído de ERP10, una fila por documento de ERP10 (empresa, tipo, ejercicio, actividad y
--      número: la clave de ERP10). Es lo que hace que traer dos veces no duplique, y dice cómo entró cada uno (nueva, casada
--      con una que ya estaba —la leída del PDF, por ejemplo— o ya guardada).
--   2. conta_estimacion_grupo.cobro_movimiento_id: el cargo del banco (bank_movement) que paga la factura guardada. Lo
--      escribe conta_estimacion_guardar (20261213T1306) y un cargo paga una sola factura (índice único).
--   3. _conta_rec1_contar (recuento por ejercicio) y conta_estimacion_traer_erp10(empresa, recibidas, otros, actividades, ensayo, quién): lo que ha leído conta-erp10-leer
--      (acción «estimacion») de /api/facturasestimaciones/recibidas y /api/otros/gastos, ya en la forma corta
--      (_shared/erp10EstimacionTraer.ts), y las actividades de ERP10 atadas por epígrafe a las de Sumied (/api/actividades).
--      Lo de una actividad de ERP10 que no está atada NO entra y se dice: nada va a la principal por defecto. Al traer, la
--      actividad de Sumied se queda con su número de ERP10 (company_activity.erp10_number, si lo tenía vacío). Con ensayo (por
--      defecto), hace todo dentro de un bloque que se deshace al final y dice lo que entraría: los mismos caminos, los mismos
--      disparadores, nada escrito.
-- Nada en el camino del pedido. Se puede pasar dos veces seguidas (if not exists, create or replace).
--
-- Vuelta atrás: supabase/vuelta-atras/20261213T1305_rec1_recibidas_autonomo.down.sql

-- ── 1. Lo traído de ERP10 ──────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_estimacion_erp10 (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  tipo text not null check (tipo in ('recibida', 'otro_gasto')),
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  actividad integer not null check (actividad between 0 and 9999),
  numero integer not null check (numero > 0),
  -- supplier_invoice.id (recibida) o conta_otro_movimiento.id (otro gasto).
  documento_id uuid not null,
  -- nueva: la creó la traída; casada: ya estaba en Sumied (leída del PDF, de Compras) y la traída la guardó con lo de ERP10;
  -- ya_guardada: ya estaba en Sumied y ya guardada en los libros: solo se apunta que es ésa.
  como text not null check (como in ('nueva', 'casada', 'ya_guardada')),
  traida_en timestamptz not null default now(),
  traida_por_nombre text,
  unique (company_id, tipo, ejercicio, actividad, numero)
);
create index if not exists conta_estimacion_erp10_documento on public.conta_estimacion_erp10 (documento_id);
comment on table public.conta_estimacion_erp10 is
  'REC1 · Lo traído de la contabilidad de estimación de ERP10 (recibidas y otros gastos), con su clave de ERP10 (ejercicio, actividad, número): traer dos veces no duplica. Lo escribe conta_estimacion_traer_erp10.';
alter table public.conta_estimacion_erp10 enable row level security;
drop policy if exists conta_estimacion_erp10_leer on public.conta_estimacion_erp10;
create policy conta_estimacion_erp10_leer on public.conta_estimacion_erp10 for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_erp10 from anon, authenticated;
grant select on public.conta_estimacion_erp10 to authenticated;
grant all on public.conta_estimacion_erp10 to service_role;

-- ── 2. El cargo del banco que paga una factura guardada ────────────────────────────────────────────────────────────────
alter table public.conta_estimacion_grupo add column if not exists cobro_movimiento_id uuid references public.bank_movement(id) on delete set null;
comment on column public.conta_estimacion_grupo.cobro_movimiento_id is
  'REC1 · «Pago factura»: el cargo del banco (bank_movement) que la paga. Un cargo paga una sola factura. Lo escribe conta_estimacion_guardar.';
create unique index if not exists conta_estimacion_grupo_un_cargo on public.conta_estimacion_grupo (cobro_movimiento_id) where cobro_movimiento_id is not null;

-- ── 3. Traer de ERP10 ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Un recuento por ejercicio (lo que «Mirar qué entraría» enseña año a año): suma uno a p[ejercicio][que].
create or replace function public._conta_rec1_contar(p jsonb, p_ej text, p_que text)
returns jsonb language sql immutable set search_path = public as $$
  select coalesce(p, '{}'::jsonb) || jsonb_build_object(coalesce(p_ej, '?'),
    coalesce(p -> coalesce(p_ej, '?'), '{}'::jsonb) || jsonb_build_object(p_que, coalesce((p -> coalesce(p_ej, '?') ->> p_que)::int, 0) + 1))
$$;
revoke all on function public._conta_rec1_contar(jsonb, text, text) from public, anon, authenticated;
comment on function public._conta_rec1_contar(jsonb, text, text) is 'REC1 · Suma uno al recuento de un ejercicio (lo usa conta_estimacion_traer_erp10).';

-- ── 3b. La función ──────────────────────────────────────────────────────────────────────────────────────────────────
-- La firma de antes (sin las actividades) solo llegó a staging desde la rama (W05): fuera, para que no quede una sobrecarga.
drop function if exists public.conta_estimacion_traer_erp10(uuid, jsonb, jsonb, boolean, text);
-- p_actividades: [{numero, actividad_id}] · las actividades de ERP10 atadas a las de Sumied (atarActividades, por epígrafe).
-- p_recibidas: [{ejercicio, actividad, numero, fecha, proveedor, nif, factura, grupo, tramos:[{base,pct,cuota}], recargo,
--               retencion:{base,pct,cuota}|null, total, pagada, importe_pagado}]  (importes en euros, con punto)
-- p_otros:     [{ejercicio, actividad, numero, fecha, proveedor, nif, grupo, concepto, importe, pagada}]
create or replace function public.conta_estimacion_traer_erp10(
  p_company uuid, p_recibidas jsonb, p_otros jsonb, p_actividades jsonb, p_ensayo boolean default true, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  v_mapa jsonb := '{}'::jsonb;   -- número de la actividad en ERP10 → company_activity.id
  v_sin jsonb := '{}'::jsonb;    -- número de una actividad sin atar → cuántos documentos suyos no entran
  v_ca public.company_activity;
  v_por jsonb := '{}'::jsonb;    -- por ejercicio: {"2025": {"recibidas_nuevas": 3, …}}
  n_atadas int := 0; n_numeradas int := 0; n_sin int := 0;
  r jsonb; t jsonb;
  v_act uuid; v_grupo text; v_fecha date; v_total numeric; v_nif text; v_num text;
  v_ya uuid; v_inv uuid; v_sup uuid; v_mov uuid; v_guardada boolean; v_conc text; v_imp numeric;
  v_ret_id uuid; v_ret_ids uuid[]; v_ret_imp numeric; v_ret_nota text; v_pag date;
  v_avisos jsonb := '[]'::jsonb;
  n_nuevas int := 0; n_casadas int := 0; n_ya int := 0; n_mal int := 0; n_prov int := 0; n_renum int := 0;
  o_nuevos int := 0; o_ya int := 0; o_casados int := 0; o_renum int := 0; o_mal int := 0; v_numero int;
  v_res jsonb;
begin
  if not exists (select 1 from public.company_tax_profile where company_id = p_company and account_id = v_account
                  and tax_regime in ('directa_normal', 'directa_simplificada')) then
    raise exception 'Esta empresa no lleva estimación directa: lo de ERP10 que se trae aquí son los libros de un autónomo.' using errcode = '22023';
  end if;
  if p_recibidas is not null and jsonb_typeof(p_recibidas) <> 'array' or p_otros is not null and jsonb_typeof(p_otros) <> 'array' then
    raise exception 'Las recibidas y los otros gastos van en dos listas.' using errcode = '22023';
  end if;
  if p_actividades is not null and jsonb_typeof(p_actividades) <> 'array' then
    raise exception 'Las actividades atadas van en una lista.' using errcode = '22023';
  end if;

  begin
    -- ── Las actividades atadas: de esta empresa, vivas y sin otro número de ERP10. Al traer, se quedan con el suyo. ──
    for r in select value from jsonb_array_elements(coalesce(p_actividades, '[]'::jsonb)) loop
      select * into v_ca from public.company_activity
       where id = nullif(r->>'actividad_id', '')::uuid and company_id = p_company and account_id = v_account;
      if v_ca.id is null or v_ca.ended_on is not null then
        v_avisos := v_avisos || to_jsonb(format('Actividad %s de ERP10: la de Sumied a la que se ataba no es de esta empresa o está de baja; no se ata.', r->>'numero'));
        continue;
      end if;
      if v_ca.erp10_number is not null and v_ca.erp10_number <> (r->>'numero')::int then
        v_avisos := v_avisos || to_jsonb(format('Actividad %s de ERP10: la de Sumied ya es la actividad %s de ERP10; no se ata.', r->>'numero', v_ca.erp10_number));
        continue;
      end if;
      if v_mapa ? (r->>'numero') then continue; end if;
      v_mapa := v_mapa || jsonb_build_object(r->>'numero', v_ca.id);
      n_atadas := n_atadas + 1;
      if v_ca.erp10_number is null then
        update public.company_activity set erp10_number = (r->>'numero')::int where id = v_ca.id;
        n_numeradas := n_numeradas + 1;
      end if;
    end loop;

    -- ── Las recibidas ──
    for r in select value from jsonb_array_elements(coalesce(p_recibidas, '[]'::jsonb)) loop
      v_num := format('n.º %s del %s (actividad %s)', r->>'numero', r->>'ejercicio', r->>'actividad');
      if exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = 'recibida'
                  and k.ejercicio = (r->>'ejercicio')::int and k.actividad = (r->>'actividad')::int and k.numero = (r->>'numero')::int) then
        n_ya := n_ya + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'recibidas_ya'); continue;
      end if;
      v_fecha := nullif(r->>'fecha', '')::date;
      v_total := nullif(r->>'total', '')::numeric;
      v_grupo := r->>'grupo';
      if v_fecha is null or v_total is null then
        n_mal := n_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'recibidas_no_entran'); v_avisos := v_avisos || to_jsonb(format('Recibida %s: sin fecha o sin total en ERP10; no entra.', v_num)); continue;
      end if;
      if v_grupo is null or not exists (select 1 from public.conta_grupo_estimacion where tipo = 'gastos' and codigo = v_grupo) then
        n_mal := n_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'recibidas_no_entran'); v_avisos := v_avisos || to_jsonb(format('Recibida %s: el grupo de gastos «%s» no existe; no entra.', v_num, coalesce(v_grupo, ''))); continue;
      end if;
      v_act := nullif(v_mapa->>(r->>'actividad'), '')::uuid;
      if v_act is null then
        n_sin := n_sin + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'recibidas_sin_actividad'); v_sin := v_sin || jsonb_build_object(r->>'actividad', coalesce((v_sin->>(r->>'actividad'))::int, 0) + 1); continue;
      end if;
      v_nif := public._conta_nif_clave(r->>'nif');
      v_pag := nullif(r->>'pagada', '')::date;

      -- ¿Ya está en Sumied? La misma factura (número y total) del mismo NIF: la leída del PDF, la de Compras.
      select i.id into v_ya from public.supplier_invoice i
        left join public.supplier s on s.id = i.supplier_id and s.account_id = i.account_id
       where i.account_id = v_account and i.company_id = p_company and i.status not in ('anulada', 'descartada') and i.discarded_at is null
         and public.conta_clave_numero(i.invoice_number) = public.conta_clave_numero(r->>'factura')
         and round(i.grand_total * 100) = round(v_total * 100)
         and v_nif is not null
         and public._conta_nif_clave(coalesce(s.tax_id, i.issuer_tax_id, i.reading->'factura'->'proveedor'->>'nif')) = v_nif
       order by i.created_at limit 1;

      if v_ya is not null then
        v_guardada := exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v_ya);
        if not v_guardada then
          -- Su número en los libros: el de ERP10 si está libre ese año en Sumied; si no (ERP10 numera por actividad y Sumied por
          -- empresa), el siguiente libre, y se dice. El de ERP10 se queda en conta_estimacion_erp10 y la pantalla los enseña juntos.
          perform 1 from public.company where id = p_company for update;
          v_numero := (r->>'numero')::int;
          if exists (select 1 from public.conta_estimacion_grupo g join public.supplier_invoice si on si.id = g.documento_id
                      where g.company_id = p_company and g.documento = 'recibida' and g.numero = v_numero
                        and extract(year from si.invoice_date) = extract(year from v_fecha)) then
            select coalesce(max(g.numero), 0) + 1 into v_numero from public.conta_estimacion_grupo g join public.supplier_invoice si on si.id = g.documento_id
             where g.company_id = p_company and g.documento = 'recibida' and extract(year from si.invoice_date) = extract(year from v_fecha);
            n_renum := n_renum + 1;
            v_avisos := v_avisos || to_jsonb(format('Recibida %s: en los libros de Sumied lleva el número %s (el %s ya lo tiene otra de ese año); se ven los dos juntos.', v_num, v_numero, r->>'numero'));
          end if;
          insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, actividad_id, grupo, numero,
            cobro_fecha, cobro_importe, cobro_datos, cambiado_en, cambiado_por, cambiado_por_nombre)
          values (v_account, p_company, 'recibida', v_ya, v_act, v_grupo, v_numero,
            v_pag, case when v_pag is not null then coalesce(nullif(r->>'importe_pagado', '')::numeric, v_total) end,
            case when v_pag is not null then 'Pagada en ERP10' end, now(), auth.uid(), coalesce(v_quien, 'ERP10'));
        end if;
        insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
        values (v_account, p_company, 'recibida', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_ya,
                case when v_guardada then 'ya_guardada' else 'casada' end, v_quien);
        n_casadas := n_casadas + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'recibidas_casadas');
        continue;
      end if;

      -- El proveedor, por su NIF en la cuenta; si no lo hay, se da de alta con el nombre y el NIF de ERP10.
      v_sup := null;
      if v_nif is not null then
        select s.id into v_sup from public.supplier s
         where s.account_id = v_account and s.archived_at is null and public._conta_nif_clave(s.tax_id) = v_nif order by s.created_at limit 1;
        if v_sup is null and nullif(btrim(coalesce(r->>'proveedor', '')), '') is not null then
          insert into public.supplier (account_id, name, tax_id) values (v_account, btrim(r->>'proveedor'), v_nif) returning id into v_sup;
          n_prov := n_prov + 1;
        end if;
      end if;

      -- La retención, con su tipo (el de ERP10, si es uno solo de los de la base); si no, sin ella y dicho en la nota.
      v_ret_id := null; v_ret_imp := abs(nullif(r->'retencion'->>'cuota', '')::numeric); v_ret_nota := null;
      if coalesce(v_ret_imp, 0) = 0 then
        v_ret_imp := null;
      else
        select array_agg(w.id order by w.sort_order, w.code) into v_ret_ids from public.withholding_rate w
         where (w.is_system or w.account_id = v_account) and w.code <> 'capital' and w.rate > 0
           and (w.valid_from is null or w.valid_from <= v_fecha) and (w.valid_to is null or w.valid_to >= v_fecha)
           and abs(w.rate - abs(nullif(r->'retencion'->>'pct', '')::numeric)) < 0.005;
        if coalesce(cardinality(v_ret_ids), 0) = 1 then v_ret_id := v_ret_ids[1];
        else v_ret_nota := format(' Trae una retención de %s € que no tiene tipo en Sumied: mírala.', v_ret_imp); v_ret_imp := null;
        end if;
      end if;

      -- Su número en los libros: el de ERP10 si está libre ese año en Sumied; si no (ERP10 numera por actividad y Sumied por
      -- empresa), el siguiente libre, y se dice. El de ERP10 se queda en conta_estimacion_erp10 y la pantalla los enseña juntos.
      perform 1 from public.company where id = p_company for update;
      v_numero := (r->>'numero')::int;
      if exists (select 1 from public.conta_estimacion_grupo g join public.supplier_invoice si on si.id = g.documento_id
                  where g.company_id = p_company and g.documento = 'recibida' and g.numero = v_numero
                    and extract(year from si.invoice_date) = extract(year from v_fecha)) then
        select coalesce(max(g.numero), 0) + 1 into v_numero from public.conta_estimacion_grupo g join public.supplier_invoice si on si.id = g.documento_id
         where g.company_id = p_company and g.documento = 'recibida' and extract(year from si.invoice_date) = extract(year from v_fecha);
        n_renum := n_renum + 1;
        v_avisos := v_avisos || to_jsonb(format('Recibida %s: en los libros de Sumied lleva el número %s (el %s ya lo tiene otra de ese año); se ven los dos juntos.', v_num, v_numero, r->>'numero'));
      end if;
      insert into public.supplier_invoice (account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source,
        issuer_name, issuer_tax_id, tax_base_total, tax_total, surcharge_total, grand_total, withholding_amount, withholding_rate_id,
        needs_review, notes, created_by_name)
      values (v_account, p_company, v_sup, case when v_total < 0 then 'credit_note' else 'invoice' end,
        nullif(btrim(coalesce(r->>'factura', '')), ''), v_fecha, 'aprobada', 'traida',
        nullif(btrim(coalesce(r->>'proveedor', '')), ''), nullif(btrim(coalesce(r->>'nif', '')), ''),
        abs((select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x)),
        abs((select coalesce(sum((x->>'cuota')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x)),
        nullif(abs(coalesce(nullif(r->>'recargo', '')::numeric, 0)), 0), abs(v_total), v_ret_imp, v_ret_id,
        v_ret_nota is not null, format('Traída de ERP10: %s.%s', v_num, coalesce(v_ret_nota, '')), coalesce(v_quien, 'ERP10'))
      returning id into v_inv;
      insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, surcharge_pct, surcharge_amount)
      select v_account, v_inv, coalesce(nullif(x->>'pct', '')::numeric, 0), abs((x->>'base')::numeric), abs(coalesce(nullif(x->>'cuota', '')::numeric, 0)), null, 0
        from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x where coalesce(nullif(x->>'base', '')::numeric, 0) <> 0;
      insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, actividad_id, grupo, numero,
        cobro_fecha, cobro_importe, cobro_datos, cambiado_en, cambiado_por, cambiado_por_nombre)
      values (v_account, p_company, 'recibida', v_inv, v_act, v_grupo, v_numero,
        v_pag, case when v_pag is not null then coalesce(nullif(r->>'importe_pagado', '')::numeric, abs(v_total)) end,
        case when v_pag is not null then 'Pagada en ERP10' end, now(), auth.uid(), coalesce(v_quien, 'ERP10'));
      insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
      values (v_account, p_company, 'recibida', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_inv, 'nueva', v_quien);
      n_nuevas := n_nuevas + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'recibidas_nuevas');
    end loop;

    -- ── Los otros gastos ──
    for r in select value from jsonb_array_elements(coalesce(p_otros, '[]'::jsonb)) loop
      v_num := format('n.º %s del %s (actividad %s)', r->>'numero', r->>'ejercicio', r->>'actividad');
      if exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = 'otro_gasto'
                  and k.ejercicio = (r->>'ejercicio')::int and k.actividad = (r->>'actividad')::int and k.numero = (r->>'numero')::int) then
        o_ya := o_ya + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ya'); continue;
      end if;
      v_fecha := nullif(r->>'fecha', '')::date;
      v_imp := nullif(r->>'importe', '')::numeric;
      v_grupo := r->>'grupo';
      if v_fecha is null or coalesce(v_imp, 0) = 0 or extract(year from v_fecha)::int <> (r->>'ejercicio')::int then
        o_mal := o_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_no_entran'); v_avisos := v_avisos || to_jsonb(format('Otro gasto %s: sin fecha del año, o sin importe, en ERP10; no entra.', v_num)); continue;
      end if;
      if v_grupo is null or not exists (select 1 from public.conta_grupo_estimacion where tipo = 'gastos' and codigo = v_grupo) then
        o_mal := o_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_no_entran'); v_avisos := v_avisos || to_jsonb(format('Otro gasto %s: el grupo de gastos «%s» no existe; no entra.', v_num, coalesce(v_grupo, ''))); continue;
      end if;
      v_act := nullif(v_mapa->>(r->>'actividad'), '')::uuid;
      if v_act is null then
        n_sin := n_sin + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_sin_actividad'); v_sin := v_sin || jsonb_build_object(r->>'actividad', coalesce((v_sin->>(r->>'actividad'))::int, 0) + 1); continue;
      end if;
      -- ¿Ya está apuntado en Sumied (a mano)? El mismo día, el mismo importe y el mismo grupo, y no traído antes: es ése.
      select m.id into v_ya from public.conta_otro_movimiento m
       where m.company_id = p_company and m.account_id = v_account and m.tipo = 'gasto' and m.fecha = v_fecha
         and not exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = m.id)
         and (select coalesce(sum(l.importe), 0) from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id) = v_imp
         and exists (select 1 from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id and l.grupo = v_grupo)
       order by m.numero limit 1;
      if v_ya is not null then
        insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
        values (v_account, p_company, 'otro_gasto', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_ya, 'ya_guardada', v_quien);
        o_casados := o_casados + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_casados');
        continue;
      end if;
      -- Su número: el de ERP10 si está libre en Sumied ese año; si no (ERP10 numera por actividad y Sumied por empresa, o
      -- ya lo tiene uno apuntado aquí), el siguiente libre, y se dice. El de ERP10 se queda en conta_estimacion_erp10 y la
      -- pantalla los enseña juntos (para buscarlo por los dos).
      v_numero := (r->>'numero')::int;
      perform 1 from public.company where id = p_company for update;
      if exists (select 1 from public.conta_otro_movimiento m where m.company_id = p_company and m.tipo = 'gasto'
                  and m.ejercicio = (r->>'ejercicio')::int and m.numero = v_numero) then
        select coalesce(max(m.numero), 0) + 1 into v_numero from public.conta_otro_movimiento m
         where m.company_id = p_company and m.tipo = 'gasto' and m.ejercicio = (r->>'ejercicio')::int;
        o_renum := o_renum + 1;
        v_avisos := v_avisos || to_jsonb(format('Otro gasto %s: entra con el número %s de Sumied (el %s ya lo tiene otro gasto de este año).', v_num, v_numero, r->>'numero'));
      end if;
      v_conc := left(btrim(coalesce(nullif(btrim(r->>'concepto'), ''), nullif(btrim(r->>'proveedor'), ''), 'Otro gasto de ERP10')), 40);
      insert into public.conta_otro_movimiento (account_id, company_id, tipo, ejercicio, numero, fecha, actividad_id, tercero_nombre, tercero_nif,
        cobro_fecha, cobro_datos, creado_por, creado_por_nombre, cambiado_por_nombre)
      values (v_account, p_company, 'gasto', (r->>'ejercicio')::int, v_numero, v_fecha, v_act,
        nullif(left(btrim(coalesce(r->>'proveedor', '')), 40), ''), nullif(left(upper(btrim(coalesce(r->>'nif', ''))), 15), ''),
        nullif(r->>'pagada', '')::date, case when nullif(r->>'pagada', '') is not null then 'Pagado en ERP10' end,
        auth.uid(), coalesce(v_quien, 'ERP10'), coalesce(v_quien, 'ERP10'))
      returning id into v_mov;
      insert into public.conta_otro_movimiento_linea (movimiento_id, account_id, posicion, grupo, concepto, importe)
      values (v_mov, v_account, 1, v_grupo, v_conc, v_imp);
      insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
      values (v_account, p_company, 'otro_gasto', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_mov, 'nueva', v_quien);
      o_nuevos := o_nuevos + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_nuevos');
    end loop;

    -- El ensayo: todo lo de arriba se deshace aquí (el bloque vuelve a como estaba); los recuentos se quedan.
    if coalesce(p_ensayo, true) then
      raise exception 'rec1: ensayo, se deshace' using errcode = 'RE001';
    end if;
  exception when sqlstate 'RE001' then
    null;
  end;

  -- Lo de cada actividad sin atar: no ha entrado, y se dice una vez por actividad.
  select v_avisos || coalesce(jsonb_agg(to_jsonb(format('Actividad %s de ERP10: %s %s no %s porque esa actividad no está atada a ninguna de Sumied.',
           k, v, case when v::int = 1 then 'documento' else 'documentos' end, case when v::int = 1 then 'entra' else 'entran' end)) order by k), '[]'::jsonb)
    into v_avisos from jsonb_each_text(v_sin) as x(k, v);
  v_res := jsonb_build_object('ensayo', coalesce(p_ensayo, true),
    'actividades', jsonb_build_object('atadas', n_atadas, 'numeradas', n_numeradas, 'documentos_sin_atar', n_sin),
    'por_ejercicio', v_por,
    'recibidas', jsonb_build_object('nuevas', n_nuevas, 'casadas', n_casadas, 'ya', n_ya, 'no_entran', n_mal, 'proveedores_nuevos', n_prov, 'renumeradas', n_renum),
    'otros', jsonb_build_object('nuevos', o_nuevos, 'ya', o_ya, 'casados', o_casados, 'renumerados', o_renum, 'no_entran', o_mal),
    'avisos', v_avisos);
  return v_res || jsonb_build_object('texto', format('%s %s %s%s y %s %s%s.%s%s',
    case when coalesce(p_ensayo, true) then 'Entrarían' else 'Traídas' end,
    n_nuevas + n_casadas, case when n_nuevas + n_casadas = 1 then 'factura recibida' else 'facturas recibidas' end,
    case when n_casadas > 0 then format(' (%s ya %s en Sumied: %s con lo de ERP10, sin duplicar)', n_casadas, case when n_casadas = 1 then 'estaba' else 'estaban' end,
      case when coalesce(p_ensayo, true) then 'se guardan' else 'guardadas' end) else '' end,
    o_nuevos + o_casados, case when o_nuevos + o_casados = 1 then 'otro gasto' else 'otros gastos' end,
    case when o_casados > 0 then format(' (%s ya %s apuntado%s aquí)', o_casados, case when o_casados = 1 then 'estaba' else 'estaban' end, case when o_casados = 1 then '' else 's' end) else '' end,
    case when n_ya + o_ya > 0 then format(' Ya traído antes: %s.', n_ya + o_ya) else '' end,
    case when n_mal + o_mal + n_sin > 0 then format(' No %s: %s (abajo, por qué).', case when n_mal + o_mal + n_sin = 1 then 'entra' else 'entran' end, n_mal + o_mal + n_sin) else '' end));
end $$;
comment on function public.conta_estimacion_traer_erp10(uuid, jsonb, jsonb, jsonb, boolean, text) is
  'REC1 · Trae a Sumied las recibidas y los otros gastos de la contabilidad de estimación de ERP10, como guardados (con su grupo, su actividad atada por epígrafe —sin atar, no entra—, su número de ERP10 y su pago), una sola vez (conta_estimacion_erp10) y casados con la misma factura si ya estaba (leída del PDF). Con ensayo (por defecto) no escribe nada y dice lo que entraría. Un administrador o encargado de la cuenta.';
revoke all on function public.conta_estimacion_traer_erp10(uuid, jsonb, jsonb, jsonb, boolean, text) from public, anon;
grant execute on function public.conta_estimacion_traer_erp10(uuid, jsonb, jsonb, jsonb, boolean, text) to authenticated, service_role;
