-- supabase/migrations/20261226T1410_ek8c0r_primer_dia_abierto_para_al_encontrarlo.sql
-- cambia: public.conta_primer_dia_abierto · prueba: supabase/staging/sql/20261226_ek8c0r_primer_dia_abierto_prueba.sql
--
-- TIEMPOS · EL PRIMER DÍA ABIERTO SE BUSCA HASTA ENCONTRARLO. conta_primer_dia_abierto miraba los 401 días siguientes a la fecha (mes cerrado, IVA
-- presentado, ejercicio) y se quedaba con el menor: 88 ms cada vez, y casi siempre el primero ya vale. Facturas recibidas y Revisar la llaman dos veces
-- por fecha de factura. Ahora mira día a día y para en el primero que vale. Las condiciones son las mismas, y el resultado también: null si no hay.
-- CAMBIA en caliente, misma firma (regla 2) y con respaldo (_respaldar_funcion). Para si la de producción no es la que se midió.
-- No toca datos. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1410_ek8c0r_primer_dia_abierto_para_al_encontrarlo.down.sql

do $$ declare v text; begin
  select prosrc into v from pg_proc where oid = 'public.conta_primer_dia_abierto(uuid,date)'::regprocedure;
  if strpos(v, 'TIEMPOS (26/12)') = 0 and md5(regexp_replace(v, '\s+', ' ', 'g')) <> '1cb76f22ed8dd06d7ea981639c540ca5' then
    raise exception '1410: conta_primer_dia_abierto no es la que se midió. No se toca.';
  end if;
end $$;

select public._respaldar_funcion('public.conta_primer_dia_abierto(uuid,date)', '20261226T1410_ek8c0r_primer_dia_abierto_para_al_encontrarlo');

create or replace function public.conta_primer_dia_abierto(p_company uuid, p_fecha date) returns date
 language plpgsql stable
 set search_path to 'public'
as $function$
-- TIEMPOS (26/12) · Día a día, y para en el primero que vale.
declare v_d date := p_fecha;
begin
  while v_d <= p_fecha + 400 loop
    if not public.conta_mes_cerrado(p_company, v_d)
       and not public._s01p_iva_presentado_el(p_company, v_d)   -- S01p: ni en un trimestre con el 303 presentado
       and exists (select 1 from public.fiscal_year y
                    where y.company_id = p_company and y.status = 'open' and v_d between y.starts_on and y.ends_on
                      and (y.imported_until is null or v_d > y.imported_until)) then
      return v_d;
    end if;
    v_d := v_d + 1;
  end loop;
  return null;
end $function$;
