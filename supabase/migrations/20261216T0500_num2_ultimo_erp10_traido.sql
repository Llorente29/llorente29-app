-- cambia: public._conta_qbo_ultimo_cegid · prueba: supabase/staging/sql/20261216_num2_ultimo_erp10_traido_prueba.sql
--
-- supabase/migrations/20261216T0500_num2_ultimo_erp10_traido.sql
--
-- NUM2 (Julio, 16/12, urgente: la facturación de diciembre de la autónoma) · «Facturar el mes» bloqueaba las 57 facturas de la
-- serie 1 con «El contador de la serie 1 va por el 632 y lo último es la 2026/1/631: quedaría un hueco». Era una falsa alarma:
--   · La 2026/1/632 existe: se hizo a mano en ERP10 el 08/12, fuera de Sumied. Sumied la tiene traída de ERP10
--     (conta_estimacion_emitida) y el NUM1 (14/12) subió el contador a 632 para no repetirla.
--   · La puerta de la numeración de QBO (_conta_qbo_numeracion_ok) mide «lo último» como el mayor de lo leído de ERP10 por la
--     API (_conta_qbo_ultimo_cegid: conta_cegid_factura y conta_cegid_serie_leida, la última lectura del 02/12, la 573) y de lo
--     emitido en Sumied (la 631). No veía lo emitido en ERP10 y ya traído a Sumied, así que 632 ≠ 631 → «hueco».
--   · Y como la comprobación en seco deja «Emitir» sin poder pulsarse, nunca se llegaba a releer ERP10: atascado.
-- Medido en producción en solo lectura el 16/12 a las 4:40 (Madrid): serie 1 de 2026 = 1–632 sin repetidos (solo falta la 66,
-- hueco antiguo de ERP10); contador 632; ERP10 traídas con la 632; ningún cobro de diciembre facturado.
--
-- Qué cambia: _conta_qbo_ultimo_cegid (la misma firma) cuenta también lo emitido en ERP10 y traído a Sumied
-- (conta_estimacion_emitida), leído con el mismo lector de números que el NUM1 (_conta_num1_leer_numero, con el formato de la
-- serie activa de la empresa): solo las facturas de esa serie y ese año; una «anulada» o de otro formato no cuenta (como en el
-- NUM1). La usan _conta_qbo_numeracion_ok («Facturar el mes», series 1 y 3) y _conta_qbo_numerar_leido (rectificativas, serie
-- 2): ahora las dos ven lo traído de ERP10. Ninguna otra cosa cambia: el número lo sigue dando conta_venta_emitir, que ya salta
-- cualquier número que exista en ERP10 (NUM1 B). No toca contadores ni filas. Parte de la versión de producción (md5 de
-- pg_get_functiondef medido el 16/12: babb7a459598171d5d0275ea4cc69e3b, la de la 0745 del R23g); solo se añade la tercera
-- pieza del greatest, marcada.
-- Nada en el camino del pedido (en el de la facturación). Vuelta atrás:
-- supabase/vuelta-atras/20261216T0500_num2_ultimo_erp10_traido.down.sql (restaurada de su respaldo, byte a byte).

-- Lo que se reemplaza, guardado tal cual ANTES de tocarlo (funcion_respaldo); la vuelta atrás lo restaura de aquí.
select public._respaldar_funcion('public._conta_qbo_ultimo_cegid(uuid,int,text)', '20261216T0500_num2_ultimo_erp10_traido');

create or replace function public._conta_qbo_ultimo_cegid(p_company uuid, p_ejercicio int, p_serie text)
returns int language sql stable security definer set search_path = public as $$
  select nullif(greatest(
    coalesce((select max(f.codigo) from public.conta_cegid_factura f where f.company_id = p_company and f.ejercicio = p_ejercicio and f.serie = p_serie), 0),
    coalesce((select l.ultimo from public.conta_cegid_serie_leida l where l.company_id = p_company and l.ejercicio = p_ejercicio and l.serie = p_serie), 0),
    -- NUM2 · Lo emitido en ERP10 y traído a Sumied (conta_estimacion_emitida), de esta serie y este año, con el formato de la
    -- serie activa (el mismo lector que el NUM1). Sin serie activa con formato, no cuenta nada.
    coalesce((select max(x.n[2]) from (
        select public._conta_num1_leer_numero(s.formato, p_serie, e.factura) n
          from public.conta_estimacion_emitida e
          join public.invoice_series s on s.company_id = e.company_id and s.code = p_serie and s.is_active
         where e.company_id = p_company and e.ejercicio in (p_ejercicio - 1, p_ejercicio, p_ejercicio + 1)) x
      where x.n[1] = p_ejercicio), 0)), 0)
$$;
comment on function public._conta_qbo_ultimo_cegid(uuid, int, text) is
  'R23g + NUM2 · Lo último de ERP10 en una serie y un año: el mayor de lo leído entero (conta_cegid_factura), de lo leído ahora (conta_cegid_serie_leida) y de lo emitido en ERP10 y traído a Sumied (conta_estimacion_emitida, con el formato de la serie). Null si no hay nada.';
revoke all on function public._conta_qbo_ultimo_cegid(uuid, int, text) from public, anon, authenticated;
