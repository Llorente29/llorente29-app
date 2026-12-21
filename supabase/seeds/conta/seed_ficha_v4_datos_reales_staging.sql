-- supabase/seeds/conta/seed_ficha_v4_datos_reales_staging.sql
--
-- Ficha v4 con datos reales · Dos clientes INVENTADOS de la cuenta A para la e2e de capturas (la ficha real al lado de la
-- maqueta v4.2). SOLO STAGING. Todo inventado (T11): nombres «Inventado/Ejemplo», NIF B0099xxxx que no existen, teléfonos
-- 600 000 xxx y correos @ejemplo.test.
--   A · «Importados Inventados, S.L.» (f4a00000-…-000000000301), «recién importado» como llega un cliente real de Bitrix24
--       y GoCardless: 12 suscripciones activas con el mismo servicio repetido (3 de «Servicios Contables - Fiscal», 6 de
--       «Gestión laboral», 3 de «Vigilancia de notificaciones»), 9 líneas «Creada en Bitrix24», NINGÚN contacto en Bitrix24,
--       7 trámites abiertos (3 parados más de 30 días) y 2 cerrados, y un contacto solo en GoCardless.
--   B · «Talleres Ejemplo del Levante, S.L.» (f4a00000-…-000000000401), «lleno»: el caso de la maqueta (185 €/mes, retención
--       7 %, domiciliación, certificado que caduca, dos contactos de Bitrix24, trámites y notas). Es hermano de «Talleres
--       Ejemplo del Norte» (el de seed_ficha_v4_staging.sql): ese ya existe y no se le puede añadir lo fiscal sin un update.
--
-- NUNCA escribe en cobros, recibos ni facturación emitida de Sumied: ni conta_recibo*, ni conta_recobro*, ni conta_factura_*,
-- ni customer_invoice, ni conta_gc_cobro, ni conta_cobro_cliente. Las facturas de la ficha son SOLO las de DiezREC: filas
-- inventadas en conta_cegid_factura (la copia importada, no lo que factura Sumied; permitido por la coordinadora, 19/12), buscadas
-- por NIF. Sumied no tiene facturas en esta semilla. «Al mes» sale de las cuotas de GoCardless (sin nota de cargo, que es de cobros).
--
-- SOLO AÑADE y se puede pasar dos veces: cada insert lleva «on conflict do nothing» o «where not exists», sin update, delete,
-- upsert («on conflict do update»), WITH que escriba ni merge (19/12: la versión anterior fijaba paso_desde con un upsert y
-- entró de verdad en staging cambiando filas; ya no). La edad de los trámites sale de la copia cruda de Bitrix24
-- (MOVED_TIME, fechas relativas a hoy), igual que la mide la pantalla de Hoy.
--
-- Tablas en las que escribe (todas filas nuevas e inventadas): party, customer_fiscal, conta_crm_cliente_estado,
-- conta_servicio, conta_gc_cliente, conta_gc_suscripcion, conta_linea, conta_crm_fuente, conta_crm_relacion,
-- conta_crm_cliente_responsable, conta_cyn_certificado, conta_crm_cliente_modelo, conta_crm_cliente_nota, conta_crm_tarea,
-- conta_crm_embudo, conta_crm_paso, conta_crm_registro, conta_crm_bitrix_crudo, conta_crm_actividad y conta_cegid_factura.
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  u_admin constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  u_encargado constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  pa constant uuid := 'f4a00000-0000-4000-8000-000000000301';
  pb constant uuid := 'f4a00000-0000-4000-8000-000000000401';
  emp uuid;
  obj uuid;
  emb constant uuid := 'f4a00000-0000-4000-8000-000000000501';
  paso_n constant uuid := 'f4a00000-0000-4000-8000-000000000511';
  paso_c constant uuid := 'f4a00000-0000-4000-8000-000000000512';
  paso_g constant uuid := 'f4a00000-0000-4000-8000-000000000513';
  s_fis uuid; s_lab uuid; s_vig uuid;
  ret7 uuid;
  i int;
  gcc text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'SEMILLA FICHA V4 DATOS REALES: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = a) then raise exception 'SEMILLA FICHA V4 DATOS REALES: falta la cuenta A (semilla C01).'; end if;
  select id into emp from public.company where account_id = a and tax_id = 'B28000016';
  if emp is null then raise exception 'SEMILLA FICHA V4 DATOS REALES: falta la empresa A de la cuenta A (semilla C00, B28000016).'; end if;
  select id into obj from public.conta_crm_objeto where account_id = a order by clave limit 1;
  if obj is null then raise exception 'SEMILLA FICHA V4 DATOS REALES: la cuenta A no tiene ningún objeto de CRM.'; end if;
  select id into ret7 from public.withholding_rate where code = 'profesional_inicio' and account_id is null and is_system order by valid_from desc limit 1;

  -- ── Los dos clientes ──
  insert into public.party (id, account_id, name, tax_id, source) values
    (pa, a, 'Importados Inventados, S.L.', 'B00990003', 'manual'),
    (pb, a, 'Talleres Ejemplo del Levante, S.L.', 'B00990004', 'manual')
  on conflict do nothing;
  if (select count(*) from public.party where id in (pa, pb)) <> 2 then
    raise exception 'SEMILLA FICHA V4 DATOS REALES: no están los dos clientes (¿un NIF B0099000x ya usado en la cuenta A?).';
  end if;
  insert into public.customer_fiscal (party_id, account_id, legal_name, tax_id_type, entity_kind, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, phone, email, payment_method, withholding_rate_id) values
    (pa, a, 'Importados Inventados, S.L.', 'nif_es', 'company', 'Calle Importada, 4', '00003', 'Villaejemplo', 'Provincia Ficticia', null, null, null, null),
    (pb, a, 'Talleres Ejemplo del Levante, S.L.', 'nif_es', 'company', 'Calle Inventada, 21', '00004', 'Villaejemplo', 'Provincia Ficticia', '600 000 010', 'hola@levante.ejemplo.test', 'direct_debit', ret7)
  on conflict do nothing;
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, estimado, porque, cobro_al_mes) values
    (pa, a, 'activo', true, 'Semilla de la ficha v4 con datos reales: recién importado (inventado)', null),
    (pb, a, 'activo', true, 'Semilla de la ficha v4 con datos reales: lleno, como la maqueta (inventado)', 185)
  on conflict do nothing;

  -- ── Los servicios del despacho (los mismos nombres crudos que llegan de GoCardless) ──
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values
    (a, emp, 'f4a_contabilidad_fiscal', 'Servicios Contables - Fiscal', 'fijo_mes'),
    (a, emp, 'f4a_laboral', 'Gestión laboral', 'por_empleado'),
    (a, emp, 'f4a_vigilancia', 'Vigilancia de notificaciones', 'fijo_mes')
  on conflict do nothing;
  select id into s_fis from public.conta_servicio where company_id = emp and clave = 'f4a_contabilidad_fiscal';
  select id into s_lab from public.conta_servicio where company_id = emp and clave = 'f4a_laboral';
  select id into s_vig from public.conta_servicio where company_id = emp and clave = 'f4a_vigilancia';

  -- ── A · el cliente de GoCardless (solo su ficha de contacto) y sus 12 suscripciones repetidas ──
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, nif, party_id, casado_por, mandatos_vivos, suscripciones_activas) values
    (emp, 'CU-F4A-0001', a, 'Paula Importada', 'paula@importados.ejemplo.test', 'B00990003', pa, 'nif', 1, 12),
    (emp, 'CU-F4A-0002', a, 'Talleres Levante', 'pagos@levante.ejemplo.test', 'B00990004', pb, 'nif', 1, 2)
  on conflict do nothing;
  for i in 1..12 loop
    gcc := 'SB-F4A-' || lpad(i::text, 4, '0');
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, nombre, importe, moneda, intervalo, cada, estado, al_mes, inicio) values
      (emp, gcc, a, 'CU-F4A-0001',
       case when i <= 3 then 'Servicios Contables - Fiscal' when i <= 9 then 'Gestión laboral' else 'Vigilancia de notificaciones' end,
       case when i <= 3 then 45.00 when i <= 9 then 24.20 else 9.90 end, 'EUR', 'monthly', 1, 'active',
       case when i <= 3 then 45.00 when i <= 9 then 24.20 else 9.90 end,
       date '2024-03-01' + (i * 17))
    on conflict do nothing;
    insert into public.conta_linea (id, account_id, company_id, party_id, servicio_id, tipo, empleado_nombre, origen, periodo, desde, suscripcion_gc_id, created_by_name)
    select ('f4a00000-0000-4000-8000-00000000062' || to_hex(i))::uuid, a, emp, pa,
           case when i <= 3 then s_fis when i <= 9 then s_lab else s_vig end, 'cuota',
           case when i between 4 and 9 then 'Trabajador Inventado ' || (i - 3) end, 'gocardless', 'mes', date '2026-01-01', gcc, 'Semilla ficha v4'
     where not exists (select 1 from public.conta_linea where id = ('f4a00000-0000-4000-8000-00000000062' || to_hex(i))::uuid);
  end loop;

  -- ── B · lleno: dos servicios que suman 185 €/mes ──
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, nombre, importe, moneda, intervalo, cada, estado, al_mes, inicio) values
    (emp, 'SB-F4A-1001', a, 'CU-F4A-0002', 'Servicios Contables - Fiscal', 120.00, 'EUR', 'monthly', 1, 'active', 120.00, '2019-04-01'),
    (emp, 'SB-F4A-1002', a, 'CU-F4A-0002', 'Gestión laboral', 65.00, 'EUR', 'monthly', 1, 'active', 65.00, '2021-02-01')
  on conflict do nothing;
  insert into public.conta_linea (id, account_id, company_id, party_id, servicio_id, tipo, origen, periodo, desde, suscripcion_gc_id, created_by_name)
  select v.id, a, emp, pb, v.sid, 'cuota', 'gocardless', 'mes', v.desde, v.gc, 'Semilla ficha v4'
    from (values ('f4a00000-0000-4000-8000-000000000631'::uuid, s_fis, date '2019-04-01', 'SB-F4A-1001'),
                 ('f4a00000-0000-4000-8000-000000000632'::uuid, s_lab, date '2021-02-01', 'SB-F4A-1002')) v(id, sid, desde, gc)
   where not exists (select 1 from public.conta_linea l where l.id = v.id);

  -- ── B · contactos de Bitrix24 (A no tiene ninguno), quién lo lleva, avisos y obligaciones ──
  insert into public.conta_crm_fuente (account_id, crm, tipo, externo_id, party_id, como, nombre, correo, telefono, nif_estado) values
    (a, 'bitrix24', 'contact', 'f4a-contacto-1', pb, 'a_mano', 'Marta Inventada', 'marta@levante.ejemplo.test', '600 000 011', 'falta'),
    (a, 'bitrix24', 'contact', 'f4a-contacto-2', pb, 'a_mano', 'Luis Ficticio', 'facturas@levante.ejemplo.test', null, 'falta')
  on conflict do nothing;
  insert into public.conta_crm_relacion (id, account_id, party_id, con_nombre, papel, detalle, estado, origen) values
    ('f4a00000-0000-4000-8000-000000000141', a, pb, 'Marta Inventada', 'administrador', 'Firma los modelos', 'confirmada', 'a_mano'),
    ('f4a00000-0000-4000-8000-000000000142', a, pb, 'Luis Ficticio', 'empleado', 'Envía las facturas', 'confirmada', 'a_mano')
  on conflict do nothing;
  insert into public.conta_crm_cliente_responsable (id, account_id, party_id, area, user_id, estado, origen) values
    ('f4a00000-0000-4000-8000-000000000151', a, pb, 'contable', u_admin, 'vigente', 'sumied'),
    ('f4a00000-0000-4000-8000-000000000152', a, pb, 'fiscal', u_admin, 'vigente', 'sumied'),
    ('f4a00000-0000-4000-8000-000000000153', a, pb, 'laboral', u_encargado, 'vigente', 'sumied')
  on conflict do nothing;
  insert into public.conta_cyn_certificado (id, account_id, party_id, tipo, titular_nombre, caduca_el) values
    ('f4a00000-0000-4000-8000-000000000161', a, pb, 'sello', 'Talleres Ejemplo del Levante', current_date + 20)
  on conflict do nothing;
  insert into public.conta_crm_cliente_modelo (id, account_id, party_id, form_code, cadence, valid_from, origen, creado_por_nombre) values
    ('f4a00000-0000-4000-8000-000000000171', a, pb, '111', 'quarterly', '2026-07-01', 'manual', 'Semilla ficha v4'),
    ('f4a00000-0000-4000-8000-000000000172', a, pb, '303', 'quarterly', '2026-10-01', 'manual', 'Semilla ficha v4')
  on conflict do nothing;
  insert into public.conta_crm_cliente_nota (id, account_id, party_id, tipo, texto, fijada, autor_id, creado_at) values
    ('f4a00000-0000-4000-8000-000000000181', a, pb, 'nota', 'Pide cita para revisar el trimestre antes de presentar.', false, u_admin, '2026-12-13 10:30+01'),
    ('f4a00000-0000-4000-8000-000000000182', a, pb, 'llamada', 'Llamada con Marta: el alta del quinto trabajador empieza el 8 de enero.', false, u_encargado, '2026-12-16 12:10+01'),
    ('f4a00000-0000-4000-8000-000000000183', a, pb, 'nota', 'Cliente desde 2019. Prefiere WhatsApp para lo urgente.', true, u_admin, '2026-11-20 09:00+01')
  on conflict do nothing;
  insert into public.conta_crm_tarea (id, account_id, party_id, titulo, vence_at, responsable_id, estado) values
    ('f4a00000-0000-4000-8000-000000000191', a, pb, 'Llamar para la cita del trimestre', '2026-12-22 10:00+01', u_admin, 'pendiente'),
    ('f4a00000-0000-4000-8000-000000000192', a, pb, 'Pedir las nóminas de diciembre', '2026-12-30 10:00+01', u_encargado, 'pendiente')
  on conflict do nothing;

  -- ── Los trámites: un embudo propio con un límite de 30 días en «Nuevo» y «En curso» ──
  insert into public.conta_crm_embudo (id, account_id, objeto_id, clave, nombre, orden) values
    (emb, a, obj, 'f4a_tramites', 'Trámites (semilla ficha v4)', 90)
  on conflict do nothing;
  insert into public.conta_crm_paso (id, account_id, embudo_id, clave, nombre, orden, dias_max, cierre) values
    (paso_n, a, emb, 'nuevo', 'Nuevo', 1, 30, null),
    (paso_c, a, emb, 'en_curso', 'En curso', 2, 30, null),
    (paso_g, a, emb, 'hecho', 'Hecho', 3, null, 'ganado')
  on conflict do nothing;
  -- A: 7 abiertos (3 parados: más de 30 días en su paso; el resto, recientes) y 2 cerrados = 9 fichas «Creada en Bitrix24».
  -- B: 2 abiertos, recientes.
  insert into public.conta_crm_registro (id, account_id, objeto_id, embudo_id, paso_id, party_id, titulo, origen, externo_crm, externo_id) values
    ('f4a00000-0000-4000-8000-000000000701', a, obj, emb, paso_n, pa, 'Alta en Seguridad Social · trabajador 1', 'copia_bitrix', 'bitrix24', 't4000:f4a-701'),
    ('f4a00000-0000-4000-8000-000000000702', a, obj, emb, paso_n, pa, 'Alta en Seguridad Social · trabajador 2', 'copia_bitrix', 'bitrix24', 't4000:f4a-702'),
    ('f4a00000-0000-4000-8000-000000000703', a, obj, emb, paso_c, pa, 'Renovar el certificado digital', 'copia_bitrix', 'bitrix24', 't4000:f4a-703'),
    ('f4a00000-0000-4000-8000-000000000704', a, obj, emb, paso_c, pa, 'Declaración de la renta del administrador', 'copia_bitrix', 'bitrix24', 't4000:f4a-704'),
    ('f4a00000-0000-4000-8000-000000000705', a, obj, emb, paso_n, pa, 'Cambio de domicilio fiscal', 'copia_bitrix', 'bitrix24', 't4000:f4a-705'),
    ('f4a00000-0000-4000-8000-000000000706', a, obj, emb, paso_c, pa, 'Modelo 036 · alta de actividad', 'copia_bitrix', 'bitrix24', 't4000:f4a-706'),
    ('f4a00000-0000-4000-8000-000000000707', a, obj, emb, paso_n, pa, 'Contrato de un trabajador nuevo', 'copia_bitrix', 'bitrix24', 't4000:f4a-707'),
    ('f4a00000-0000-4000-8000-000000000708', a, obj, emb, paso_g, pa, 'Alta de la sociedad', 'copia_bitrix', 'bitrix24', 't4000:f4a-708'),
    ('f4a00000-0000-4000-8000-000000000709', a, obj, emb, paso_g, pa, 'Legalización de libros', 'copia_bitrix', 'bitrix24', 't4000:f4a-709'),
    ('f4a00000-0000-4000-8000-000000000711', a, obj, emb, paso_n, pb, 'Alta del quinto trabajador', 'pantalla', null, null),
    ('f4a00000-0000-4000-8000-000000000712', a, obj, emb, paso_c, pb, 'Actualizar la escritura de apoderamiento', 'pantalla', null, null)
  on conflict do nothing;
  -- B · dos trámites copiados de Bitrix24 que van al día (filas NUEVAS, 20/12): salen como sugeridas «Avanzar…», como las dos
  -- de la maqueta; no entran en «Necesita atención», que es solo lo que urge (los parados).
  insert into public.conta_crm_registro (id, account_id, objeto_id, embudo_id, paso_id, party_id, titulo, origen, externo_crm, externo_id) values
    ('f4a00000-0000-4000-8000-000000000713', a, obj, emb, paso_n, pb, 'Preparar el alta del quinto trabajador', 'copia_bitrix', 'bitrix24', 't4000:f4a-713'),
    ('f4a00000-0000-4000-8000-000000000714', a, obj, emb, paso_c, pb, 'Proponer fecha para revisar el trimestre', 'copia_bitrix', 'bitrix24', 't4000:f4a-714')
  on conflict do nothing;

  -- Su edad: la ficha la mide como la pantalla de Hoy (conta_crm_hoy_fichas), con el MOVED_TIME de la copia cruda de
  -- Bitrix24 y, si no hay, paso_desde. La semilla SOLO AÑADE esa copia cruda, con fechas RELATIVAS a hoy: los tres primeros
  -- llevan más de 30 días en un paso con límite de 30 (parados); los demás, pocos días. No toca la ficha ya copiada
  -- (ni paso_desde ni externo_id), así que no deja «Cambio en Bitrix24». Dos pasadas en la misma transacción dejan lo
  -- mismo (now() no cambia dentro de una transacción); una pasada otro día no cambia nada (on conflict do nothing).
  insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, n, datos, huella)
  select a, 't4000', v.bid, jsonb_build_object('titulo', r.titulo),
         jsonb_build_object('ID', v.bid, 'TITLE', r.titulo, 'MOVED_TIME', to_char((now() - v.hace) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"+00:00"')),
         'semilla-ficha-v4-' || v.bid
    from (values ('f4a-701', 'f4a00000-0000-4000-8000-000000000701'::uuid, interval '48 days'),
                 ('f4a-703', 'f4a00000-0000-4000-8000-000000000703'::uuid, interval '41 days'),
                 ('f4a-705', 'f4a00000-0000-4000-8000-000000000705'::uuid, interval '33 days'),
                 ('f4a-702', 'f4a00000-0000-4000-8000-000000000702'::uuid, interval '9 days'),
                 ('f4a-704', 'f4a00000-0000-4000-8000-000000000704'::uuid, interval '12 days'),
                 ('f4a-706', 'f4a00000-0000-4000-8000-000000000706'::uuid, interval '5 days'),
                 ('f4a-707', 'f4a00000-0000-4000-8000-000000000707'::uuid, interval '2 days'),
                 ('f4a-708', 'f4a00000-0000-4000-8000-000000000708'::uuid, interval '60 days'),
                 ('f4a-709', 'f4a00000-0000-4000-8000-000000000709'::uuid, interval '55 days'),
                 ('f4a-713', 'f4a00000-0000-4000-8000-000000000713'::uuid, interval '3 days'),
                 ('f4a-714', 'f4a00000-0000-4000-8000-000000000714'::uuid, interval '6 days')) v(bid, rid, hace)
    join public.conta_crm_registro r on r.id = v.rid
  on conflict do nothing;

  -- ── Nueve «Creada en Bitrix24: …» (la actividad que deja la copia al importar) ──
  insert into public.conta_crm_actividad (id, account_id, registro_id, tipo, origen, datos, at)
  select ('f4a00000-0000-4000-8000-00000000072' || (g - 700))::uuid, a, ('f4a00000-0000-4000-8000-000000000' || g)::uuid, 'sistema', 'copia_bitrix',
         jsonb_build_object('accion', 'creada', 'titulo', r.titulo), date_trunc('hour', now()) - interval '17 days' + ((g - 700) || ' hours')::interval
    from generate_series(701, 709) g
    join public.conta_crm_registro r on r.id = ('f4a00000-0000-4000-8000-000000000' || g)::uuid
  on conflict do nothing;

  -- ── Facturas de DiezREC (copia importada; inventadas, por NIF; fecha como la da DiezREC: AAAAMMDD) ──
  -- A: cuatro seguidas (309,90 € con IVA) y una vieja de 2024, que da «Cliente desde». B: tres, y una de 2019.
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, nombre_fiscal, nif, fecha_cegid, base, iva, retencion, porcentaje_retencion, total, lineas) values
    (emp, a, 2026, 'F4A', 9001, null, 'Importados Inventados, S.L.', 'B00990003', 20261103, 256.12, 53.78, 0, 0, 309.90, '[]'::jsonb),
    (emp, a, 2026, 'F4A', 9002, null, 'Importados Inventados, S.L.', 'B00990003', 20261003, 256.12, 53.78, 0, 0, 309.90, '[]'::jsonb),
    (emp, a, 2026, 'F4A', 9003, null, 'Importados Inventados, S.L.', 'B00990003', 20260903, 256.12, 53.78, 0, 0, 309.90, '[]'::jsonb),
    (emp, a, 2026, 'F4A', 9004, null, 'Importados Inventados, S.L.', 'B00990003', 20260803, 256.12, 53.78, 0, 0, 309.90, '[]'::jsonb),
    (emp, a, 2024, 'F4A', 9005, null, 'Importados Inventados, S.L.', 'B00990003', 20240306, 100.00, 21.00, 0, 0, 121.00, '[]'::jsonb),
    (emp, a, 2026, 'F4A', 9101, null, 'Talleres Ejemplo del Levante, S.L.', 'B00990004', 20261103, 152.89, 32.11, 0, 0, 185.00, '[]'::jsonb),
    (emp, a, 2026, 'F4A', 9102, null, 'Talleres Ejemplo del Levante, S.L.', 'B00990004', 20261003, 152.89, 32.11, 0, 0, 185.00, '[]'::jsonb),
    (emp, a, 2026, 'F4A', 9103, null, 'Talleres Ejemplo del Levante, S.L.', 'B00990004', 20260903, 152.89, 32.11, 0, 0, 185.00, '[]'::jsonb),
    (emp, a, 2019, 'F4A', 9104, null, 'Talleres Ejemplo del Levante, S.L.', 'B00990004', 20190402, 100.00, 21.00, 0, 0, 121.00, '[]'::jsonb)
  on conflict do nothing;
end $$;
