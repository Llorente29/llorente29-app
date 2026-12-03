-- supabase/migrations/20261209T0100_a20a_fecha_emision.sql
--
-- A20a (Julio, 03/12) · LA FECHA DE LAS FACTURAS QUE EMITE SUMIED EN «FACTURAR EL MES». Hasta hoy, conta_qbo_emitir y
-- conta_qbo_simplificadas_emitir ponían la fecha de HOY: noviembre de QBO emitido el 03/12 saldría con fecha 03/12/2026. Lo de la
-- autónoma se arregló a mano después (A13, #928: sus 59 facturas de noviembre, al 30/11/2026). Desde esta tanda, al emitir el
-- mes M:
--   · la fecha de cada factura es el ÚLTIMO DÍA DE M (30/11/2026 para noviembre). Si M aún no ha acabado (emitir el mes en curso),
--     la de hoy: una factura nunca lleva una fecha que aún no ha llegado;
--   · solo hasta el día 15 del mes siguiente: desde el 16, no se emite y lo dice en una frase («Desde el 16/12/2026, lo de
--     noviembre 2026 ya no se factura con fecha de noviembre: va a diciembre 2026.»);
--   · y solo si en esa serie no hay ya una factura con fecha posterior (de Sumied, emitida o anulada, o de Cegid, leída en
--     conta_cegid_factura): si la hay, no emite y lo dice en una frase. Así la numeración y las fechas van en el mismo orden.
-- La factura lleva esa fecha (customer_invoice.issue_date); su asiento la toma de ella (conta_venta_emitir: entry_date y
-- document_date = issue_date), igual que el libro de IVA y la huella; el PDF, de lo guardado en la factura (datosDeEmitida). Una
-- sola fecha para todo.
--
--   · _conta_qbo_fecha_emision (AÑADE): la fecha con que se emite el mes M en una serie, o la frase de por qué no.
--   · conta_qbo_emitir (CAMBIA, misma firma, con respaldo; md5 de prosrc en producción el 03/12 = 879fff24…, el de la 1700 del
--     A09): la fecha de _conta_qbo_fecha_emision, también en seco.
--   · conta_qbo_comprobar (CAMBIA, misma firma, con respaldo; md5 99597c5a…, el de la 0545 del R23e): si el mes ya no se puede
--     emitir con su fecha, lo dice una vez para el lote (no una por factura). Comprueba antes que la empresa es de la cuenta.
--   · conta_qbo_emision_pedir (CAMBIA, misma firma, con respaldo; md5 b57b6d7d…, el de la 0745 del R23g): no pide nada si
--     alguna serie del lote ya no se puede emitir con su fecha.
--   · conta_qbo_simplificadas_emitir (CAMBIA, misma firma, con respaldo; md5 938b1e5a…, el de la 2230 del R23n): las
--     simplificadas (serie S), con la misma fecha.
-- No escribe en ninguna fila. Lo ya emitido no cambia. Nada en el camino del pedido.
--
-- cambia: public.conta_qbo_emitir · prueba: supabase/staging/sql/20261209_a20a_fecha_emision_prueba.sql
-- cambia: public.conta_qbo_comprobar · prueba: supabase/staging/sql/20261209_a20a_fecha_emision_prueba.sql
-- cambia: public.conta_qbo_emision_pedir · prueba: supabase/staging/sql/20261209_a20a_fecha_emision_prueba.sql
-- cambia: public.conta_qbo_simplificadas_emitir · prueba: supabase/staging/sql/20261209_a20a_fecha_emision_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261209T0100_a20a_fecha_emision.down.sql

select public._respaldar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261209T0100_a20a_fecha_emision');
select public._respaldar_funcion('public.conta_qbo_comprobar(uuid,text,text,jsonb,jsonb,text)', '20261209T0100_a20a_fecha_emision');
select public._respaldar_funcion('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)', '20261209T0100_a20a_fecha_emision');
select public._respaldar_funcion('public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)', '20261209T0100_a20a_fecha_emision');

-- 1 · La fecha con que se emite el mes M en una serie --------------------------------------------------------------------------
-- El último día de M (o hoy, si M aún no ha acabado). Para, con su frase (23514, hint «fecha»), desde el día 16 del mes
-- siguiente o si en la serie ya hay una factura (de Sumied o de Cegid) con fecha posterior.
create or replace function public._conta_qbo_fecha_emision(p_company uuid, p_mes text, p_serie text)
returns date language plpgsql stable security definer set search_path = public as $fecha$
declare
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_ini date; v_fin date; v_limite date; v_fecha date; v_num text; v_dia date;
begin
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  v_ini := (p_mes || '-01')::date;
  v_fin := (v_ini + interval '1 month' - interval '1 day')::date;
  v_limite := (v_ini + interval '1 month' + interval '15 days')::date;   -- el día 16 del mes siguiente
  if v_hoy >= v_limite then
    raise exception 'Desde el %, lo de % ya no se factura con fecha de %: va a %.', to_char(v_limite, 'DD/MM/YYYY'),
      public._conta_qbo_mes_palabras(v_ini), split_part(public._conta_qbo_mes_palabras(v_ini), ' ', 1),
      public._conta_qbo_mes_palabras((v_ini + interval '1 month')::date) using errcode = '23514', hint = 'fecha';
  end if;
  if v_hoy < v_ini then
    raise exception '% aún no ha empezado: sus facturas no se emiten todavía.', initcap(public._conta_qbo_mes_palabras(v_ini)) using errcode = '23514', hint = 'fecha';
  end if;
  v_fecha := least(v_hoy, v_fin);
  -- Una factura de la serie con fecha posterior: la de Sumied (emitida o anulada) o la de Cegid (leída).
  select i.number_text, i.issue_date into v_num, v_dia from public.customer_invoice i
   where i.company_id = p_company and i.series_code = p_serie and i.status <> 'borrador' and i.issue_date > v_fecha
   order by i.issue_date, i.number limit 1;
  if v_num is null then
    select f.ejercicio || '/' || f.serie || '/' || f.codigo, to_date(f.fecha_cegid::text, 'YYYYMMDD') into v_num, v_dia from public.conta_cegid_factura f
     where f.company_id = p_company and f.serie = p_serie and f.fecha_cegid > to_char(v_fecha, 'YYYYMMDD')::bigint
     order by f.fecha_cegid, f.codigo limit 1;
  end if;
  if v_num is not null then
    raise exception 'En la serie % ya hay una factura con fecha % (la %): lo de % ya no se factura con fecha de %, va a %.', p_serie,
      to_char(v_dia, 'DD/MM/YYYY'), v_num, public._conta_qbo_mes_palabras(v_ini), split_part(public._conta_qbo_mes_palabras(v_ini), ' ', 1),
      public._conta_qbo_mes_palabras((v_ini + interval '1 month')::date) using errcode = '23514', hint = 'fecha';
  end if;
  return v_fecha;
end $fecha$;
comment on function public._conta_qbo_fecha_emision(uuid, text, text) is
  'A20a · La fecha con que se emiten las facturas del mes p_mes en la serie p_serie: el último día del mes (o hoy, si aún no ha acabado). Para con su frase desde el día 16 del mes siguiente o si la serie ya tiene una factura de fecha posterior.';
revoke all on function public._conta_qbo_fecha_emision(uuid, text, text) from public, anon, authenticated;


-- 2 · conta_qbo_emitir: la de la 1700 (A09), con la fecha del mes. ---------------------------------------------------------------
create or replace function public.conta_qbo_emitir(p_company uuid, p_mes text, p_serie text, p_facturas jsonb, p_fuera jsonb default '[]'::jsonb,
                                                   p_prueba boolean default false, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_m public.conta_factura_sumied_mes;
  v_vb public.conta_factura_visto_bueno; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_anio int;
  v_aj jsonb; v_705 uuid; v_tipo uuid; v_x jsonb; v_l jsonb; v_cli int; v_party uuid; v_fis record; v_cobros text[]; v_lin jsonb; v_fact jsonb;
  v_suma bigint; v_base bigint; v_iva bigint; v_n_ya int; v_cent_ya bigint; v_n_fuera int; v_cent_fuera bigint; v_n int; v_cent bigint;
  v_g jsonb; v_id uuid; v_total numeric; v_e jsonb; v_numero text; v_hechas jsonb := '[]'::jsonb; v_k jsonb;
  v_sup bigint; v_s jsonb; v_cta521 uuid; v_pos int; v_pdf jsonb; v_pdf_base bigint; v_pdf_sup bigint;
  v_seco boolean := coalesce(current_setting('conta.qbo_en_seco', true), '') = 'si'; v_mes_serv date; v_nota text;
  v_trabajo uuid := nullif(current_setting('conta.qbo_trabajo', true), '')::uuid; v_job public.conta_qbo_emision; v_plan jsonb;
  v_ret bigint; v_retiene boolean; v_ret15 uuid;
  -- A09 · Las líneas partidas como Cegid (cantidad × precio de 4 decimales): su suma sin redondear y si la factura lleva alguna.
  v_exacta numeric; v_hay_partida boolean; v_linea_ok boolean;
  -- A20a · La fecha de las facturas: el último día del mes que se factura (_conta_qbo_fecha_emision).
  v_fecha date;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if jsonb_typeof(p_facturas) <> 'array' or jsonb_array_length(p_facturas) = 0 then raise exception 'No hay ninguna factura que emitir.' using errcode = '22023'; end if;
  if p_prueba and jsonb_array_length(p_facturas) <> 1 then raise exception 'La prueba es con una sola factura.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_gestoria_ajustes where company_id = p_company and factura_sumied_desde is not null) then
    raise exception 'Esta empresa no factura con Sumied: enciende «Facturar con Sumied» en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  -- R23g · El año de la numeración (respuesta 6, punto 13): el de hoy, que tiene que ser el del mes que se factura. Si no, no se
  -- sabe con qué numeración va (QBO lo dice) y no se emite.
  v_anio := extract(year from v_hoy)::int;
  if v_anio <> left(p_mes, 4)::int then
    raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
  end if;
  -- El mes, retirado de Cegid y comprobado. El bloqueo de la fila del mes: dos emisiones (o emitir y volver a mandar) se esperan.
  select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes for update;
  if v_seco then null;
  elsif v_m.retirada_at is null then raise exception 'Antes de emitir, se retira de Cegid lo mandado de %: «Retirar de Cegid y emitir».', p_mes using errcode = '23514'; end if;
  if not v_seco and coalesce(v_m.quedan_en_cegid, 1) <> 0 then
    raise exception 'En Cegid siguen % líneas de % sin retirar: no se emite hasta que no quede ninguna.', coalesce(v_m.quedan_en_cegid, 0), p_mes using errcode = '23514';
  end if;
  -- A03 · La empresa que factura con retención (la autónoma, persona física): sus líneas pueden llevar la del 15 %.
  v_retiene := public._conta_qbo_empresa_retiene(p_company);
  select id into v_ret15 from public.withholding_rate where is_system and code = 'profesional' and rate = 15 limit 1;
  if v_retiene and v_ret15 is null then raise exception 'No encuentro la retención del 15 %% de profesionales.' using errcode = '23514'; end if;
  -- El visto bueno de QBO de esa serie y mes.
  select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = p_serie and sustituido_at is null;
  if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie % de %.', p_serie, p_mes using errcode = '23514'; end if;
  -- R23g (Julio, 30/11) · No se emite una factura suelta: fuera de la comprobación en seco, solo emite el trabajo de emitir el mes
  -- entero (conta_qbo_emision_pedir, con su confirmación en pantalla). Ni «la de prueba» ni una llamada directa.
  if not v_seco and v_trabajo is null then
    raise exception 'No se emite una factura suelta: el mes se emite de una vez, con «Emitir» y su confirmación.' using errcode = '23514', hint = 'suelta';
  end if;
  -- R23g · La numeración, justo antes de numerar: con el cerrojo de la serie, Cegid releído (lo mayor de lo leído) y sin huecos.
  perform public._conta_qbo_numeracion_ok(p_company, p_serie, v_anio);
  -- A20a (03/12) · La fecha de cada factura es el último día del mes que se factura (o hoy, si el mes aún no ha acabado), no la
  -- de hoy. Desde el día 16 del mes siguiente, o con una factura de la serie de fecha posterior, no se emite: lo dice en una frase.
  v_fecha := public._conta_qbo_fecha_emision(p_company, p_mes, p_serie);
  -- R23g · En el trabajo de emitir, el lote es el que se pidió y comprobó entero al empezar, con el mismo visto bueno.
  if v_trabajo is not null then
    select * into v_job from public.conta_qbo_emision where id = v_trabajo and company_id = p_company and mes = p_mes;
    select s into v_plan from jsonb_array_elements(v_job.plan->'series') s where s->>'serie' = p_serie;
    if v_job.id is null or v_job.estado <> 'pedido' or v_job.comprobado is null or v_plan is null then
      raise exception 'Este lote no es el que se pidió y se comprobó: no se emite.' using errcode = '23514';
    end if;
    if (v_plan->>'vb_id')::uuid <> v_vb.id then
      raise exception 'El visto bueno de QBO de la serie % ha cambiado desde que se pidió emitir: vuelve a darlo y pide emitir otra vez.', p_serie using errcode = '23514', hint = 'visto_bueno';
    end if;
    if exists (select 1 from jsonb_array_elements(p_facturas) x
                where not exists (select 1 from jsonb_array_elements(v_plan->'facturas') y where y = x)) then
      raise exception 'Una factura de esta tanda no está en el lote que se pidió: no se emite.' using errcode = '23514';
    end if;
  end if;

  -- Cada factura, comprobada antes de escribir nada.
  v_n := 0; v_cent := 0;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    v_cli := (v_x->>'cliente')::int;
    -- A03 · Una línea con retención solo en la empresa que factura con retención (la autónoma); en otra (QBO), nunca.
    if not v_retiene and exists (select 1 from jsonb_array_elements(coalesce(v_x->'lineas', '[]'::jsonb)) l where coalesce((l->>'retencion_cent')::bigint, 0) <> 0) then
      raise exception 'Una línea de la factura del cliente % lleva retención y esta empresa no factura con retención: no se emite.', v_cli using errcode = '23514';
    end if;
    if exists (select 1 from public.conta_factura_sumied_emitida where company_id = p_company and mes = p_mes and serie = p_serie and cliente = v_cli) then
      raise exception 'El cliente % ya tiene su factura de la serie % de %.', v_cli, p_serie, p_mes using errcode = '23505';
    end if;
    select array_agg(value) into v_cobros from jsonb_array_elements_text(v_x->'cobros');
    if coalesce(array_length(v_cobros, 1), 0) = 0 then raise exception 'La factura del cliente % no tiene cobros.', v_cli using errcode = '22023'; end if;
    -- Sus cobros: líneas retiradas de Cegid de ese mes, cliente y serie o, en la serie 3, cobros de Contasimple de ese cliente; y
    -- aún sin factura.
    select c.n, c.cent into v_n_ya, v_suma from public._conta_qbo_cobrado_de(p_company, p_mes, p_serie, v_cli, v_cobros, v_seco) c;
    if v_n_ya <> array_length(v_cobros, 1) then
      raise exception 'Algún cobro de la factura del cliente % no es %: no se emite.', v_cli,
        format('una línea retirada de Cegid de %s, de ese cliente y de la serie %s', p_mes, p_serie)
        || case when p_serie = '3' then ', ni un cobro de Contasimple de ese cliente' else '' end using errcode = '23514';
    end if;
    if exists (select 1 from public.conta_gc_cobro_factura where company_id = p_company and gc_id = any (v_cobros)) then
      raise exception 'Algún cobro de la factura del cliente % ya tiene factura.', v_cli using errcode = '23505';
    end if;
    -- Sus líneas: base + IVA al 21 % línea a línea, que dan exactamente lo cobrado.
    v_base := 0; v_iva := 0; v_ret := 0; v_exacta := 0; v_hay_partida := false; v_linea_ok := true;
    for v_l in select * from jsonb_array_elements(v_x->'lineas') loop
      if nullif(btrim(v_l->>'concepto'), '') is null then raise exception 'Una línea de la factura del cliente % no tiene concepto.', v_cli using errcode = '22023'; end if;
      -- A09 · Una línea partida como Cegid: su base es su cantidad por su precio (hasta 4 decimales), redondeada.
      if nullif(v_l->>'precio', '') is not null then
        if coalesce((v_l->>'cantidad')::numeric, 0) <= 0 or (v_l->>'precio')::numeric <= 0
           or (v_l->>'precio')::numeric <> round((v_l->>'precio')::numeric, 4) or (v_l->>'cantidad')::numeric <> round((v_l->>'cantidad')::numeric, 3) then
          raise exception 'Una línea de la factura del cliente % lleva una cantidad o un precio que no valen (más de 0; el precio, con 4 decimales como mucho).', v_cli using errcode = '22023';
        end if;
        if round((v_l->>'cantidad')::numeric * (v_l->>'precio')::numeric * 100) <> (v_l->>'base_cent')::bigint then
          raise exception 'Una línea de la factura del cliente % no es su cantidad por su precio: no se emite.', v_cli using errcode = '23514';
        end if;
        v_exacta := v_exacta + (v_l->>'cantidad')::numeric * (v_l->>'precio')::numeric;
        if (v_l->>'cantidad')::numeric * (v_l->>'precio')::numeric * 100 <> (v_l->>'base_cent')::bigint then v_hay_partida := true; end if;
      else
        v_exacta := v_exacta + (v_l->>'base_cent')::numeric / 100;
      end if;
      -- R23r · El IVA línea a línea (decisión de Julio, 30/11): la cuota de cada línea es su base al 21 %, redondeada, sin
      -- ningún céntimo de margen; la de la factura (y la 477 del asiento), su suma. A09 · Con alguna línea partida como Cegid
      -- (sin céntimos exactos), la de la factura va sobre la suma sin redondear (abajo); cada línea, ni negativa.
      if (v_l->>'iva_cent')::bigint < 0 then
        raise exception 'Una línea de la factura del cliente % lleva un IVA negativo: no se emite.', v_cli using errcode = '23514';
      end if;
      if (v_l->>'iva_cent')::bigint <> round((v_l->>'base_cent')::numeric * 0.21) then v_linea_ok := false; end if;
      -- A03 · La retención de la línea: solo en la empresa que retiene, y el 15 %% de su base redondeado en la línea (como
      -- _conta_venta_cifras). En otra empresa (QBO), ninguna: como siempre.
      if coalesce((v_l->>'retencion_cent')::bigint, 0) <> 0 then
        if (v_l->>'retencion_cent')::bigint <> round((v_l->>'base_cent')::numeric * 0.15) then
          raise exception 'Una línea de la factura del cliente % no lleva su retención del 15 %% redondeada en la línea: no se emite.', v_cli using errcode = '23514';
        end if;
        v_ret := v_ret + (v_l->>'retencion_cent')::bigint;
      end if;
      v_base := v_base + (v_l->>'base_cent')::bigint; v_iva := v_iva + (v_l->>'iva_cent')::bigint;
    end loop;
    -- A09 · El IVA: con alguna línea partida como Cegid, el 21 % de la suma sin redondear, redondeado al final, y la base, esa suma
    -- redondeada (como Cegid); si no, línea a línea (R23r), como siempre.
    if v_hay_partida then
      if round(v_exacta * 100) <> v_base then
        raise exception 'Las líneas de la factura del cliente % suman % € redondeadas y % € sin redondear: no se emite.', v_cli, public._conta_qbo_eur(v_base), public._conta_qbo_eur(round(v_exacta * 100)::bigint) using errcode = '23514';
      end if;
      if v_iva <> round(v_exacta * 21) then
        raise exception 'El IVA de la factura del cliente % no es el 21 %% de la suma de sus líneas sin redondear (% €), como en Cegid: no se emite.', v_cli, public._conta_qbo_eur(round(v_exacta * 21)::bigint) using errcode = '23514';
      end if;
    elsif not v_linea_ok then
      raise exception 'Una línea de la factura del cliente % no lleva su IVA al 21 %% redondeado en la línea: no se emite.', v_cli using errcode = '23514';
    end if;
    -- R23d · Sus suplidos: sin IVA y fuera de la base; cada uno con qué es y más de 0 €.
    v_sup := 0;
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      if nullif(btrim(v_s->>'frase'), '') is null then raise exception 'Un suplido de la factura del cliente % no dice qué es.', v_cli using errcode = '22023'; end if;
      if coalesce((v_s->>'cent')::bigint, 0) <= 0 then raise exception 'Un suplido de la factura del cliente % es de 0 €.', v_cli using errcode = '22023'; end if;
      v_sup := v_sup + (v_s->>'cent')::bigint;
    end loop;
    -- A03 · Con su retención, si la lleva (la autónoma): base + IVA − retención + suplidos = lo cobrado, al céntimo.
    if v_ret <> 0 and v_sup <> 0 then raise exception 'La factura del cliente % lleva retención y suplidos: aún no se emite así.', v_cli using errcode = '23514'; end if;
    if v_base + v_iva - v_ret + v_sup <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite.', v_cli, public._conta_qbo_eur(v_base + v_iva - v_ret + v_sup), public._conta_qbo_eur(v_suma) using errcode = '23514';
    end if;
    -- R23g · Lo que pinta su PDF: las mismas cifras que sus líneas (las filas suman la base; los suplidos, los suyos).
    v_pdf := v_x->'pdf';
    if v_pdf is null or jsonb_typeof(v_pdf->'filas') <> 'array' or jsonb_array_length(v_pdf->'filas') = 0 then
      raise exception 'Falta cómo sale el PDF de la factura del cliente %: no se emite.', v_cli using errcode = '22023';
    end if;
    select coalesce(sum(case when f->>'tipo' = 'grupo' then (select coalesce(sum((t->>'importeCent')::bigint), 0) from jsonb_array_elements(f->'trabajadores') t)
                             else (f->>'importeCent')::bigint end), 0) into v_pdf_base from jsonb_array_elements(v_pdf->'filas') f;
    select coalesce(sum((s->>'cent')::bigint), 0) into v_pdf_sup from jsonb_array_elements(coalesce(v_pdf->'suplidos', '[]'::jsonb)) s;
    if v_pdf_base <> v_base or v_pdf_sup <> v_sup then
      raise exception 'El PDF de la factura del cliente % no dice lo mismo que sus líneas (% € de base en el PDF y % € en las líneas): no se emite.', v_cli,
        public._conta_qbo_eur(v_pdf_base), public._conta_qbo_eur(v_base) using errcode = '23514';
    end if;
    -- Su ficha: con NIF y dirección (los datos obligatorios del Reglamento de facturación).
    select p.id into v_party from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
     where c.company_id = p_company and c.codigo_cliente = v_cli limit 1;
    if v_party is null then raise exception 'El cliente % no tiene ficha en Sumied con ese código: no se emite.', v_cli using errcode = '23514'; end if;
    select p.tax_id, f.fiscal_street, f.fiscal_postal_code, f.fiscal_city into v_fis from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = v_party;
    if coalesce(btrim(v_fis.tax_id), '') = '' or coalesce(btrim(v_fis.fiscal_street), '') = '' or coalesce(btrim(v_fis.fiscal_postal_code), '') = '' or coalesce(btrim(v_fis.fiscal_city), '') = '' then
      raise exception 'Al cliente % le falta % en su ficha: no se emite.', v_cli,
        case when coalesce(btrim(v_fis.tax_id), '') = '' then 'el NIF' else 'la dirección' end using errcode = '23514';
    end if;
    -- R23d · La 521 de cada suplido: la elegida, o la del cliente que se sabe sin preguntar (o se abrirá una nueva).
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      perform public._conta_qbo_cuenta_suplido(p_company, v_party, (v_s->>'cent')::bigint, nullif(v_s->>'cuenta_id', '')::uuid, false, v_quien);
    end loop;
    v_n := v_n + 1; v_cent := v_cent + v_suma;
  end loop;

  -- El lote contra el visto bueno de QBO (salvo la prueba y salvo en el trabajo, que lo comprobó entero al empezar): lo emitido,
  -- este lote y lo que queda fuera dan lo mismo.
  if not p_prueba and v_trabajo is null then
    select count(*), coalesce(sum(round(i.total * 100)), 0) into v_n_ya, v_cent_ya
      from public.conta_factura_sumied_emitida e join public.customer_invoice i on i.id = e.invoice_id
     where e.company_id = p_company and e.mes = p_mes and e.serie = p_serie;
    select count(*), coalesce(sum((x->>'total_cent')::bigint), 0) into v_n_fuera, v_cent_fuera from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) x;
    if exists (select 1 from jsonb_array_elements(coalesce(p_fuera, '[]'::jsonb)) x where nullif(btrim(x->>'porque'), '') is null) then
      raise exception 'Cada factura que queda fuera lleva su porqué.' using errcode = '22023';
    end if;
    if v_n_ya + v_n + v_n_fuera <> v_vb.facturas or v_cent_ya + v_cent + v_cent_fuera <> round(v_vb.total * 100) then
      raise exception 'Lo emitido (% facturas, % €), este lote (%, % €) y lo que queda fuera (%, % €) no dan el visto bueno de QBO de la serie % (% facturas, % €): no se emite.',
        v_n_ya, public._conta_qbo_eur(v_cent_ya), v_n, public._conta_qbo_eur(v_cent), v_n_fuera, public._conta_qbo_eur(v_cent_fuera), p_serie, v_vb.facturas,
        public._conta_qbo_eur(round(v_vb.total * 100)::bigint) using errcode = '23514';
    end if;
  end if;

  -- En seco, aquí se vuelve: todo comprobado y nada escrito.
  if v_seco then return jsonb_build_object('ok', true, 'n', v_n, 'cent', v_cent); end if;

  -- La nota de la factura: el mes del servicio en palabras (QBO cobra a mes vencido: el de antes del de la factura).
  v_mes_serv := ((p_mes || '-01')::date - interval '1 month')::date;
  -- A03 · También la autónoma: su factura es igual que la de QBO (Julio, 01/12, 21:42).
  v_nota := 'Servicios de ' || (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from v_mes_serv)::int]
            || ' de ' || extract(year from v_mes_serv)::int || '.';

  -- Emitir, una a una, con las piezas del cobro del G05.
  v_aj := public._conta_cobro_ajustes(p_company);
  v_705 := public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_ingresos', 'Prestaciones de servicios', v_quien);
  select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1;
  if v_tipo is null then raise exception 'No encuentro el IVA general al 21 %%.' using errcode = '23514'; end if;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (v_cuenta, p_company, public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_iva', 'IVA repercutido 21 %', v_quien), 'tax_rate', v_tipo::text, 'repercutido', 'manual')
  on conflict (company_id, entity, entity_id, role) do nothing;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    v_cli := (v_x->>'cliente')::int;
    select p.id into v_party from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = v_cuenta
     where c.company_id = p_company and c.codigo_cliente = v_cli limit 1;
    perform public._conta_cobro_cuenta_cliente(p_company, v_party, v_quien);
    v_lin := '[]'::jsonb; v_fact := jsonb_build_object('lineas', '[]'::jsonb);
    for v_l in select * from jsonb_array_elements(v_x->'lineas') loop
      -- A09 · Una línea partida como Cegid, con su cantidad y su precio (2 × 1,6529); si no, 1 × su base.
      v_lin := v_lin || jsonb_build_array(jsonb_build_object('concepto', btrim(v_l->>'concepto'),
        'cantidad', coalesce(nullif(v_l->>'cantidad', '')::numeric, 1), 'precio', coalesce(nullif(v_l->>'precio', '')::numeric, (v_l->>'base_cent')::numeric / 100),
        'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705,
        -- A03 · La retención de la línea, si la lleva.
        'retencion_id', case when coalesce((v_l->>'retencion_cent')::bigint, 0) <> 0 then v_ret15 end));
      v_fact := jsonb_set(v_fact, '{lineas}', (v_fact->'lineas') || jsonb_build_array(jsonb_build_object('ivaCent', (v_l->>'iva_cent')::bigint)));
    end loop;
    v_g := public.conta_venta_guardar(p_company, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_fecha, 'serie', p_serie,
      'notas', v_nota), v_lin, v_quien);
    v_id := (v_g->>'id')::uuid;
    v_total := public._conta_cobro_cuota_exacta(v_id, v_fact, (v_g->>'total')::numeric);
    -- R23d · Los suplidos, cada uno con su 521 (la del cliente o una nueva de la 5210 «Suplidos <cliente>»).
    v_pos := 0;
    for v_s in select * from jsonb_array_elements(coalesce(v_x->'suplidos', '[]'::jsonb)) loop
      v_pos := v_pos + 1;
      v_cta521 := public._conta_qbo_cuenta_suplido(p_company, v_party, (v_s->>'cent')::bigint, nullif(v_s->>'cuenta_id', '')::uuid, true, v_quien);
      insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
      values (v_cuenta, p_company, v_id, v_pos, btrim(v_s->>'frase'), (v_s->>'cent')::numeric / 100, v_cta521);
      v_total := v_total + (v_s->>'cent')::numeric / 100;
    end loop;
    -- Respuesta 6, punto 1: lo cobrado de esa factura, contado como en la primera comprobación (sin las deshechas).
    select c.cent into v_suma from public._conta_qbo_cobrado_de(p_company, p_mes, p_serie, v_cli, array(select jsonb_array_elements_text(v_x->'cobros')), false) c;
    if round(v_total * 100) <> v_suma then
      raise exception 'La factura del cliente % saldría por % € y sus cobros son % €: no se emite nada.', v_cli, public._conta_qbo_eur(round(v_total * 100)::bigint), public._conta_qbo_eur(v_suma) using errcode = '23514';
    end if;
    -- Este encargo no envía nada a Hacienda: si la empresa usara Verifactu, para.
    v_k := public.verifactu_comprobar(v_id);
    if coalesce((v_k->>'va')::boolean, false) then
      raise exception 'Esta empresa envía sus facturas a Verifactu: este paso no envía nada a Hacienda. No se emite nada.' using errcode = '23514';
    end if;
    v_e := public.conta_venta_emitir(v_id, v_quien);
    if (v_e->>'total')::numeric <> v_total then
      raise exception 'La factura del cliente % ha salido por % € y tenía que salir por % €: no se emite nada.', v_cli, v_e->>'total', v_total using errcode = '23514';
    end if;
    select number_text into v_numero from public.customer_invoice where id = v_id;
    insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por, pdf_datos)
    values (p_company, v_cuenta, p_mes, p_serie, v_cli, v_id, p_prueba, v_quien,
            jsonb_build_object('filas', v_x->'pdf'->'filas', 'pago', v_x->'pdf'->'pago', 'pagado', v_x->'pdf'->'pagado', 'codigo', v_cli,
                               'suplidos', coalesce(v_x->'suplidos', '[]'::jsonb), 'mes_servicio', public._conta_qbo_mes_palabras(v_mes_serv)));
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
    select p_company, v_cuenta, c, v_id from jsonb_array_elements_text(v_x->'cobros') c;
    v_hechas := v_hechas || jsonb_build_array(jsonb_build_object('cliente', v_cli, 'factura', v_id, 'numero', v_numero, 'fecha', v_fecha, 'total_cent', round(v_total * 100)));
  end loop;
  update public.conta_factura_sumied_mes set emitida_at = coalesce(emitida_at, now()), emitida_por = coalesce(emitida_por, v_quien) where company_id = p_company and mes = p_mes;
  return jsonb_build_object('emitidas', v_hechas, 'n', jsonb_array_length(v_hechas),
    'frase', format('Emitidas %s %s de la serie %s de %s: de la %s a la %s, %s €.', jsonb_array_length(v_hechas),
      case when jsonb_array_length(v_hechas) = 1 then 'factura' else 'facturas' end, p_serie, p_mes,
      v_hechas->0->>'numero', v_hechas->-1->>'numero', public._conta_qbo_eur(v_cent)));
end $$;

-- 3 · conta_qbo_comprobar: la de la 0545 (R23e), que dice una vez si el mes ya no se puede emitir con su fecha. ------------------
create or replace function public.conta_qbo_comprobar(p_company uuid, p_mes text, p_serie text, p_facturas jsonb, p_fuera jsonb default '[]'::jsonb,
                                                      p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_x jsonb; v_fallos jsonb := '[]'::jsonb; v_lote text; v_cuenta uuid;
begin
  -- A20a · Si el mes ya no se puede emitir con su fecha, se dice una vez (no una por factura).
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  begin
    perform public._conta_qbo_fecha_emision(p_company, p_mes, p_serie);
  exception when sqlstate '23514' then
    return jsonb_build_object('ok', false, 'fallos', '[]'::jsonb, 'lote', sqlerrm, 'frase', sqlerrm);
  end;
  if jsonb_typeof(p_facturas) <> 'array' or jsonb_array_length(p_facturas) = 0 then raise exception 'No hay ninguna factura que emitir.' using errcode = '22023'; end if;
  for v_x in select * from jsonb_array_elements(p_facturas) loop
    begin
      perform set_config('conta.qbo_en_seco', 'si', true);
      perform public.conta_qbo_emitir(p_company, p_mes, p_serie, jsonb_build_array(v_x), '[]'::jsonb, true, p_quien_nombre);
      perform set_config('conta.qbo_en_seco', '', true);
    exception when others then
      if sqlstate = '42501' or sqlstate = 'P0002' then raise; end if;
      v_fallos := v_fallos || jsonb_build_array(jsonb_build_object('cliente', (v_x->>'cliente')::int, 'porque', sqlerrm));
    end;
  end loop;
  if jsonb_array_length(v_fallos) = 0 then
    begin
      perform set_config('conta.qbo_en_seco', 'si', true);
      perform public.conta_qbo_emitir(p_company, p_mes, p_serie, p_facturas, coalesce(p_fuera, '[]'::jsonb), false, p_quien_nombre);
      perform set_config('conta.qbo_en_seco', '', true);
    exception when others then
      if sqlstate = '42501' or sqlstate = 'P0002' then raise; end if;
      v_lote := sqlerrm;
    end;
  end if;
  return jsonb_build_object('ok', jsonb_array_length(v_fallos) = 0 and v_lote is null, 'fallos', v_fallos, 'lote', v_lote,
    'frase', case when jsonb_array_length(v_fallos) > 0 then format('%s de %s facturas no se pueden emitir.', jsonb_array_length(v_fallos), jsonb_array_length(p_facturas))
                  when v_lote is not null then v_lote
                  else format('Comprobadas las %s facturas: se pueden emitir.', jsonb_array_length(p_facturas)) end);
end $$;

-- 4 · conta_qbo_emision_pedir: la de la 0745 (R23g), que no pide nada si el mes ya no se puede emitir con su fecha. --------------
create or replace function public.conta_qbo_emision_pedir(p_company uuid, p_mes text, p_serie1 jsonb, p_contasimple boolean default true, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_quien text := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor()); v_m public.conta_factura_sumied_mes;
  v_series jsonb := '[]'::jsonb; v_vb public.conta_factura_visto_bueno; v_cs jsonb; v_n int := 0; v_cent bigint := 0; s jsonb; v_anio int;
  v_lei timestamptz; v_id uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_gestoria_ajustes where company_id = p_company and factura_sumied_desde is not null) then
    raise exception 'Esta empresa no factura con Sumied: enciende «Facturar con Sumied» en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_qbo_emision:' || p_company::text || ':' || p_mes, 0));
  if exists (select 1 from public.conta_qbo_emision where company_id = p_company and mes = p_mes and estado = 'pedido') then
    return public.conta_qbo_emision_avance(p_company, p_mes);
  end if;
  select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes;
  if v_m.retirada_at is null or coalesce(v_m.quedan_en_cegid, 1) <> 0 then
    raise exception 'Antes de emitir, se retira de Cegid lo mandado de % y se comprueba que no queda nada.', p_mes using errcode = '23514';
  end if;
  -- La serie 1, la de la pantalla, con su visto bueno.
  if jsonb_typeof(p_serie1->'facturas') = 'array' and jsonb_array_length(p_serie1->'facturas') > 0 then
    select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '1' and sustituido_at is null;
    if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie 1 de %.', p_mes using errcode = '23514'; end if;
    v_series := v_series || jsonb_build_object('serie', '1', 'facturas', p_serie1->'facturas', 'fuera', coalesce(p_serie1->'fuera', '[]'::jsonb), 'vb_id', v_vb.id);
  end if;
  -- La serie 3, la de Contasimple, la arma la base.
  if p_contasimple then
    v_cs := public.conta_qbo_contasimple_del_mes(p_company, p_mes);
    if (v_cs->>'n')::int > 0 then
      select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '3' and sustituido_at is null;
      if v_vb.id is null or v_vb.facturas <> (v_cs->>'n')::int or round(v_vb.total * 100) <> (v_cs->>'cent')::bigint then
        perform public.conta_factura_visto_bueno_dar(p_company, (p_mes || '-01')::date, '3', (v_cs->>'cent')::numeric / 100, (v_cs->>'n')::int);
        select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '3' and sustituido_at is null;
      end if;
      v_series := v_series || jsonb_build_object('serie', '3', 'facturas', v_cs->'facturas', 'fuera', '[]'::jsonb, 'vb_id', v_vb.id, 'sin_factura', v_cs->'fuera');
    end if;
  end if;
  if jsonb_array_length(v_series) = 0 then raise exception 'No hay ninguna factura que emitir.' using errcode = '22023'; end if;
  -- A20a · Cada serie, con la fecha del mes que se factura: si ya no se puede, no se pide nada y se dice por qué.
  for s in select * from jsonb_array_elements(v_series) loop
    perform public._conta_qbo_fecha_emision(p_company, p_mes, s->>'serie');
  end loop;
  -- Cegid, leído ahora (en los últimos 30 minutos) en cada serie.
  v_anio := extract(year from (now() at time zone 'Europe/Madrid'))::int;
  for s in select * from jsonb_array_elements(v_series) loop
    select leido_at into v_lei from public.conta_cegid_serie_leida where company_id = p_company and ejercicio = v_anio and serie = s->>'serie';
    if v_lei is null or v_lei < now() - interval '30 minutes' then
      raise exception 'Antes de emitir, Sumied vuelve a leer de Cegid la última factura de la serie %: pulsa «Emitir» otra vez.', s->>'serie' using errcode = '23514', hint = 'leer_cegid';
    end if;
    v_n := v_n + jsonb_array_length(s->'facturas');
    v_cent := v_cent + (select coalesce(sum(coalesce((f->>'total_cent')::bigint, 0)), 0) from jsonb_array_elements(s->'facturas') f);
  end loop;
  insert into public.conta_qbo_emision (account_id, company_id, mes, pedido_por, quien_nombre, plan, n, cent)
  values (v_cuenta, p_company, p_mes, auth.uid(), v_quien, jsonb_build_object('series', v_series), v_n, v_cent) returning id into v_id;
  return public.conta_qbo_emision_avance(p_company, p_mes);
end $$;

-- 5 · conta_qbo_simplificadas_emitir: la de la 2230 (R23n), con la fecha del mes. ---------------------------------------------
create or replace function public.conta_qbo_simplificadas_emitir(p_company uuid, p_mes text, p_claves jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $emitir$
declare
  v_cuenta uuid; v_quien text := coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor()); v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_anio int; v_pedidas text[]; v_quedan text[]; v_cont int; v_max int; v_party uuid; s record; v_aj jsonb; v_705 uuid; v_tipo uuid;
  v_base bigint; v_iva bigint; v_g jsonb; v_id uuid; v_total numeric; v_k jsonb; v_e jsonb; v_numero text; v_hechas jsonb := '[]'::jsonb; v_cent bigint := 0;
  -- A20a · La fecha de las simplificadas: la del mes que se factura, como las demás (_conta_qbo_fecha_emision).
  v_fecha date;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta emite facturas.' using errcode = '42501';
  end if;
  if p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_gestoria_ajustes where company_id = p_company and factura_sumied_desde is not null) then
    raise exception 'Esta empresa no factura con Sumied: enciende «Facturar con Sumied» en Ajustes › Ejercicio.' using errcode = '23514';
  end if;
  v_anio := extract(year from v_hoy)::int;
  if v_anio <> left(p_mes, 4)::int then
    raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
  end if;
  if not exists (select 1 from public.invoice_series i where i.company_id = p_company and i.code = 'S' and i.is_active and i.doc_type = 'simplified'
                   and i.formato = '{año}/{serie}/{número}') then
    raise exception 'La serie S de simplificadas no está lista en Sumied.' using errcode = '23514';
  end if;
  -- El cerrojo de la serie (el mismo que el de la numeración de QBO): dos personas a la vez se esperan.
  perform pg_advisory_xact_lock(hashtextextended('conta_qbo_numerar:' || p_company::text || ':S:' || v_anio, 0));
  -- A20a · Con la fecha del mes que se factura, no la de hoy.
  v_fecha := public._conta_qbo_fecha_emision(p_company, p_mes, 'S');
  -- Lo pedido es exactamente lo que queda por emitir del mes (lo que vio la persona al confirmar).
  if jsonb_typeof(p_claves) <> 'array' or jsonb_array_length(p_claves) = 0 then raise exception 'No hay ninguna factura simplificada que emitir.' using errcode = '22023'; end if;
  select array_agg(x order by x) into v_pedidas from (select distinct jsonb_array_elements_text(p_claves) x) y;
  select array_agg(q.clave order by q.clave) into v_quedan from public._conta_qbo_simplificadas(p_company, (p_mes || '-01')::date) q where q.invoice_id is null and q.abonado;
  if v_quedan is null or v_pedidas <> v_quedan or jsonb_array_length(p_claves) <> array_length(v_pedidas, 1) then
    raise exception 'Las simplificadas por emitir de % han cambiado desde que se abrió la pantalla: vuelve a abrirla y confírmalo otra vez. No se emite nada.', p_mes using errcode = '23514';
  end if;
  -- La numeración: el contador tiene que ir por la última emitida de la serie (sin huecos).
  select c.last_number into v_cont from public.customer_invoice_counter c where c.company_id = p_company and c.series_code = 'S' and c.fiscal_year = v_anio;
  select max(i.number) into v_max from public.customer_invoice i where i.company_id = p_company and i.series_code = 'S' and i.fiscal_year = v_anio and i.status <> 'borrador';
  if coalesce(v_cont, 0) <> coalesce(v_max, 0) then
    raise exception 'El contador de la serie S va por el % y la última emitida es la %/S/%: quedaría un hueco en la numeración. No se emite nada.',
      coalesce(v_cont, 0), v_anio, coalesce(v_max, 0) using errcode = '23514', hint = 'hueco';
  end if;
  v_party := public._conta_qbo_clientes_varios(p_company);
  -- Cada una, comprobada antes de escribir nada.
  for s in select * from public._conta_qbo_simplificadas(p_company, (p_mes || '-01')::date) q where q.invoice_id is null and q.abonado order by q.fecha, q.clave loop
    if s.cent > 40000 then raise exception 'La simplificada del cobro del % pasa de 400 €: no se emite nada.', to_char(s.fecha, 'DD/MM') using errcode = '23514'; end if;
    if exists (select 1 from public.conta_cegid_incidencia i where i.company_id = p_company and (i.origen_clave = s.clave or i.gc_cobro_id = s.clave)
                 and i.estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'El cobro del % (% €) ya está en una factura con cliente: no se emite nada.', to_char(s.fecha, 'DD/MM'), public._conta_qbo_eur(s.cent) using errcode = '23514';
    end if;
  end loop;

  v_aj := public._conta_cobro_ajustes(p_company);
  v_705 := public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_ingresos', 'Prestaciones de servicios', v_quien);
  select id into v_tipo from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1;
  if v_tipo is null then raise exception 'No encuentro el IVA general al 21 %%.' using errcode = '23514'; end if;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (v_cuenta, p_company, public._conta_cobro_cuenta(p_company, v_aj->>'cuenta_iva', 'IVA repercutido 21 %', v_quien), 'tax_rate', v_tipo::text, 'repercutido', 'manual')
  on conflict (company_id, entity, entity_id, role) do nothing;

  -- Emitir, en el orden de los cobros: el IVA, dentro del importe cobrado (21 %).
  for s in select * from public._conta_qbo_simplificadas(p_company, (p_mes || '-01')::date) q where q.invoice_id is null and q.abonado order by q.fecha, q.clave loop
    v_base := round(s.cent / 1.21); v_iva := s.cent - v_base;
    v_g := public.conta_venta_guardar(p_company, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_fecha, 'serie', 'S'),
      jsonb_build_array(jsonb_build_object('concepto', s.texto, 'cantidad', 1, 'precio', v_base / 100.0, 'descuento', 0, 'tipo_id', v_tipo, 'cuenta_id', v_705)), v_quien);
    v_id := (v_g->>'id')::uuid;
    -- Sin destinatario: la factura no lleva los datos de «Clientes varios» (solo su 430).
    update public.customer_invoice set customer = '{}'::jsonb where id = v_id and status = 'borrador';
    v_total := public._conta_cobro_cuota_exacta(v_id, jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('ivaCent', v_iva))), (v_g->>'total')::numeric);
    if round(v_total * 100) <> s.cent then
      raise exception 'La simplificada del cobro del % saldría por % € y se cobraron % €: no se emite nada.', to_char(s.fecha, 'DD/MM'),
        public._conta_qbo_eur(round(v_total * 100)::bigint), public._conta_qbo_eur(s.cent) using errcode = '23514';
    end if;
    v_k := public.verifactu_comprobar(v_id);
    if coalesce((v_k->>'va')::boolean, false) then
      raise exception 'Esta empresa envía sus facturas a Verifactu: este paso no envía nada a Hacienda. No se emite nada.' using errcode = '23514';
    end if;
    v_e := public.conta_venta_emitir(v_id, v_quien);
    if round((v_e->>'total')::numeric * 100) <> s.cent then
      raise exception 'La simplificada del cobro del % ha salido por % €: no se emite nada.', to_char(s.fecha, 'DD/MM'), v_e->>'total' using errcode = '23514';
    end if;
    select number_text into v_numero from public.customer_invoice where id = v_id;
    insert into public.conta_qbo_simplificada_emitida (company_id, account_id, clave, mes, invoice_id, cent, pdf_datos, emitida_por)
    values (p_company, v_cuenta, s.clave, p_mes, v_id, s.cent, jsonb_build_object(
      'simplificada', true,
      'filas', jsonb_build_array(jsonb_build_object('tipo', 'linea', 'nombre', s.texto, 'mes', null, 'explicacion', null, 'cantidad', 1, 'precioCent', v_base, 'importeCent', v_base)),
      'pago', jsonb_build_object('forma', case when s.via = 'Tarjeta' then 'Tarjeta' else 'Transferencia bancaria' end, 'detalle', null),
      'pagado', jsonb_build_object('fecha', s.fecha, 'cent', s.cent)), v_quien);
    v_hechas := v_hechas || jsonb_build_array(jsonb_build_object('clave', s.clave, 'factura', v_id, 'numero', v_numero, 'fecha', v_fecha, 'total_cent', s.cent));
    v_cent := v_cent + s.cent;
  end loop;
  return jsonb_build_object('emitidas', v_hechas, 'n', jsonb_array_length(v_hechas),
    'frase', format('Emitidas %s %s de %s: %s, %s €.', jsonb_array_length(v_hechas),
      case when jsonb_array_length(v_hechas) = 1 then 'factura simplificada' else 'facturas simplificadas' end, p_mes,
      case when jsonb_array_length(v_hechas) = 1 then 'la ' || (v_hechas->0->>'numero') else 'de la ' || (v_hechas->0->>'numero') || ' a la ' || (v_hechas->-1->>'numero') end,
      public._conta_qbo_eur(v_cent)));
end $emitir$;
