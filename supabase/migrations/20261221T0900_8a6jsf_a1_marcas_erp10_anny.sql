-- supabase/migrations/20261221T0900_8a6jsf_a1_marcas_erp10_anny.sql
--
-- A1 (21/12) · Anny al céntimo con ERP10 (REGLA 1; Julio 21/12: «siempre manda ERP10»). Dos cosas, solo de Anny (empresa dc43e21d…):
--   1. Las 57 emitidas de diciembre que Sumied mandó a ERP10 por la API antes de RECT1 entraron allí con TipoFactura 0 y Clave340 0, y ERP10
--      no deja cambiarlas (PUT imposible, SYN2b). Sumied guarda en su vínculo lo que tiene ERP10 (columnas nuevas tipo_factura_erp10 y
--      clave340_erp10 de conta_erp10_vinculo; nulas = lo de Sumied, 1). Solo las lee el cuadre. No cambia importes, libros ni modelos.
--   2. La traída n.º 597 de 2026 (anulada a 0, creada en el alta del 14/12) entró sin su % de retención; en ERP10 lleva el 15 % y 0 €.
-- Medido 21/12 en producción (cuadre de la noche del 21/12): 57 tipo_factura y 57 clave340 con ERP10 «0», cada una con su vínculo (origen sumied).
-- LA GUARDA: si no son exactamente 57 vínculos, o la 597 no es la que se espera, para sin cambiar nada. Nada va a clientes.
--
-- cambia: public.conta_erp10_vinculo, public.conta_estimacion_emitida · prueba: supabase/staging/sql/20261221_a1_marcas_erp10_prueba.sql
alter table public.conta_erp10_vinculo add column if not exists tipo_factura_erp10 smallint, add column if not exists clave340_erp10 smallint;
comment on column public.conta_erp10_vinculo.tipo_factura_erp10 is 'A1 · El TipoFactura que tiene ERP10 si no es el de Sumied y no se puede corregir allí (nulo = el de Sumied). Solo lo lee el cuadre.';
comment on column public.conta_erp10_vinculo.clave340_erp10 is 'A1 · La Clave340 que tiene ERP10 si no es la de Sumied y no se puede corregir allí (nulo = la de Sumied). Solo lo lee el cuadre.';

do $$
declare
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_597 constant uuid := '5dc4d54d-6912-42d7-a0a8-0e461a43e479';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_anny) then raise notice 'A1: esta base no tiene a Anny; no se cambia nada.'; return; end if;

  -- 1 · Las 57: los vínculos de las emitidas cuyo TipoFactura y Clave340 de ERP10 son 0 en el cuadre de la última noche, sin resolver.
  create temp table a1_57 on commit drop as
  select v.id
    from public.conta_erp10_vinculo v
   where v.company_id = v_anny and v.modo = 'estimacion' and v.clase = 'emitida' and v.origen = 'sumied'
     and v.tipo_factura_erp10 is null and v.clave340_erp10 is null
     and exists (select 1 from public.conta_erp10_cuadre_diferencia d where d.company_id = v_anny and d.resuelta_en is null and d.libro = 'emitida'
                  and d.campo = 'tipo_factura' and d.valor_erp10 = '0' and d.ejercicio = v.ejercicio and d.actividad = v.actividad and d.numero = v.numero)
     and exists (select 1 from public.conta_erp10_cuadre_diferencia d where d.company_id = v_anny and d.resuelta_en is null and d.libro = 'emitida'
                  and d.campo = 'clave340' and d.valor_erp10 = '0' and d.ejercicio = v.ejercicio and d.actividad = v.actividad and d.numero = v.numero);
  select count(*) into v_n from a1_57;
  if v_n = 0 and exists (select 1 from public.conta_erp10_vinculo where company_id = v_anny and tipo_factura_erp10 is not null) then
    raise notice 'A1: las 57 ya están; no se repite.';
  elsif v_n <> 57 then
    raise exception 'A1: se esperaban 57 vínculos de Anny con TipoFactura/Clave340 0 en ERP10 y hay %. No se cambia nada.', v_n;
  else
    update public.conta_erp10_vinculo set tipo_factura_erp10 = 0, clave340_erp10 = 0 where id in (select id from a1_57);
  end if;

  -- 2 · La 597: anulada a 0, sin % de retención en Sumied; en ERP10, el 15 % y 0 €.
  update public.conta_estimacion_emitida set retencion_pct = 15
   where id = v_597 and company_id = v_anny and ejercicio = 2026 and numero = 597 and retencion_pct is null and coalesce(retencion, 0) = 0 and coalesce(total, 0) = 0;
  get diagnostics v_n = row_count;
  if v_n = 0 and not exists (select 1 from public.conta_estimacion_emitida where id = v_597 and retencion_pct = 15) then
    raise exception 'A1: la traída 597 de Anny no es la esperada (anulada a 0 sin %%). No se cambia nada.';
  end if;
end $$;
