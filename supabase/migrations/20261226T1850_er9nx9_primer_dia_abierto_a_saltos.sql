-- supabase/migrations/20261226T1850_er9nx9_primer_dia_abierto_a_saltos.sql
--
-- TIEMPOS (Julio, 26/12) · «Facturas recibidas» y «Revisar» pregunta, por cada fecha de factura, conta_recibida_fecha, que llama a
-- conta_primer_dia_iva_abierto → conta_primer_dia_abierto. Esa última miraba DÍA A DÍA hasta dar con uno abierto (tope 400): una fecha de un
-- trimestre presentado o de un ejercicio cerrado hacía hasta 400 vueltas. Medido en producción (QBO, transacción revertida):
--   fecha de 2025 (cerrada)         484 ms → 0 ms        fecha de 03/2026 (cerrada)  221 ms → 1 ms
--   fecha de 31/07/2026 (3T presentado)  78 ms → 14 ms   fecha abierta (24/12)         15 ms → 1 ms
-- Ese día, 58.000 llamadas a conta_recibida_fecha (979 ms de media, 56.000 s de base en total: el 90 % de todo lo que hizo la base) lentificaban
-- TODAS las pantallas y dejaban sin respuesta (500 a los 8 s) a las que se juntaban con ellas.
--
-- Arreglo: el MISMO criterio, pero cuando un día no vale porque su mes está cerrado o su trimestre/mes tiene el 303 presentado, se salta al día 1
-- del mes siguiente. Es equivalente: ninguna de las dos razones cambia dentro de un mes (el cierre es por mes —fiscal_period_lock.month— y los
-- periodos del 303 son meses o trimestres enteros). Si no vale por el ejercicio (cerrado, aún no existe, anterior a lo importado), sigue día a día.
-- Comprobado en producción con 7 fechas de QBO: mismas respuestas que la anterior.
--
-- cambia: public.conta_primer_dia_abierto · prueba: supabase/staging/sql/20261226_er9nx9_primer_dia_abierto_a_saltos_prueba.sql
--   MISMA firma (create or replace, sin sobrecarga) y mismo resultado. Respaldo antes, para la vuelta atrás.
--
-- No toca ningún dato. Nada en el camino del pedido.

select public._respaldar_funcion('public.conta_primer_dia_abierto(uuid,date)', '20261226T1850_er9nx9_primer_dia_abierto_a_saltos');

create or replace function public.conta_primer_dia_abierto(p_company uuid, p_fecha date)
returns date language plpgsql stable set search_path to 'public' as $$
-- TIEMPOS (26/12) · El primer día, desde p_fecha, que vale. Mes cerrado o 303 presentado: se salta al mes siguiente (valen para el mes entero).
declare v_d date := p_fecha;
begin
  while v_d <= p_fecha + 400 loop
    if public.conta_mes_cerrado(p_company, v_d) or public._s01p_iva_presentado_el(p_company, v_d) then
      v_d := (date_trunc('month', v_d) + interval '1 month')::date;
    elsif exists (select 1 from public.fiscal_year y
                   where y.company_id = p_company and y.status = 'open' and v_d between y.starts_on and y.ends_on
                     and (y.imported_until is null or v_d > y.imported_until)) then
      return v_d;
    else
      v_d := v_d + 1;
    end if;
  end loop;
  return null;
end $$;
