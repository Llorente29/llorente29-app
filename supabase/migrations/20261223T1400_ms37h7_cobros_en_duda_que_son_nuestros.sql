-- supabase/migrations/20261223T1400_ms37h7_cobros_en_duda_que_son_nuestros.sql
--
-- QBO · LOS COBROS EN DUDA QUE SE CONFUNDIERON CON OTRO DE SUMIED (22/12). Solo la empresa de QBO (58e574ec-…). Ni nombres ni NIF aquí (T11).
--
-- De dónde sale: al pasar QBO de 1.000 envíos a ERP10 (22/12, 23:32), la salida leía cortada la lista de los suyos, y un cobro igual a otro del mismo
-- día quedaba en duda («Ya está en ERP10») aunque ese otro lo había metido ella. Arreglado en el #1586, que tiene que estar desplegado ANTES de esto.
--
-- Qué hace: a cada uno de esos envíos le quita la duda para que la salida LO VUELVA A MIRAR. No lo da por «es otro»: la salida lee otra vez ese día en
-- ERP10 y solo lo escribe si todo lo que se le parece es de otro envío de Sumied; si queda uno que no lo es, vuelve a la duda sin mandar nada.
-- Solo los que cumplen todo: es un asiento, nadie ha decidido nada, nunca se pidió su alta en ERP10 (no puede haber entrado), sigue validado, y el
-- asiento que señalaba es de OTRO envío de Sumied (mismo ejercicio, serie y número). El resto de las dudas se queda para una persona.
-- Tampoco si ese día hay en ERP10 un asiento de Sumied que aquí ya está anulado: podría ser este mismo cobro, rehecho (medido el 22/12: ninguno).
--
-- destruye: update en conta_erp10_envio (el estado de esos envíos; el campo «duda» se conserva). Por eso pide autorizo. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T1400_ms37h7_cobros_en_duda_que_son_nuestros.down.sql (los que aún no hayan salido vuelven a la duda).

do $$
declare v_n int; v_quedan int;
begin
  update public.conta_erp10_envio e
     set estado = 'no_pudo', intentos = 1, cambiado_en = now() - interval '6 minutes',
         motivo = 'Se vuelve a mirar: lo que se le parecía es de otro cobro de Sumied.'
   where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.estado = 'duda' and e.clase = 'asiento' and e.dia is not true
     and e.duda->>'que' = 'asiento' and e.decision is null and e.alta_pedida_en is null
     and exists (select 1 from public.journal_entry j where j.id = e.entry_id and j.status = 'validado')
     and exists (select 1 from public.conta_erp10_envio o
                  where o.company_id = e.company_id and o.id <> e.id and o.estado = 'en_erp10' and o.erp10_ejercicio = e.duda->>'ejercicio'
                    and o.erp10_serie = e.duda->>'serie' and o.erp10_documento::text = e.duda->>'documento')
     and not exists (select 1 from public.conta_erp10_envio o join public.journal_entry jo on jo.id = o.entry_id join public.journal_entry j on j.id = e.entry_id
                      where o.company_id = e.company_id and o.estado = 'en_erp10' and jo.status <> 'validado' and jo.entry_date = j.entry_date);
  get diagnostics v_n = row_count;
  select count(*) into v_quedan from public.conta_erp10_envio e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.estado = 'duda';
  raise notice 'QBO · 1400: % envíos se vuelven a mirar; en duda quedan %.', v_n, v_quedan;
end $$;
