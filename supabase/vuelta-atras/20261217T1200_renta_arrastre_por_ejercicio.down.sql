-- supabase/vuelta-atras/20261217T1200_renta_arrastre_por_ejercicio.down.sql
--
-- RENTA · Vuelta atrás del paso 7 PR B: la tabla vuelve a la clave de la 2150 (una fila por origen y tipo).
-- Falla, a propósito y sin tocar nada, si ya hay filas que la clave antigua no admite (varios ejercicios, claves o inmuebles
-- para el mismo origen y tipo): borrarlas sería perder datos de la persona.
set local lock_timeout = '20s';
do $$
begin
  if exists (select 1 from public.conta_renta_arrastre
              group by account_id, titular_party_id, ejercicio_origen, tipo having count(*) > 1) then
    raise exception 'VUELTA ATRÁS renta_arrastre: hay filas que la clave antigua no admite; se resuelven a mano antes.';
  end if;
  if exists (select 1 from public.conta_renta_arrastre where tipo in ('perdida_general', 'exceso_prevision', 'exceso_patrimonio_protegido', 'exceso_deportista')) then
    raise exception 'VUELTA ATRÁS renta_arrastre: hay filas de un tipo que la 2150 no conoce; se resuelven a mano antes.';
  end if;
end $$;
alter table public.conta_renta_calculo drop column if exists arrastres;
alter table public.conta_renta_arrastre drop constraint if exists conta_renta_arrastre_key;
alter table public.conta_renta_arrastre add constraint conta_renta_arrastre_key unique (account_id, titular_party_id, ejercicio_origen, tipo);
alter table public.conta_renta_arrastre drop constraint if exists conta_renta_arrastre_ejercicio_check;
alter table public.conta_renta_arrastre drop constraint if exists conta_renta_arrastre_tipo_check;
alter table public.conta_renta_arrastre add constraint conta_renta_arrastre_tipo_check
  check (tipo in ('base_general_negativa', 'perdida_ahorro', 'rcm_negativo', 'gasto_inmueble', 'deduccion'));
alter table public.conta_renta_arrastre drop constraint if exists conta_renta_arrastre_origen_check;
alter table public.conta_renta_arrastre
  drop column if exists solicitado, drop column if exists calculo_id, drop column if exists origen,
  drop column if exists clave, drop column if exists ejercicio;
