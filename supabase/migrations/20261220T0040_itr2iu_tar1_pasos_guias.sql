-- supabase/migrations/20261220T0040_itr2iu_tar1_pasos_guias.sql
--
-- TAR1 · Datos: parte el `texto` de los pasos de las dos tareas guía (Cobro de enero · Anny y QBO) en título, quién, dónde,
-- «salta en rojo si» y fase. Solo toca los pasos de esas dos tareas (por id) que aún llevan «Dónde:» dentro del texto, así que
-- pasarla dos veces no cambia nada. `vence_at` ya estaba bien y no se toca. Nada se envía a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261220T0040_itr2iu_tar1_pasos_guias.down.sql (guarda el texto antiguo en la propia tabla de respaldo).

set local lock_timeout = '20s';

create table if not exists public.tar1_punto_respaldo (
  punto_id uuid primary key, lista text, texto text, creado_at timestamptz not null default now()
);
alter table public.tar1_punto_respaldo enable row level security;
comment on table public.tar1_punto_respaldo is 'TAR1 · Texto y fase antiguos de los pasos de las dos tareas guía, para la vuelta atrás.';

insert into public.tar1_punto_respaldo (punto_id, lista, texto)
select p.id, p.lista, p.texto
  from public.conta_crm_tarea_punto p
 where p.tarea_id in ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88', '21eb9718-3f93-49b4-ae83-3222a9dbc403')
   and p.texto like '%Dónde: %'
on conflict (punto_id) do nothing;

with v(tarea, orden, fase, titulo, quien, donde, ruta, rojo, a_clientes) as (values
  -- Cobro de enero · Anny
  ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88'::uuid, 1, 'Preparar', 'Igualar las 97 cuotas con GoCardless', 'Claude', 'Clientes y cuotas › Lo que se cobrará en enero', null, 'una cifra difiere de GoCardless en un céntimo', false),
  ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88', 2, 'Preparar', 'Aprobar las cuotas (queda candado)', 'Julio y Anny', 'Lo que se cobrará en enero › Aprobar cuotas', null, null, false),
  ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88', 3, 'Preparar', 'Pausar las suscripciones de GoCardless', 'Julio', 'Revisar el cobro › Pausar suscripciones', null, 'el 28/12 queda alguna sin pausar', false),
  ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88', 4, 'Preparar', 'Marcar qué se cobra y se emite', 'Claude deja la selección, Julio la revisa', 'Revisar el cobro › casillas por cliente', null, 'el total marcado no es lo aprobado', false),
  ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88', 5, 'Preparar', 'Vigilar que aprobado = avisado = GoCardless', 'Claude', 'Revisar el cobro › panel de control', null, 'algo se desvía', false),
  ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88', 6, 'Preparar', 'Ensayo general en el entorno de pruebas de GoCardless', 'Claude', 'Lo lanza Claude', null, 'falla', false),
  ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88', 7, 'Decidir y avisar', 'Decidir sí o no al cobro de enero', 'Julio y Anny', 'Aquí, en la conversación de esta tarea', null, null, false),
  ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88', 8, 'Decidir y avisar', 'Mandar el aviso con la nota de cargo a los clientes', 'Julio y Anny, solo con el sí del paso 7', 'Revisar el cobro › Mandar los avisos de cargo', null, null, true),
  ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88', 9, 'Cobrar y cerrar', 'Vigilar el cobro de GoCardless (cada cliente su día)', 'Claude', 'Recibos y cobros', null, 'hay un devuelto: salta el recobro', false),
  ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88', 10, 'Cobrar y cerrar', 'Comprobar que cada cobro tiene factura', 'Claude', 'Recibos y cobros › Factura pendiente', null, 'un cobro se queda sin factura', false),
  ('bdd354ce-2c4d-42e5-90b4-1ccc334d8d88', 11, 'Cobrar y cerrar', 'Cuadre final: nota, cargo, abono y banco', 'Claude', 'Revisar el cobro › Cuadre', null, 'algo no cuadra al céntimo', false),
  -- QBO
  ('21eb9718-3f93-49b4-ae83-3222a9dbc403', 1, 'Preparar', 'Tanda QF3: dejar las 14 cuotas de QBO iguales a GoCardless', 'Claude', 'Clientes y cuotas de QBO', null, null, false),
  ('21eb9718-3f93-49b4-ae83-3222a9dbc403', 2, 'Preparar', 'Ensayo de QF2 (emitir factura sola al confirmarse el cobro)', 'Claude', 'Lo lanza Claude en entorno de pruebas', null, 'falla', false),
  ('21eb9718-3f93-49b4-ae83-3222a9dbc403', 3, 'Preparar', 'Encender QF2 si el ensayo salió en verde', 'Julio', 'Ajustes › Pagos y TPV de QBO', null, null, true),
  ('21eb9718-3f93-49b4-ae83-3222a9dbc403', 4, 'Preparar', 'Control QF1 «listo para facturar» a cero: ficha, NIF, dirección, concepto y correo de cada suscripción', 'Claude, Anny revisa lo que quede', 'Control nocturno en Recibos y cobros de QBO', null, 'queda un cliente bloqueado', false),
  ('21eb9718-3f93-49b4-ae83-3222a9dbc403', 5, 'Cobrar y cerrar', 'Vigilar el cobro de GoCardless de QBO', 'Claude', 'Recibos y cobros de QBO', null, null, false),
  ('21eb9718-3f93-49b4-ae83-3222a9dbc403', 6, 'Cobrar y cerrar', 'Comprobar que cada ingreso confirmado genera su factura', 'Claude', 'Recibos y cobros de QBO', null, 'queda alguno sin factura', false),
  ('21eb9718-3f93-49b4-ae83-3222a9dbc403', 7, 'Cobrar y cerrar', 'Revisión final: 0 cobros sin factura', 'Julio y Anny', 'Recibos y cobros de QBO', null, null, false)
)
update public.conta_crm_tarea_punto p
   set lista = v.fase, texto = v.titulo, quien_texto = v.quien, donde_texto = v.donde, donde_ruta = v.ruta,
       rojo_si = v.rojo, a_clientes = v.a_clientes
  from v
 where p.tarea_id = v.tarea and p.orden = v.orden and p.texto like '%Dónde: %';
