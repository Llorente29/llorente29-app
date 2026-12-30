-- supabase/migrations/20261230T2005_vvtwk1_ven3_las_que_ya_estaban.sql
--
-- VEN3 · Los 22 papeles de venta que YA ESTABAN en los libros, mirados uno a uno el 30/12 (mismo número, día y total): su texto pasa a decirlo, y de ahí sale su marca en Drive
-- ([CONTABILIZADA]). 18 por su n.º en ERP10; los otros 4 son facturas emitidas en Sumied. No cambia ningún libro. PARA si alguno no es lo medido.
--
-- autorizo: 20261230T2005_vvtwk1_ven3_las_que_ya_estaban.sql (el encargo de Julio, 30/12: cada papel de Drive, procesado y con su marca).
-- destruye: update en conta_drive_fichero (22 filas: solo el texto; las 22 decían lo mismo). No borra nada. Nada en el camino del pedido. Se deshace con su vuelta atrás.
do $$
declare n int;
begin
  if not exists (select 1 from public.conta_drive_fichero where id = 'ab49e3ca-f966-462a-9ed7-0f84ed66bcfa') then raise notice 'VEN3: aquí no están esos ficheros: nada que hacer.'; return; end if;
  update public.conta_drive_fichero f set texto = format('Su venta ya está en los libros: la n.º %s de ERP10.', x.num)
    from (values
    ('ab49e3ca-f966-462a-9ed7-0f84ed66bcfa'::uuid, 2),
    ('2a97f73d-ea3b-4e0c-836e-136fec3db14e'::uuid, 3),
    ('6f0e683d-7430-4cd8-864a-c9dc58f56a9d'::uuid, 6),
    ('d2672827-d48a-442f-ace9-0fd468950bc7'::uuid, 68),
    ('77e1ee7a-61bf-4411-ba6e-706e53d6583c'::uuid, 69),
    ('1928e04e-5a9b-43d9-af28-25161c4e3acf'::uuid, 70),
    ('88c09b78-08e2-49c3-b308-bfba6f51d74b'::uuid, 71),
    ('92ca42a0-5067-4532-bb91-54ff0fd22748'::uuid, 72),
    ('0d27861e-0816-4893-8117-d73c0f8baa44'::uuid, 73),
    ('5f54ce2e-494e-4492-8505-ccfd6a4b0993'::uuid, 74),
    ('93b60857-5ef1-4d7d-a779-e3968d6c01c1'::uuid, 75),
    ('975bf447-9a0e-4adf-8085-97a087a8df7a'::uuid, 76),
    ('27be8d96-0704-4d02-9f0e-84e8a795ad0b'::uuid, 77),
    ('35524c76-c203-4928-9265-b6859f7094f4'::uuid, 78),
    ('03d4cac7-ed54-41ec-a27c-9994686c4959'::uuid, 79),
    ('b2b17783-ae81-416f-b598-586db11ab071'::uuid, 1),
    ('5d368c6b-c04f-4469-ae56-dae7bbdd5be8'::uuid, 2),
    ('a5305bdc-274b-47f4-a286-d28a6a720396'::uuid, 22)) x(id, num), public.document_inbox i, public.goods_receipt_ai_session s, public.conta_estimacion_emitida e
   where f.id = x.id and f.texto = 'La ha emitido el propio cliente: no es una factura recibida.' and i.id = f.inbox_id and s.id = i.ai_session_id
     and e.company_id = f.company_id and e.ejercicio = 2026 and e.numero = x.num
     and e.fecha = (s.validation -> 'factura' -> 'factura' ->> 'fecha')::date and abs(e.total - (s.validation -> 'factura' -> 'factura' ->> 'total')::numeric) <= 0.02;
  get diagnostics n = row_count;
  if n <> 18 then raise exception 'VEN3: tenían que ser 18 y son %. No se toca nada.', n; end if;
  update public.conta_drive_fichero f set texto = format('Su venta ya está en los libros: la %s, emitida en Sumied.', ci.number_text)
    from public.document_inbox i, public.goods_receipt_ai_session s, public.customer_invoice ci
   where f.id in ('fc73776b-a2d6-4a7c-bb3a-f912563e5200', '2c8b4337-082c-4281-b9e2-4f0d4eff3598', '092e9916-d25f-431d-8c46-16abf06f5532', 'c587acc4-9436-435f-9772-37ee64c5e5c9')
     and f.texto = 'La ha emitido el propio cliente: no es una factura recibida.' and i.id = f.inbox_id and s.id = i.ai_session_id
     and ci.company_id = f.company_id and ci.status <> 'borrador' and ci.issue_date = (s.validation -> 'factura' -> 'factura' ->> 'fecha')::date
     and abs(ci.total - (s.validation -> 'factura' -> 'factura' ->> 'total')::numeric) <= 0.02;
  get diagnostics n = row_count;
  if n <> 4 then raise exception 'VEN3: tenían que ser 4 y son %. No se toca nada.', n; end if;
  raise notice 'VEN3: 22 papeles dicen que su venta ya está.';
end $$;
