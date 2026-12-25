-- supabase/migrations/20261225T2240_3870ds_frango_soltar_28.sql
--
-- FRANGO 2026 · LOS 28 ASIENTOS QUE ESPERABAN A QUE SE QUITARAN DE CEGID LOS DE LA OTRA GESTORÍA (25/12). Solo Frango (bd73d3ae-…). Ni nombres ni NIF (T11).
--
-- De dónde sale: 27 de banco del 2 al 14 de octubre y la nómina de octubre estaban ya en Cegid (1557), metidos por la otra gestoría, y la salida los dejó en
-- duda sin mandarlos. Julio ha borrado los suyos allí (25/12, «borrados» y «hecho, revisa»).
--
-- Qué hace: les quita la duda para que la salida LOS VUELVA A MIRAR. No los da por «es otro»: lee otra vez ese día en Cegid y solo escribe cada uno si allí no
-- hay ninguno que se le parezca; si lo hay, vuelve a la duda sin mandar nada. Solo los del bloque de bancos (conta_respaldo_3870ds_frango), validados, que
-- nadie ha decidido y que nunca pidieron su alta en Cegid. PARA, sin tocar nada, si no son 28.
--
-- destruye: update en conta_erp10_envio (el estado de esos envíos; el campo «duda» se conserva). Por eso pide autorizo. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261225T2240_3870ds_frango_soltar_28.down.sql (los que aún no hayan salido vuelven a la duda).

do $$
declare v_e constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065'; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'Frango · 2240: aquí no está la empresa: nada que hacer.'; return; end if;
  update public.conta_erp10_envio v
     set estado = 'no_pudo', intentos = 1, cambiado_en = now() - interval '6 minutes',
         motivo = 'Se vuelve a mirar: el de la otra gestoría se ha quitado de ERP10.'
   where v.company_id = v_e and v.estado = 'duda' and v.clase = 'asiento' and v.dia is not true
     and v.decision is null and v.alta_pedida_en is null and v.erp10_documento is null and v.lote_id is null
     and v.duda ->> 'que' = 'asiento'
     and exists (select 1 from public.conta_respaldo_3870ds_frango b where b.entry_id = v.entry_id)
     and exists (select 1 from public.journal_entry j where j.id = v.entry_id and j.status = 'validado' and j.entry_date between date '2026-10-01' and date '2026-10-31');
  get diagnostics v_n = row_count;
  if v_n <> 28 then raise exception 'Frango · 2240: salen % y eran 28. No se toca nada.', v_n; end if;
  raise notice 'Frango · 2240: 28 asientos se vuelven a mirar.';
end $$;
