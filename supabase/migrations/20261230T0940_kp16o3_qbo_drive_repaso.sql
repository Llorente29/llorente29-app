-- supabase/migrations/20261230T0940_kp16o3_qbo_drive_repaso.sql
--
-- QBO · REPASO DE SU CARPETA DE DRIVE. Julio, 30/12 09:07: «revisar todo el drive de Cliente QBO, comprobar que está todo contabilizado y marcado el archivo lo que corresponda».
-- Se han abierto los ficheros uno a uno y se han cruzado con el banco, con Sumied y con ERP10. Aquí se corrige lo que Sumied tenía apuntado de otra manera. Ni nombres de personas ni NIF (T11).
--
-- Qué hace (la marca del fichero en Drive sale de aquí, #1984):
--   1 · Los 20 ficheros de antes del 01/10 que «no se apuntan» ya estaban en los libros: su texto pasa a decir en qué asiento de ERP10. No se apunta ni se cambia nada de esas fechas.
--   2 · De los 13 que Sumied no pudo leer, 7 no son una factura (justificantes y escrituras), 2 son fotos de dos facturas que ya estaban, y 1 es el aparcamiento del 13/12 (asiento 3/131). Los otros 3 se quedan sin leer.
--   3 · Aparta, con su motivo, cuatro facturas «por revisar» cuyo pago ya está en los libros: el pedido ONAZ7ZQ-37T87-1Z4 (dos veces), la A-0002276 y la segunda copia de la 202.712.0.
-- No pone, cambia ni quita ningún asiento. No paga ni cobra nada, ni sale nada a ERP10 ni a clientes.
--
-- PARA, sin tocar nada, si un fichero, una factura o un asiento no es lo medido el 30/12.
--
-- autorizo: 20261230T0940_kp16o3_qbo_drive_repaso.sql (el encargo de Julio, 30/12 09:07).
-- destruye: update en conta_drive_fichero (30 filas: estado y texto), en document_inbox (3 filas: estado y motivo) y en supplier_invoice (4 apartadas con su motivo), con su
--           respaldo (conta_respaldo_kp16o3_drive). No borra nada. Nada en el camino del pedido. Se deshace con su vuelta atrás.

create table if not exists public.conta_respaldo_kp16o3_drive (
  tabla    text not null,
  fila     uuid not null,
  antes    jsonb not null,
  at       timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_kp16o3_drive is
  'QBO · repaso de Drive (30/12): cómo estaban 30 ficheros, 3 llegadas y 4 facturas antes de la 20261230T0940. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_kp16o3_drive enable row level security;
revoke all on public.conta_respaldo_kp16o3_drive from public, anon, authenticated;

do $$
declare
  v_e       constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_carpeta constant uuid := '297659b5-0d7f-40a5-b98c-08376c4d9cb2';
  v_quien   constant text := 'Claude (encargo de Julio, 30/12)';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'QBO · repaso de Drive: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_kp16o3_drive) then raise exception 'QBO · repaso de Drive: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.' using errcode = 'QR001'; end if;

  create temp table _qr (id uuid primary key, era text not null, queda text not null, asiento text, importe numeric, texto text) on commit drop;
  insert into _qr (id, era, queda, asiento, importe, texto)
  select v.id::uuid, v.era, v.queda, v.asiento, v.importe::numeric, v.texto from (values
    ('1304d4cb-0486-4600-b398-c2e5cbf0919e', 'fuera', 'fuera', '2/382', 7.24, null),
    ('a0377cd7-511e-4df5-9d76-28e2bacbadaa', 'fuera', 'fuera', '2/380', 10.91, null),
    ('cdd61092-f7d5-454c-a53d-295f15dc4b26', 'fuera', 'fuera', '2/371', 21.58, null),
    ('3db8fe0c-305d-4821-a385-41eaea75bc99', 'fuera', 'fuera', '2/312', 16.14, null),
    ('75c7ccb9-0d93-40b3-8932-9c33a4da6d58', 'fuera', 'fuera', '2/350', 18.30, null),
    ('119cb8f3-3f16-4398-8e90-66de8fa0874f', 'fuera', 'fuera', '2/259', 21.78, null),
    ('703f2802-ff2d-4747-a58f-cc3314f2d86c', 'fuera', 'fuera', '2/244', 17.99, null),
    ('2e51c953-7378-47e9-8e4d-27782e7e496d', 'fuera', 'fuera', '2/346', 18.36, null),
    ('47b05637-6d2e-40c5-94c0-84c331f57e3a', 'fuera', 'fuera', '2/298', 21.78, null),
    ('0e7cde0f-ae75-468e-97fa-da1faf073fe9', 'fuera', 'fuera', '2/328', 152.79, null),
    ('3cfeebe5-5721-4304-bf4e-e5e0aef80760', 'fuera', 'fuera', '3/3404', 191.95, null),
    ('415e89d6-d9df-44ff-a3eb-4dd9544b933c', 'fuera', 'fuera', '2/245', 17.82, null),
    ('362d711d-e672-4ba8-8577-0af42bbfa795', 'fuera', 'fuera', '2/379', 7.96, null),
    ('ae263112-af85-43d5-a5d8-d7e4933120c1', 'fuera', 'fuera', '2/31', 17.72, null),
    ('f4bd6a1f-aa6a-4848-99c4-bb1fb6f99203', 'fuera', 'fuera', '2/242', 17.67, null),
    ('35849f31-6395-4c1a-9e52-dcd9da1d3360', 'fuera', 'fuera', '2/321', 46.28, null),
    ('f54c28bf-6514-48c0-ba0f-538a65653ac9', 'fuera', 'fuera', '2/299', 153.63, null),
    ('9d88a910-c13c-4da7-b4fc-6f24f2bf2d04', 'fuera', 'fuera', '2/381', 10.91, null),
    ('2af34553-a4b3-407f-b971-7e79b8dec461', 'fuera', 'fuera', '2/325', 21.78, null),
    ('2b4f73e2-a390-48c5-98d1-f4cfc02cb388', 'fuera', 'fuera', '2/269', 17.94, null),
    ('4df8979f-35de-44a0-9809-53faf0aea7ea', 'no_se_lee', 'no_es_factura', null, null, 'Es un recibo o un justificante, no una factura: no se apunta.'),
    ('c3209d7c-83dd-407b-afed-b5cb933ff90d', 'no_se_lee', 'no_es_factura', null, null, 'Es un recibo o un justificante, no una factura: no se apunta.'),
    ('9bfb766f-d489-4a69-bd34-ee5a4a19242f', 'no_se_lee', 'no_es_factura', null, null, 'Es un recibo o un justificante, no una factura: no se apunta.'),
    ('1dbe1169-18d2-49e3-9342-3ac7221e1ecf', 'error', 'no_es_factura', null, null, 'Es un recibo o un justificante, no una factura: no se apunta.'),
    ('6a57fa8a-19b6-4e7a-9d7c-88183adf8a64', 'error', 'no_es_factura', null, null, 'Es una escritura, no una factura: no se apunta.'),
    ('fec09adb-7842-4719-bd6f-d49955434636', 'no_se_lee', 'no_es_factura', null, null, 'Es una escritura, no una factura: no se apunta.'),
    ('3e7f7803-36a1-4ba4-a904-ededb11ef05f', 'no_se_lee', 'no_es_factura', null, null, 'Es una escritura, no una factura: no se apunta.'),
    ('cd0dd373-31e6-4c0d-a6c6-f684e718b2c7', 'no_se_lee', 'repetida', null, null, 'Ya estaba la A-0002326: no se apunta dos veces.'),
    ('5895c558-1996-45ea-b4da-c896c09aa03d', 'no_se_lee', 'repetida', null, null, 'Ya estaba la A-0002327: no se apunta dos veces.'),
    ('cbafe3d4-144b-4e47-b72e-d7fa6ebabefd', 'error', 'repetido', null, null, 'Su gasto ya está en los libros: asiento 3/131, del 13/12/2026, con su movimiento del banco.')
  ) v(id, era, queda, asiento, importe, texto);

  create temp table _qrf (id uuid primary key, empresa uuid not null, numero text not null, motivo text not null) on commit drop;
  insert into _qrf values
    ('c314e91e-53e0-4e2b-b67d-eb9fcbfe2346', v_e, 'ONAZ7ZQ-37T87-1Z4', 'Ya está contabilizada con su pago del 13/11/2026 (cuenta 62980001, gasto no deducible): es el pedido, no la factura, y no se descuenta el IVA'),
    ('136de289-589e-4c3a-b2a5-357e1254aebc', v_e, 'ONAZ7ZQ-37T87-1Z4', 'Repetida: es el correo del mismo pedido, ya contabilizado con su pago del 13/11/2026'),
    ('73bddbcd-5b04-4ae2-9395-d1914636c7e7', v_e, 'A-0002276', 'Es un suplido, no un gasto de QBO: su pago del 24/11/2026 está en la cuenta de su cliente (55500025)'),
    ('6f46b4ee-a393-456b-95fb-6e0280bea49c', 'dc43e21d-2992-4eb3-a378-c867f86d6644', '202.712.0', 'Repetida: es la misma provisión que QBO ya tiene, y su pago del 09/12/2026 está en la cuenta de su cliente (55500024)');

  -- LA GUARDA: lo medido el 30/12. --------------------------------------------------------------------------------------------
  perform 1 from public.conta_drive_fichero f where f.id in (select id from _qr) order by f.id for update;
  select count(*) into v_n from _qr k join public.conta_drive_fichero f on f.id = k.id and f.carpeta_id = v_carpeta and f.estado = k.era
    left join public.document_inbox i on i.id = f.inbox_id where i.supplier_invoice_id is null;
  if v_n <> 30 then raise exception 'QBO · repaso de Drive: de los 30 ficheros, % están como se midieron.', v_n using errcode = 'QR002'; end if;

  -- Los 20 asientos de ERP10, validados y con su importe (la cuenta del proveedor o la del banco).
  select count(*) into v_n from _qr k where k.asiento is not null and 1 = (select count(*) from public.journal_entry j
    where j.company_id = v_e and j.source_type = 'migrated' and j.status = 'validado' and extract(year from j.entry_date) = 2026 and j.external_series || '/' || j.external_number = k.asiento
      and (select sum(l.credit - l.debit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and (a.code like '400%' or a.code like '572%')) = k.importe);
  if v_n <> 20 then raise exception 'QBO · repaso de Drive: de los 20 asientos de ERP10, % están como se midieron.', v_n using errcode = 'QR003'; end if;

  -- Los asientos de Sumied que citan los motivos.
  select count(*) into v_n from (values ('3/131', date '2026-12-13', '62900023', 9.55), ('3/296', date '2026-11-13', '62980001', 117.96), ('3/74', date '2026-11-24', '55500025', 525.10),
                                        ('3/109', date '2026-12-09', '55500024', 481.32), ('3/111', date '2026-12-09', '55500024', 200.00)) k(asiento, fecha, cuenta, importe)
   where exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
     where j.company_id = v_e and j.status = 'validado' and j.series || '/' || j.number = k.asiento and j.entry_date = k.fecha and a.code = k.cuenta and l.debit = k.importe);
  if v_n <> 5 then raise exception 'QBO · repaso de Drive: de los 5 asientos de Sumied, % están como se midieron.', v_n using errcode = 'QR004'; end if;

  select count(*) into v_n from _qrf k join public.supplier_invoice s on s.id = k.id and s.company_id = k.empresa and s.invoice_number = k.numero and s.status = 'en_revision'
   where not exists (select 1 from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = s.id);
  if v_n <> 4 then raise exception 'QBO · repaso de Drive: de las 4 facturas por revisar, % están como se midieron.', v_n using errcode = 'QR005'; end if;

  -- EL RESPALDO. --------------------------------------------------------------------------------------------------------------
  insert into public.conta_respaldo_kp16o3_drive (tabla, fila, antes)
  select 'conta_drive_fichero', f.id, jsonb_build_object('estado', f.estado, 'texto', f.texto) from public.conta_drive_fichero f join _qr k on k.id = f.id
  union all
  select 'document_inbox', i.id, jsonb_build_object('status', i.status, 'reason', i.reason) from public.document_inbox i join public.conta_drive_fichero f on f.inbox_id = i.id join _qr k on k.id = f.id where k.era = 'error'
  union all
  select 'supplier_invoice', s.id, jsonb_build_object('status', s.status) from public.supplier_invoice s join _qrf k on k.id = s.id;

  -- LO QUE SE CORRIGE. --------------------------------------------------------------------------------------------------------
  update public.conta_drive_fichero f
     set estado = k.queda, texto = coalesce(k.texto, 'Su gasto ya está en los libros: asiento ' || k.asiento || ' de ERP10. Es de antes del 01/10/2026: no se apunta otra vez.')
    from _qr k where k.id = f.id;
  get diagnostics v_n = row_count;
  if v_n <> 30 then raise exception 'QBO · repaso de Drive: se iban a cambiar 30 ficheros y son %.', v_n using errcode = 'QR006'; end if;

  update public.document_inbox i set status = 'descartado', reason = k.texto
    from public.conta_drive_fichero f join _qr k on k.id = f.id where f.inbox_id = i.id and k.era = 'error' and i.status = 'error';
  get diagnostics v_n = row_count;
  if v_n <> 3 then raise exception 'QBO · repaso de Drive: se iban a cambiar 3 llegadas y son %.', v_n using errcode = 'QR007'; end if;

  -- Como en las demás tandas (20261228T2130): apartadas con su motivo y con su actividad. Con «recuperar» vuelven.
  update public.supplier_invoice i
     set status_before_discard = i.status, status = 'descartada', discarded_at = now(), discarded_by_name = v_quien, updated_at = now(), discard_reason = k.motivo
    from _qrf k where i.id = k.id and i.status = 'en_revision';
  get diagnostics v_n = row_count;
  if v_n <> 4 then raise exception 'QBO · repaso de Drive: se iban a apartar 4 facturas y son %.', v_n using errcode = 'QR008'; end if;
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text, detail)
  select i.account_id, i.company_id, i.inbox_id, i.id, 'folvy', v_quien, 'descartada', i.discard_reason || '.', jsonb_build_object('antes', i.status_before_discard)
    from public.supplier_invoice i join _qrf k on k.id = i.id;
  raise notice 'QBO · repaso de Drive: 30 ficheros y 4 facturas, corregidos.';
end $$;
