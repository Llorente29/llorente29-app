-- supabase/vuelta-atras/20261129T0810_r23b_retirar_de_cegid.down.sql
-- R23 · Quita el mes que factura Sumied y las columnas de «retirada» de lo mandado a Cegid. Si hay alguna línea retirada de
-- Cegid, para: quitar la marca diría que está en Cegid cuando no lo está. Primero «Volver a mandar a Cegid».
do $$ begin
  if exists (select 1 from public.conta_cegid_incidencia where retirada_at is not null) then
    raise exception 'R23: hay líneas retiradas de Cegid: vuelve a mandarlas antes («Volver a mandar a Cegid»). No se deshace.';
  end if;
end $$;
drop function if exists public.conta_factura_sumied_puede_volver(uuid, text);
drop table if exists public.conta_factura_sumied_mes;
alter table public.conta_cegid_incidencia drop column if exists retirada_incidencia;
alter table public.conta_cegid_incidencia drop column if exists retirada_por;
alter table public.conta_cegid_incidencia drop column if exists retirada_at;
