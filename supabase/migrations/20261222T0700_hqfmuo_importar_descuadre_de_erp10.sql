-- cambia: public.conta_diez_importar(uuid,uuid,jsonb) · prueba: supabase/staging/sql/20261222_hqfmuo_importar_descuadre_prueba.sql
--
-- supabase/migrations/20261222T0700_hqfmuo_importar_descuadre_de_erp10.sql
--
-- IMPORTAR EMPRESA (Julio, 22/12) · «lo que hay hasta el 30/09 NO SE PUEDE CORREGIR: están presentados sus impuestos». ERP10 tiene
-- asientos de 2026 descuadrados por céntimos (12 en la 1559: de 1 a 9 cts, −0,13 € en total). conta_diez_importar los rechazaba
-- («no cuadra») y no entraban en Sumied. Sumied es espejo de ERP10: ahora entran TAL CUAL, sin tocar ningún importe, con la marca
-- «descuadre-de-diez» en los motivos del asiento (decision, diferencia, debe y haber) para encontrarlos.
--
-- CAMBIA EN CALIENTE conta_diez_importar (respaldo con _respaldar_funcion). Solo cambia el caso «debe ≠ haber»: hasta 0,10 € de
-- diferencia entra marcado; más, se rechaza como antes. Los asientos que se crean en Sumied no pasan por aquí: journal_entry_validar
-- sigue exigiendo el céntimo. Todo lo demás, igual que la de la 20261221T1700. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261222T0700_hqfmuo_importar_descuadre_de_erp10.down.sql

select public._respaldar_funcion('public.conta_diez_importar(uuid,uuid,jsonb)', '20261222T0700_hqfmuo_importar_descuadre_de_erp10');

CREATE OR REPLACE FUNCTION public.conta_diez_importar(p_company uuid, p_run uuid, p_asientos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cuenta uuid; a jsonb; l jsonb; v_y public.fiscal_year; v_e public.journal_entry;
  v_clave text; v_serie int; v_numero int; v_fecha date; v_ej text; v_huella text;
  v_id uuid; v_ca uuid; v_faltan text[]; v_debe numeric; v_haber numeric; v_n int;
  v_seq bigint; v_prev text; v_hash text; v_concepto text; v_off int; v_num int;
  n_traidos int := 0; n_estaban int := 0; distintos jsonb := '[]'::jsonb; rechazos jsonb := '[]'::jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null then raise exception 'Esa empresa no existe.' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.import_run r where r.id = p_run and r.company_id = p_company and r.status = 'en_curso'
                 and r.kind in ('historico', 'al_dia')) then
    raise exception 'Esa lectura no es de esta empresa, no trae asientos o ya terminó.' using errcode = '23514';
  end if;
  if jsonb_typeof(p_asientos) <> 'array' then raise exception 'Falta la lista de asientos.' using errcode = '22023'; end if;

  for a in select * from jsonb_array_elements(p_asientos) loop
    v_ej := a ->> 'ejercicio'; v_serie := (a ->> 'serie')::int; v_numero := (a ->> 'numero')::int;
    v_fecha := (a ->> 'fecha')::date; v_huella := a ->> 'huella';
    v_clave := format('%s/%s/%s', v_ej, v_serie, v_numero);
    begin
      -- Ya traído: igual o distinto, nunca dos veces.
      select * into v_e from public.journal_entry
       where company_id = p_company and external_program = 'diez' and external_year = v_ej
         and external_series = v_serie::text and external_number = v_numero::text;
      if v_e.id is not null then
        if v_e.external_hash = v_huella then n_estaban := n_estaban + 1;
        else distintos := distintos || jsonb_build_object('clave', v_clave, 'id', v_e.id); end if;
        continue;
      end if;

      if v_serie not in (1, 2, 3, 4, 9) then raise exception 'la serie % no es de Folvy', v_serie using errcode = '22023'; end if;
      select * into v_y from public.fiscal_year where company_id = p_company and code = v_ej;
      if v_y.id is null then raise exception 'el ejercicio % no existe en Folvy', v_ej using errcode = '22023'; end if;
      if v_y.origin = 'folvy' then raise exception 'el ejercicio % es de Folvy, no traído', v_ej using errcode = '22023'; end if;
      if v_fecha not between v_y.starts_on and v_y.ends_on then
        raise exception 'la fecha % no es del ejercicio %', v_fecha, v_ej using errcode = '22023';
      end if;
      if v_y.imported_until is not null and v_fecha > v_y.imported_until then
        raise exception 'el % es posterior al corte de lo traído (%)', v_fecha, v_y.imported_until using errcode = '22023';
      end if;
      if v_y.status <> 'open' then
        raise exception 'el ejercicio % está cerrado: se trae antes de cerrarlo', v_ej using errcode = '22023';
      end if;
      -- Cerrojo antes de leer números (el mismo de journal_entry_validar): nadie valida en medio.
      perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || p_company, 0));
      -- Desplazamiento estable por empresa, ejercicio y serie: el que ya tienen los asientos de Diez traídos ahí (0 si entraron
      -- con su número); si aún no hay ninguno, el mayor número de los asientos que no son traídos (0 si no hay).
      select j.number - j.external_number::int into v_off from public.journal_entry j
       where j.company_id = p_company and j.fiscal_year_id = v_y.id and j.series = v_serie and j.external_program = 'diez'
         and j.number is not null and j.external_number ~ '^[0-9]+$'
       order by j.chain_seq limit 1;
      if v_off is null then
        select coalesce(max(number), 0) into v_off from public.journal_entry
         where company_id = p_company and fiscal_year_id = v_y.id and series = v_serie
           and number is not null and source_type <> 'migrated';
      end if;
      v_num := v_numero + v_off;
      if exists (select 1 from public.journal_entry where company_id = p_company and fiscal_year_id = v_y.id
                  and series = v_serie and number = v_num) then
        raise exception 'el número %/% de % ya lo tiene un asiento de Folvy', v_serie, v_num, v_ej using errcode = '23505';
      end if;
      select array_agg(distinct x ->> 'cuenta') into v_faltan from jsonb_array_elements(a -> 'lineas') x
       where not exists (select 1 from public.company_account c where c.company_id = p_company and c.code = x ->> 'cuenta');
      if v_faltan is not null then
        raise exception 'faltan en el plan las subcuentas %', array_to_string(v_faltan, ', ') using errcode = '22023';
      end if;

      v_concepto := coalesce(nullif(trim(a ->> 'concepto'), ''), format('Asiento %s/%s traído de Diez', v_serie, v_numero));
      insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status,
                                        reasons, external_program, external_year, external_series, external_number, external_hash,
                                        import_run_id, created_by_name)
      values (v_cuenta, p_company, v_y.id, v_serie, v_fecha, v_concepto, 'migrated', 'borrador',
              jsonb_build_array(jsonb_build_object('decision', 'traido-de-diez',
                'porque', format('Asiento %s de Diez (tipo %s)', v_clave, coalesce(a ->> 'tipoAsiento', '—')),
                'tipo_diez', case when a ->> 'tipoAsiento' ~ '^[0-9]+$' then (a ->> 'tipoAsiento')::int end))
                || case when v_off > 0 then jsonb_build_array(jsonb_build_object('decision', 'renumerado',
                  'porque', format('Número %s de Diez; en Sumied es el %s porque ya había asientos de Sumied hasta el %s', v_numero, v_num, v_off),
                  'numero_diez', v_numero, 'numero_sumied', v_num)) else '[]'::jsonb end,
              'diez', v_ej, v_serie::text, v_numero::text, v_huella, p_run, 'Diez (traído)')
      returning id into v_id;

      for l in select * from jsonb_array_elements(a -> 'lineas') loop
        select id into v_ca from public.company_account where company_id = p_company and code = l ->> 'cuenta';
        insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept,
                                         external_counterpart, external_voucher, external_negative_side)
        values (v_cuenta, p_company, v_id, (l ->> 'posicion')::smallint, v_ca, (l ->> 'debe')::numeric / 100, (l ->> 'haber')::numeric / 100,
                nullif(l ->> 'concepto', ''), nullif(l ->> 'contrapartida', ''), nullif(l ->> 'justificante', ''), l ->> 'negativoEnDiez');
      end loop;

      -- Regla 1, otra vez en la base: dos líneas al menos, y cuadra al céntimo. ÚNICA excepción: un asiento que YA viene
      -- descuadrado de ERP10 por redondeo (diferencia de hasta 0,10 €) entra tal cual, sin tocar ningún importe, con la marca
      -- «descuadre-de-diez» en sus motivos. Sumied es espejo de ERP10 (los impuestos ya presentados no se corrigen). Más de 0,10 €
      -- sigue rechazándose. Los asientos que se crean en Sumied no pasan por aquí: journal_entry_validar sigue exigiendo el céntimo.
      select count(*), coalesce(sum(debit), 0), coalesce(sum(credit), 0) into v_n, v_debe, v_haber from public.journal_line where entry_id = v_id;
      if v_n < 2 then raise exception 'tiene % línea(s)', v_n using errcode = '23514'; end if;
      if v_debe <> v_haber then
        if abs(v_debe - v_haber) > 0.10 then
          raise exception 'no cuadra: debe % y haber %', v_debe, v_haber using errcode = '23514';
        end if;
        update public.journal_entry set reasons = reasons || jsonb_build_array(jsonb_build_object('decision', 'descuadre-de-diez',
          'porque', format('Viene descuadrado de ERP10 por %s € (debe %s, haber %s); se trae tal cual', v_debe - v_haber, v_debe, v_haber),
          'debe', v_debe, 'haber', v_haber, 'diferencia', v_debe - v_haber)) where id = v_id;
      end if;

      -- Validado con su número y encadenado, como journal_entry_validar.
      select chain_seq, hash into v_seq, v_prev from public.journal_entry
       where company_id = p_company and chain_seq is not null order by chain_seq desc limit 1;
      v_seq := coalesce(v_seq, 0) + 1;
      update public.journal_entry set number = v_num, status = 'validado', validated_at = now(), validated_by = null,
             validated_by_name = 'Diez (traído)', chain_seq = v_seq, prev_hash = v_prev, hash = 'pendiente'
       where id = v_id;
      v_hash := public.journal_huella(v_prev, public.journal_entry_canonico(v_id));
      perform set_config('folvy.journal_huella', v_id::text, true);
      update public.journal_entry set hash = v_hash where id = v_id;
      perform set_config('folvy.journal_huella', '', true);

      -- Cómo estaba en Diez al leerlo: lo que compara el día a día (con el número de Diez).
      insert into public.external_entry_snapshot (account_id, company_id, program, ext_year, ext_series, ext_number, entry_date, lines,
                                                  total_debit, total_credit, hash, import_run_id)
      values (v_cuenta, p_company, 'diez', v_ej, v_serie::text, v_numero, v_fecha, a -> 'lineas', v_debe, v_haber, v_huella, p_run)
      on conflict (company_id, program, ext_year, ext_series, ext_number)
      do update set entry_date = excluded.entry_date, lines = excluded.lines, total_debit = excluded.total_debit,
                    total_credit = excluded.total_credit, hash = excluded.hash, import_run_id = excluded.import_run_id, read_at = now();
      n_traidos := n_traidos + 1;
    exception when others then
      rechazos := rechazos || jsonb_build_object('clave', v_clave, 'motivo', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('traidos', n_traidos, 'yaEstaban', n_estaban, 'distintos', distintos, 'rechazados', rechazos);
end $function$;
