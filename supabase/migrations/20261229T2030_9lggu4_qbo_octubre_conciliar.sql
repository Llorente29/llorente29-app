-- supabase/migrations/20261229T2030_9lggu4_qbo_octubre_conciliar.sql
--
-- QBO · CERRAR OCTUBRE, PRIMERA PARTE: lo que falta por apuntar y por conciliar del banco. Solo la empresa de QBO (58e574ec-…). Encargo de Julio, 29/12 («primero cerrar
-- octubre: el banco conciliado, todo lo que se haya movido, contabilizado, y el último día los saldos exactos»). Ni nombres ni NIF aquí (T11).
--
-- Qué hace:
--   1 · Tres asientos de octubre, sin IVA y fuera de lo presentado. Pasan solos a ERP10, porque su salida empieza el 26/10:
--       · 26/10, 96,80: un cobro que entró en el banco y no estaba apuntado, a anticipos de clientes (43800000). No se emite ninguna factura: falta saber qué pagó.
--       · 31/10, 75,70: dos taxis de mayo (43,45) y julio (32,25) que están dos veces en gasto y en banco y se pagaron una. Se corrigen aquí, sin tocar sus trimestres,
--         que están presentados. Julio, 29/12: «Sí, con un asiento el 31/10».
--       · 31/10, 27,27: el certificado de nombre del 15/10, de la cuenta de la socia (55500023) a la de su sociedad (52100080), donde está el dinero que dio para eso.
--   2 · 84 movimientos del banco de octubre que ya estaban en los libros, traídos de ERP10, y nadie había enlazado: se enlaza cada uno con su asiento. No se apunta nada
--       otra vez. 4 asientos llevan dos movimientos (un cargo y su devolución, o dos abonos juntos) y un cobro de 338,80 son dos asientos.
-- Los otros 8 de octubre los lleva la 20261229T2000 (rama pckqu4): aquí no se tocan.
--
-- PARA, sin tocar nada, si un movimiento, un asiento o un saldo no es lo medido el 29/12.
--
-- autorizo: 20261229T2030_9lggu4_qbo_octubre_conciliar.sql (el encargo de Julio, 29/12, y su «Sí, con un asiento el 31/10»).
-- destruye: update en bank_movement (el estado de 85 movimientos, por el núcleo de conciliar). Con su respaldo (conta_respaldo_9lggu4_octubre). No borra nada, no cambia
--           ningún asiento que ya estuviera. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Un enlace se deshace en Bancos.

create table if not exists public.conta_respaldo_9lggu4_octubre (
  id       uuid primary key references public.bank_movement(id) on delete cascade,
  antes    jsonb not null,
  at       timestamptz not null default now()
);
comment on table public.conta_respaldo_9lggu4_octubre is
  'QBO · cerrar octubre (29/12): cómo estaban 85 movimientos del banco antes de la 20261229T2030. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_9lggu4_octubre enable row level security;
revoke all on public.conta_respaldo_9lggu4_octubre from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e      constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_banco  constant uuid := '0094f430-89a8-45b4-b115-bbae8f4cbda1';
  v_cobro  constant uuid := '616d1474-ecc3-4439-b1ba-7026b50954fb';   -- el cobro de 96,80
  v_quien  constant text := 'Claude (encargo de Julio, 29/12)';
  v_enlaza constant text := 'Ya estaba apuntado por el mismo importe: se enlaza, no se apunta otra vez.';
  v_c public.company; r record; v_n int; v_suma numeric; v_r jsonb; v_id uuid; v_match uuid; v_libro numeric;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · octubre: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_9lggu4_octubre) then raise exception 'QBO · octubre: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.' using errcode = 'OC001'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- Cada movimiento, su asiento y lo que ese asiento lleva por el banco.
  create temp table _oc on commit drop as
  select * from (values
    ('3ae4e25f-0a06-492e-839d-22324de038d7'::uuid, date '2026-10-01', 3.48, 1, '8164a544-42ed-442a-8881-94881c11964f'::uuid, 3.48),
    ('4c6c7aba-d0e7-4e5b-a485-045c11be77da', '2026-10-01', -1303.42, 1, 'a9949111-756b-4ef1-800e-886441bdde7a', -1303.42),
    ('59b31f00-9a73-4aba-ad45-f719dd48c393', '2026-10-01', -1861.87, 1, '3d26c7c0-6746-49e4-952e-00dd29c9ca6f', -1861.87),
    ('7aac8798-f426-43a3-bff8-a9177f6f3537', '2026-10-01', 0.40, 1, '1192fa09-0fed-40cd-839f-9df4895c87d9', 0.40),
    ('859b3f37-57c4-4051-8032-49035d4fe964', '2026-10-01', -3584.40, 1, 'dcdd6a11-1940-4151-822f-253baf28ac71', -3584.40),
    ('943a6d3f-24c7-4ee6-a636-eeb0826805dd', '2026-10-01', 2.11, 1, '8164a544-42ed-442a-8881-94881c11964f', 2.11),
    ('96680ce7-bbf2-4d88-ad44-68c2531ad858', '2026-10-01', 18.15, 1, '8c3bd412-0225-4aad-a5d0-f6678d046d9b', 18.15),
    ('b0e11248-fde8-42bb-9c90-3b826eb20e8b', '2026-10-01', -327.99, 1, 'c202843f-8d95-49b9-84bf-882829aafb70', -327.99),
    ('c619c78e-dadd-48b6-a88a-d573709f4d01', '2026-10-01', -115.78, 1, 'c66cca19-0c7d-4520-8017-821ed0715ab9', -115.78),
    ('ff651d43-d205-4b40-a6ee-b65619f0c8c1', '2026-10-01', 191.55, 1, '881af110-49ea-4cec-be68-bef27b6cb8de', 191.55),
    ('2dd655a5-a9b9-49bf-a0b6-1e7705a621f2', '2026-10-02', -57.92, 1, '1e30b95d-afd3-4b1f-895f-00710ecb47d6', -57.92),
    ('336e33eb-f1d4-4a82-9a9b-5b0a80a091cc', '2026-10-02', 60.50, 1, 'ca6a267e-1aa2-4132-9ae3-51c27a4e6498', 60.50),
    ('3d508868-c180-4e00-b597-5637b78a9694', '2026-10-02', -107.86, 1, 'dbf4b832-d1e7-4382-b88d-b8ce34896d89', -107.86),
    ('83cc0d80-fb0c-44fe-a0fd-c628452c94d4', '2026-10-02', -369.38, 1, 'da5abfb4-a5dc-4e3d-b781-c02356857bea', -369.38),
    ('8cbcacdd-1a56-4238-972f-fc3c3323b49a', '2026-10-02', -107.90, 1, '8fef8d3b-f300-4704-ba02-2c8d7729979b', -107.90),
    ('c269d1a2-e8b1-46aa-8234-1e7a67382f7e', '2026-10-02', -17.14, 1, 'b6904ca5-6e69-465e-96f1-1c554e3be0f3', -17.14),
    ('e39d09f5-5c3a-4e08-90bc-d99b4553d440', '2026-10-02', -36.00, 1, '75a0e536-7279-42d3-9ea2-a33349e4dc43', -36.00),
    ('f411be11-8813-4e1e-8cb4-c2caeae79a09', '2026-10-02', -223.16, 1, '9a7fc448-e8f4-46a1-acd7-f75a36539214', -223.16),
    ('17dd6351-84cd-492b-afcd-f7ab7c501d94', '2026-10-05', 72.60, 1, 'e7202e9c-acb1-480e-9a61-e8556d2cb1f8', 72.60),
    ('1c31db4f-bf88-4dc9-99c0-8639a857c558', '2026-10-05', -150.00, 1, 'a0fb17d2-2a95-4d31-9a93-44a21c50887c', -150.00),
    ('1fcf9f29-31e5-44cf-bc55-6b993d605ef5', '2026-10-05', -100.00, 1, '8200499d-1420-4456-84f7-d1bcfb02981e', -100.00),
    ('58230afe-0e9e-4dd4-b136-37ef5afd2b6a', '2026-10-05', 145.20, 1, '96734937-0c9a-4858-9d1c-255fd1cf640b', 145.20),
    ('6c020f33-a5db-4289-8a63-edf751b5ce6d', '2026-10-05', -180.00, 1, '55e8e365-ca76-4a19-a39c-1460ea4a9595', -180.00),
    ('6cc890a4-6af4-4fd4-bd2d-a3dc4b3349bc', '2026-10-05', 331.25, 1, '0bac30d7-99f3-4f09-a52c-436b2639d15e', 331.25),
    ('7835bff7-f5c3-492e-90dd-e79204b771f8', '2026-10-05', 400.00, 1, '302a1059-dd27-4d5c-b8cd-eb1c4bc5625e', 400.00),
    ('2bb5249f-b29f-4693-bc50-73d2e4dadb6b', '2026-10-06', -5.74, 1, 'b41eba3a-f1e9-447f-a45f-fa054272a4fa', -5.74),
    ('5ea014c9-1014-4b48-bb24-94fbb6634f7e', '2026-10-06', -336.17, 1, 'd6292484-9912-4ace-b17d-0d5b0bcdff4a', -336.17),
    ('6b182b4e-ba40-4158-a2d4-8b55eb4ea0ec', '2026-10-06', 172.00, 1, 'c8793d79-5f94-4441-876a-51b03e8386dc', 172.00),
    ('71e97b50-0b20-49af-a4fd-3ce02fd4d1aa', '2026-10-06', -5.74, 1, '9e39a827-e966-41ad-ae9a-168a20dd112e', -5.74),
    ('ad51079c-30c4-48f5-afe1-43add6565246', '2026-10-06', 365.97, 1, '32d23981-e11e-48a1-bcf0-9477c74179d6', 365.97),
    ('f6c5f780-af8b-465f-9adf-4d2ab0595840', '2026-10-06', 169.40, 1, '6f845e5f-e75b-4d7a-aefe-fe7bc9cfbd2a', 169.40),
    ('1b366467-e13a-48ad-b132-b09320dcb54d', '2026-10-07', 544.50, 1, 'a2169efe-ff65-4edd-9817-fe03c3a210ff', 544.50),
    ('1c74a00c-bd37-4b9f-8f98-20010a7e644b', '2026-10-07', 169.40, 1, '3abc03e9-9842-4975-8f1c-955b3fb9dba0', 169.40),
    ('29c04a92-3155-4e3b-a9dd-cd02f4635560', '2026-10-07', 1000.00, 1, '813ea986-eae2-433a-9ebe-af32c6b9c36a', 1000.00),
    ('574ca882-4359-4eec-9688-329eaa111f07', '2026-10-07', -40.00, 1, '0a2fd9bf-5f59-4ea4-97c5-e0c57d4e3dd1', -40.00),
    ('96933c66-bd7a-426d-9533-d0339f51071f', '2026-10-07', 18.15, 1, 'b74b5897-938a-4575-80d9-7760a153349c', 18.15),
    ('a58dc23c-b9f6-41cf-bd36-3f32c74f66b2', '2026-10-07', 20773.18, 1, '144666be-5ec4-4ed1-a91a-9581ecb66330', 20773.18),
    ('f781e0c2-2239-4466-8045-3429b9dd9817', '2026-10-07', 423.00, 1, '32e118db-856d-4bb1-b29c-a110bbf10827', 423.00),
    ('5e04402f-9e7f-42fb-9d3f-cae8427262c6', '2026-10-08', 2418.00, 1, '183b259d-f594-4a24-8f65-ee879723db75', 2418.00),
    ('92e127f8-9800-4a45-8f17-baa21c749f14', '2026-10-08', 52.54, 1, '9a11b57a-7160-45e4-b9c5-1c928b41814b', 52.54),
    ('9d9609b4-d8b8-4fb9-aff9-dd5a9b535eb9', '2026-10-08', -32.07, 1, '6efc0bfb-a8b6-494a-8f37-5adb1debecc8', -32.07),
    ('b3ba3012-d058-4f7f-b47c-6a6db3ca600a', '2026-10-08', -120.99, 1, '9724e0b8-d22e-4673-8391-0b4c9295a909', -120.99),
    ('de1540f2-ee1b-46f0-8139-5b4653b3b0a4', '2026-10-08', -76.28, 1, 'a48e6947-2e7f-48f0-a81d-91a53849aa5b', -76.28),
    ('f5302eed-af14-45ab-b623-a2c5da7781ad', '2026-10-08', -937.75, 1, 'be17a0dd-cdd5-410a-ab68-25b3a398adb0', -937.75),
    ('39bc5952-3954-4928-99af-37ad8a84249c', '2026-10-09', 121.00, 1, '01c5807b-854c-4dc5-b51d-34a8d981eaa5', 121.00),
    ('39eeea45-7c83-4de5-a9ac-68eb002a9d21', '2026-10-09', -887.45, 1, '917b023d-35f9-4b20-b08d-c95eb4f8c4a3', -887.45),
    ('e4b2a63f-57ad-454c-a54b-4ab274408001', '2026-10-10', 48.40, 1, '0e4e953a-e94f-4462-9519-6d0b177faa01', 48.40),
    ('9f540783-39f2-45b3-b353-c8d4c4936f7d', '2026-10-11', -72.10, 1, '92803c3b-2fc6-4aff-b566-cc7be054e1d0', -72.10),
    ('d404f8a6-1d94-4339-9119-cd442a006289', '2026-10-11', -159.57, 1, 'c966b5a7-6633-4726-9634-51b5033c23cf', -159.57),
    ('842ef479-f0e3-4ee8-8365-e6e240fb5bb1', '2026-10-12', 72.60, 1, 'e964d35c-9cee-4bb1-9352-4eac44200da3', 72.60),
    ('4b620b4d-27ac-4985-89d9-3908ce9fb813', '2026-10-13', -16.99, 1, '983369ea-7ebd-44c7-bfe5-79d8449243c9', -16.99),
    ('65d132ff-37bb-484e-98f0-939c84125128', '2026-10-13', -33.00, 1, 'ee1e8ac0-2fcf-4df3-99ef-9658a70692f5', -33.00),
    ('935d2da1-fe28-414e-99cc-4d60dfecf7e3', '2026-10-13', -15.95, 1, 'a8d622ba-f7e6-4745-8f93-621858680d17', -15.95),
    ('b70ad2c0-c587-4af7-9b8a-e72c40e4b288', '2026-10-13', 18.15, 1, '19bbfbde-5782-40ea-ab5d-ff074a678478', 18.15),
    ('ce8d4357-1afb-48d0-a956-12a9e6baa756', '2026-10-13', 33.00, 1, 'ee1e8ac0-2fcf-4df3-99ef-9658a70692f5', 33.00),
    ('f7411243-bc3d-41b6-8c11-0acb24383e5b', '2026-10-13', 4.78, 1, '128b64fb-76ed-4aa2-9fe0-2fa61a2d86c3', 4.78),
    ('a1505bf1-c960-46f2-a1b2-7dacfc335ba7', '2026-10-14', 60.50, 1, 'de402bdd-4f62-4a55-b41c-85f0538e6c32', 60.50),
    ('b5c81f41-0818-4880-9fdf-cddde77ec983', '2026-10-14', 15.95, 1, 'a8d622ba-f7e6-4745-8f93-621858680d17', 15.95),
    ('9318db5c-08aa-4a88-ac40-80da51a30deb', '2026-10-15', 123.00, 1, '087db6fa-dc15-4aba-bf5b-40c4a1806cba', 123.00),
    ('c46860dd-c5b6-424c-8863-027040a677cf', '2026-10-15', -27.27, 1, '2dad3dbb-87e9-4bd5-8ab9-7995d4ee53c4', -27.27),
    ('1a10943f-948c-4dc0-aaff-64d83524f0ed', '2026-10-16', 72.60, 1, '2026504c-cc22-4481-a780-6fc584b462f8', 72.60),
    ('9af22360-f42f-40bf-9d86-a4b73f9a0317', '2026-10-16', 1060.00, 1, '795f7174-25c8-42ba-a648-edc1bd16d3a3', 1060.00),
    ('bc6a5658-acb8-42be-87f0-61ba391c6b8f', '2026-10-16', -209.33, 1, '036fa7d8-17f3-4e61-8933-a378c74a4fd3', -209.33),
    ('0d01ddf5-e29c-4161-b72d-65e690e7ac8b', '2026-10-17', 500.00, 1, '675daa26-fabb-44d0-99f2-b4fe62a410a8', 500.00),
    ('58425814-b279-4046-bfae-9dcdafdf32fd', '2026-10-17', 1622.67, 1, '7ced71be-11c0-4403-b494-a5f0f5fa9e48', 1622.67),
    ('ae03d656-2ed7-4ded-bbd8-5272012bd192', '2026-10-17', 16.99, 1, '983369ea-7ebd-44c7-bfe5-79d8449243c9', 16.99),
    ('33e2274a-e394-46c3-8177-197f134e8df9', '2026-10-19', -3485.65, 1, '316de13f-62e8-4d00-8cb4-adbfbe6737c2', -3485.65),
    ('4aa1de18-4324-41f7-a090-df9234c96f4b', '2026-10-19', 11.48, 1, '90b23aeb-0021-4025-891d-a88c2e5ae80f', 11.48),
    ('3142b990-b487-4c50-a9d4-021448da7539', '2026-10-20', 60.50, 1, 'f9c1a470-551c-4fe4-bfcb-5ab7e8f6f327', 60.50),
    ('66063c5f-d88e-455c-8c07-0563c3490afb', '2026-10-20', -4708.36, 1, 'b42e9fd9-0e47-483c-8f63-92f120feb193', -4708.36),
    ('999a7d10-53d9-4cd4-8b54-bfe34beea7f8', '2026-10-20', -203.18, 1, 'c7bea37d-1bf1-4046-be9b-d60b3640b362', -203.18),
    ('bec39385-3bd0-4ab2-b31e-a88815f4147c', '2026-10-20', 160.04, 1, 'cdfa2cea-f561-46f7-9ffb-db51cc410a5c', 160.04),
    ('d9eff2ef-ad9c-4877-85e8-b95be0a77561', '2026-10-20', -11125.93, 1, '59b3f7f8-6f5b-4efc-ae0e-239b9e896245', -11125.93),
    ('0755fc0d-384c-4eba-99be-88a449ce5db4', '2026-10-21', 62.50, 1, '34276a09-241d-4047-9c29-9ca3c477678e', 62.50),
    ('3ed5c704-6a2c-4153-b799-e8f407832a03', '2026-10-21', 18.15, 1, '044d4ee7-0337-4281-83d9-fd5e2d46c5c9', 18.15),
    ('40e2f13a-8a7a-43c2-b661-cb7d24f0fb24', '2026-10-21', 18.15, 1, 'b1e7e32d-afe8-4a47-909c-3cc64962e8f0', 18.15),
    ('06247be2-2451-4812-94f9-54500710ece6', '2026-10-22', -159.57, 1, 'c3a8a50a-3428-40f5-92d3-b83f11e9f128', -159.57),
    ('1adf12b4-8b72-42cb-a02b-96f60e1ea3e7', '2026-10-22', 58.88, 1, '3c168c23-abdc-48d0-9adf-e161ff354914', 58.88),
    ('99cd949d-91d2-48ed-92fb-44c3f7ec59ec', '2026-10-22', 48.40, 1, '989d9c57-1fc6-45c8-83e8-893f55066060', 48.40),
    ('f0555a3f-9680-4556-93be-307e78e56d87', '2026-10-22', 48.40, 1, 'b48252e4-e694-49fe-8c16-181460c43752', 48.40),
    ('0dfad473-820f-4d91-9783-210ce87c1cf6', '2026-10-23', 84.70, 1, 'f3602cdc-2019-4000-b9a2-f7ed60ec288d', 84.70),
    ('af35a9c6-240a-4106-9656-566907573600', '2026-10-23', 84.70, 1, 'cdad2934-2f5d-4f7f-9c11-8dc55175a32d', 84.70),
    ('d8403201-df9c-4115-91a8-1bba68f237ef', '2026-10-23', -26.81, 1, '30e2b38e-0ff3-4aa7-833c-ab86346661e2', -26.81),
    ('ab5ceb5f-86ed-49bc-b0b2-4c38739961be', '2026-10-14', 338.80, 1, '03c65248-709f-40ef-a3bd-56b418c1d9a4', 314.60),
    ('ab5ceb5f-86ed-49bc-b0b2-4c38739961be', '2026-10-14', 338.80, 2, '7fc2eafd-6d8d-4696-a8a8-871e1be4d1c8', 24.20)
  ) t(id, fecha, importe, parte, asiento, linea);

  -- LA GUARDA: lo medido el 29/12. ---------------------------------------------------------------------------------------
  perform 1 from public.bank_movement b where b.id in (select id from _oc) or b.id = v_cobro order by b.id for update;
  select count(*), sum(b.amount) into v_n, v_suma from (select distinct id, fecha, importe from _oc union all select v_cobro, date '2026-10-26', 96.80) k join public.bank_movement b on b.id = k.id
   where b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date = k.fecha and b.amount = k.importe and b.status = 'antes_corte_sin_pareja'
     and not exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo');
  if v_n <> 85 or v_suma <> 963.80 then raise exception 'QBO · octubre: de los 85 movimientos están como se midieron % (%).', v_n, v_suma using errcode = 'OC002'; end if;
  -- Cada asiento: traído de ERP10, validado, con ese importe en el banco y sin conciliar con nadie.
  select count(*) into v_n from _oc k join public.journal_entry j on j.id = k.asiento and j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated'
     and j.entry_date between k.fecha - 4 and k.fecha + 3
   where not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo')
     and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code = '57200000' and l.debit - l.credit = k.linea);
  if v_n <> 85 then raise exception 'QBO · octubre: de los 85 enlaces están como se midieron %.', v_n using errcode = 'OC003'; end if;
  -- … y entre todos sus movimientos suman justo lo que el asiento lleva por el banco, y todas las partes de un movimiento, el movimiento.
  select count(*) into v_n from (select asiento, sum(linea) s from _oc group by asiento) k
   where k.s <> (select sum(l.debit - l.credit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = k.asiento and a.code = '57200000');
  select v_n + (select count(*) from (select id from _oc group by id, importe having sum(linea) <> importe) q) into v_n;
  if v_n <> 0 then raise exception 'QBO · octubre: % asientos o movimientos no suman lo mismo.', v_n using errcode = 'OC004'; end if;
  -- La regla de oro (Julio, 22/12): el cobro de 96,80 no está ya apuntado por el banco, ni visto en ERP10 sin entrar en Sumied.
  if exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
              where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and a.code = '57200000' and l.debit = 96.80 and j.entry_date between date '2026-10-16' and date '2026-11-10'
                and not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo'))
     or exists (select 1 from public.conta_erp10_cambio c where c.company_id = v_e and c.tipo = 'nuevo' and c.estado in ('visto', 'consultar') and abs(c.importe_erp10) in (96.80, 75.70, 27.27) and c.fecha >= date '2026-10-01') then
    raise exception 'QBO · octubre: el cobro de 96,80 puede que ya esté apuntado.' using errcode = 'OC005';
  end if;
  -- Los dos taxis repetidos siguen los dos: 43,45 el 14/05 y 32,25 el 02/07, cada uno dos veces en gasto y en banco.
  select count(*) into v_n from public.journal_entry j
   where j.company_id = v_e and j.status = 'validado' and j.entry_date in (date '2026-05-14', date '2026-07-02')
     and (select string_agg(a.code || ' ' || (l.debit - l.credit), ' · ' order by a.code) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id)
         = case when j.entry_date = date '2026-05-14' then '57200000 -43.45 · 62900015 43.45' else '57200000 -32.25 · 62900015 32.25' end;
  if v_n <> 4 then raise exception 'QBO · octubre: los dos taxis repetidos no están como se midieron (% de 4).', v_n using errcode = 'OC006'; end if;
  -- Los 27,27 en la cuenta de la socia, y nada más en ella.
  select coalesce(sum(l.debit - l.credit), 0) into v_suma from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '55500023';
  if v_suma <> 27.27 then raise exception 'QBO · octubre: la 55500023 tiene % y tenía que tener 27,27.', v_suma using errcode = 'OC007'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_libro from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-10-31';

  insert into public.conta_respaldo_9lggu4_octubre (id, antes)
  select b.id, to_jsonb(b) from public.bank_movement b where b.id in (select id from _oc) or b.id = v_cobro;

  -- 1 · LOS TRES ASIENTOS ------------------------------------------------------------------------------------------------------
  for r in select * from (values
      (1, date '2026-10-26', 96.80, '57200000', '43800000', 'Cobro de un cliente, a cuenta (26/10)', 'Entró en el banco y no estaba apuntado. A anticipos de clientes, sin factura, hasta saber qué pagó.', '59ce9d72-384c-4d4d-b68c-3dc9dc68232c'::uuid),
      (2, date '2026-10-31', 75.70, '57200000', '62900015', 'Dos taxis de mayo y julio apuntados dos veces', 'El 3/2289 (43,45) y el 3/2597 (32,25) repiten el 3/2358 y el 3/2957: se pagaron una vez. Se corrige en octubre, sin tocar lo presentado. Lo decidió Julio el 29/12.', null),
      (3, date '2026-10-31', 27.27, '52100080', '55500023', 'Suplido: certificado de nombre del 15/10, a la cuenta de su sociedad', 'Lo pagó QBO por la sociedad que se constituía: a la cuenta donde está el dinero que dio para eso.', null)
    ) t(n, fecha, importe, debe, haber, concepto, porque, tercero) order by n loop
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', r.fecha, 'series', 3, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', r.porque, 'razones', '[]'::jsonb),
      jsonb_build_array(jsonb_build_object('cuenta', r.debe, 'debe', r.importe, 'haber', 0, 'concepto', r.concepto, 'comun', true),
                        jsonb_build_object('cuenta', r.haber, 'debe', 0, 'haber', r.importe, 'concepto', r.concepto, 'comun', true, 'tercero_id', r.tercero)),
      '{}'::jsonb, v_quien, null);
    v_id := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_id, v_quien);
    if not exists (select 1 from public.journal_entry j where j.id = v_id and j.status = 'validado' and j.entry_date = r.fecha) then
      raise exception 'QBO · octubre: el asiento % no queda validado en su fecha.', r.n using errcode = 'OC008';
    end if;
    if r.n = 1 then
      perform public._bank_casar_nucleo(v_cobro, jsonb_build_object('tipo', 'asiento', 'entry_id', v_id), 'seguro', r.porque, '[]'::jsonb, 'folvy', null);
      insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, motivo, asiento, quien, el)
      values (v_cobro, v_c.account_id, v_e, 'falta', 'Cobro de un cliente: falta saber qué gestión pagó, y su factura', null, v_id, v_quien, now())
      on conflict (movement_id) do update set estado = excluded.estado, documento = excluded.documento, motivo = excluded.motivo, asiento = excluded.asiento, quien = excluded.quien, el = excluded.el;
    end if;
  end loop;

  -- 2 · LOS 84 QUE SOLO SE ENLAZAN ---------------------------------------------------------------------------------------------
  for r in select k.*, row_number() over (partition by k.asiento order by k.fecha, k.id) as orden, count(*) over (partition by k.id) as partes from _oc k order by k.fecha, k.id, k.parte loop
    if r.orden = 1 and r.partes = 1 then
      perform public._bank_casar_nucleo(r.id, jsonb_build_object('tipo', 'asiento', 'entry_id', r.asiento), 'seguro', v_enlaza, '[]'::jsonb, 'folvy', null);
    else
      -- Lo que el núcleo no hace: el segundo movimiento de un asiento con dos, y un movimiento con dos asientos (una fila por asiento, como la 20261225T1410).
      insert into public.bank_match (account_id, company_id, movement_id, kind, journal_entry_id, entry_created, amount, confidence, reason, by_who, created_by_name, parte)
      values (v_c.account_id, v_e, r.id, 'asiento', r.asiento, false, r.linea, 'seguro', v_enlaza, 'folvy', 'Folvy', r.parte) returning id into v_match;
      if r.parte = 1 then
        update public.bank_movement set status = 'casado', confidence = 'seguro', reason = v_enlaza, updated_at = now() where id = r.id;
        perform public._bank_log(v_c.account_id, v_e, r.id, v_match, null, 'enlazado', 'folvy', v_enlaza, jsonb_build_object('tipo', 'asiento', 'asiento', r.asiento, 'creado', false));
      end if;
    end if;
  end loop;

  -- Lo que ha salido. -----------------------------------------------------------------------------------------------------
  select count(*) into v_n from public.bank_movement b where b.id in (select id from public.conta_respaldo_9lggu4_octubre) and b.status = 'casado'
     and (select sum(m.amount) from public.bank_match m join public.journal_entry j on j.id = m.journal_entry_id and j.status = 'validado' where m.movement_id = b.id and m.status = 'vivo') = b.amount;
  if v_n <> 85 then raise exception 'QBO · octubre: quedan conciliados % de 85.', v_n using errcode = 'OC009'; end if;
  select count(*) into v_n from public.bank_movement b where b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date between date '2026-10-01' and date '2026-10-31'
     and b.status not in ('casado', 'ignorado');
  if v_n > 8 then raise exception 'QBO · octubre: quedan % movimientos sin conciliar, y como mucho tenían que ser los 8 de la otra tanda.', v_n using errcode = 'OC010'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_suma from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-10-31';
  if v_suma - v_libro <> 172.50 then raise exception 'QBO · octubre: el banco a 31/10 cambia % y tenía que cambiar 172,50.', v_suma - v_libro using errcode = 'OC011'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_suma from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status in ('validado', 'anulado') and a.code = '55500023';
  if v_suma <> 0 then raise exception 'QBO · octubre: la 55500023 no queda a cero (%).', v_suma using errcode = 'OC012'; end if;
  raise notice 'QBO · octubre: 3 asientos y 85 movimientos conciliados.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
