-- supabase/migrations/20261221T1310_8a6jsf_a1_sin_nif_erp10_anny.sql
--
-- A1 (21/12) · Anny al céntimo con ERP10 (REGLA 1). En ERP10, 7 recibidas de 2025 de un proveedor alemán (actividad 2, n.º 34, 51, 52, 62, 71,
-- 75 y 78) están guardadas SIN N.I.F. (la ficha del proveedor sí lo tiene). Julio 21/12: «2025 NO SE MODIFICA NADA» y nada presentado se
-- toca: en ERP10 se quedan así. Sumied copia lo que tiene ERP10 sin cambiar sus facturas ni sus modelos: guarda, por clave de ERP10, que
-- allí van sin N.I.F. (columna nueva sin_nif_erp10 de conta_estimacion_erp10_tipo; falso = como Sumied). Solo la lee el cuadre.
-- LA GUARDA: si no son exactamente esas 7 claves, para sin cambiar nada. Nada va a clientes.
--
-- cambia: public.conta_estimacion_erp10_tipo · prueba: supabase/staging/sql/20261221_a1_vinculos_repetidas_prueba.sql
alter table public.conta_estimacion_erp10_tipo add column if not exists sin_nif_erp10 boolean not null default false;
comment on column public.conta_estimacion_erp10_tipo.sin_nif_erp10 is 'A1 · ERP10 guarda esta recibida sin N.I.F. y no se corrige allí (2025 cerrado). Solo lo lee el cuadre.';

do $$
declare
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_anny) then raise notice 'A1c: esta base no tiene a Anny; no se cambia nada.'; return; end if;
  select count(*) into v_n from public.conta_estimacion_erp10_tipo
   where company_id = v_anny and ejercicio = 2025 and actividad = 2 and numero in (34, 51, 52, 62, 71, 75, 78) and tipo_factura = 5;
  if v_n <> 7 then
    raise exception 'A1c: se esperaban 7 recibidas de 2025 de Anny (tipo 5) y hay %. No se cambia nada.', v_n;
  end if;
  update public.conta_estimacion_erp10_tipo set sin_nif_erp10 = true
   where company_id = v_anny and ejercicio = 2025 and actividad = 2 and numero in (34, 51, 52, 62, 71, 75, 78) and not sin_nif_erp10;
end $$;
