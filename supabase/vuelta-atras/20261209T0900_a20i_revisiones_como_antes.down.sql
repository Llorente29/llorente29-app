-- supabase/vuelta-atras/20261209T0900_a20i_revisiones_como_antes.down.sql
--
-- Vuelta atrás de la 0900 (A20i): las 3 revisiones del 1008 y del 1266 que tocó, EXACTAMENTE como estaban (de
-- conta_respaldo_a20i): las dos de antes, otra vez sustituidas por la A20g; la del 1266 de 284,00, otra vez viva. Si ya se ha
-- emitido algo de la serie 1 de noviembre, PARA. Sin la empresa de QBO o sin respaldo, no hace nada.

do $vuelta$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  x record; r public.conta_factura_revision;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;
  if to_regclass('public.conta_respaldo_a20i') is null or not exists (select 1 from public.conta_respaldo_a20i) then
    raise notice 'A20i · 0900 vuelta atrás: nada que deshacer.'; return;
  end if;
  if exists (select 1 from public.conta_factura_sumied_emitida where company_id = v_e and mes = '2026-11' and serie = '1') then
    raise exception 'A20i · 0900 vuelta atrás: ya hay facturas emitidas de la serie 1 de noviembre: PARA.';
  end if;
  for x in select * from public.conta_respaldo_a20i loop
    r := jsonb_populate_record(null::public.conta_factura_revision, x.antes);
    if exists (select 1 from public.conta_factura_revision where id = x.id) then
      update public.conta_factura_revision set sustituido_at = r.sustituido_at, sustituido_por = r.sustituido_por, sustituido_por_id = r.sustituido_por_id where id = x.id;
    else
      insert into public.conta_factura_revision select r.*;
    end if;
  end loop;
  delete from public.conta_respaldo_a20i;
  raise notice 'A20i · 0900 vuelta atrás: las revisiones, como las dejó la A20g.';
end $vuelta$;
