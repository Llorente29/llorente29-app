-- supabase/migrations/20261130T2338_r23r_revisada_al_decidir_columnas.sql
--
-- R23r · Las dos columnas de «Revisada al decidir» en conta_factura_revision (la regla y sus disparadores, en la 2340).
-- SOLO AÑADE (columnas que admiten nulos; se puede pasar dos veces): va de verdad a staging desde la rama, para que la
-- pantalla (r22/datos.ts, leerRevisiones) las lea antes de fusionar. No escribe ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: la de la 2340 (supabase/vuelta-atras/20261130T2340_r23r_revisada_al_decidir.down.sql) las quita si
-- ninguna revisión las usa.

alter table public.conta_factura_revision add column if not exists por_decision text check (por_decision is null or length(por_decision) <= 500);
alter table public.conta_factura_revision add column if not exists decision_at timestamptz;
comment on column public.conta_factura_revision.por_decision is
  'R23r · «Revisada al decidir: <qué>»: la revisión la escribió una decisión de una persona (corregir, cambiar el cliente, repartir, una decisión del banco), no «Está bien». Null en las de «Está bien» y «Hay un error».';
comment on column public.conta_factura_revision.decision_at is 'R23r · Cuándo se tomó la última decisión de una revisión al decidir (at es cuándo se apuntó la revisión).';
