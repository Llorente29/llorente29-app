-- supabase/migrations/20261219T0010_t7xxx5_anu1b_390_fichero.sql
--
-- ANU1b · LOS DATOS DEL FICHERO DEL 390 (conta-hacienda, «fichero_390»). Especificación: ANU1_especificacion.md §3.4.
-- SOLO AÑADE una función (solo para el servicio): conta_impuesto_390_fichero(declaración, usuario). Nada del 303, del 390 ya
-- calculado ni del camino del pedido cambia. El fichero lo arma y lo comprueba la función de borde con el diseño de la AEAT
-- (supabase/functions/_shared/impuestos/dr390.ts); esta función solo da lo que hace falta y se niega, como la del 180, si
-- queda un error sin resolver o un aviso sin mirar en «Lo comprobado».
--
-- Qué da: ejercicio, NIF, apellidos y nombre (o razón social), indicadores (devolución mensual, criterio de caja), las actividades
-- vigentes (la principal primero) y las casillas guardadas del 390.
-- Una persona física tiene que estar escrita «APELLIDOS, NOMBRE» (como en el 190 y el 180): sin coma no se adivina dónde acaban los
-- apellidos y se dice qué falta.
-- Vuelta atrás: supabase/vuelta-atras/20261219T0010_t7xxx5_anu1b_390_fichero.down.sql

create or replace function public.conta_impuesto_390_fichero(p_return uuid, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r public.tax_return; c public.company; v_n int; v_redeme boolean; v_caja boolean; v_nombre text; v_pila text; v_acts jsonb;
begin
  select * into r from public.tax_return where id = p_return and form_code = '390';
  if r.id is null then raise exception 'Ese 390 no está.' using errcode = 'P0002'; end if;
  select count(*) into v_n from public.tax_return_check where tax_return_id = r.id and result = 'error' and check_key <> 'file_layout';
  if v_n > 0 then
    raise exception 'Este 390 tiene % que resolver en «Lo comprobado»: sin eso no se prepara el fichero.',
      case when v_n = 1 then 'una cosa' else v_n || ' cosas' end using errcode = '22023';
  end if;
  select count(*) into v_n from public.tax_return_check where tax_return_id = r.id and result = 'warning' and accepted_at is null;
  if v_n > 0 then
    raise exception 'Antes, mira % de «Lo comprobado» y dalo por bueno si lo está: con un aviso sin mirar no se prepara el fichero.',
      case when v_n = 1 then 'el aviso' else 'los ' || v_n || ' avisos' end using errcode = '22023';
  end if;
  if r.result_kind is null then raise exception 'Este 390 no está calculado todavía: no se prepara el fichero.' using errcode = '22023'; end if;
  select * into c from public.company where id = r.company_id;
  select coalesce((value = 'true'::jsonb), false) into v_redeme from public.company_tax_facts where company_id = r.company_id and fact = 'redeme';
  -- El valor efectivo (propio o del despacho) si la base lo tiene (E5b2); si no, el de la empresa.
  if to_regprocedure('public.conta_parametros_efectivos(uuid)') is not null then
    execute 'select e.vat_cash_basis from public.conta_parametros_efectivos($1) e' into v_caja using r.company_id;
  else
    select tp.vat_cash_basis into v_caja from public.company_tax_profile tp where tp.company_id = r.company_id;
  end if;

  if c.entity_kind = 'self_employed' then
    if position(',' in c.legal_name) = 0 then
      raise exception 'El nombre de la empresa tiene que estar escrito «APELLIDOS, NOMBRE» para el 390: ahora es «%». Corrígelo en su ficha y vuelve a bajar el fichero.', c.legal_name using errcode = '22023';
    end if;
    v_nombre := btrim(split_part(c.legal_name, ',', 1));
    v_pila := btrim(substr(c.legal_name, position(',' in c.legal_name) + 1));
    if v_nombre = '' or v_pila = '' then
      raise exception 'El nombre de la empresa tiene que estar escrito «APELLIDOS, NOMBRE» para el 390: ahora es «%».', c.legal_name using errcode = '22023';
    end if;
  else
    v_nombre := c.legal_name; v_pila := null;
  end if;

  -- Las actividades vigentes, la principal primero. Epígrafe: la cifra del I.A.E. sin su sección («2_722» → «722»);
  -- código de actividad: las tres primeras cifras de la CNAE.
  select coalesce(jsonb_agg(jsonb_build_object(
           'descripcion', left(coalesce(a.description, ''), 40),
           'codigo', left(regexp_replace(coalesce(a.cnae_code, ''), '[^0-9A-Za-z]', '', 'g'), 3),
           'epigrafe', left(regexp_replace(split_part(coalesce(a.iae_code, ''), '_', 2), '[^0-9A-Za-z]', '', 'g'), 4)
         ) order by a.is_main desc, a.started_on nulls last, a.created_at), '[]')
    into v_acts
    from public.company_activity a where a.company_id = r.company_id and a.ended_on is null;

  return jsonb_build_object(
    'ejercicio', r.fiscal_year, 'nif', c.tax_id, 'nombre', v_nombre, 'nombre_pila', v_pila,
    'redeme', coalesce(v_redeme, false), 'criterio_caja', coalesce(v_caja, false),
    'actividades', v_acts,
    'casillas', (select coalesce(jsonb_object_agg(box, value), '{}') from public.tax_return_box where tax_return_id = r.id and value is not null));
end $$;

comment on function public.conta_impuesto_390_fichero(uuid, uuid) is
  'ANU1b. Los datos del fichero del 390 (conta-hacienda, «fichero_390»): declarante (la persona física «APELLIDOS, NOMBRE»), indicadores, actividades vigentes y casillas guardadas. Con un error sin resolver o un aviso sin mirar en lo comprobado, no da datos. Solo el servicio.';
revoke all on function public.conta_impuesto_390_fichero(uuid, uuid) from public, anon, authenticated;
grant execute on function public.conta_impuesto_390_fichero(uuid, uuid) to service_role;

do $$ begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'conta_impuesto_390_fichero') <> 1 then
    raise exception 'ANU1b: no está la función, o hay una sobrecarga.';
  end if;
end $$;
