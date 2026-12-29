-- supabase/migrations/20261229T2355_fhf4xd_qbo_soltar_solred.sql
--
-- Cerrar noviembre de QBO (Julio, 29/12) · El asiento de la gasolina del 11/11 (3/293, 94,96) no ha llegado a ERP10: la conexión se cortó tres veces («Signal timed
-- out.») y a la tercera la cola lo deja parado. Suelta ese envío, y solo ese. No manda nada: lo hace la cola, que como ya pidió su alta mira primero en ERP10 si
-- está y, si está, lo enlaza en vez de repetirlo. Solo QBO (58e574ec-…). PARA, sin tocar nada, si no es el medido el 29/12. Se puede pasar dos veces.
--
-- autorizo: 20261229T2355_fhf4xd_qbo_soltar_solred.sql (Julio, 29/12: cerrar noviembre con el banco igual en Cegid; 19/12 17:58: los hilos aplican solos).
-- destruye: update en conta_erp10_envio (el estado de ese envío). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261229T2355_fhf4xd_qbo_soltar_solred.down.sql (si la cola aún no lo ha cogido, parado como estaba).

do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_env constant uuid := 'ff7a7942-6cdd-4672-afd5-ad4757a05198'; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO noviembre: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_erp10_envio v where v.id = v_env and v.company_id = v_e
               and (v.estado in ('enviando', 'en_erp10') or v.motivo = 'Se vuelve a mirar: la conexión se cortó tres veces (cierre de noviembre).')) then
    raise notice 'QBO noviembre: el envío ya está suelto o ya ha entrado.'; return;
  end if;
  update public.conta_erp10_envio v
     set intentos = 1, como = 'sola', cambiado_en = now() - interval '6 minutes', motivo = 'Se vuelve a mirar: la conexión se cortó tres veces (cierre de noviembre).'
   where v.id = v_env and v.company_id = v_e and v.clase = 'asiento' and v.estado = 'no_pudo' and v.intentos >= 3
     and v.alta_pedida_en is not null and v.erp10_documento is null and v.lote_id is null and v.duda is null
     and exists (select 1 from public.journal_entry j where j.id = v.entry_id and j.company_id = v_e and j.status = 'validado' and j.series = 3 and j.number = 293
                   and j.entry_date = date '2026-11-11' and (select sum(l.debit) from public.journal_line l where l.entry_id = j.id) = 94.96);
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'QBO noviembre: el envío de 94,96 no es el medido el 29/12. No se toca nada.'; end if;
end $$;
