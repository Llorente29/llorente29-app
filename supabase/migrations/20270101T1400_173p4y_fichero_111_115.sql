-- supabase/migrations/20270101T1400_173p4y_fichero_111_115.sql
--
-- EL FICHERO OFICIAL DEL 111 Y DEL 115 · lo que la función conta-hacienda necesita para escribirlo. Solo AÑADE una función de lectura:
-- no cambia ninguna otra, no toca ninguna fila y no está en el camino del pedido.
--
--   conta_impuesto_retenciones_fichero(declaración)                                                  [solo service_role]
--     Las casillas guardadas de un 111 o un 115 calculado y sin presentar, con el NIF, el nombre (en una persona física, los apellidos y el
--     nombre aparte), el tipo de declaración (I a ingresar, U domiciliado, N negativa) y la cuenta si se domicilia. No los da:
--       · con un error en lo comprobado o un aviso sin dar por bueno, como el 303;
--       · ya presentado: el fichero sería una segunda declaración;
--       · sin nada pagado con retención en el periodo: entonces no se presenta (art. 108.1 del Reglamento del IRPF y 68.1 del de Sociedades);
--       · un 111 con sueldos en la 640 sin retención: también van en la [01] y la [02], y el cálculo todavía no los pone. Se dice, para no callarlo.
-- Vuelta atrás: supabase/vuelta-atras/20270101T1400_173p4y_fichero_111_115.down.sql
create or replace function public.conta_impuesto_retenciones_fichero(p_return uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.tax_return; c public.company; v_n int; v_iban text; v_nombre text; v_pila text; v_desde date; v_hasta date; v_640 numeric;
begin
  select * into r from public.tax_return where id = p_return and form_code in ('111', '115');
  if r.id is null then raise exception 'Esa declaración no está.' using errcode = 'P0002'; end if;
  if r.status not in ('draft', 'reviewed') then
    raise exception 'Este % está «%»: el fichero sale de uno calculado y sin presentar.', r.form_code, public.conta_impuesto_estado_texto(r.status) using errcode = '22023';
  end if;
  select count(*) into v_n from public.tax_return_check where tax_return_id = r.id and result = 'error' and check_key <> 'file_layout';
  if v_n > 0 then
    raise exception 'Este % tiene % que resolver en «Lo comprobado»: sin eso no se prepara el fichero.', r.form_code,
      case when v_n = 1 then 'una cosa' else v_n || ' cosas' end using errcode = '22023';
  end if;
  -- Las nóminas sin retención también se declaran en el 111 ([01] y [02]), y el cálculo solo mira los asientos que mueven la 4751. Se compara la
  -- 640 entera del periodo con la [02]: hay nóminas con el sueldo en un asiento y la retención, con su base, en otro. En los libros no hay 640.
  if r.form_code = '111' and not public._conta_303_estimacion(r.company_id) then
    select desde, hasta into v_desde, v_hasta from public.conta_impuesto_periodo_fechas(r.fiscal_year, r.period);
    select coalesce(sum(l.debit - l.credit), 0) into v_640
      from public.journal_entry je
      join public.journal_line l on l.entry_id = je.id
      join public.company_account ca on ca.id = l.company_account_id
     where je.account_id = r.account_id and je.company_id = r.company_id and je.status in ('validado', 'anulado')
       and je.source_type not in ('opening', 'closing') and je.entry_date between v_desde and v_hasta and ca.code like '640%';
    v_640 := v_640 - coalesce((select value from public.tax_return_box where tax_return_id = r.id and box = '02'), 0);
    if v_640 > 0.01 then
      raise exception 'En el % hay % € de sueldos sin retención. También van en el 111, y Sumied todavía no los pone: haz este 111 en la web de Hacienda.',
        r.period, translate(to_char(v_640, 'FM999G999G990D00'), ',.', '.,') using errcode = '22023';
    end if;
  end if;
  select count(*) into v_n from public.tax_return_check where tax_return_id = r.id and result = 'warning' and accepted_at is null;
  if v_n > 0 then
    raise exception 'Antes, mira %: con un aviso sin mirar no se prepara el fichero.',
      case when v_n = 1 then 'el aviso de «Lo comprobado» y dalo por bueno si lo está' else 'los ' || v_n || ' avisos de «Lo comprobado» y dalos por buenos si lo están' end using errcode = '22023';
  end if;
  if r.result_kind is null then raise exception 'Este % no está calculado todavía: no se prepara el fichero.', r.form_code using errcode = '22023'; end if;

  if r.result_kind = 'no_activity' then
    raise exception 'En el % no se pagó nada con retención: el % no se presenta.', r.period, r.form_code using errcode = '22023';
  end if;

  select * into c from public.company where id = r.company_id;
  if c.entity_kind = 'self_employed' then
    v_nombre := btrim(split_part(c.legal_name, ',', 1));
    v_pila := case when position(',' in c.legal_name) > 0 then btrim(substr(c.legal_name, position(',' in c.legal_name) + 1)) else '' end;
    if v_nombre = '' or v_pila = '' then
      raise exception 'El nombre de la empresa tiene que estar escrito «APELLIDOS, NOMBRE» para el %: ahora es «%». Corrígelo en su ficha y vuelve a bajar el fichero.',
        r.form_code, c.legal_name using errcode = '22023';
    end if;
  else
    v_nombre := c.legal_name;
  end if;
  if r.result_kind = 'to_pay' and r.payment_mode = 'direct_debit' then
    select iban into v_iban from public.treasury_account where id = r.payment_treasury_account_id and company_id = r.company_id;
  end if;
  return jsonb_build_object('modelo', r.form_code, 'ejercicio', r.fiscal_year, 'periodo', r.period, 'nif', c.tax_id, 'nombre', v_nombre, 'nombre_pila', v_pila,
    'tipo', case when r.result_kind <> 'to_pay' then 'N' when r.payment_mode = 'direct_debit' then 'U' else 'I' end, 'iban', v_iban,
    'casillas', (select coalesce(jsonb_object_agg(box, value), '{}') from public.tax_return_box where tax_return_id = r.id and value is not null));
end $$;
comment on function public.conta_impuesto_retenciones_fichero(uuid) is
  'Lo que lleva el fichero oficial del 111 o del 115 (casillas, NIF, nombre, tipo y cuenta), de una declaración calculada, sin nada por resolver y sin presentar. Solo lee; la llama conta-hacienda.';
revoke all on function public.conta_impuesto_retenciones_fichero(uuid) from public, anon, authenticated;
grant execute on function public.conta_impuesto_retenciones_fichero(uuid) to service_role;
