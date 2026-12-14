-- supabase/migrations/20261214T0851_grp1_leer_lineas.sql
-- cambia: public.conta_estimacion_grupo · prueba: supabase/staging/sql/20261214_grp1_varios_grupos_prueba.sql
-- cambia: public.conta_estimacion_emitida · prueba: supabase/staging/sql/20261214_grp1_varios_grupos_prueba.sql
-- cambia: public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text) · prueba: supabase/staging/sql/20261214_grp1_varios_grupos_prueba.sql
-- cambia: public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text) · prueba: supabase/staging/sql/20261214_grp1_varios_grupos_prueba.sql
--
-- GRP1 (14/12) · VARIOS GRUPOS POR FACTURA: EL CAMBIO DE LECTURA. Va detrás de 20261214T0850 (la tabla de las líneas y sus
-- funciones, que solo añade). Desde aquí, toda factura guardada tiene sus líneas, y los libros las leen (sin camino
-- paralelo: la línea única de hoy pasa a ser la primera).
--
--   1. Dos disparadores (CAMBIAN cómo se escribe en dos tablas que existen, declarados arriba con su prueba de staging):
--      · en conta_estimacion_grupo: al guardar una factura (cualquier camino: Guardar, Guardar las marcadas, Traer de ERP10,
--        Revisar el banco), si aún no tiene líneas, la primera es la factura entera con su grupo; si después cambia su grupo
--        (el Guardar de siempre, con un solo grupo), la primera línea coge ese grupo. Las demás líneas no se tocan;
--      · en conta_estimacion_emitida (las emitidas traídas de ERP10): lo mismo.
--   2. La línea única de lo que ya está guardado pasa a ser la primera: un insert de lo que aún no tiene líneas (en
--      producción, medido en solo lectura el 14/12 a las 08:55: conta_estimacion_grupo y conta_estimacion_emitida tienen 0
--      filas; en staging, las que haya). Solo añade filas a la tabla nueva: no cambia ninguna de las que existen.
--   3. conta_estimacion_traer_erp10 y conta_estimacion_traer_erp10_ingresos (CAMBIAN EN CALIENTE, misma firma, con respaldo):
--      lo de antes sigue igual y, además, las repartidas en varios grupos ENTRAN con todas sus líneas (recibidas y emitidas,
--      con «grupos»: [{grupo, importe}]; otros gastos y otros ingresos, con «lineas»: [{grupo, importe}]). Lo que se quedó
--      esperando en una traída anterior entra en la siguiente, sin duplicar nada: la clave es la de siempre
--      (conta_estimacion_erp10), y lo que esperaba nunca llegó a tenerla. Una repartida cuyos importes no suman su base, o
--      con un grupo que no existe, no entra y se dice.
-- Nada en el camino del pedido. Se puede pasar dos veces seguidas (create or replace, drop trigger if exists, on conflict).
--
-- Respaldo de las dos funciones antes (_respaldar_funcion), para la vuelta atrás.
-- Vuelta atrás: supabase/vuelta-atras/20261214T0851_grp1_leer_lineas.down.sql

select public._respaldar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261214T0851_grp1_leer_lineas');
select public._respaldar_funcion('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261214T0851_grp1_leer_lineas');

-- ── 1. La primera línea, siempre ───────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_estimacion_linea_primera()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  t record;
  v_grupo_id uuid := case when tg_table_name = 'conta_estimacion_grupo' then new.id end;
  v_emitida_id uuid := case when tg_table_name = 'conta_estimacion_emitida' then new.id end;
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.conta_estimacion_linea where grupo_id = v_grupo_id or emitida_id = v_emitida_id) then
      select * into t from public._conta_estimacion_totales(v_grupo_id, v_emitida_id);
      insert into public.conta_estimacion_linea (account_id, company_id, grupo_id, emitida_id, posicion, grupo, base, iva, recargo, retencion)
      values (new.account_id, new.company_id, v_grupo_id, v_emitida_id, 1, new.grupo,
              coalesce(t.base, 0), coalesce(t.iva, 0), coalesce(t.recargo, 0), coalesce(t.retencion, 0));
    end if;
  elsif new.grupo is distinct from old.grupo then
    update public.conta_estimacion_linea set grupo = new.grupo
     where posicion = 1 and (grupo_id = v_grupo_id or emitida_id = v_emitida_id);
  end if;
  return null;
end $$;
revoke all on function public._conta_estimacion_linea_primera() from public, anon, authenticated;
comment on function public._conta_estimacion_linea_primera() is
  'GRP1 · Disparador: una factura guardada (conta_estimacion_grupo) o una emitida traída de ERP10 (conta_estimacion_emitida) sin líneas lleva como primera la factura entera, con su grupo; si cambia su grupo, la primera línea lo coge.';

drop trigger if exists conta_estimacion_grupo_linea_primera on public.conta_estimacion_grupo;
create trigger conta_estimacion_grupo_linea_primera after insert or update of grupo on public.conta_estimacion_grupo
  for each row execute function public._conta_estimacion_linea_primera();
drop trigger if exists conta_estimacion_emitida_linea_primera on public.conta_estimacion_emitida;
create trigger conta_estimacion_emitida_linea_primera after insert or update of grupo on public.conta_estimacion_emitida
  for each row execute function public._conta_estimacion_linea_primera();

-- ── 2. Lo ya guardado: su línea única, la primera ──────────────────────────────────────────────────────────────────────
insert into public.conta_estimacion_linea (account_id, company_id, grupo_id, emitida_id, posicion, grupo, base, iva, recargo, retencion)
select g.account_id, g.company_id, g.id, null, 1, g.grupo, coalesce(t.base, 0), coalesce(t.iva, 0), coalesce(t.recargo, 0), coalesce(t.retencion, 0)
  from public.conta_estimacion_grupo g cross join lateral public._conta_estimacion_totales(g.id, null) t
 where not exists (select 1 from public.conta_estimacion_linea l where l.grupo_id = g.id)
on conflict do nothing;
insert into public.conta_estimacion_linea (account_id, company_id, grupo_id, emitida_id, posicion, grupo, base, iva, recargo, retencion)
select e.account_id, e.company_id, null, e.id, 1, e.grupo, e.base, e.iva, e.recargo, e.retencion
  from public.conta_estimacion_emitida e
 where not exists (select 1 from public.conta_estimacion_linea l where l.emitida_id = e.id)
on conflict do nothing;

-- ── 3. Traer de ERP10 las repartidas en varios grupos ──────────────────────────────────────────────────────────────────
-- p_recibidas: [{…, grupo, grupos:[{grupo, importe}] (solo si va repartida), …}] · p_otros: [{…, grupo, lineas:[{grupo, importe}]?, …}]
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
  -- GRP1 · Las repartidas en varios grupos: sus grupos con su importe (la base de cada uno), el id de la guardada y las cuentas.
  v_lineas jsonb; v_gid uuid; v_mal text; n_repartidas int := 0; o_repartidos int := 0;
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
      -- GRP1 · Repartida en varios grupos (como ERP10: GrupoGastos2..5 con ImporteGasto1..5): entra con todas sus líneas. Cada grupo
      -- tiene que existir y sus importes, sumar la base de la factura; si no, no entra y se dice (ninguna entra a medias).
      v_lineas := case when jsonb_typeof(r->'grupos') = 'array' and jsonb_array_length(r->'grupos') > 1 then r->'grupos' end;
      v_mal := null;
      if v_lineas is not null then
        select string_agg(distinct coalesce(x->>'grupo', ''), ', ') into v_mal from jsonb_array_elements(v_lineas) x
         where not exists (select 1 from public.conta_grupo_estimacion g where g.tipo = 'gastos' and g.codigo = x->>'grupo');
        if v_mal is not null then
          v_mal := format('Recibida %s: va repartida en grupos de gastos que no existen (%s); no entra.', v_num, v_mal);
        elsif round(abs((select sum((x->>'importe')::numeric) from jsonb_array_elements(v_lineas) x)) * 100)
              <> round(abs((select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x)) * 100) then
          v_mal := format('Recibida %s: los importes de sus grupos suman %s € y su base %s €; no entra.', v_num,
            (select sum((x->>'importe')::numeric) from jsonb_array_elements(v_lineas) x),
            (select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x));
        end if;
        if v_mal is not null then
          n_mal := n_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'recibidas_no_entran'); v_avisos := v_avisos || to_jsonb(v_mal); continue;
        end if;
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
        -- GRP1 · Repartida y casada con la que ya estaba (la del PDF): su base tiene que ser la de ERP10 para repartirla igual.
        if not v_guardada and v_lineas is not null and round((select tax_base_total from public.supplier_invoice where id = v_ya) * 100)
            <> round(abs((select sum((x->>'importe')::numeric) from jsonb_array_elements(v_lineas) x)) * 100) then
          n_mal := n_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'recibidas_no_entran');
          v_avisos := v_avisos || to_jsonb(format('Recibida %s: ya estaba en Sumied con otra base que la de sus grupos en ERP10; no se reparte sola: mírala.', v_num)); continue;
        end if;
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
            case when v_pag is not null then 'Pagada en ERP10' end, now(), auth.uid(), coalesce(v_quien, 'ERP10'))
          returning id into v_gid;
          if v_lineas is not null then perform public._conta_estimacion_lineas_escribir(v_gid, null, v_lineas); n_repartidas := n_repartidas + 1; end if;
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
        case when v_pag is not null then 'Pagada en ERP10' end, now(), auth.uid(), coalesce(v_quien, 'ERP10'))
      returning id into v_gid;
      -- GRP1 · La repartida, con todas sus líneas (la base de cada grupo; I.V.A., recargo y retención en proporción).
      if v_lineas is not null then perform public._conta_estimacion_lineas_escribir(v_gid, null, v_lineas); n_repartidas := n_repartidas + 1; end if;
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
      -- GRP1 · Repartido en varios grupos: sus líneas (grupo e importe), que suman su importe y con grupos que existen.
      v_lineas := case when jsonb_typeof(r->'lineas') = 'array' and jsonb_array_length(r->'lineas') > 1 then r->'lineas' end;
      if v_lineas is not null and (exists (select 1 from jsonb_array_elements(v_lineas) x where not exists (select 1 from public.conta_grupo_estimacion g where g.tipo = 'gastos' and g.codigo = x->>'grupo'))
          or exists (select 1 from jsonb_array_elements(v_lineas) x where coalesce(nullif(x->>'importe', '')::numeric, 0) = 0)
          or round((select sum((x->>'importe')::numeric) from jsonb_array_elements(v_lineas) x) * 100) <> round(v_imp * 100)) then
        o_mal := o_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Otro gasto %s: sus grupos no existen todos o sus importes no suman %s €; no entra.', v_num, v_imp)); continue;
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
      select v_mov, v_account, x.ordinality, x.value->>'grupo', v_conc, (x.value->>'importe')::numeric
        from jsonb_array_elements(coalesce(v_lineas, jsonb_build_array(jsonb_build_object('grupo', v_grupo, 'importe', v_imp)))) with ordinality x;
      if v_lineas is not null then o_repartidos := o_repartidos + 1; end if;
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
    'recibidas', jsonb_build_object('nuevas', n_nuevas, 'casadas', n_casadas, 'ya', n_ya, 'no_entran', n_mal, 'proveedores_nuevos', n_prov, 'renumeradas', n_renum, 'repartidas', n_repartidas),
    'otros', jsonb_build_object('nuevos', o_nuevos, 'ya', o_ya, 'casados', o_casados, 'renumerados', o_renum, 'no_entran', o_mal, 'repartidos', o_repartidos),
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
  'REC1 · Trae a Sumied las recibidas y los otros gastos de la contabilidad de estimación de ERP10, como guardados (con su grupo —GRP1: o sus grupos, con todas sus líneas—, su actividad atada por epígrafe —sin atar, no entra—, su número de ERP10 y su pago), una sola vez (conta_estimacion_erp10) y casados con lo que ya estaba. Con ensayo, no escribe.';
revoke all on function public.conta_estimacion_traer_erp10(uuid, jsonb, jsonb, jsonb, boolean, text) from public, anon;
grant execute on function public.conta_estimacion_traer_erp10(uuid, jsonb, jsonb, jsonb, boolean, text) to authenticated, service_role;

-- p_emitidas: [{…, grupo, grupos:[{grupo, importe}]?, …}] · p_otros: [{…, grupo, lineas:[{grupo, importe}]?, …}]
create or replace function public.conta_estimacion_traer_erp10_ingresos(
  p_company uuid, p_emitidas jsonb, p_otros jsonb, p_actividades jsonb, p_ensayo boolean default true, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_quien text := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  v_mapa jsonb := '{}'::jsonb; v_sin jsonb := '{}'::jsonb; v_por jsonb := '{}'::jsonb; v_avisos jsonb := '[]'::jsonb;
  v_ca public.company_activity;
  r jsonb; v_act uuid; v_grupo text; v_fecha date; v_total numeric; v_num text; v_ya uuid; v_id uuid; v_numero int; v_imp numeric; v_conc text;
  e_nuevas int := 0; e_casadas int := 0; e_ya int := 0; e_mal int := 0; n_sin int := 0;
  o_nuevos int := 0; o_casados int := 0; o_ya int := 0; o_mal int := 0; o_renum int := 0;
  -- GRP1 · Las repartidas en varios grupos.
  v_lineas jsonb; v_mal text; e_repartidas int := 0; o_repartidos int := 0;
begin
  if not exists (select 1 from public.company_tax_profile where company_id = p_company and account_id = v_account
                  and tax_regime in ('directa_normal', 'directa_simplificada')) then
    raise exception 'Esta empresa no lleva estimación directa: lo de ERP10 que se trae aquí son los libros de un autónomo.' using errcode = '22023';
  end if;
  if p_emitidas is not null and jsonb_typeof(p_emitidas) <> 'array' or p_otros is not null and jsonb_typeof(p_otros) <> 'array'
     or p_actividades is not null and jsonb_typeof(p_actividades) <> 'array' then
    raise exception 'Las emitidas, los otros ingresos y las actividades van en listas.' using errcode = '22023';
  end if;

  begin
    -- Las actividades atadas: de esta empresa y vivas (o de baja con su número: lo de años pasados también es suyo).
    for r in select value from jsonb_array_elements(coalesce(p_actividades, '[]'::jsonb)) loop
      select * into v_ca from public.company_activity where id = nullif(r->>'actividad_id', '')::uuid and company_id = p_company and account_id = v_account;
      if v_ca.id is null or (v_ca.erp10_number is not null and v_ca.erp10_number <> (r->>'numero')::int) then
        v_avisos := v_avisos || to_jsonb(format('Actividad %s de ERP10: la de Sumied a la que se ataba no es de esta empresa o ya es otra actividad de ERP10; no se ata.', r->>'numero'));
        continue;
      end if;
      v_mapa := v_mapa || jsonb_build_object(r->>'numero', v_ca.id);
    end loop;

    -- ── Las emitidas ──
    for r in select value from jsonb_array_elements(coalesce(p_emitidas, '[]'::jsonb)) loop
      v_num := format('n.º %s del %s (actividad %s)', r->>'numero', r->>'ejercicio', r->>'actividad');
      if exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = 'emitida'
                  and k.ejercicio = (r->>'ejercicio')::int and k.actividad = (r->>'actividad')::int and k.numero = (r->>'numero')::int) then
        e_ya := e_ya + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_ya'); continue;
      end if;
      v_fecha := nullif(r->>'fecha', '')::date;
      v_total := nullif(r->>'total', '')::numeric;
      v_grupo := r->>'grupo';
      if v_fecha is null or v_total is null or extract(year from v_fecha)::int not between (r->>'ejercicio')::int - 1 and (r->>'ejercicio')::int + 1 then
        e_mal := e_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Emitida %s: sin fecha o sin total en ERP10; no entra.', v_num)); continue;
      end if;
      if v_grupo is null or not exists (select 1 from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = v_grupo) then
        e_mal := e_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Emitida %s: el grupo de ingresos «%s» no existe; no entra.', v_num, coalesce(v_grupo, ''))); continue;
      end if;
      -- GRP1 · Repartida en varios grupos (ING2..5 con IMPI1..5): entra con todas sus líneas, que suman su base.
      v_lineas := case when jsonb_typeof(r->'grupos') = 'array' and jsonb_array_length(r->'grupos') > 1 then r->'grupos' end;
      v_mal := null;
      if v_lineas is not null then
        select string_agg(distinct coalesce(x->>'grupo', ''), ', ') into v_mal from jsonb_array_elements(v_lineas) x
         where not exists (select 1 from public.conta_grupo_estimacion g where g.tipo = 'ingresos' and g.codigo = x->>'grupo');
        if v_mal is not null then
          v_mal := format('Emitida %s: va repartida en grupos de ingresos que no existen (%s); no entra.', v_num, v_mal);
        elsif round((select sum((x->>'importe')::numeric) from jsonb_array_elements(v_lineas) x) * 100)
              not in (round((select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x) * 100),
                      -round((select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x) * 100)) then
          v_mal := format('Emitida %s: los importes de sus grupos suman %s € y su base %s €; no entra.', v_num,
            (select sum((x->>'importe')::numeric) from jsonb_array_elements(v_lineas) x),
            (select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x));
        end if;
        if v_mal is not null then
          e_mal := e_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_no_entran'); v_avisos := v_avisos || to_jsonb(v_mal); continue;
        end if;
      end if;
      v_act := nullif(v_mapa->>(r->>'actividad'), '')::uuid;
      if v_act is null then
        n_sin := n_sin + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_sin_actividad');
        v_sin := v_sin || jsonb_build_object(r->>'actividad', coalesce((v_sin->>(r->>'actividad'))::int, 0) + 1); continue;
      end if;
      -- ¿Ya está en Sumied como factura suya (emitida en Facturación)? El mismo número y el mismo total: es ésa, no se duplica.
      select ci.id into v_ya from public.customer_invoice ci
       where ci.account_id = v_account and ci.company_id = p_company and ci.status = 'emitida'
         and nullif(btrim(coalesce(r->>'factura', '')), '') is not null
         and public.conta_clave_numero(ci.number_text) = public.conta_clave_numero(r->>'factura')
         and round(ci.total * 100) = round(v_total * 100)
       order by ci.created_at limit 1;
      if v_ya is not null then
        insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
        values (v_account, p_company, 'emitida', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_ya, 'ya_guardada', v_quien);
        e_casadas := e_casadas + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_casadas'); continue;
      end if;
      insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_id, actividad_erp10,
        cliente_nombre, cliente_nif, grupo, concepto, tramos, base, iva, recargo, retencion_pct, retencion, total,
        cobro_fecha, cobro_importe, cobro_datos, creado_por, creado_por_nombre)
      values (v_account, p_company, (r->>'ejercicio')::int, (r->>'numero')::int, nullif(btrim(coalesce(r->>'factura', '')), ''), v_fecha, v_act, (r->>'actividad')::int,
        nullif(left(btrim(coalesce(r->>'cliente', '')), 120), ''), nullif(left(upper(btrim(coalesce(r->>'nif', ''))), 20), ''), v_grupo,
        nullif(left(btrim(coalesce(r->>'concepto', '')), 200), ''), coalesce(r->'tramos', '[]'::jsonb),
        (select coalesce(sum((x->>'base')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x),
        (select coalesce(sum((x->>'cuota')::numeric), 0) from jsonb_array_elements(coalesce(r->'tramos', '[]'::jsonb)) x),
        coalesce(nullif(r->>'recargo', '')::numeric, 0), nullif(r->'retencion'->>'pct', '')::numeric, coalesce(nullif(r->'retencion'->>'cuota', '')::numeric, 0), v_total,
        nullif(r->>'cobrada', '')::date, case when nullif(r->>'cobrada', '') is not null then coalesce(nullif(r->>'importe_cobrado', '')::numeric, v_total) end,
        case when nullif(r->>'cobrada', '') is not null then 'Cobrada en ERP10' end, auth.uid(), coalesce(v_quien, 'ERP10'))
      returning id into v_id;
      -- GRP1 · La repartida, con todas sus líneas (la base de cada grupo; I.V.A., recargo y retención en proporción).
      if v_lineas is not null then perform public._conta_estimacion_lineas_escribir(null, v_id, v_lineas); e_repartidas := e_repartidas + 1; end if;
      insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
      values (v_account, p_company, 'emitida', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_id, 'nueva', v_quien);
      e_nuevas := e_nuevas + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'emitidas_nuevas');
    end loop;

    -- ── Los otros ingresos (como los otros gastos del REC1) ──
    for r in select value from jsonb_array_elements(coalesce(p_otros, '[]'::jsonb)) loop
      v_num := format('n.º %s del %s (actividad %s)', r->>'numero', r->>'ejercicio', r->>'actividad');
      if exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = 'otro_ingreso'
                  and k.ejercicio = (r->>'ejercicio')::int and k.actividad = (r->>'actividad')::int and k.numero = (r->>'numero')::int) then
        o_ya := o_ya + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_ya'); continue;
      end if;
      v_fecha := nullif(r->>'fecha', '')::date;
      v_imp := nullif(r->>'importe', '')::numeric;
      v_grupo := r->>'grupo';
      if v_fecha is null or coalesce(v_imp, 0) = 0 or extract(year from v_fecha)::int <> (r->>'ejercicio')::int then
        o_mal := o_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Otro ingreso %s: sin fecha del año, o sin importe, en ERP10; no entra.', v_num)); continue;
      end if;
      if v_grupo is null or not exists (select 1 from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = v_grupo) then
        o_mal := o_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Otro ingreso %s: el grupo de ingresos «%s» no existe; no entra.', v_num, coalesce(v_grupo, ''))); continue;
      end if;
      -- GRP1 · Repartido en varios grupos: sus líneas, que suman su importe y con grupos que existen.
      v_lineas := case when jsonb_typeof(r->'lineas') = 'array' and jsonb_array_length(r->'lineas') > 1 then r->'lineas' end;
      if v_lineas is not null and (exists (select 1 from jsonb_array_elements(v_lineas) x where not exists (select 1 from public.conta_grupo_estimacion g where g.tipo = 'ingresos' and g.codigo = x->>'grupo'))
          or exists (select 1 from jsonb_array_elements(v_lineas) x where coalesce(nullif(x->>'importe', '')::numeric, 0) = 0)
          or round((select sum((x->>'importe')::numeric) from jsonb_array_elements(v_lineas) x) * 100) <> round(v_imp * 100)) then
        o_mal := o_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_no_entran');
        v_avisos := v_avisos || to_jsonb(format('Otro ingreso %s: sus grupos no existen todos o sus importes no suman %s €; no entra.', v_num, v_imp)); continue;
      end if;
      v_act := nullif(v_mapa->>(r->>'actividad'), '')::uuid;
      if v_act is null then
        n_sin := n_sin + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_sin_actividad');
        v_sin := v_sin || jsonb_build_object(r->>'actividad', coalesce((v_sin->>(r->>'actividad'))::int, 0) + 1); continue;
      end if;
      select m.id into v_ya from public.conta_otro_movimiento m
       where m.company_id = p_company and m.account_id = v_account and m.tipo = 'ingreso' and m.fecha = v_fecha
         and not exists (select 1 from public.conta_estimacion_erp10 k where k.documento_id = m.id)
         and (select coalesce(sum(l.importe), 0) from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id) = v_imp
         and exists (select 1 from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id and l.grupo = v_grupo)
       order by m.numero limit 1;
      if v_ya is not null then
        insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
        values (v_account, p_company, 'otro_ingreso', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_ya, 'ya_guardada', v_quien);
        o_casados := o_casados + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_casados'); continue;
      end if;
      v_numero := (r->>'numero')::int;
      perform 1 from public.company where id = p_company for update;
      if exists (select 1 from public.conta_otro_movimiento m where m.company_id = p_company and m.tipo = 'ingreso'
                  and m.ejercicio = (r->>'ejercicio')::int and m.numero = v_numero) then
        select coalesce(max(m.numero), 0) + 1 into v_numero from public.conta_otro_movimiento m
         where m.company_id = p_company and m.tipo = 'ingreso' and m.ejercicio = (r->>'ejercicio')::int;
        o_renum := o_renum + 1;
        v_avisos := v_avisos || to_jsonb(format('Otro ingreso %s: entra con el número %s de Sumied (el %s ya lo tiene otro ingreso de este año).', v_num, v_numero, r->>'numero'));
      end if;
      v_conc := left(btrim(coalesce(nullif(btrim(r->>'concepto'), ''), nullif(btrim(r->>'cliente'), ''), 'Otro ingreso de ERP10')), 40);
      insert into public.conta_otro_movimiento (account_id, company_id, tipo, ejercicio, numero, fecha, actividad_id, tercero_nombre, tercero_nif,
        cobro_fecha, cobro_datos, creado_por, creado_por_nombre, cambiado_por_nombre)
      values (v_account, p_company, 'ingreso', (r->>'ejercicio')::int, v_numero, v_fecha, v_act,
        nullif(left(btrim(coalesce(r->>'cliente', '')), 40), ''), nullif(left(upper(btrim(coalesce(r->>'nif', ''))), 15), ''),
        nullif(r->>'cobrada', '')::date, case when nullif(r->>'cobrada', '') is not null then 'Cobrado en ERP10' end,
        auth.uid(), coalesce(v_quien, 'ERP10'), coalesce(v_quien, 'ERP10'))
      returning id into v_id;
      insert into public.conta_otro_movimiento_linea (movimiento_id, account_id, posicion, grupo, concepto, importe)
      select v_id, v_account, x.ordinality, x.value->>'grupo', v_conc, (x.value->>'importe')::numeric
        from jsonb_array_elements(coalesce(v_lineas, jsonb_build_array(jsonb_build_object('grupo', v_grupo, 'importe', v_imp)))) with ordinality x;
      if v_lineas is not null then o_repartidos := o_repartidos + 1; end if;
      insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como, traida_por_nombre)
      values (v_account, p_company, 'otro_ingreso', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int, v_id, 'nueva', v_quien);
      o_nuevos := o_nuevos + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'otros_ingresos_nuevos');
    end loop;

    if coalesce(p_ensayo, true) then
      raise exception 'imp2: ensayo, se deshace' using errcode = 'RE001';
    end if;
  exception when sqlstate 'RE001' then
    null;
  end;

  select v_avisos || coalesce(jsonb_agg(to_jsonb(format('Actividad %s de ERP10: %s %s no %s porque esa actividad no está atada a ninguna de Sumied.',
           k, v, case when v::int = 1 then 'documento' else 'documentos' end, case when v::int = 1 then 'entra' else 'entran' end)) order by k), '[]'::jsonb)
    into v_avisos from jsonb_each_text(v_sin) as x(k, v);
  return jsonb_build_object('ensayo', coalesce(p_ensayo, true), 'por_ejercicio', v_por,
    'emitidas', jsonb_build_object('nuevas', e_nuevas, 'casadas', e_casadas, 'ya', e_ya, 'no_entran', e_mal, 'repartidas', e_repartidas),
    'otros', jsonb_build_object('nuevos', o_nuevos, 'casados', o_casados, 'ya', o_ya, 'renumerados', o_renum, 'no_entran', o_mal, 'repartidos', o_repartidos),
    'documentos_sin_atar', n_sin, 'avisos', v_avisos,
    'texto', format('%s %s %s y %s %s.%s%s',
      case when coalesce(p_ensayo, true) then 'Entrarían' else 'Traídas' end,
      e_nuevas + e_casadas, case when e_nuevas + e_casadas = 1 then 'factura emitida' else 'facturas emitidas' end,
      o_nuevos + o_casados, case when o_nuevos + o_casados = 1 then 'otro ingreso' else 'otros ingresos' end,
      case when e_ya + o_ya > 0 then format(' Ya traído antes: %s.', e_ya + o_ya) else '' end,
      case when e_mal + o_mal + n_sin > 0 then format(' No %s: %s (abajo, por qué).', case when e_mal + o_mal + n_sin = 1 then 'entra' else 'entran' end, e_mal + o_mal + n_sin) else '' end));
end $$;
revoke all on function public.conta_estimacion_traer_erp10_ingresos(uuid, jsonb, jsonb, jsonb, boolean, text) from public, anon;
grant execute on function public.conta_estimacion_traer_erp10_ingresos(uuid, jsonb, jsonb, jsonb, boolean, text) to authenticated, service_role;
comment on function public.conta_estimacion_traer_erp10_ingresos(uuid, jsonb, jsonb, jsonb, boolean, text) is
  'IMP2 · La hermana de conta_estimacion_traer_erp10 para los ingresos: las emitidas (conta_estimacion_emitida, o casadas con la customer_invoice del mismo número y total) y los otros ingresos (conta_otro_movimiento), guardados —GRP1: las repartidas, con todas sus líneas—, una sola vez (conta_estimacion_erp10), con ensayo.';
