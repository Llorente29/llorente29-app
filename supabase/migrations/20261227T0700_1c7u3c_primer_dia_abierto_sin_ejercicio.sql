-- supabase/migrations/20261227T0700_1c7u3c_primer_dia_abierto_sin_ejercicio.sql
--
-- TIEMPOS (27/12) · conta_recibidas_de_una_vez y conta_hoy_empresas cortaban a los 8 s (1.168 y 49 errores 500 de madrugada). Causa medida en
-- producción: la 1850 (a saltos) solo salta cuando el día no vale por mes cerrado o 303 presentado; cuando no vale porque la empresa NO tiene
-- ejercicio abierto que cubra el día (empresas sin contabilidad empezada, ejercicios cerrados o terminados), seguía día a día: hasta 400 vueltas
-- con dos consultas cada una. Medido (transacción revertida, 244 empresas): ~165-205 ms por llamada en cada empresa así, 840 ms en alguna.
--
-- Arreglo: MISMO criterio. Si el día no vale, se salta al primer día en que alguno de los ejercicios abiertos lo admitiría (inicio del ejercicio, o el
-- día siguiente a lo importado); si ya no queda ningún ejercicio abierto por delante, termina (null). Equivalente: los días saltados no tenían
-- ningún ejercicio abierto que los cubriera, así que no podían valer; en el día al que se llega se vuelven a mirar cierre y 303.
--
-- cambia: public.conta_primer_dia_abierto · prueba: supabase/staging/sql/20261227_1c7u3c_primer_dia_abierto_sin_ejercicio_prueba.sql
--   MISMA firma (create or replace, sin sobrecarga) y mismo resultado. Respaldo antes, para la vuelta atrás.
-- No toca ningún dato. Nada en el camino del pedido.

select public._respaldar_funcion('public.conta_primer_dia_abierto(uuid,date)', '20261227T0700_1c7u3c_primer_dia_abierto_sin_ejercicio');

create or replace function public.conta_primer_dia_abierto(p_company uuid, p_fecha date)
returns date language plpgsql stable set search_path to 'public' as $$
-- TIEMPOS (27/12) · El primer día, desde p_fecha, que vale. Mes cerrado o 303 presentado: al mes siguiente. Sin ejercicio abierto que lo cubra: al
-- primer día que un ejercicio abierto admitiría (o null si no queda ninguno).
declare v_d date := p_fecha; v_sig date;
begin
  while v_d <= p_fecha + 400 loop
    if public.conta_mes_cerrado(p_company, v_d) or public._s01p_iva_presentado_el(p_company, v_d) then
      v_d := (date_trunc('month', v_d) + interval '1 month')::date;
    elsif exists (select 1 from public.fiscal_year y
                   where y.company_id = p_company and y.status = 'open' and v_d between y.starts_on and y.ends_on
                     and (y.imported_until is null or v_d > y.imported_until)) then
      return v_d;
    else
      select min(greatest(v_d, y.starts_on, coalesce(y.imported_until + 1, y.starts_on))) into v_sig
        from public.fiscal_year y
       where y.company_id = p_company and y.status = 'open' and y.ends_on >= v_d
         and greatest(v_d, y.starts_on, coalesce(y.imported_until + 1, y.starts_on)) <= y.ends_on;
      if v_sig is null then return null; end if;
      v_d := greatest(v_sig, v_d + 1);
    end if;
  end loop;
  return null;
end $$;
