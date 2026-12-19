-- supabase/migrations/20261219T1700_lmkbpw_349a2_fichero.sql
--
-- 349a2 · EL FICHERO DEL 349 y «YA LO PRESENTÉ FUERA». Especificación: 349a_especificacion.md §5.
-- SOLO AÑADE dos funciones; nada del 303, del 347, del 390 ni del 349 calculado (349a1) cambia:
--   · conta_impuesto_349_fichero(declaración, usuario) [solo el servicio]: los datos del fichero (declarante, número
--     identificativo, un operador por línea, una rectificación por línea). Como la del 347, se niega con un error sin resolver
--     o un aviso sin mirar en «Lo comprobado». CONDICIÓN DE LA REVISIÓN OPUS DE 349a1: si hay abonos sin la factura que
--     corrigen (sin_enlace), la confirmación tiene que estar GUARDADA (el aviso eu_349_correction dado por bueno, con su
--     motivo) antes de dar el fichero; recalcular rehace «Lo comprobado» y la borra: hay que volver a confirmar.
--   · conta_impuesto_349_fuera(empresa, año, periodo, csv, fecha, justificante): el «Ya lo presenté fuera» de un 349 de
--     periodo (el de los anuales, conta_impuesto_informativa_fuera, solo vale para el periodo 0A).
-- Número identificativo: '349' + ejercicio + código del periodo (mes 01–12; trimestres 21–24) + secuencia de 4 cifras = 13.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1700_lmkbpw_349a2_fichero.down.sql

create or replace function public.conta_impuesto_349_fichero(p_return uuid, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r public.tax_return; c public.company; v_n int; v_quien text; v_nombre text; v_ops jsonb; v_rects jsonb; v_cod text; v_sin int;
begin
  select * into r from public.tax_return where id = p_return and form_code = '349';
  if r.id is null then raise exception 'Ese 349 no está.' using errcode = 'P0002'; end if;
  if r.status in ('filed', 'booked', 'paid', 'offset', 'refunded') then
    raise exception 'Este 349 ya está presentado: no se prepara el fichero.' using errcode = '22023';
  end if;
  select count(*) into v_n from public.tax_return_check where tax_return_id = r.id and result = 'error' and check_key <> 'file_layout';
  if v_n > 0 then
    raise exception 'Este 349 tiene % que resolver en «Lo comprobado»: sin eso no se prepara el fichero.',
      case when v_n = 1 then 'una cosa' else v_n || ' cosas' end using errcode = '22023';
  end if;
  -- Abonos sin la factura que corrigen: la confirmación guardada, antes que cualquier otro aviso.
  select count(*) into v_sin from public.tax_return_check
   where tax_return_id = r.id and check_key = 'eu_349_correction' and result = 'warning' and accepted_at is null;
  if v_sin > 0 then
    raise exception 'Hay abonos sin la factura que corrigen. Confirma en «Lo comprobado» que se compensan dentro del periodo, con tu motivo, y entonces se prepara el fichero.' using errcode = '22023';
  end if;
  select count(*) into v_n from public.tax_return_check where tax_return_id = r.id and result = 'warning' and accepted_at is null;
  if v_n > 0 then
    raise exception 'Antes, mira % de «Lo comprobado» y dalo por bueno si lo está: con un aviso sin mirar no se prepara el fichero.',
      case when v_n = 1 then 'el aviso' else 'los ' || v_n || ' avisos' end using errcode = '22023';
  end if;
  if r.result_kind is null then raise exception 'Este 349 no está calculado todavía: no se prepara el fichero.' using errcode = '22023'; end if;
  if r.result_kind = 'no_activity' then raise exception 'Este 349 no tiene operaciones: no hay fichero que presentar.' using errcode = '22023'; end if;
  select * into c from public.company where id = r.company_id;
  v_quien := coalesce(public.conta_impuesto_nombre_de(p_user), c.legal_name);
  v_nombre := btrim(regexp_replace(replace(c.legal_name, ',', ' '), '\s+', ' ', 'g'));
  v_cod := case when r.period ~ '^[1-4]T$' then (20 + left(r.period, 1)::int)::text else r.period end;

  -- Una línea sin NIF-IVA o sin clave no sale a Hacienda: lo comprobado ya lo habría dicho, esto es el cerrojo.
  select count(*) into v_n from public.tax_return_line l where l.tax_return_id = r.id
     and (coalesce(l.frozen ->> 'pais', '') = '' or coalesce(l.frozen ->> 'nif', '') = '' or coalesce(l.frozen ->> 'clave', '') not in ('A', 'I'));
  if v_n > 0 then raise exception 'Este 349 tiene % sin NIF-IVA o sin clave: sin eso no se prepara el fichero.', case when v_n = 1 then 'una línea' else v_n || ' líneas' end using errcode = '22023'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('pais', l.frozen ->> 'pais', 'numero', coalesce(l.frozen ->> 'numero', substr(l.frozen ->> 'nif', 3)),
           'nombre', l.frozen ->> 'nombre', 'clave', l.frozen ->> 'clave', 'base', (l.frozen ->> 'base')::numeric)
           order by l.frozen ->> 'pais', l.frozen ->> 'nif', l.frozen ->> 'clave'), '[]')
    into v_ops from public.tax_return_line l where l.tax_return_id = r.id and l.frozen ->> 'tipo' = 'operador';
  select coalesce(jsonb_agg(jsonb_build_object('pais', l.frozen ->> 'pais', 'numero', substr(l.frozen ->> 'nif', 3),
           'nombre', l.frozen ->> 'nombre', 'clave', l.frozen ->> 'clave', 'ejercicio', (l.frozen ->> 'ejercicio_orig')::int,
           'periodo', l.frozen ->> 'periodo_orig', 'baseRectificada', (l.frozen ->> 'base')::numeric, 'baseAnterior', (l.frozen ->> 'base_anterior')::numeric)
           order by (l.frozen ->> 'ejercicio_orig')::int, l.frozen ->> 'periodo_orig', l.frozen ->> 'nif', l.frozen ->> 'clave'), '[]')
    into v_rects from public.tax_return_line l where l.tax_return_id = r.id and l.frozen ->> 'tipo' = 'rectificacion';

  return jsonb_build_object(
    'ejercicio', r.fiscal_year, 'periodo', r.period, 'nif', c.tax_id, 'nombre', v_nombre,
    'contacto', jsonb_build_object('telefono', coalesce(c.phone, ''), 'nombre', v_quien),
    'numero', '349' || r.fiscal_year || v_cod || lpad(r.sequence::text, 4, '0'),
    'operadores', v_ops, 'rectificaciones', v_rects);
end $$;

comment on function public.conta_impuesto_349_fichero(uuid, uuid) is
  '349a2. Los datos del fichero del 349 (conta-hacienda, «fichero_349»): declarante, número identificativo, un operador por línea y una rectificación por línea. Con un error sin resolver, un aviso sin mirar o un abono sin enlace sin confirmación guardada, no da datos. Solo el servicio.';
revoke all on function public.conta_impuesto_349_fichero(uuid, uuid) from public, anon, authenticated;
grant execute on function public.conta_impuesto_349_fichero(uuid, uuid) to service_role;

create or replace function public.conta_impuesto_349_fuera(p_company uuid, p_year int, p_period text, p_csv text, p_fecha date, p_justificante text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.company; o public.tax_obligation; r public.tax_return; v_plazo record; v_quien text := public.conta_impuesto_quien();
  v_csv text := upper(regexp_replace(coalesce(p_csv, ''), '\s', '', 'g')); v_trim boolean := p_period ~ '^[1-4]T$'; v_fin date; v_dia date;
begin
  select * into c from public.company where id = p_company;
  if c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, apunta lo presentado.' using errcode = '42501';
  end if;
  select * into o from public.tax_obligation where company_id = p_company and form_code = '349' and valid_to is null and active;
  if o.id is null then raise exception 'Esta empresa no presenta el 349 (no está en sus modelos).' using errcode = 'P0002'; end if;
  if p_period is null or not ((o.cadence = 'quarterly' and v_trim) or (o.cadence = 'monthly' and p_period ~ '^(0[1-9]|1[0-2])$')) then
    raise exception 'El periodo «%» no es de un 349 %.', p_period, case o.cadence when 'monthly' then 'mensual' else 'trimestral' end using errcode = '22023';
  end if;
  if v_csv !~ '^[A-Z0-9]{16}$' then raise exception 'El CSV no tiene la forma de los de Hacienda (16 letras y números).' using errcode = '22023'; end if;
  if p_fecha is null then raise exception 'Falta la fecha de presentación.' using errcode = '22023'; end if;
  if p_fecha > (now() at time zone 'Europe/Madrid')::date then raise exception 'La fecha de presentación es futura: no puede estar presentado.' using errcode = '22023'; end if;
  -- Último día del periodo: se presenta después de acabarlo.
  v_fin := case when v_trim then (make_date(p_year, left(p_period, 1)::int * 3, 1) + interval '1 month')::date - 1
                else (make_date(p_year, p_period::int, 1) + interval '1 month')::date - 1 end;
  if p_fecha <= v_fin then raise exception 'El 349 del % de % se presenta después de acabar el periodo: el % no casa.', p_period, p_year, to_char(p_fecha, 'DD/MM/YYYY') using errcode = '22023'; end if;

  select * into r from public.tax_return where company_id = p_company and form_code = '349' and fiscal_year = p_year and period = p_period and sequence = 1 for update;
  if r.id is not null and r.status not in ('pending', 'draft', 'reviewed') then
    return jsonb_build_object('ok', true, 'declaracion', r.id, 'mensaje', 'El 349 del ' || p_period || ' de ' || p_year || ' ya estaba apuntado como presentado (' || public.conta_impuesto_estado_texto(r.status) || ').');
  end if;
  if r.id is null then
    v_dia := case when p_period = '4T' then make_date(p_year + 1, 1, 30) else v_fin + 20 end;
    select * into v_plazo from public.conta_impuesto_plazo_si_hay('349', o.cadence, p_year, p_period);
    insert into public.tax_return (account_id, company_id, obligation_id, form_code, fiscal_year, cadence, period, due_date, due_provisional, alert_on, status)
    values (c.account_id, p_company, o.id, '349', p_year, o.cadence, p_period, coalesce(v_plazo.presentacion, v_dia),
            coalesce(v_plazo.provisional, 'sin festivos cargados: el 20 del mes siguiente (el 4T, el 30 de enero)'), coalesce(v_plazo.presentacion, v_dia), 'draft')
    returning * into r;
  end if;
  update public.tax_return
     set status = 'filed', result_kind = coalesce(result_kind, 'zero'), amount = coalesce(amount, 0),
         filed_at = (p_fecha::timestamp at time zone 'Europe/Madrid') + interval '12 hours', filed_by = auth.uid(), filed_by_name = v_quien, filed_via = 'outside',
         aeat_csv = v_csv, aeat_receipt_number = nullif(btrim(coalesce(p_justificante, '')), ''), outside_csv_pasted_at = now(), receipt_source = 'upload',
         updated_at = now()
   where id = r.id returning * into r;
  insert into public.tax_return_event (tax_return_id, account_id, company_id, by_user, by_name, kind, message, detail)
  values (r.id, c.account_id, p_company, auth.uid(), v_quien, 'note',
          v_quien || ' apuntó el 349 del ' || p_period || ' de ' || p_year || ' como presentado fuera el ' || to_char(p_fecha, 'DD/MM/YYYY') || ' (CSV …' || right(v_csv, 4) || ').',
          jsonb_build_object('fecha', p_fecha, 'justificante', r.aeat_receipt_number));
  return jsonb_build_object('ok', true, 'declaracion', r.id,
    'mensaje', 'Apuntado: el 349 del ' || p_period || ' de ' || p_year || ' presentado fuera el ' || to_char(p_fecha, 'DD/MM/YYYY') ||
               ', CSV terminado en ' || right(v_csv, 4) || '. Ya no se recalcula.');
end $$;

comment on function public.conta_impuesto_349_fuera(uuid, int, text, text, date, text) is
  '349a2. «Ya lo presenté fuera» de un 349 de periodo (trimestral o mensual): con su CSV y su fecha queda presentado fuera, con candado (ya no se recalcula). Dice qué ha apuntado.';
revoke all on function public.conta_impuesto_349_fuera(uuid, int, text, text, date, text) from public, anon;
grant execute on function public.conta_impuesto_349_fuera(uuid, int, text, text, date, text) to authenticated, service_role;

do $$ begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('conta_impuesto_349_fichero', 'conta_impuesto_349_fuera')) <> 2 then
    raise exception '349a2: no están las dos funciones, o hay una sobrecarga.';
  end if;
end $$;
