-- supabase/vuelta-atras/20261224T0030_fpf90x_emb5_presupuesto.down.sql
-- Vuelta atrás de EMB5: las tres funciones del enlace de pago, byte a byte como estaban, y fuera lo nuevo.
-- Con presupuestos ya mandados se niega: un cliente puede tener el enlace en su correo y se perdería el rastro de un cobro.
do $$ begin
  if exists (select 1 from public.conta_crm_presupuesto where enviado_at is not null) then
    raise exception 'EMB5 vuelta atrás: hay presupuestos mandados a clientes. Hay que mirarlos a mano antes.';
  end if;
end $$;
select public._restaurar_funcion('public._s01_enlace_cobrar(uuid,numeric,text,text,text,date)', '20261224T0030_fpf90x_emb5_presupuesto');
select public._restaurar_funcion('public.conta_enlace_pago_datos(text)', '20261224T0030_fpf90x_emb5_presupuesto');
select public._restaurar_funcion('public.conta_enlace_pago_ver(text)', '20261224T0030_fpf90x_emb5_presupuesto');
delete from public.conta_enlace_pago where presupuesto_id is not null;
drop function if exists public.conta_crm_presupuesto_sin_efecto(uuid);
drop function if exists public.conta_crm_presupuesto_pagado(uuid, text);
drop function if exists public._emb5_enlace_presupuesto_cobrado(uuid, numeric, text, text, text);
drop function if exists public._emb5_cobrado(uuid, integer, text);
drop function if exists public.conta_crm_presupuesto_mandar(uuid, text[], text, text, uuid);
drop function if exists public.conta_crm_presupuesto_preparar(uuid, uuid, text, integer, text);
drop function if exists public.conta_crm_presupuestos(uuid);
drop function if exists public.conta_crm_presupuesto_formas(uuid);
drop function if exists public._emb5_iban(uuid);
drop index if exists public.conta_enlace_pago_presupuesto_abierto;
alter table public.conta_enlace_pago drop constraint if exists conta_enlace_pago_de_que;
alter table public.conta_enlace_pago add constraint conta_enlace_pago_de_que check (
  (recibo_id is not null and invoice_id is null and extra_nota_id is null and importe_cent is not null)
  or (recibo_id is null and extra_nota_id is null and invoice_id is not null and importe_cent is null)
  or (recibo_id is null and extra_nota_id is not null and importe_cent is not null)) not valid;
alter table public.conta_enlace_pago validate constraint conta_enlace_pago_de_que;
alter table public.conta_enlace_pago drop column if exists presupuesto_id;
drop table if exists public.conta_crm_presupuesto;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
