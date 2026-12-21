-- supabase/vuelta-atras/20261221T0030_cav_corregir_asiento.down.sql
--
-- CAV · Vuelta atrás de «Corregir» un asiento validado: quita las tres funciones y el registro. Los asientos que ya se
-- corrigieron se quedan como están (anulados con su contraasiento y el bueno validado): son asientos de siempre, y su
-- cadena no depende de esto. Solo se pierde la tabla que dice qué asiento corrigió a cuál; si tiene filas, PARA.
set local lock_timeout = '20s';
do $$
begin
  if to_regclass('public.conta_asiento_corregido') is not null and exists (select 1 from public.conta_asiento_corregido) then
    raise exception 'VUELTA ATRÁS cav: conta_asiento_corregido tiene filas; se guardan a mano antes de quitarla.';
  end if;
end $$;
drop function if exists public.journal_entry_corregir(uuid, uuid, text, text);
drop function if exists public.journal_entry_se_puede_corregir(uuid);
drop function if exists public._conta_asiento_toca_impuestos(uuid);
drop table if exists public.conta_asiento_corregido;
