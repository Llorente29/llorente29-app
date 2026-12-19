-- supabase/seeds/conta/seed_ficha_v4_staging.sql
--
-- Ficha v4 (PR 1, esqueleto) · Dos clientes inventados de la cuenta A para la e2e y las capturas de la ficha nueva frente a
-- la maqueta (tests/e2e/conta/crm/fichaV4.spec.ts). SOLO STAGING. Todo inventado (T11): nombres «Inventado/Ficticio/
-- Ejemplo», NIF que no existen, teléfonos 600 000 00x y correos @ejemplo.test.
--   1 · «Talleres Ejemplo del Norte, S.L.» (f4e00000-…-000000000001), lleno: datos fiscales, dos contactos (con papel por
--       su relación), tres responsables, tres cuotas de GoCardless (185 €/mes), la nota de cargo del mes, un recibo devuelto
--       (aviso rojo con fecha y deuda), un certificado caducado (aviso rojo con fecha) y otro que caduca (ámbar), el 111 del
--       3T sin presentar (plazo vencido) y el 303 por venir, notas, una llamada, tareas y actividad de su expediente.
--   2 · «Suspensiones Inventadas, S.L.» (f4e00000-…-000000000002): suspendido por impago (370 €), como lo deja SUS1.
-- Solo añade y se puede pasar dos veces: cada insert lleva «on conflict do nothing» o «where not exists», sin update ni
-- delete. Las fechas son fijas (no dependen del día en que se aplique), salvo los certificados, relativos a hoy.
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  u_admin constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';     -- Admin Norte (semilla C01)
  u_encargado constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; -- Encargado Norte (semilla C00)
  p1 constant uuid := 'f4e00000-0000-4000-8000-000000000001';
  p2 constant uuid := 'f4e00000-0000-4000-8000-000000000002';
  sus constant uuid := 'f4e00000-0000-4000-8000-000000000201';
  rec_nov constant uuid := 'f4e00000-0000-4000-8000-000000000301';
  rec_dic constant uuid := 'f4e00000-0000-4000-8000-000000000302';
  reg constant uuid := 'f4e00000-0000-4000-8000-000000000401';
  emp uuid;
  obj uuid;
  s1 uuid; s2 uuid; s3 uuid;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'SEMILLA FICHA V4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = a) then raise exception 'SEMILLA FICHA V4: falta la cuenta A (semilla C01).'; end if;
  select id into emp from public.company where account_id = a and tax_id = 'B28000016';
  if emp is null then raise exception 'SEMILLA FICHA V4: falta la empresa A de la cuenta A (semilla C00, B28000016).'; end if;

  -- ── Los dos clientes ──
  insert into public.party (id, account_id, name, tax_id, source) values
    (p1, a, 'Talleres Ejemplo del Norte, S.L.', 'B00990001', 'manual'),
    (p2, a, 'Suspensiones Inventadas, S.L.', 'B00990002', 'manual')
  on conflict do nothing;
  if (select count(*) from public.party where id in (p1, p2)) <> 2 then
    raise exception 'SEMILLA FICHA V4: no están los dos clientes (¿un NIF B0099000x ya usado en la cuenta A?).';
  end if;
  insert into public.customer_fiscal (party_id, account_id, legal_name, tax_id_type, entity_kind, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, phone, email, website) values
    (p1, a, 'Talleres Ejemplo del Norte, S.L.', 'nif_es', 'company', 'Calle Inventada, 12', '00001', 'Villaejemplo', 'Provincia Ficticia', '600 000 000', 'hola@ejemplo.test', 'ejemplo.test'),
    (p2, a, 'Suspensiones Inventadas, S.L.', 'nif_es', 'company', 'Avenida Ficticia, 3', '00002', 'Villaejemplo', 'Provincia Ficticia', '600 000 009', 'pagos@ejemplo.test', null)
  on conflict do nothing;
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, estimado, porque, cobro_al_mes) values
    (p1, a, 'activo', true, 'Semilla de la ficha v4: cobro activo en GoCardless (inventado)', 185),
    (p2, a, 'activo', true, 'Semilla de la ficha v4: suspendido por impago (inventado)', 185)
  on conflict do nothing;

  -- ── Personas de contacto (su ficha de Bitrix24, a mano) y su papel (relación de CRM25) ──
  insert into public.conta_crm_fuente (account_id, crm, tipo, externo_id, party_id, como, nombre, correo, telefono, nif_estado) values
    (a, 'bitrix24', 'contact', 'f4e-contacto-1', p1, 'a_mano', 'Carmen Inventada', 'carmen@ejemplo.test', '600 000 001', 'falta'),
    (a, 'bitrix24', 'contact', 'f4e-contacto-2', p1, 'a_mano', 'Jorge Ficticio', 'facturas@ejemplo.test', null, 'falta')
  on conflict do nothing;
  insert into public.conta_crm_relacion (id, account_id, party_id, con_nombre, papel, detalle, estado, origen) values
    ('f4e00000-0000-4000-8000-000000000101', a, p1, 'Carmen Inventada', 'administrador', 'Firma los modelos', 'confirmada', 'a_mano'),
    ('f4e00000-0000-4000-8000-000000000102', a, p1, 'Jorge Ficticio', 'empleado', 'Envía las facturas', 'confirmada', 'a_mano')
  on conflict do nothing;

  -- ── Quién lo lleva ──
  insert into public.conta_crm_cliente_responsable (id, account_id, party_id, area, user_id, estado, origen) values
    ('f4e00000-0000-4000-8000-000000000111', a, p1, 'contable', u_admin, 'vigente', 'sumied'),
    ('f4e00000-0000-4000-8000-000000000112', a, p1, 'fiscal', u_admin, 'vigente', 'sumied'),
    ('f4e00000-0000-4000-8000-000000000113', a, p1, 'laboral', u_encargado, 'vigente', 'sumied')
  on conflict do nothing;

  -- ── Lo que paga: tres cuotas de GoCardless (95 + 48 + 42 = 185 €/mes) y un cargo devuelto en noviembre ──
  insert into public.conta_gestoria_cliente (party_id, account_id, situacion, servicios) values (p1, a, 'activo', '{contabilidad,laboral}')
  on conflict do nothing;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, gc_cliente_id) values (emp, p1, a, 'gocardless', 'CU-F4E-0001')
  on conflict do nothing;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, nif, party_id, casado_por, mandatos_vivos, suscripciones_activas) values
    (emp, 'CU-F4E-0001', a, 'Talleres Ejemplo del Norte, S.L.', 'hola@ejemplo.test', 'B00990001', p1, 'nif', 1, 3)
  on conflict do nothing;
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, referencia, esquema, creado, banco, cuenta_pais, cuenta_final) values
    (emp, 'MD-F4E-0001', a, 'CU-F4E-0001', 'active', 'F4E-INVENTADO', 'sepa_core', '2019-03-01', 'Banco Ficticio', 'ES', '00')
  on conflict do nothing;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma, created_by_name) values
    (a, emp, 'f4e_contabilidad', 'Contabilidad (prueba ficha v4)', 'fijo_mes', 'Semilla ficha v4'),
    (a, emp, 'f4e_laboral', 'Laboral · 4 trabajadores (prueba ficha v4)', 'fijo_mes', 'Semilla ficha v4'),
    (a, emp, 'f4e_software', 'Software (prueba ficha v4)', 'fijo_mes', 'Semilla ficha v4')
  on conflict do nothing;
  select id into s1 from public.conta_servicio where company_id = emp and clave = 'f4e_contabilidad';
  select id into s2 from public.conta_servicio where company_id = emp and clave = 'f4e_laboral';
  select id into s3 from public.conta_servicio where company_id = emp and clave = 'f4e_software';
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, moneda, intervalo, cada, estado, al_mes, inicio, proximo_cobro_fecha, proximo_cobro_importe) values
    (emp, 'SB-F4E-0001', a, 'CU-F4E-0001', 'MD-F4E-0001', 'Contabilidad', 95, 'EUR', 'monthly', 1, 'active', 95, '2019-03-01', '2027-01-05', 95),
    (emp, 'SB-F4E-0002', a, 'CU-F4E-0001', 'MD-F4E-0001', 'Laboral', 48, 'EUR', 'monthly', 1, 'active', 48, '2021-01-01', '2027-01-05', 48),
    (emp, 'SB-F4E-0003', a, 'CU-F4E-0001', 'MD-F4E-0001', 'Software', 42, 'EUR', 'monthly', 1, 'active', 42, '2024-06-01', '2027-01-05', 42)
  on conflict do nothing;
  insert into public.conta_linea (id, account_id, company_id, party_id, servicio_id, origen, desde, suscripcion_gc_id, created_by_name) values
    ('f4e00000-0000-4000-8000-000000000121', a, emp, p1, s1, 'gocardless', '2019-03-01', 'SB-F4E-0001', 'Semilla ficha v4'),
    ('f4e00000-0000-4000-8000-000000000122', a, emp, p1, s2, 'gocardless', '2021-01-01', 'SB-F4E-0002', 'Semilla ficha v4'),
    ('f4e00000-0000-4000-8000-000000000123', a, emp, p1, s3, 'gocardless', '2024-06-01', 'SB-F4E-0003', 'Semilla ficha v4')
  on conflict do nothing;
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe, moneda, motivo, devuelto_el) values
    (emp, 'PM-F4E-0010', a, 'MD-F4E-0001', 'SB-F4E-0001', 'confirmed', '2026-10-05', 185, 'EUR', null, null),
    (emp, 'PM-F4E-0011', a, 'MD-F4E-0001', 'SB-F4E-0001', 'charged_back', '2026-11-05', 185, 'EUR', 'Devuelto por el banco (inventado)', '2026-11-09')
  on conflict do nothing;
  -- La nota de cargo de noviembre (devuelta) y la de diciembre (enviada): «Al mes» y el aviso de recibo devuelto, con fecha.
  insert into public.conta_recibo (id, account_id, company_id, party_id, mes, clave, total_cent, estado, numero, emitida_at, emitida_por_name, mandato_gc_id, cargo_el, motivo_devolucion) values
    (rec_nov, a, emp, p1, '2026-11', 'recibo:' || emp::text || ':' || p1::text || ':2026-11', 18500, 'devuelto', 'NC-2026-99411', '2026-11-01 09:00+01', 'Semilla ficha v4', 'MD-F4E-0001', '2026-11-05', 'Fondos insuficientes (inventado)'),
    (rec_dic, a, emp, p1, '2026-12', 'recibo:' || emp::text || ':' || p1::text || ':2026-12', 18500, 'enviado', 'NC-2026-99412', '2026-12-01 09:00+01', 'Semilla ficha v4', 'MD-F4E-0001', '2026-12-05', null)
  on conflict do nothing;
  insert into public.conta_recibo_evento (id, recibo_id, account_id, company_id, tipo, texto, quien_name, cuando) values
    ('f4e00000-0000-4000-8000-000000000311', rec_nov, a, emp, 'devuelto', 'El banco ha devuelto el cargo de 185,00 € (inventado)', 'GoCardless', '2026-11-09 10:00+01')
  on conflict do nothing;

  -- ── Avisos: un certificado caducado (rojo, con fecha) y otro que caduca pronto (ámbar) ──
  insert into public.conta_cyn_certificado (id, account_id, party_id, tipo, titular_nombre, caduca_el) values
    ('f4e00000-0000-4000-8000-000000000131', a, p1, 'representante_pj', 'Carmen Inventada', current_date - 7),
    ('f4e00000-0000-4000-8000-000000000132', a, p1, 'sello', 'Talleres Ejemplo del Norte', current_date + 12)
  on conflict do nothing;

  -- ── Obligaciones: el 111 trimestral desde el 3T (sin presentar: fuera de plazo) y el 303 desde el 4T (por venir) ──
  insert into public.conta_crm_cliente_modelo (id, account_id, party_id, form_code, cadence, valid_from, origen, creado_por_nombre) values
    ('f4e00000-0000-4000-8000-000000000141', a, p1, '111', 'quarterly', '2026-07-01', 'manual', 'Semilla ficha v4'),
    ('f4e00000-0000-4000-8000-000000000142', a, p1, '303', 'quarterly', '2026-10-01', 'manual', 'Semilla ficha v4')
  on conflict do nothing;

  -- ── Actividad: notas y una llamada de la ficha, dos tareas y lo de su expediente (WhatsApp, correo, cobro) ──
  insert into public.conta_crm_cliente_nota (id, account_id, party_id, tipo, texto, fijada, autor_id, creado_at) values
    ('f4e00000-0000-4000-8000-000000000151', a, p1, 'nota', 'Pide cita para revisar el trimestre antes de presentar.', false, u_admin, '2026-12-13 10:30+01'),
    ('f4e00000-0000-4000-8000-000000000152', a, p1, 'llamada', 'Llamada con Carmen: el alta del quinto trabajador empieza el 8 de enero.', false, u_encargado, '2026-12-16 12:10+01'),
    ('f4e00000-0000-4000-8000-000000000153', a, p1, 'nota', 'Cliente desde 2019. Prefiere WhatsApp para lo urgente.', true, u_admin, '2026-11-20 09:00+01')
  on conflict do nothing;
  insert into public.conta_crm_tarea (id, account_id, party_id, titulo, vence_at, responsable_id, estado) values
    ('f4e00000-0000-4000-8000-000000000161', a, p1, 'Llamar para la cita del trimestre', '2026-12-22 10:00+01', u_admin, 'pendiente'),
    ('f4e00000-0000-4000-8000-000000000162', a, p1, 'Pedir las nóminas de diciembre', '2026-12-30 10:00+01', u_encargado, 'pendiente')
  on conflict do nothing;
  select id into obj from public.conta_crm_objeto where account_id = a order by clave limit 1;
  if obj is not null then
    insert into public.conta_crm_registro (id, account_id, objeto_id, party_id, titulo) values (reg, a, obj, p1, 'Talleres Ejemplo del Norte · expediente')
    on conflict do nothing;
    insert into public.conta_crm_actividad (id, account_id, registro_id, tipo, origen, datos, at) values
      ('f4e00000-0000-4000-8000-000000000171', a, reg, 'wa_entrada', 'pantalla', '{"texto": "¿Podemos dar de alta a otra persona en enero? Empieza el día 8."}', '2026-12-13 09:12+01'),
      ('f4e00000-0000-4000-8000-000000000172', a, reg, 'correo_salida', 'pantalla', '{"asunto": "Documentación del trimestre", "texto": "Os mando la lista de lo que falta.", "buzon": "despacho@ejemplo.test"}', '2026-12-10 17:40+01'),
      ('f4e00000-0000-4000-8000-000000000173', a, reg, 'correo_entrada', 'pantalla', '{"de": "facturas@ejemplo.test", "asunto": "Facturas de noviembre", "texto": "Adjunto las facturas."}', '2026-12-02 11:05+01'),
      ('f4e00000-0000-4000-8000-000000000174', a, reg, 'tarea', 'pantalla', '{"accion": "hecha", "titulo": "Presentar el 303 del 3T"}', '2026-10-20 13:00+02')
    on conflict do nothing;
  end if;

  -- ── El cliente suspendido (como lo deja SUS1 al enviar la suspensión del servicio) ──
  insert into public.conta_cliente_suspension (id, account_id, company_id, party_id, deuda_cent, desde_at, quien_nombre) values
    (sus, a, emp, p2, 37000, '2026-11-12 09:00+01', 'Ana Prueba')
  on conflict do nothing;
  insert into public.conta_cliente_suspension_evento (id, suspension_id, account_id, company_id, party_id, tipo, texto, quien, cuando) values
    ('f4e00000-0000-4000-8000-000000000211', sus, a, emp, p2, 'suspendido', 'Suspendido por impago: debe 370 € (inventado).', 'Ana Prueba', '2026-11-12 09:00+01')
  on conflict do nothing;
end $$;
