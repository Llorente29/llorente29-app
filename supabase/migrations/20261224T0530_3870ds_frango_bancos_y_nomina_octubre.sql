-- supabase/migrations/20261224T0530_3870ds_frango_bancos_y_nomina_octubre.sql
--
-- FRANGO 2026 · BLOQUE 3: LOS DOS BANCOS (agosto a 22 de diciembre) Y LA NÓMINA DE OCTUBRE. Solo la empresa bd73d3ae-… (1557 en ERP10).
-- Ni nombres de personas, ni NIF, ni IBAN aquí (T11): los trabajadores van numerados, y quién es cada uno está en el registro del proyecto.
-- Julio, 23/12 16:22: «ha de ser una contabilidad perfecta y sin fisuras, lo que afecte a impuesto solo se puede contabilizar con fechas del 4T, lo que no
-- afecte a impuesto si podemos ajustar sus fechas reales». No se borra ni se cambia nada: todo son asientos nuevos.
--
-- Medido el 23/12 con el extracto de los dos bancos (57200002, Sabadell, y 57200001, CaixaBank 9431): los libros van igual que el banco todos los días de
-- 2026 menos 11 movimientos de agosto y septiembre, y desde el 01/10 no hay ninguno (386 hasta el 22/12).
--
-- Qué hace: un asiento por movimiento, en su fecha, con el banco en la primera línea (con ella mira la conexión si ya está en ERP10).
--   · Los traspasos entre los dos bancos, un solo asiento (13). El que sale el 11/10 y entra el 13/10, dos, por la 55100000.
--   · Lo de septiembre que es gasto (91,42 de intereses y comisiones) va en su día a la 55500000 y el 01/10 pasa al gasto.
--   · 41 pagos llevan su factura recibida, que queda pagada. Ninguno lleva IVA.
--   · Los pagos del 111 y el 115 del 3T, con su modelo y su trimestre. Los préstamos, la cuota entera: capital e intereses se separan en el bloque 7.
--   · La nómina de octubre, con su retención, como la calculó la otra gestoría. El banco la confirma: la Seguridad Social pagada el 30/11 es la suya, con 0,02 de diferencia.
-- Salen solos a ERP10. Los 27 de octubre que la otra gestoría ya apuntó allí, y la nómina, la conexión los deja en «duda» y NO los manda (X31):
-- saldrán cuando Julio quite los de la otra gestoría.
--
-- PARA, sin tocar nada, si algo no es lo medido el 23/12.
--
-- autorizo: 20261224T0530_3870ds_frango_bancos_y_nomina_octubre.sql (Julio, 23/12 16:22: hacer la contabilidad de Frango 2026, y 19/12 17:58: los hilos aplican solos).
-- destruye: nada. Asientos nuevos y 42 facturas que pasan a pagadas, con su respaldo (conta_respaldo_3870ds_frango). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace con otro asiento.

create table if not exists public.conta_respaldo_3870ds_frango (
  id        bigint generated always as identity primary key,
  que       text not null check (que in ('banco', 'gasto', 'nomina')),
  banco     text check (banco in ('S', 'C')),
  linea     int,
  linea_par int,
  importe   numeric(14,2) not null,
  facturas  text,
  entry_id  uuid not null,
  creado_en timestamptz not null default now(),
  unique (banco, linea)
);
comment on table public.conta_respaldo_3870ds_frango is
  'Frango 2026 · bloque 3 (24/12): qué línea del extracto (S = Sabadell, C = CaixaBank) es cada asiento. Se puede borrar cuando las cuentas de 2026 estén depositadas.';
alter table public.conta_respaldo_3870ds_frango enable row level security;
revoke all on public.conta_respaldo_3870ds_frango from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e      constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_quien  constant text := 'Claude (encargo de Julio, 23/12)';
  v_porque constant text := 'Encargo de Julio del 23/12: contabilidad de Frango 2026. ';
  v_c public.company; r record; f record; v_n int; v_x numeric; v_y numeric; v_entry uuid; v_lineas jsonb; v_nombre text; v_concepto text; v_metodo text; v_trabajo uuid; v_nfac int;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'Frango · bancos: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_3870ds_frango) then raise exception 'Frango · bancos: ya están apuntados. No se toca nada.'; end if;

  -- Los dos bancos, como se midieron: el saldo de los libros y nada desde el 01/10. Y ningún sueldo desde octubre.
  select sum(l.debit - l.credit) filter (where a.code = '57200002'), sum(l.debit - l.credit) filter (where a.code = '57200001'), count(*) filter (where e.entry_date >= date '2026-10-01')
    into v_x, v_y, v_n
    from public.journal_line l join public.journal_entry e on e.id = l.entry_id and e.status = 'validado' join public.company_account a on a.id = l.company_account_id
   where e.company_id = v_e and a.code in ('57200001', '57200002');
  if v_x is distinct from -18072.41 or v_y is distinct from 3.69 or v_n <> 0 then
    raise exception 'Frango · bancos: los libros dicen Sabadell %, CaixaBank % y % apuntes desde octubre: no es lo medido.', v_x, v_y, v_n;
  end if;
  if exists (select 1 from public.journal_line l join public.journal_entry e on e.id = l.entry_id join public.company_account a on a.id = l.company_account_id
              where e.company_id = v_e and e.status <> 'anulado' and e.entry_date >= date '2026-10-01' and (a.code like '640%' or a.code in ('57200001', '57200002'))) then
    raise exception 'Frango · bancos: ya hay una nómina o un apunte de banco desde octubre, aunque sea propuesto.';
  end if;
  select id into v_trabajo from public.withholding_rate where code = 'trabajo' and is_system and valid_to is null;
  if v_trabajo is null then raise exception 'Frango · nómina: no está el tipo de retención de rendimientos del trabajo.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- El extracto: banco, línea, día, importe (+ entra, − sale), contrapartida, concepto (sin él, el pago a esa cuenta), facturas y, si es traspaso, la línea del otro banco.
  create temp table _fr_ext (banco text, linea int, fecha date, importe numeric(14,2), cuenta text, concepto text, facturas text, linea_par int) on commit drop;
  insert into _fr_ext (banco, linea, fecha, importe, cuenta, concepto, facturas, linea_par)
  select x.a, x.b, x.c::date, x.d, x.e, x.f, x.g, x.h::int from (values
    ('S', 718, '2026-08-26', 1251.68, '55500000', 'Transferencia recibida, por identificar', null, null),
    ('S', 753, '2026-09-07', -1981.66, '47520000', 'Aplazamiento de Hacienda, plazo', null, null),
    ('S', 763, '2026-09-09', -847.35, '41000035', null, 'VIS-SCV-2026/047217', null),
    ('S', 786, '2026-09-17', -523.14, '55500000', 'Compra con tarjeta, falta la factura', null, null),
    ('C', 725, '2026-09-29', 352.85, '43000000', 'Tarjeta, ventas del 28/09', null, null),
    ('C', 726, '2026-09-29', -3.74, '55500000', 'Comisión de tarjeta del 28/09, al 4T', null, null),
    ('S', 816, '2026-09-30', 700.00, '55200001', 'Transferencia de Piripiri España', null, null),
    ('S', 818, '2026-09-30', -567.52, '17000002', 'Préstamo Sabadell ...7032, cuota', null, null),
    ('C', 727, '2026-09-30', 263.05, '43000000', 'Tarjeta, ventas del 29/09', null, null),
    ('C', 728, '2026-09-30', -2.37, '55500000', 'Comisión de tarjeta del 29/09, al 4T', null, null),
    ('C', 729, '2026-09-30', -610.00, '55100000', 'Traspaso entre cuentas propias', null, null),
    ('C', 730, '2026-10-01', 23.50, '43000000', 'Tarjeta, ventas del 30/09', null, null),
    ('C', 731, '2026-10-01', 818.88, '43000000', 'Tarjeta, ventas del 30/09', null, null),
    ('C', 732, '2026-10-01', -0.35, '62600000', 'Comisión de tarjeta, ventas del 30/09', null, null),
    ('C', 733, '2026-10-01', -10.81, '62600000', 'Comisión de tarjeta, ventas del 30/09', null, null),
    ('C', 734, '2026-10-01', 2.07, '76900000', 'Bonificación multidivisa del TPV', null, null),
    ('C', 735, '2026-10-01', -1.47, '62600000', 'Intereses de descubierto', null, null),
    ('C', 736, '2026-10-01', -247.52, '62500000', 'Seguros, recibo agrupado MyBox', null, null),
    ('S', 822, '2026-10-02', 8306.68, '43000000', 'Liquidación de Glovo', null, null),
    ('S', 823, '2026-10-02', -1010.41, '46500000', 'Nómina, trabajador 3', null, null),
    ('S', 824, '2026-10-02', -835.19, '40000100', null, '261001183002984', null),
    ('S', 825, '2026-10-02', -791.91, '55500000', 'Renting Kinto, falta la factura', null, null),
    ('S', 826, '2026-10-02', -444.86, '40000135', null, null, null),
    ('S', 827, '2026-10-02', -100.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 828, '2026-10-02', -494.55, '40000167', null, null, null),
    ('S', 829, '2026-10-02', -4500.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 830, '2026-10-02', 895.30, '43000000', 'Liquidación de Just Eat', null, null),
    ('C', 737, '2026-10-02', -587.78, '52000004', 'Préstamo CaixaBank ...7070, recibo', null, null),
    ('C', 738, '2026-10-02', 314.03, '43000098', 'Tarjeta, ventas del 01/10', null, null),
    ('C', 739, '2026-10-02', -3.79, '62600000', 'Comisión de tarjeta, ventas del 01/10', null, null),
    ('C', 740, '2026-10-02', 2510.00, '57200004', 'Traspaso desde la CaixaBank 3856', null, null),
    ('C', 741, '2026-10-02', 1100.00, '57200004', 'Traspaso desde la CaixaBank 3856', null, null),
    ('C', 742, '2026-10-02', -2500.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('C', 743, '2026-10-03', -785.06, '52000004', 'Préstamo CaixaBank ...0707, recibo', null, null),
    ('C', 744, '2026-10-03', -572.15, '17000000', 'Préstamo CaixaBank ...1565, recibo', null, null),
    ('C', 745, '2026-10-03', 719.50, '43000098', 'Tarjeta, ventas del 02/10', null, null),
    ('C', 746, '2026-10-03', -6.92, '62600000', 'Comisión de tarjeta, ventas del 02/10', null, null),
    ('C', 747, '2026-10-03', -54.45, '62600000', 'Mantenimiento del TPV', null, null),
    ('S', 831, '2026-10-05', 256.91, '40000071', 'Vales de Edenred, menos su comisión', null, null),
    ('S', 832, '2026-10-05', 10.00, '43000098', 'Abono del TPV del Sabadell', null, null),
    ('S', 833, '2026-10-05', -0.02, '62600000', 'Comisión del TPV del Sabadell', null, null),
    ('S', 834, '2026-10-05', 3319.53, '43000003', 'Liquidación de Uber Eats', null, null),
    ('S', 835, '2026-10-05', -1937.42, '47600000', 'Seguros sociales, cuota de la TGSS', null, null),
    ('S', 836, '2026-10-05', 2150.00, '55100000', 'Traspaso propio, cuenta sin identificar', null, null),
    ('S', 837, '2026-10-05', 720.00, '57200001', 'Traspaso entre cuentas propias', null, 748),
    ('S', 838, '2026-10-06', -51.80, '41000013', null, '2610C00570658', null),
    ('S', 839, '2026-10-06', -159.54, '40000066', null, null, null),
    ('S', 840, '2026-10-06', -153.85, '40000127', null, 'INV-47038', null),
    ('S', 841, '2026-10-06', -3500.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 842, '2026-10-06', 403.36, '43000011', 'Liquidación de Cheerfy', null, null),
    ('S', 843, '2026-10-06', -127.84, '40000015', null, null, null),
    ('S', 844, '2026-10-06', -216.11, '55500000', 'Compra con tarjeta, falta la factura', null, null),
    ('C', 749, '2026-10-06', 989.05, '43000098', 'Tarjeta, ventas del 05/10', null, null),
    ('C', 750, '2026-10-06', -10.93, '62600000', 'Comisión de tarjeta, ventas del 05/10', null, null),
    ('S', 845, '2026-10-07', -48.09, '40000186', null, null, null),
    ('S', 846, '2026-10-07', -600.00, '57000000', 'Retirada de efectivo', null, null),
    ('C', 751, '2026-10-07', 479.00, '43000098', 'Tarjeta, ventas del 06/10', null, null),
    ('C', 752, '2026-10-07', -4.80, '62600000', 'Comisión de tarjeta, ventas del 06/10', null, null),
    ('S', 847, '2026-10-08', -73.70, '40000120', null, null, null),
    ('C', 753, '2026-10-08', 627.95, '43000098', 'Tarjeta, ventas del 07/10', null, null),
    ('C', 754, '2026-10-08', -5.28, '62600000', 'Comisión de tarjeta, ventas del 07/10', null, null),
    ('S', 848, '2026-10-09', -236.39, '40000074', null, 'SINES2609727', null),
    ('S', 849, '2026-10-09', 2410.00, '57200001', 'Traspaso entre cuentas propias', null, 757),
    ('S', 850, '2026-10-09', -1500.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 851, '2026-10-09', -600.00, '57000000', 'Retirada de efectivo', null, null),
    ('C', 755, '2026-10-09', 341.50, '43000098', 'Tarjeta, ventas del 08/10', null, null),
    ('C', 756, '2026-10-09', -2.75, '62600000', 'Comisión de tarjeta, ventas del 08/10', null, null),
    ('C', 758, '2026-10-11', 1000.00, '57200004', 'Traspaso desde la CaixaBank 3856', null, null),
    ('C', 759, '2026-10-11', -1000.00, '55100000', 'Traspaso entre cuentas propias', null, null),
    ('S', 852, '2026-10-13', -275.00, '55500000', 'Transferencia a persona sin identificar', null, null),
    ('S', 853, '2026-10-13', -138.00, '40000091', null, null, null),
    ('S', 854, '2026-10-13', -600.00, '57000000', 'Retirada de efectivo', null, null),
    ('S', 855, '2026-10-13', 1000.00, '55100000', 'Traspaso entre cuentas propias', null, null),
    ('S', 856, '2026-10-13', -766.53, '46500000', 'Nómina, trabajador 4', null, null),
    ('S', 857, '2026-10-13', -35.24, '46500000', 'Nómina, trabajador 2', null, null),
    ('S', 858, '2026-10-13', 739.05, '43000000', 'Liquidación de Too Good To Go', null, null),
    ('S', 859, '2026-10-13', 2450.66, '43000003', 'Liquidación de Uber Eats', null, null),
    ('S', 860, '2026-10-13', -236.64, '40000019', null, null, null),
    ('S', 861, '2026-10-13', -141.81, '40000159', null, 'es-I-000523816', null),
    ('S', 862, '2026-10-13', -146.84, '62500000', 'Seguro, recibo mensual', null, null),
    ('S', 863, '2026-10-13', -628.60, '40000119', null, null, null),
    ('S', 864, '2026-10-13', 3300.00, '55100000', 'Traspaso propio, cuenta sin identificar', null, null),
    ('S', 865, '2026-10-13', 962.00, '57200001', 'Traspaso entre cuentas propias', null, 762),
    ('S', 866, '2026-10-13', 521.22, '43000011', 'Liquidación de Cheerfy', null, null),
    ('S', 867, '2026-10-13', -2600.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('C', 760, '2026-10-13', 965.20, '43000098', 'Tarjeta, ventas del 12/10', null, null),
    ('C', 761, '2026-10-13', -7.42, '62600000', 'Comisión de tarjeta, ventas del 12/10', null, null),
    ('S', 868, '2026-10-14', -650.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 869, '2026-10-14', -600.00, '57000000', 'Retirada de efectivo', null, null),
    ('C', 763, '2026-10-14', 533.30, '43000098', 'Tarjeta, ventas del 13/10', null, null),
    ('C', 764, '2026-10-14', -5.83, '62600000', 'Comisión de tarjeta, ventas del 13/10', null, null),
    ('S', 870, '2026-10-15', -8.00, '40000120', null, null, null),
    ('C', 765, '2026-10-15', 283.95, '43000098', 'Tarjeta, ventas del 14/10', null, null),
    ('C', 766, '2026-10-15', -4.10, '62600000', 'Comisión de tarjeta, ventas del 14/10', null, null),
    ('S', 871, '2026-10-16', -144.04, '40000092', null, '26/6049', null),
    ('S', 872, '2026-10-16', 42.80, '43000098', 'Abono del TPV del Sabadell', null, null),
    ('S', 873, '2026-10-16', -0.17, '62600000', 'Comisión del TPV del Sabadell', null, null),
    ('S', 874, '2026-10-16', 1189.00, '57200001', 'Traspaso entre cuentas propias', null, 769),
    ('C', 767, '2026-10-16', 384.90, '43000098', 'Tarjeta, ventas del 15/10', null, null),
    ('C', 768, '2026-10-16', -3.17, '62600000', 'Comisión de tarjeta, ventas del 15/10', null, null),
    ('S', 875, '2026-10-19', -848.00, '40000197', null, 'DFB_63', null),
    ('S', 876, '2026-10-19', -1200.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 877, '2026-10-19', 700.51, '40000100', null, '261009938000008', null),
    ('S', 878, '2026-10-19', -728.06, '41000035', null, 'VIS-SCV-2026/059582', null),
    ('S', 879, '2026-10-19', 6618.05, '43000002', 'Liquidación de Glovo', null, null),
    ('S', 880, '2026-10-19', 3040.68, '43000003', 'Liquidación de Uber Eats', null, null),
    ('S', 881, '2026-10-19', 2450.00, '55100000', 'Traspaso propio, cuenta sin identificar', null, null),
    ('S', 882, '2026-10-19', -224.97, '40000183', null, null, null),
    ('S', 883, '2026-10-19', 835.00, '55500000', 'Transferencia recibida, por identificar', null, null),
    ('S', 884, '2026-10-19', -301.08, '41000001', null, null, null),
    ('S', 885, '2026-10-20', -30.00, '62900000', 'Asociación de comerciantes, cuota', null, null),
    ('S', 886, '2026-10-20', -3500.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 887, '2026-10-20', 486.95, '43000011', 'Liquidación de Cheerfy', null, null),
    ('S', 888, '2026-10-20', 54.62, '43000004', 'Liquidación de Just Eat', null, null),
    ('S', 889, '2026-10-20', -570.00, '47510000', 'Modelo 115 del 3T', null, null),
    ('S', 890, '2026-10-20', -1168.81, '47510001', 'Modelo 111 del 3T', null, null),
    ('S', 891, '2026-10-20', -2325.72, '47300000', 'Modelo 202, pago a cuenta', null, null),
    ('C', 770, '2026-10-20', 505.75, '43000098', 'Tarjeta, ventas del 19/10', null, null),
    ('C', 771, '2026-10-20', -5.75, '62600000', 'Comisión de tarjeta, ventas del 19/10', null, null),
    ('S', 892, '2026-10-21', -264.77, '40000019', null, null, null),
    ('S', 893, '2026-10-21', -114.31, '40000015', null, null, null),
    ('C', 772, '2026-10-21', 398.15, '43000098', 'Tarjeta, ventas del 20/10', null, null),
    ('C', 773, '2026-10-21', -4.95, '62600000', 'Comisión de tarjeta, ventas del 20/10', null, null),
    ('C', 774, '2026-10-22', 403.15, '43000098', 'Tarjeta, ventas del 21/10', null, null),
    ('C', 775, '2026-10-22', -5.01, '62600000', 'Comisión de tarjeta, ventas del 21/10', null, null),
    ('S', 894, '2026-10-23', 64.20, '43000098', 'Abono del TPV del Sabadell', null, null),
    ('S', 895, '2026-10-23', -0.26, '62600000', 'Comisión del TPV del Sabadell', null, null),
    ('S', 896, '2026-10-23', -185.06, '62500001', 'Seguro de vida, recibo', null, null),
    ('C', 776, '2026-10-23', 253.85, '43000098', 'Tarjeta, ventas del 22/10', null, null),
    ('C', 777, '2026-10-23', -3.26, '62600000', 'Comisión de tarjeta, ventas del 22/10', null, null),
    ('S', 897, '2026-10-26', 2777.87, '43000003', 'Liquidación de Uber Eats', null, null),
    ('S', 898, '2026-10-26', -8277.17, '40000142', null, null, null),
    ('S', 899, '2026-10-26', -500.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 900, '2026-10-26', -500.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 901, '2026-10-26', 1540.00, '57200001', 'Traspaso entre cuentas propias', null, 778),
    ('S', 902, '2026-10-27', 3000.00, '55100000', 'Traspaso propio, cuenta sin identificar', null, null),
    ('S', 903, '2026-10-27', 527.10, '43000011', 'Liquidación de Cheerfy', null, null),
    ('C', 779, '2026-10-27', 445.90, '43000098', 'Tarjeta, ventas del 26/10', null, null),
    ('C', 780, '2026-10-27', -2.99, '62600000', 'Comisión de tarjeta, ventas del 26/10', null, null),
    ('S', 904, '2026-10-28', -371.66, '40000019', null, null, null),
    ('S', 905, '2026-10-28', -685.74, '40000119', null, null, null),
    ('S', 906, '2026-10-28', -2500.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 907, '2026-10-28', -410.18, '40000096', 'Recibo de Glovo', null, null),
    ('S', 908, '2026-10-28', -587.25, '40000167', null, null, null),
    ('C', 781, '2026-10-28', 645.20, '43000098', 'Tarjeta, ventas del 27/10', null, null),
    ('C', 782, '2026-10-28', -4.47, '62600000', 'Comisión de tarjeta, ventas del 27/10', null, null),
    ('S', 909, '2026-10-29', -119.79, '40000052', null, 'FM26/3055', null),
    ('S', 910, '2026-10-29', -63.60, '40000120', null, 'YI26-013616812', null),
    ('S', 911, '2026-10-29', 1800.00, '57200001', 'Traspaso entre cuentas propias', null, 785),
    ('S', 912, '2026-10-29', -905.58, '40000163', null, '@26047227', null),
    ('S', 913, '2026-10-29', -1600.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('C', 783, '2026-10-29', 719.90, '43000098', 'Tarjeta, ventas del 28/10', null, null),
    ('C', 784, '2026-10-29', -6.13, '62600000', 'Comisión de tarjeta, ventas del 28/10', null, null),
    ('S', 914, '2026-10-30', -195.00, '17000002', 'Préstamo Sabadell ...7032, cuota', null, null),
    ('C', 786, '2026-10-30', 401.05, '43000098', 'Tarjeta, ventas del 29/10', null, null),
    ('C', 787, '2026-10-30', -3.16, '62600000', 'Comisión de tarjeta, ventas del 29/10', null, null),
    ('S', 915, '2026-10-31', -70.18, '62600000', 'Intereses y comisiones de la cuenta', null, null),
    ('C', 788, '2026-11-01', -397.96, '52000004', 'Préstamo CaixaBank ...7070, recibo', null, null),
    ('C', 789, '2026-11-01', 2.79, '76900000', 'Bonificación multidivisa del TPV', null, null),
    ('S', 916, '2026-11-02', 2152.90, '43000003', 'Liquidación de Uber Eats', null, null),
    ('S', 917, '2026-11-02', -373.08, '17000002', 'Préstamo Sabadell ...7032, cuota', null, null),
    ('S', 918, '2026-11-02', -444.86, '40000135', null, null, null),
    ('S', 919, '2026-11-02', -791.91, '55500000', 'Renting Kinto, falta la factura', null, null),
    ('S', 920, '2026-11-03', 438.31, '40000071', 'Vales de Edenred, menos su comisión', null, null),
    ('S', 921, '2026-11-03', -70.78, '40000100', null, '261009151000004', null),
    ('S', 922, '2026-11-03', 549.70, '43000011', 'Liquidación de Cheerfy', null, null),
    ('S', 923, '2026-11-03', 644.97, '43000004', 'Liquidación de Just Eat', null, null),
    ('C', 790, '2026-11-03', 1034.84, '43000098', 'Tarjeta, ventas del 02/11', null, null),
    ('C', 791, '2026-11-03', -6.20, '62600000', 'Comisión de tarjeta, ventas del 02/11', null, null),
    ('C', 792, '2026-11-03', -54.45, '62600000', 'Mantenimiento del TPV', null, null),
    ('S', 924, '2026-11-04', 6320.99, '43000002', 'Liquidación de Glovo', null, null),
    ('S', 925, '2026-11-04', -2783.18, '47600000', 'Seguros sociales, cuota de la TGSS', null, null),
    ('S', 926, '2026-11-04', 2550.00, '55100000', 'Traspaso propio, cuenta sin identificar', null, null),
    ('S', 927, '2026-11-04', -1550.40, '46500000', 'Nómina, trabajador 1', null, null),
    ('S', 928, '2026-11-04', -1452.66, '46500000', 'Nómina, trabajador 2', null, null),
    ('S', 929, '2026-11-04', -1045.28, '46500000', 'Nómina, trabajador 4', null, null),
    ('S', 930, '2026-11-04', -764.20, '46500000', 'Nómina, trabajador 5', null, null),
    ('S', 931, '2026-11-04', -1045.28, '46500000', 'Nómina, trabajador 3', null, null),
    ('S', 932, '2026-11-04', -2100.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('C', 793, '2026-11-04', 390.60, '43000098', 'Tarjeta, ventas del 03/11', null, null),
    ('C', 794, '2026-11-04', -4.11, '62600000', 'Comisión de tarjeta, ventas del 03/11', null, null),
    ('S', 933, '2026-11-05', 1025.60, '40000100', null, '261009983000009+261009951000001', null),
    ('C', 795, '2026-11-05', 168.60, '43000098', 'Tarjeta, ventas del 04/11', null, null),
    ('C', 796, '2026-11-05', -1.23, '62600000', 'Comisión de tarjeta, ventas del 04/11', null, null),
    ('S', 934, '2026-11-06', -51.80, '41000013', null, '2611C00603971', null),
    ('C', 797, '2026-11-06', -247.52, '62500000', 'Seguros, recibo agrupado MyBox', null, null),
    ('C', 798, '2026-11-06', 207.85, '43000098', 'Tarjeta, ventas del 05/11', null, null),
    ('C', 799, '2026-11-06', -1.67, '62600000', 'Comisión de tarjeta, ventas del 05/11', null, null),
    ('C', 800, '2026-11-06', -1000.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('C', 801, '2026-11-07', -489.50, '52000004', 'Préstamo CaixaBank ...7070, recibo', null, null),
    ('C', 802, '2026-11-07', 558.90, '43000098', 'Tarjeta, ventas del 06/11', null, null),
    ('C', 803, '2026-11-07', -3.71, '62600000', 'Comisión de tarjeta, ventas del 06/11', null, null),
    ('S', 935, '2026-11-09', -151.31, '40000127', null, 'INV-48440', null),
    ('S', 936, '2026-11-09', 38.50, '43000098', 'Abono del TPV del Sabadell', null, null),
    ('S', 937, '2026-11-09', -0.08, '62600000', 'Comisión del TPV del Sabadell', null, null),
    ('S', 938, '2026-11-09', 3239.62, '43000003', 'Liquidación de Uber Eats', null, null),
    ('S', 939, '2026-11-09', -600.00, '57000000', 'Retirada de efectivo', null, null),
    ('C', 804, '2026-11-09', -528.67, '52000004', 'Préstamo CaixaBank ...0707, recibo', null, null),
    ('S', 940, '2026-11-10', -73.70, '40000120', null, null, null),
    ('S', 941, '2026-11-10', -236.39, '40000074', null, 'SINES2610320', null),
    ('S', 942, '2026-11-10', -138.00, '40000091', null, null, null),
    ('S', 943, '2026-11-10', 777.21, '43000014', 'Liquidación de Too Good To Go', null, null),
    ('S', 944, '2026-11-10', 335.83, '43000011', 'Liquidación de Cheerfy', null, null),
    ('C', 805, '2026-11-10', 830.73, '43000098', 'Tarjeta, ventas del 09/11', null, null),
    ('C', 806, '2026-11-10', -5.84, '62600000', 'Comisión de tarjeta, ventas del 09/11', null, null),
    ('S', 945, '2026-11-11', -160.20, '40000159', null, 'es-I-000532591', null),
    ('C', 807, '2026-11-11', -614.72, '17000000', 'Préstamo CaixaBank ...1565, recibo', null, null),
    ('C', 808, '2026-11-11', 664.20, '43000098', 'Tarjeta, ventas del 10/11', null, null),
    ('C', 809, '2026-11-11', -5.18, '62600000', 'Comisión de tarjeta, ventas del 10/11', null, null),
    ('S', 946, '2026-11-12', -32.60, '55500000', 'Recibo de GoCardless, por identificar', null, null),
    ('S', 947, '2026-11-12', -146.84, '62500000', 'Seguro, recibo mensual', null, null),
    ('S', 948, '2026-11-12', -8.00, '40000120', null, null, null),
    ('S', 949, '2026-11-12', 1020.00, '57200001', 'Traspaso entre cuentas propias', null, 812),
    ('S', 950, '2026-11-12', 1500.00, '55100000', 'Traspaso propio, cuenta sin identificar', null, null),
    ('S', 951, '2026-11-12', -889.80, '40000187', null, null, null),
    ('S', 952, '2026-11-12', -508.01, '40000167', null, 'FV26-017946', null),
    ('C', 810, '2026-11-12', 127.20, '43000098', 'Tarjeta, ventas del 11/11', null, null),
    ('C', 811, '2026-11-12', -1.39, '62600000', 'Comisión de tarjeta, ventas del 11/11', null, null),
    ('S', 953, '2026-11-13', -163.35, '40000066', null, 'CM-2026-111591', null),
    ('C', 813, '2026-11-13', 258.00, '43000098', 'Tarjeta, ventas del 12/11', null, null),
    ('C', 814, '2026-11-13', -2.42, '62600000', 'Comisión de tarjeta, ventas del 12/11', null, null),
    ('S', 954, '2026-11-16', -810.25, '41000035', null, 'VIS-SCV-2026/066191', null),
    ('S', 955, '2026-11-16', 3100.00, '55100000', 'Traspaso propio, cuenta sin identificar', null, null),
    ('S', 956, '2026-11-16', 227.00, '57200001', 'Traspaso entre cuentas propias', null, 815),
    ('S', 957, '2026-11-16', 2455.48, '43000003', 'Liquidación de Uber Eats', null, null),
    ('S', 958, '2026-11-17', -144.04, '40000092', null, '26/6729', null),
    ('S', 959, '2026-11-17', -479.55, '40000174', null, 'MT 26259', null),
    ('S', 960, '2026-11-17', -1080.83, '40000187', null, null, null),
    ('S', 961, '2026-11-17', -1900.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 962, '2026-11-17', 617.92, '43000011', 'Liquidación de Cheerfy', null, null),
    ('S', 963, '2026-11-17', 478.50, '43000004', 'Liquidación de Just Eat', null, null),
    ('C', 816, '2026-11-17', 577.30, '43000098', 'Tarjeta, ventas del 16/11', null, null),
    ('C', 817, '2026-11-17', -6.08, '62600000', 'Comisión de tarjeta, ventas del 16/11', null, null),
    ('S', 964, '2026-11-18', -188.83, '40000019', null, null, null),
    ('S', 965, '2026-11-18', 4.13, '43000098', 'Abono del TPV del Sabadell', null, null),
    ('S', 966, '2026-11-18', -0.02, '62600000', 'Comisión del TPV del Sabadell', null, null),
    ('C', 818, '2026-11-18', 548.90, '43000098', 'Tarjeta, ventas del 17/11', null, null),
    ('C', 819, '2026-11-18', -5.79, '62600000', 'Comisión de tarjeta, ventas del 17/11', null, null),
    ('S', 967, '2026-11-19', 6688.78, '43000002', 'Liquidación de Glovo', null, null),
    ('S', 968, '2026-11-19', -489.84, '41000001', null, null, null),
    ('C', 820, '2026-11-19', 447.20, '43000098', 'Tarjeta, ventas del 18/11', null, null),
    ('C', 821, '2026-11-19', -3.46, '62600000', 'Comisión de tarjeta, ventas del 18/11', null, null),
    ('S', 969, '2026-11-20', -68.86, '40000015', null, null, null),
    ('C', 822, '2026-11-20', 267.40, '43000098', 'Tarjeta, ventas del 19/11', null, null),
    ('C', 823, '2026-11-20', -2.89, '62600000', 'Comisión de tarjeta, ventas del 19/11', null, null),
    ('S', 970, '2026-11-23', 2451.83, '43000003', 'Liquidación de Uber Eats', null, null),
    ('S', 971, '2026-11-23', 1852.00, '57200001', 'Traspaso entre cuentas propias', null, 824),
    ('S', 972, '2026-11-24', -575.63, '40000167', null, 'FV26-018817', null),
    ('S', 973, '2026-11-24', 2000.00, '55100000', 'Traspaso propio, cuenta sin identificar', null, null),
    ('S', 974, '2026-11-24', 141.05, '43000011', 'Liquidación de Cheerfy', null, null),
    ('C', 825, '2026-11-24', 509.05, '43000098', 'Tarjeta, ventas del 23/11', null, null),
    ('C', 826, '2026-11-24', -3.41, '62600000', 'Comisión de tarjeta, ventas del 23/11', null, null),
    ('S', 975, '2026-11-25', -8461.86, '40000142', null, '2626703', null),
    ('S', 976, '2026-11-25', 288.80, '43000004', 'Liquidación de Just Eat', null, null),
    ('S', 977, '2026-11-25', -2000.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('C', 827, '2026-11-25', 161.55, '43000098', 'Tarjeta, ventas del 24/11', null, null),
    ('C', 828, '2026-11-25', -1.61, '62600000', 'Comisión de tarjeta, ventas del 24/11', null, null),
    ('C', 829, '2026-11-26', 285.18, '43000098', 'Tarjeta, ventas del 25/11', null, null),
    ('C', 830, '2026-11-26', -2.24, '62600000', 'Comisión de tarjeta, ventas del 25/11', null, null),
    ('S', 978, '2026-11-27', -89.20, '55500000', 'Ingreso a Hacienda fuera de plazo', null, null),
    ('S', 979, '2026-11-27', -360.00, '55500000', 'Ingreso a Hacienda fuera de plazo', null, null),
    ('C', 831, '2026-11-27', 612.58, '43000098', 'Tarjeta, ventas del 26/11', null, null),
    ('C', 832, '2026-11-27', -5.37, '62600000', 'Comisión de tarjeta, ventas del 26/11', null, null),
    ('S', 980, '2026-11-30', -63.60, '40000120', null, 'YI26-015062397', null),
    ('S', 981, '2026-11-30', -567.52, '17000002', 'Préstamo Sabadell ...7032, cuota', null, null),
    ('S', 982, '2026-11-30', -3228.55, '47600000', 'Seguros sociales de octubre', null, null),
    ('S', 983, '2026-11-30', 2625.36, '43000003', 'Liquidación de Uber Eats', null, null),
    ('S', 984, '2026-11-30', 1556.00, '57200001', 'Traspaso entre cuentas propias', null, 833),
    ('S', 985, '2026-11-30', -936.00, '40000163', null, '@26053034', null),
    ('S', 986, '2026-11-30', 2600.00, '55100000', 'Traspaso propio, cuenta sin identificar', null, null),
    ('S', 987, '2026-11-30', -67.25, '62600000', 'Intereses y comisiones de la cuenta', null, null),
    ('S', 988, '2026-12-01', -119.79, '40000052', null, 'FM26/3210', null),
    ('S', 989, '2026-12-01', -40.00, '55500000', 'Gestoría de noviembre, falta la factura', null, null),
    ('S', 990, '2026-12-01', -444.86, '40000135', null, null, null),
    ('S', 991, '2026-12-01', 436.77, '43000011', 'Liquidación de Cheerfy', null, null),
    ('C', 834, '2026-12-01', 432.90, '43000098', 'Tarjeta, ventas del 30/11', null, null),
    ('C', 835, '2026-12-01', -4.60, '62600000', 'Comisión de tarjeta, ventas del 30/11', null, null),
    ('C', 836, '2026-12-01', -428.71, '52000004', 'Préstamo CaixaBank ...7070, recibo', null, null),
    ('C', 837, '2026-12-01', 0.39, '76900000', 'Bonificación multidivisa del TPV', null, null),
    ('S', 992, '2026-12-02', -268.47, '40000019', null, '2729640006', null),
    ('S', 993, '2026-12-02', -791.91, '55500000', 'Renting Kinto, falta la factura', null, null),
    ('S', 994, '2026-12-02', 247.47, '43000004', 'Liquidación de Just Eat', null, null),
    ('S', 995, '2026-12-02', -464.52, '40000096', 'Recibo de Glovo', null, null),
    ('C', 838, '2026-12-02', 433.75, '43000098', 'Tarjeta, ventas del 01/12', null, null),
    ('C', 839, '2026-12-02', -4.43, '62600000', 'Comisión de tarjeta, ventas del 01/12', null, null),
    ('S', 996, '2026-12-03', 163.91, '40000071', 'Vales de Edenred, menos su comisión', null, null),
    ('S', 997, '2026-12-03', -108.90, '40000175', null, null, null),
    ('S', 998, '2026-12-03', 5817.26, '43000002', 'Liquidación de Glovo', null, null),
    ('S', 999, '2026-12-03', -205.70, '41000036', null, '551', null),
    ('S', 1000, '2026-12-03', -1550.40, '46500000', 'Nómina, trabajador 1', null, null),
    ('S', 1001, '2026-12-03', -1452.66, '46500000', 'Nómina, trabajador 2', null, null),
    ('S', 1002, '2026-12-03', -1045.28, '46500000', 'Nómina, trabajador 3', null, null),
    ('C', 840, '2026-12-03', -247.52, '62500000', 'Seguros, recibo agrupado MyBox', null, null),
    ('C', 841, '2026-12-03', 301.05, '43000098', 'Tarjeta, ventas del 02/12', null, null),
    ('C', 842, '2026-12-03', -3.02, '62600000', 'Comisión de tarjeta, ventas del 02/12', null, null),
    ('C', 843, '2026-12-03', -54.45, '62600000', 'Mantenimiento del TPV', null, null),
    ('S', 1003, '2026-12-04', -144.28, '40000127', null, 'INV-49859', null),
    ('S', 1004, '2026-12-04', -217.80, '55500000', 'Gestoría de noviembre, falta la factura', null, null),
    ('S', 1005, '2026-12-04', -24.20, '55500000', 'Gestoría de noviembre, falta la factura', null, null),
    ('S', 1006, '2026-12-04', -24.20, '55500000', 'Gestoría de noviembre, falta la factura', null, null),
    ('S', 1007, '2026-12-04', -24.20, '55500000', 'Gestoría de noviembre, falta la factura', null, null),
    ('S', 1008, '2026-12-04', -24.20, '55500000', 'Gestoría de noviembre, falta la factura', null, null),
    ('S', 1009, '2026-12-04', -24.20, '55500000', 'Gestoría de noviembre, falta la factura', null, null),
    ('S', 1010, '2026-12-04', -24.20, '55500000', 'Gestoría de noviembre, falta la factura', null, null),
    ('S', 1011, '2026-12-04', -51.80, '41000013', null, null, null),
    ('S', 1012, '2026-12-04', 1045.28, '55250001', 'Transferencia de Piripiri Prosperidad', null, null),
    ('S', 1013, '2026-12-04', -400.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 1014, '2026-12-04', -5500.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 1015, '2026-12-04', -1045.28, '46500000', 'Nómina, trabajador 4', null, null),
    ('C', 844, '2026-12-04', -425.77, '52000004', 'Préstamo CaixaBank ...7070, recibo', null, null),
    ('C', 845, '2026-12-04', 331.21, '43000098', 'Tarjeta, ventas del 03/12', null, null),
    ('C', 846, '2026-12-04', -2.56, '62600000', 'Comisión de tarjeta, ventas del 03/12', null, null),
    ('C', 847, '2026-12-06', -328.65, '52000004', 'Préstamo CaixaBank ...7070, recibo', null, null),
    ('S', 1016, '2026-12-07', -1045.28, '46500000', 'Nómina, trabajador 3', null, null),
    ('S', 1017, '2026-12-07', -1045.28, '46500000', 'Nómina, trabajador 5', null, null),
    ('S', 1018, '2026-12-07', -750.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 1019, '2026-12-07', -15.55, '40000186', null, null, null),
    ('S', 1020, '2026-12-07', 44.80, '43000098', 'Abono del TPV del Sabadell', null, null),
    ('S', 1021, '2026-12-07', -0.18, '62600000', 'Comisión del TPV del Sabadell', null, null),
    ('S', 1022, '2026-12-07', 2513.83, '43000003', 'Liquidación de Uber Eats', null, null),
    ('S', 1023, '2026-12-08', -236.39, '40000074', null, 'SINES2611250', null),
    ('C', 848, '2026-12-08', 817.45, '43000098', 'Tarjeta, ventas del 07/12', null, null),
    ('C', 849, '2026-12-08', -6.20, '62600000', 'Comisión de tarjeta, ventas del 07/12', null, null),
    ('S', 1024, '2026-12-09', 349.81, '43000011', 'Liquidación de Cheerfy', null, null),
    ('S', 1025, '2026-12-09', -164.08, '40000066', null, 'CM-2026-122631', null),
    ('S', 1026, '2026-12-09', 281.00, '43000004', 'Liquidación de Just Eat', null, null),
    ('S', 1027, '2026-12-09', -2000.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('C', 850, '2026-12-09', 614.05, '43000098', 'Tarjeta, ventas del 08/12', null, null),
    ('C', 851, '2026-12-09', -2.07, '62600000', 'Comisión de tarjeta, ventas del 08/12', null, null),
    ('S', 1028, '2026-12-10', -138.00, '40000091', null, null, null),
    ('S', 1029, '2026-12-10', 745.99, '43000014', 'Liquidación de Too Good To Go', null, null),
    ('S', 1030, '2026-12-10', 2500.00, '55100000', 'Traspaso propio, cuenta sin identificar', null, null),
    ('S', 1031, '2026-12-10', -3000.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('C', 852, '2026-12-10', -231.78, '52000004', 'Préstamo CaixaBank ...0707, recibo', null, null),
    ('C', 853, '2026-12-10', -614.39, '17000000', 'Préstamo CaixaBank ...1565, recibo', null, null),
    ('C', 854, '2026-12-10', 402.65, '43000098', 'Tarjeta, ventas del 09/12', null, null),
    ('C', 855, '2026-12-10', -3.84, '62600000', 'Comisión de tarjeta, ventas del 09/12', null, null),
    ('S', 1032, '2026-12-11', -73.70, '40000120', null, null, null),
    ('S', 1033, '2026-12-11', -127.84, '40000015', null, null, null),
    ('S', 1034, '2026-12-11', -500.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('C', 856, '2026-12-11', 172.50, '43000098', 'Tarjeta, ventas del 10/12', null, null),
    ('C', 857, '2026-12-11', -1.50, '62600000', 'Comisión de tarjeta, ventas del 10/12', null, null),
    ('C', 858, '2026-12-12', 580.20, '43000098', 'Tarjeta, ventas del 11/12', null, null),
    ('C', 859, '2026-12-12', -4.11, '62600000', 'Comisión de tarjeta, ventas del 11/12', null, null),
    ('C', 860, '2026-12-13', 877.76, '43000098', 'Tarjeta, ventas del 12/12', null, null),
    ('C', 861, '2026-12-13', -7.78, '62600000', 'Comisión de tarjeta, ventas del 12/12', null, null),
    ('S', 1035, '2026-12-14', -146.84, '62500000', 'Seguro, recibo mensual', null, null),
    ('S', 1036, '2026-12-14', -134.92, '40000159', null, 'es-I-000541441', null),
    ('S', 1037, '2026-12-14', 3180.68, '43000003', 'Liquidación de Uber Eats', null, null),
    ('S', 1038, '2026-12-14', 2592.00, '57200001', 'Traspaso entre cuentas propias', null, 862),
    ('S', 1039, '2026-12-15', -8.00, '40000120', null, null, null),
    ('S', 1040, '2026-12-15', 1000.00, '55100000', 'Traspaso propio, cuenta sin identificar', null, null),
    ('S', 1041, '2026-12-15', -151.48, '40000183', null, null, null),
    ('S', 1042, '2026-12-15', -314.33, '40000167', null, 'FV26-020242', null),
    ('S', 1043, '2026-12-15', -479.55, '40000174', null, 'MT 26286', null),
    ('S', 1044, '2026-12-15', -2000.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 1045, '2026-12-15', -1500.00, '55200001', 'Transferencia a Piripiri España', null, null),
    ('S', 1046, '2026-12-15', 701.21, '43000011', 'Liquidación de Cheerfy', null, null),
    ('C', 863, '2026-12-15', 549.95, '43000098', 'Tarjeta, ventas del 14/12', null, null),
    ('C', 864, '2026-12-15', -3.94, '62600000', 'Comisión de tarjeta, ventas del 14/12', null, null),
    ('S', 1047, '2026-12-16', -969.67, '41000035', null, 'VIS-SCV-2026/077486', null),
    ('S', 1048, '2026-12-16', 359.59, '43000004', 'Liquidación de Just Eat', null, null),
    ('S', 1049, '2026-12-16', 1100.00, '57200001', 'Traspaso entre cuentas propias', null, 867),
    ('S', 1050, '2026-12-16', -1020.00, '41000018', 'Alquiler, pago a la propiedad', null, null),
    ('S', 1051, '2026-12-16', -1200.00, '41000018', 'Alquiler, pago a la propiedad', null, null),
    ('S', 1052, '2026-12-16', -1050.00, '41000018', 'Alquiler, pago a la propiedad', null, null),
    ('S', 1053, '2026-12-16', -1250.00, '41000018', 'Alquiler, pago a la propiedad', null, null),
    ('C', 865, '2026-12-16', 558.85, '43000098', 'Tarjeta, ventas del 15/12', null, null),
    ('C', 866, '2026-12-16', -5.61, '62600000', 'Comisión de tarjeta, ventas del 15/12', null, null),
    ('S', 1054, '2026-12-17', 6758.56, '43000002', 'Liquidación de Glovo', null, null),
    ('S', 1055, '2026-12-17', -479.55, '40000174', null, 'MT 26347', null),
    ('C', 868, '2026-12-17', 325.90, '43000098', 'Tarjeta, ventas del 16/12', null, null),
    ('C', 869, '2026-12-17', -3.35, '62600000', 'Comisión de tarjeta, ventas del 16/12', null, null),
    ('S', 1056, '2026-12-18', -240.09, '40000019', null, '2730662408', null),
    ('S', 1057, '2026-12-18', -144.04, '40000092', null, '26/7398', null),
    ('C', 870, '2026-12-18', 494.95, '43000098', 'Tarjeta, ventas del 17/12', null, null),
    ('C', 871, '2026-12-18', -4.33, '62600000', 'Comisión de tarjeta, ventas del 17/12', null, null),
    ('S', 1058, '2026-12-21', -2325.72, '47300000', 'Modelo 202, pago a cuenta', null, null),
    ('S', 1059, '2026-12-21', 2588.83, '43000003', 'Liquidación de Uber Eats', null, null),
    ('S', 1060, '2026-12-21', -479.55, '40000174', null, null, null),
    ('S', 1061, '2026-12-22', 1154.00, '57200001', 'Traspaso entre cuentas propias', null, 874),
    ('S', 1062, '2026-12-22', 247.34, '43000011', 'Liquidación de Cheerfy', null, null),
    ('C', 872, '2026-12-22', 343.75, '43000098', 'Tarjeta, ventas del 21/12', null, null),
    ('C', 873, '2026-12-22', -2.74, '62600000', 'Comisión de tarjeta, ventas del 21/12', null, null)
  ) x(a, b, c, d, e, f, g, h);

  select count(*), sum(importe) filter (where banco = 'S'), sum(importe) filter (where banco = 'C') - sum(importe) filter (where linea_par is not null) into v_n, v_x, v_y from _fr_ext;
  if v_n <> 384 or v_x is distinct from 5432.14 or v_y is distinct from -3.32 or (select count(*) from _fr_ext where linea_par is not null) <> 13 then
    raise exception 'Frango · bancos: la lista trae % asientos, Sabadell % y CaixaBank %.', v_n, v_x, v_y;
  end if;

  -- Las facturas de cada pago: aprobadas, sin nada pagado, del proveedor de esa cuenta y por el importe exacto.
  create temp table _fr_fac on commit drop as
  select x.banco, x.linea, x.fecha, x.importe as pago, i.id as factura, i.grand_total as total, i.status, i.account_id
    from _fr_ext x cross join lateral unnest(string_to_array(x.facturas, '+')) n(numero)
    join public.supplier_invoice i on i.company_id = v_e and i.invoice_number = n.numero and i.status in ('aprobada', 'pagada')
   where exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                  where l.entry_id = i.journal_entry_id and a.code = x.cuenta);
  select count(*), count(distinct factura) into v_n, v_nfac from _fr_fac;
  if v_n <> 42 or v_nfac <> 42 or exists (select 1 from _fr_fac where status <> 'aprobada')
     or exists (select 1 from public.supplier_invoice_payment p join _fr_fac k on k.factura = p.invoice_id)
     or exists (select 1 from _fr_ext x left join (select banco, linea, sum(total) t from _fr_fac group by 1, 2) k using (banco, linea)
                 where x.facturas is not null and k.t is distinct from -x.importe) then
    raise exception 'Frango · bancos: las facturas de los pagos no son las 42 medidas (% y %), o alguna ya tiene un pago o no es de ese importe.', v_n, v_nfac;
  end if;

  -- 1 · Un asiento por movimiento. ----------------------------------------------------------------------------------------------
  for r in select * from _fr_ext order by fecha, banco desc, linea loop
    if r.concepto is null then
      select btrim(regexp_replace(name, '^(Proveedores|Acreedores) · ', '')) into v_nombre from public.company_account where company_id = v_e and code = r.cuenta;
      v_concepto := case when r.importe > 0 then 'Devolución de ' || v_nombre when r.facturas is not null then 'Pago fra. ' || r.facturas || ' · ' || v_nombre else 'Pago a ' || v_nombre end;
    else
      v_concepto := r.concepto;
    end if;
    v_lineas := jsonb_build_array(
      jsonb_build_object('cuenta', case r.banco when 'S' then '57200002' else '57200001' end, 'debe', greatest(r.importe, 0), 'haber', greatest(-r.importe, 0), 'comun', true, 'concepto', v_concepto));
    if r.banco = 'S' and r.linea = 753 then
      -- El plazo de Hacienda del 07/09: la deuda aplazada y su interés, que es gasto y pasa al 4T.
      v_lineas := v_lineas || jsonb_build_array(
        jsonb_build_object('cuenta', '47520000', 'debe', 1896.35, 'haber', 0, 'comun', true, 'concepto', v_concepto),
        jsonb_build_object('cuenta', '55500000', 'debe', 85.31, 'haber', 0, 'comun', true, 'concepto', 'Interés del aplazamiento, al 4T'));
    else
      v_lineas := v_lineas || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'cuenta', r.cuenta, 'debe', greatest(-r.importe, 0), 'haber', greatest(r.importe, 0), 'comun', true, 'concepto', v_concepto,
        'retencion', case r.cuenta when '47510001' then '{"modelo":"111","periodo":"2026-3T"}'::jsonb when '47510000' then '{"modelo":"115","periodo":"2026-3T"}'::jsonb end)));
    end if;
    v_entry := (public._journal_entry_proponer(v_e,
      jsonb_strip_nulls(jsonb_build_object('fecha', r.fecha, 'series', 3, 'concepto', v_concepto, 'source_type', 'manual', 'confianza', 'seguro', 'documento', r.facturas,
        'porque', v_porque || format('Extracto de %s, línea %s', case r.banco when 'S' then 'Sabadell' else 'CaixaBank' end, r.linea)
                  || coalesce(format(', y de CaixaBank, línea %s', r.linea_par), '') || '.', 'razones', '[]'::jsonb)),
      v_lineas, '{}'::jsonb, v_quien, null) ->> 'id')::uuid;
    perform public._journal_entry_validar(v_entry, v_quien);
    insert into public.conta_respaldo_3870ds_frango (que, banco, linea, linea_par, importe, facturas, entry_id)
    values ('banco', r.banco, r.linea, r.linea_par, r.importe, r.facturas, v_entry);

    -- Su factura, pagada con este asiento.
    for f in select * from _fr_fac k where k.banco = r.banco and k.linea = r.linea loop
      v_metodo := case when r.cuenta in ('40000163', '40000167', '40000174', '40000197', '41000036') or r.importe > 0 then 'transfer' else 'direct_debit' end;
      insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, entry_id, created_by_name)
      values (f.account_id, v_e, f.factura, r.fecha, f.total, v_metodo, v_entry, v_quien);
      perform public._mark_supplier_invoice_paid_nucleo(f.factura, r.fecha, v_metodo, v_quien);
      update public.supplier_invoice set payment_entry_id = v_entry where id = f.factura and payment_entry_id is null;
    end loop;
  end loop;

  -- 2 · El gasto de septiembre, en el 4T. -----------------------------------------------------------------------------------------
  v_entry := (public._journal_entry_proponer(v_e,
    jsonb_build_object('fecha', '2026-10-01', 'series', 4, 'concepto', 'Intereses y comisiones de septiembre', 'source_type', 'manual', 'confianza', 'seguro',
                       'porque', v_porque || 'Lo que afecta a impuestos, con fecha del 4T: el interés del aplazamiento del 07/09 y las comisiones de tarjeta del 29 y el 30/09.', 'razones', '[]'::jsonb),
    jsonb_build_array(
      jsonb_build_object('cuenta', '55500000', 'debe', 0, 'haber', 91.42, 'comun', true, 'concepto', 'Intereses y comisiones de septiembre'),
      jsonb_build_object('cuenta', '66200000', 'debe', 85.31, 'haber', 0, 'comun', true, 'concepto', 'Interés del aplazamiento, plazo del 07/09'),
      jsonb_build_object('cuenta', '62600000', 'debe', 6.11, 'haber', 0, 'comun', true, 'concepto', 'Comisiones de tarjeta del 29 y 30/09')),
    '{}'::jsonb, v_quien, null) ->> 'id')::uuid;
  perform public._journal_entry_validar(v_entry, v_quien);
  insert into public.conta_respaldo_3870ds_frango (que, importe, entry_id) values ('gasto', 91.42, v_entry);

  -- 3 · La nómina de octubre. ------------------------------------------------------------------------------------------------------
  v_entry := (public._journal_entry_proponer(v_e,
    jsonb_build_object('fecha', '2026-10-31', 'series', 9, 'concepto', 'Nóminas de octubre de 2026', 'source_type', 'payroll', 'confianza', 'seguro',
                       'porque', v_porque || 'Las cifras de la otra gestoría (su asiento 9/18), comprobadas con lo pagado a la Seguridad Social el 30/11.', 'razones', '[]'::jsonb),
    jsonb_build_array(
      jsonb_build_object('cuenta', '64000000', 'debe', 8353.23, 'haber', 0, 'comun', true, 'concepto', 'Nóminas de octubre de 2026'),
      jsonb_build_object('cuenta', '64200000', 'debe', 2685.58, 'haber', 0, 'comun', true, 'concepto', 'Seguridad Social de la empresa, octubre'),
      jsonb_build_object('cuenta', '47600000', 'debe', 0, 'haber', 542.99, 'comun', true, 'concepto', 'Seguridad Social del trabajador, octubre'),
      jsonb_build_object('cuenta', '47600000', 'debe', 0, 'haber', 2685.58, 'comun', true, 'concepto', 'Seguridad Social de la empresa, octubre'),
      jsonb_build_object('cuenta', '47510001', 'debe', 0, 'haber', 409.68, 'comun', true, 'concepto', 'IRPF de las nóminas de octubre',
                         'retencion', jsonb_build_object('tipo_id', v_trabajo, 'base', 8353.23, 'modelo', '111')),
      jsonb_build_object('cuenta', '46500000', 'debe', 0, 'haber', 7400.56, 'comun', true, 'concepto', 'Líquido de las nóminas de octubre')),
    '{}'::jsonb, v_quien, null) ->> 'id')::uuid;
  perform public._journal_entry_validar(v_entry, v_quien);
  insert into public.conta_respaldo_3870ds_frango (que, importe, entry_id) values ('nomina', 8353.23, v_entry);

  -- Lo que ha salido. --------------------------------------------------------------------------------------------------------------
  select count(*) into v_n from public.conta_respaldo_3870ds_frango b join public.journal_entry e on e.id = b.entry_id and e.status = 'validado' and e.company_id = v_e;
  if v_n <> 386 then raise exception 'Frango · bancos: salen % asientos validados y no 386.', v_n; end if;
  -- Los dos bancos, iguales que el extracto a cada fin de mes y el 22/12.
  for r in
    select z.dia, z.cuenta, z.saldo, (select sum(l.debit - l.credit) from public.journal_line l join public.journal_entry e on e.id = l.entry_id and e.status = 'validado'
                                        join public.company_account a on a.id = l.company_account_id where e.company_id = v_e and a.code = z.cuenta and e.entry_date <= z.dia) as libros
      from (values (date '2026-08-31', '57200002', -14394.94), (date '2026-09-30', '57200002', -20040.40), (date '2026-10-31', '57200002', -20068.65),
                   (date '2026-11-30', '57200002', -9481.71), (date '2026-12-22', '57200002', -12640.27),
                   (date '2026-08-31', '57200001', 1.92), (date '2026-09-30', '57200001', 3.48), (date '2026-10-31', '57200001', 397.96),
                   (date '2026-11-30', '57200001', 0.41), (date '2026-12-22', '57200001', 0.37)) z(dia, cuenta, saldo)
  loop
    if r.libros is distinct from r.saldo then raise exception 'Frango · bancos: la % queda en % el % y el banco dice %.', r.cuenta, r.libros, to_char(r.dia, 'DD/MM'), r.saldo; end if;
  end loop;
  -- Nada de esto en un gasto, un ingreso o el IVA antes del 01/10. Y las 42 facturas, pagadas.
  if exists (select 1 from public.conta_respaldo_3870ds_frango b join public.journal_entry e on e.id = b.entry_id join public.journal_line l on l.entry_id = e.id
               join public.company_account a on a.id = l.company_account_id
              where (e.entry_date < date '2026-10-01' and a.code ~ '^[67]') or a.code like '472%' or a.code like '477%' or l.vat_book is not null) then
    raise exception 'Frango · bancos: hay gasto o ingreso antes de octubre, o IVA.';
  end if;
  select count(*) into v_n from public.supplier_invoice i join _fr_fac k on k.factura = i.id where i.status = 'pagada' and i.paid_at = k.fecha;
  if v_n <> 42 then raise exception 'Frango · bancos: quedan pagadas % facturas y no 42.', v_n; end if;
  raise notice 'Frango · bancos: 384 asientos de banco, el gasto de septiembre (91,42) y la nómina de octubre; 42 facturas pagadas.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
