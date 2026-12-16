-- cambia: conta_renta_arrastre · prueba: supabase/staging/sql/20261217_renta_arrastre_por_ejercicio_prueba.sql
-- (conta_renta_arrastre pasa a ser «lo pendiente al empezar el ejercicio N»: clave única y check de tipo nuevos; conta_renta_calculo gana una columna.)
--
-- RENTA · Paso 7, PR B (diseño: docs/conta/renta/diseno_paso7_arrastres.md §6).
-- La tabla de la 2150 no deja guardar varios años ni varios inmuebles, y `pendiente_cents` se pisaría al recalcular. Pasa a:
-- una fila por (cuenta, titular, ejercicio que la usa, tipo, año de origen, clave).
--   · AÑADE: ejercicio, clave, origen, calculo_id, solicitado; y conta_renta_calculo.arrastres.
--   · CAMBIA: la clave única y el check de tipo (más tipos: perdida_general, exceso_prevision y dos reservados).
--   · La tabla no tiene pantallas ni escritor todavía: debe estar vacía. Si no lo está, la migración PARA sin tocar nada y
--     se decide con Julio el relleno (ejercicio = ejercicio_origen + 1, que es lo que significaban las filas): no se rellena a ciegas.
-- Solo toca estas dos tablas; nada en el camino del pedido. RLS y permisos son los de la 2150 (por account_id), no cambian.
set local lock_timeout = '20s';

do $$
begin
  if exists (select 1 from public.conta_renta_arrastre) then
    raise exception 'RENTA arrastre: conta_renta_arrastre tiene filas; hay que decidir su ejercicio antes (diseño §6).';
  end if;
end $$;

alter table public.conta_renta_arrastre
  add column if not exists ejercicio int not null default 2000,
  add column if not exists clave text not null default '',
  add column if not exists origen text not null default 'manual',
  add column if not exists calculo_id uuid references public.conta_renta_calculo(id) on delete restrict,
  add column if not exists solicitado boolean;

alter table public.conta_renta_arrastre alter column ejercicio drop default;

alter table public.conta_renta_arrastre drop constraint if exists conta_renta_arrastre_origen_check;
alter table public.conta_renta_arrastre add constraint conta_renta_arrastre_origen_check
  check (origen in ('manual', 'importado', 'calculo'));

alter table public.conta_renta_arrastre drop constraint if exists conta_renta_arrastre_tipo_check;
alter table public.conta_renta_arrastre add constraint conta_renta_arrastre_tipo_check
  check (tipo in ('base_general_negativa', 'perdida_ahorro', 'rcm_negativo', 'gasto_inmueble', 'deduccion',
                  'perdida_general', 'exceso_prevision', 'exceso_patrimonio_protegido', 'exceso_deportista'));

alter table public.conta_renta_arrastre drop constraint if exists conta_renta_arrastre_ejercicio_check;
alter table public.conta_renta_arrastre add constraint conta_renta_arrastre_ejercicio_check
  check (ejercicio_origen < ejercicio and ejercicio between 2000 and 2100);

alter table public.conta_renta_arrastre drop constraint if exists conta_renta_arrastre_key;
alter table public.conta_renta_arrastre add constraint conta_renta_arrastre_key
  unique (account_id, titular_party_id, ejercicio, tipo, ejercicio_origen, clave);

-- El Resultado.arrastres de ese cálculo (aplicado, pendiente y caducado). El cálculo sigue inmutable: solo se añade la columna.
alter table public.conta_renta_calculo add column if not exists arrastres jsonb not null default '{}'::jsonb;
