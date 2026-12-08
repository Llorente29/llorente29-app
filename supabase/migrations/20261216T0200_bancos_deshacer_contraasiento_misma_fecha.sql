-- supabase/migrations/20261216T0200_bancos_deshacer_contraasiento_misma_fecha.sql
--
-- BANCOS · DESHACER LO CONCILIADO DEJA EL SALDO COMO SI NO HUBIERA PASADO NADA (Julio, 08/12).
--
-- Desde el R08 (#747, 20/11) conciliar deja el asiento VALIDADO, y deshacer lo quita del diario si es el último de su
-- serie y de la cadena; si no, lo anula con su contraasiento (journal_entry_anular). Ese contraasiento llevaba la fecha
-- de HOY (current_date, de la 0110 del B01, cuando deshacer un validado casi no pasaba), y el asiento anulado su fecha
-- de siempre. Lo anulado sigue en el libro (journal_ledger: validado|anulado), así que entre las dos fechas la 572 del
-- banco contaba el movimiento DOS veces: una en el libro (el anulado) y otra sin casar (el movimiento vuelve a
-- «pendiente»). El cuadre de Bancos › Movimientos (bank_saldos_cuentas a fin de mes) dejaba de ser «justo los
-- movimientos sin casar» (e2e b01/pantallas: −3.588,80 € en vez de 2.175,50 €), y el Inicio y el Mayor lo mismo.
--
-- Ahora el contraasiento lleva la FECHA DEL ASIENTO QUE ANULA: el par suma cero en esa fecha y en cualquier otra, en
-- todas sus cuentas. Si ese mes está cerrado, journal_entry_anular ya lo lleva al primer día abierto (no cambia).
-- El número sigue siendo el siguiente de su serie y la cadena de huellas, la misma: validar no mira la fecha.
--
-- Medido en producción el 08/12 (solo lectura): bank_deshacer con md5 de pg_get_functiondef 2b6a4519…; 2 pares
-- anulado + contraasiento del banco, los dos de Foodint (05/11 → 13/11 y 16/11 → 19/11): un validado no se toca, se
-- quedan como están (a fin de noviembre ya suman cero). No cambia ninguna fila al aplicarse.
--
-- cambia: public.bank_deshacer · prueba: supabase/staging/sql/20261216_bancos_deshacer_misma_fecha_prueba.sql
--   La MISMA firma y permisos; un solo trozo exacto (la fecha del contraasiento). Respaldo antes (_respaldar_funcion),
--   para la vuelta atrás byte a byte. No está en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261216T0200_bancos_deshacer_contraasiento_misma_fecha.down.sql

set local lock_timeout = '5s';

do $do$
declare
  v_def text;
  v_viejo constant text := $v$        perform public.journal_entry_anular(v_e.id, 'Deshecho en Bancos: ' || trim(p_motivo), current_date, public.conta_nombre_actor());$v$;
  v_nuevo constant text := $n$        -- 0200 (Julio, 08/12): el contraasiento, con la fecha del asiento que anula: el par deja el saldo del banco
        -- como si no hubiera pasado nada, en cualquier fecha. Con el mes cerrado, journal_entry_anular lo lleva al
        -- primer día abierto.
        perform public.journal_entry_anular(v_e.id, 'Deshecho en Bancos: ' || trim(p_motivo), v_e.entry_date, public.conta_nombre_actor());$n$;
begin
  v_def := pg_get_functiondef('public.bank_deshacer(uuid,text)'::regprocedure);
  if strpos(v_def, 'v_e.entry_date, public.conta_nombre_actor()') > 0 then return; end if;   -- ya pasada
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'Bancos 0200: bank_deshacer no es la medida (la fecha del contraasiento no está una sola vez): no se toca nada.';
  end if;
  perform public._respaldar_funcion('public.bank_deshacer(uuid,text)', '20261216T0200_bancos_deshacer_contraasiento_misma_fecha');
  execute replace(v_def, v_viejo, v_nuevo);
end $do$;
