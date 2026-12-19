-- supabase/migrations/20261219T1030_8ch9nu_anu1d_347_fichero.sql
--
-- ANU1d · LOS DATOS DEL FICHERO DEL 347 (conta-hacienda, «fichero_347»). Especificación: ANU1_especificacion.md §3.4.
-- SOLO AÑADE una función (solo para el servicio): conta_impuesto_347_fichero(declaración, usuario). Nada del 303, del 390,
-- del 347 ya calculado ni del camino del pedido cambia. El fichero lo arma y lo comprueba la función de borde con el diseño
-- de la orden (supabase/functions/_shared/impuestos/modelo347.ts); esta función solo da lo que hace falta y se niega, como
-- la del 180 y la del 390, si queda un error sin resolver o un aviso sin mirar en «Lo comprobado».
--
-- Qué da: ejercicio, NIF, nombre (persona física sin coma), número identificativo (347 + año + secuencia), contacto, y un
-- declarado por línea del 347 (tercero y clave) con su importe, sus cuatro trimestres, si es el alquiler de un local de
-- negocio (todo lo suyo es alquiler) y el metálico. Si un arrendador tiene alquiler Y otras compras en el año, se niega y dice
-- cuál: la orden pide declararlos en registros separados y los trimestres del alquiler no se saben por contrato.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1030_8ch9nu_anu1d_347_fichero.down.sql

create or replace function public.conta_impuesto_347_fichero(p_return uuid, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r public.tax_return; c public.company; v_n int; v_quien text; v_nombre text; v_mezcla text; v_decl jsonb;
begin
  select * into r from public.tax_return where id = p_return and form_code = '347';
  if r.id is null then raise exception 'Ese 347 no está.' using errcode = 'P0002'; end if;
  select count(*) into v_n from public.tax_return_check where tax_return_id = r.id and result = 'error' and check_key <> 'file_layout';
  if v_n > 0 then
    raise exception 'Este 347 tiene % que resolver en «Lo comprobado»: sin eso no se prepara el fichero.',
      case when v_n = 1 then 'una cosa' else v_n || ' cosas' end using errcode = '22023';
  end if;
  select count(*) into v_n from public.tax_return_check where tax_return_id = r.id and result = 'warning' and accepted_at is null;
  if v_n > 0 then
    raise exception 'Antes, mira % de «Lo comprobado» y dalo por bueno si lo está: con un aviso sin mirar no se prepara el fichero.',
      case when v_n = 1 then 'el aviso' else 'los ' || v_n || ' avisos' end using errcode = '22023';
  end if;
  if r.result_kind is null then raise exception 'Este 347 no está calculado todavía: no se prepara el fichero.' using errcode = '22023'; end if;
  select * into c from public.company where id = r.company_id;
  v_quien := coalesce(public.conta_impuesto_nombre_de(p_user), c.legal_name);
  -- El declarante: en una persona física, «apellidos y nombre» sin coma (la orden: primer apellido, segundo apellido y nombre).
  v_nombre := btrim(regexp_replace(replace(c.legal_name, ',', ' '), '\s+', ' ', 'g'));

  -- Alquiler y otras compras con el mismo tercero: no se reparte a ojo.
  select string_agg(coalesce(l.frozen->>'nombre', l.frozen->>'nif'), ', ') into v_mezcla
    from public.tax_return_line l
   where l.tax_return_id = r.id and l.frozen->>'clave' = 'A'
     and coalesce((select sum((a->>'total')::numeric) from jsonb_array_elements(coalesce(l.frozen->'arrendamientos', '[]'::jsonb)) a), 0) > 0
     and abs(coalesce((select sum((a->>'total')::numeric) from jsonb_array_elements(coalesce(l.frozen->'arrendamientos', '[]'::jsonb)) a), 0) - (l.frozen->>'importe')::numeric) >= 0.005;
  if v_mezcla is not null then
    raise exception 'Hay terceros con el alquiler de un local y además otras compras (%): la orden pide declararlos en registros separados y Sumied aún no reparte los trimestres del alquiler. Avisa para separarlos antes de bajar el fichero.', v_mezcla using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'nif', l.frozen->>'nif', 'nombre', l.frozen->>'nombre', 'provincia', l.frozen->>'provincia', 'clave', l.frozen->>'clave',
           'importe', (l.frozen->>'importe')::numeric, 't1', (l.frozen->>'t1')::numeric, 't2', (l.frozen->>'t2')::numeric,
           't3', (l.frozen->>'t3')::numeric, 't4', (l.frozen->>'t4')::numeric,
           'arrendamiento', l.frozen->>'clave' = 'A'
              and coalesce((select sum((a->>'total')::numeric) from jsonb_array_elements(coalesce(l.frozen->'arrendamientos', '[]'::jsonb)) a), 0) > 0,
           'metalico', nullif(l.frozen->>'metalico', '')::numeric)
         order by l.frozen->>'clave', l.frozen->>'nombre', l.frozen->>'nif'), '[]')
    into v_decl from public.tax_return_line l where l.tax_return_id = r.id;

  return jsonb_build_object(
    'ejercicio', r.fiscal_year, 'nif', c.tax_id, 'nombre', v_nombre,
    'contacto', jsonb_build_object('telefono', coalesce(c.phone, ''), 'nombre', v_quien),
    -- El número identificativo: 347, el año y la secuencia de la declaración (13 cifras).
    'numero', '347' || r.fiscal_year || lpad(r.sequence::text, 6, '0'),
    'declarados', v_decl);
end $$;

comment on function public.conta_impuesto_347_fichero(uuid, uuid) is
  'ANU1d. Los datos del fichero del 347 (conta-hacienda, «fichero_347»): declarante, número identificativo, contacto y un declarado por línea del 347 (importe, trimestres, alquiler de local y metálico). Con un error sin resolver o un aviso sin mirar en lo comprobado, no da datos. Solo el servicio.';
revoke all on function public.conta_impuesto_347_fichero(uuid, uuid) from public, anon, authenticated;
grant execute on function public.conta_impuesto_347_fichero(uuid, uuid) to service_role;

do $$ begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'conta_impuesto_347_fichero') <> 1 then
    raise exception 'ANU1d: no está la función, o hay una sobrecarga.';
  end if;
end $$;
