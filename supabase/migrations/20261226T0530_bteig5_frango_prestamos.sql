-- supabase/migrations/20261226T0530_bteig5_frango_prestamos.sql
--
-- FRANGO 2026 · BLOQUE 7: LOS PRÉSTAMOS. Solo la empresa bd73d3ae-… (1557 en ERP10).
-- Julio, 23/12 16:22: contabilidad «perfecta y sin fisuras»; lo que afecte a impuesto, solo con fecha del 4T; lo que no, en su fecha real. 26/12: «avanza al
-- máximo que puedas de frango».
--
-- Las cuotas estaban ENTERAS en la deuda y el préstamo de marzo, en la cuenta de los socios. El cuadro del banco no ha llegado: se rehace con lo que el propio
-- banco ha cobrado (cuota constante, interés = capital pendiente × tipo / 12, redondeado) y casa AL CÉNTIMO con todo lo que hay para comprobarlo:
--   A · CaixaBank ...1565   35.000,00 el 12/06/2025 · 5,50 % · 72 cuotas de 571,83. Las 8 cuotas de enero a agosto de 2026 que la otra gestoría separó (150,90, 148,97,
--                           147,03, 145,09, 143,13, 141,17, 139,19 y 137,21) y los 100,21 del primer tramo (19 días) son los de este cuadro.
--   B · Sabadell ...7032    30.000,00 el 13/03/2026 · 5,10 % · 60 cuotas de 567,52. Los 72,25 del 31/03 (17 días) y los 125,63 de mayo son los de este cuadro.
--   C · CaixaBank ...0707   29.900,00 el 31/07/2026 · 9,50 % · 24 cuotas de 1.372,84. Los 7,78 del 01/08 (1 día) y la cuota son los de este cuadro; ningún otro tipo
--                           con dos decimales y plazo hasta 240 meses da esa cuota.
-- Lo cobrado por encima de la cuota (recibos pagados tarde) es demora y comisión del banco: a la 66900000.
--
-- Qué hace: 14 asientos nuevos.
--   1        13/03  el préstamo B, de la cuenta de los socios (55100000, asiento 3/488) a la deuda. No toca resultado: en su fecha real.
--   2 a 6    01/10  lo de enero a septiembre que es gasto, con fecha del 4T: el interés de A (septiembre), B (marzo a septiembre) y C (agosto y septiembre); el interés
--                   de 2025 de A, que la otra gestoría descontó de la deuda, a reservas (error de otro año; 2025 no se toca); y los intereses de 2026 que estaban en la
--                   cuenta de empresas del grupo (66200000), a la de bancos (66230000) y, los del aplazamiento de Hacienda, a la 66900000.
--   7 a 14          octubre a diciembre: el interés de cada cuota, el día que se acabó de pagar.
-- La deuda queda: A 27.743,57 · B 26.427,03 · C 25.301,22 = 79.471,82. (El recibo de agosto de A fue de 571,82: de ahí el céntimo con el cuadro.)
-- El paso a corto plazo y el interés corrido al 31/12 son del cierre (bloque 8).
--
-- PARA, sin tocar nada, si los saldos no son los medidos el 26/12 o si lo que queda no es lo de arriba.
--
-- autorizo: 20261226T0530_bteig5_frango_prestamos.sql (Julio, 23/12 16:22 y 26/12; 19/12 17:58: los hilos aplican solos).
-- destruye: nada. Asientos nuevos, con su registro (conta_respaldo_bteig5_frango). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace con otro asiento.

create table if not exists public.conta_respaldo_bteig5_frango (
  asiento   int primary key,
  que       text not null,
  entry_id  uuid not null,
  creado_en timestamptz not null default now()
);
comment on table public.conta_respaldo_bteig5_frango is
  'Frango 2026 · bloque 7, préstamos (26/12): qué asiento es cada uno. Se puede borrar cuando las cuentas de 2026 estén depositadas.';
alter table public.conta_respaldo_bteig5_frango enable row level security;
revoke all on public.conta_respaldo_bteig5_frango from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e      constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_quien  constant text := 'Claude (encargo de Julio, 26/12)';
  v_antes  constant text := '11300000 -102079.87 · 17000000 -26349.29 · 17000001 144.80 · 17000002 4416.37 · 17000004 -29900.00 · 52000000 72.25 · 52000004 5584.50 · 66200000 1813.66 · 66230000 606.70';
  v_despues constant text := '11300000 -101196.52 · 17000000 -27743.57 · 17000001 0.00 · 17000002 -26427.03 · 17000004 -25301.22 · 52000000 0.00 · 52000004 0.00 · 66200000 0.00 · 66230000 4228.08 · 66900000 749.38';
  v_txt text; v_n int; v_entry uuid; v_lineas jsonb; r record;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'Frango · préstamos: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_bteig5_frango) then raise exception 'Frango · préstamos: ya están apuntados. No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- LA GUARDA: los saldos medidos, y que el abono de los 30.000,00 siga en la cuenta de los socios y en ninguna deuda. ------------------------
  select string_agg(code || ' ' || s, ' · ' order by code) into v_txt from (
    select a.code, sum(l.debit - l.credit)::numeric(14,2) s from public.journal_line l join public.journal_entry e on e.id = l.entry_id and e.status = 'validado'
      join public.company_account a on a.id = l.company_account_id
     where e.company_id = v_e and a.code in ('11300000','17000000','17000001','17000002','17000004','52000000','52000004','66200000','66230000','66900000') group by 1) x;
  if v_txt is distinct from v_antes then raise exception 'Frango · préstamos: los saldos no son los del 26/12: %', v_txt; end if;
  select count(*) into v_n from public.journal_line l join public.journal_entry e on e.id = l.entry_id and e.status <> 'anulado' join public.company_account a on a.id = l.company_account_id
   where e.company_id = v_e and e.entry_date between date '2026-03-01' and date '2026-12-31' and l.credit = 30000 and (a.code = '55100000' or a.code ~ '^(17|52)');
  if v_n <> 1 then raise exception 'Frango · préstamos: el abono de 30.000,00 no está una sola vez (%).', v_n; end if;

  -- LOS ASIENTOS: número, fecha, concepto, por qué, cuenta, debe, haber, concepto de la línea. --------------------------------------------------
  create temp table _fr_cab (n int primary key, fecha date, concepto text, porque text) on commit drop;
  insert into _fr_cab values
    (1,  '2026-03-13', 'Préstamo Sabadell ...7032, a la deuda', 'El banco abonó 30.000,00 el 13/03/2026 («abono disposición n.8078927032») y se apuntaron en la cuenta de los socios (3/488). Es deuda con el banco.'),
    (2,  '2026-10-01', 'Préstamo CaixaBank ...1565, interés de septiembre', 'La cuota de septiembre (612,95 en dos pagos, 3/2957 y 3/2959) estaba entera en la deuda. Interés 135,22 según el cuadro (5,50 %, cuota 14 de 72); lo que pasa de 571,83 es demora y comisión. Es gasto: con fecha del 4T.'),
    (3,  '2026-10-01', 'Préstamo CaixaBank ...1565, interés de 2025', 'En 2025 las cuotas se descontaron enteras de la deuda: 100,21 del primer tramo y 160,42, 158,53, 156,64, 154,73 y 152,82 de agosto a diciembre. 2025 no se toca: es un error de otro año y va a reservas.'),
    (4,  '2026-10-01', 'Préstamo Sabadell ...7032, intereses de marzo a septiembre', 'Las cuotas estaban enteras en la deuda (menos la de mayo). Según el cuadro (5,10 %): marzo 72,25, abril 127,50, junio 123,75, julio 121,87, agosto 119,97 y septiembre 118,07; y 1,28 de demora de julio. Es gasto: con fecha del 4T.'),
    (5,  '2026-10-01', 'Préstamo CaixaBank ...0707, agosto y septiembre', 'Lo pagado (7,78 y 1.372,84) estaba en otra cuenta que la deuda y sin separar. Según el cuadro (9,50 %): un día de julio 7,78 e interés de septiembre 236,71; capital 1.136,13. Es gasto: con fecha del 4T.'),
    (6,  '2026-10-01', 'Intereses de 2026, a su cuenta', 'Estaban en «Intereses de deudas, empresas del grupo»: 1.278,37 son de los préstamos del banco y 535,29 del aplazamiento de Hacienda (8 plazos, 449,98, y el de septiembre, 85,31). No cambia el resultado.'),
    (7,  '2026-10-03', 'Préstamo CaixaBank ...1565, interés de octubre', 'Recibo del 03/10, 572,15 (3/3135): interés 133,22 (cuota 15 de 72) y 0,32 de demora.'),
    (8,  '2026-10-03', 'Préstamo CaixaBank ...0707, cuota de octubre', 'Recibos del 02 y el 03/10, 1.372,84 (3/3128 y 3/3134): capital 1.145,13 e interés 227,71 (cuota 2 de 24).'),
    (9,  '2026-11-02', 'Préstamo Sabadell ...7032, interés de octubre', 'Recibos del 30/10 y el 02/11, 568,08 (3/3254 y 3/3261): interés 116,16 (cuota 7 de 60) y 0,56 de demora.'),
    (10, '2026-11-09', 'Préstamo CaixaBank ...0707, cuota de noviembre', 'Recibos del 01, el 07 y el 09/11, 1.416,13 (3/3258, 3/3290 y 3/3298): capital 1.154,19, interés 218,65 (cuota 3 de 24) y 43,29 de demora y comisión.'),
    (11, '2026-11-11', 'Préstamo CaixaBank ...1565, interés de noviembre', 'Recibo del 11/11, 614,72 (3/3307): interés 131,21 (cuota 16 de 72) y 42,89 de demora y comisión.'),
    (12, '2026-11-30', 'Préstamo Sabadell ...7032, interés de noviembre', 'Recibo del 30/11, 567,52 (3/3365): interés 114,24 (cuota 8 de 60).'),
    (13, '2026-12-10', 'Préstamo CaixaBank ...0707, cuota de diciembre', 'Recibos del 01, el 04, el 06 y el 10/12, 1.414,91 (3/3378, 3/3410, 3/3413 y 3/3434): capital 1.163,33, interés 209,51 (cuota 4 de 24) y 42,07 de demora y comisión.'),
    (14, '2026-12-10', 'Préstamo CaixaBank ...1565, interés de diciembre', 'Recibo del 10/12, 614,39 (3/3435): interés 129,19 (cuota 17 de 72) y 42,56 de demora y comisión.');
  create temp table _fr_lin (n int, o int, cuenta text, debe numeric(14,2), haber numeric(14,2), concepto text) on commit drop;
  insert into _fr_lin values
    (1, 1, '55100000', 30000, 0, 'Abono del préstamo, no es de los socios (3/488)'),
    (1, 2, '17000002', 0, 30000, 'Préstamo Sabadell ...7032'),
    (2, 1, '17000000', 0, 176.34, 'Cuota de septiembre, lo que no es capital'),
    (2, 2, '66230000', 135.22, 0, 'Interés de septiembre'),
    (2, 3, '66900000', 41.12, 0, 'Demora y comisión de septiembre'),
    (3, 1, '11300000', 883.35, 0, 'Interés de 2025 descontado de la deuda'),
    (3, 2, '17000000', 0, 738.55, 'Cuotas de agosto a diciembre de 2025'),
    (3, 3, '17000001', 0, 144.80, 'Interés del primer tramo y parte de noviembre de 2025'),
    (4, 1, '17000002', 0, 612.44, 'Cuotas de abril y junio a septiembre, lo que no es capital'),
    (4, 2, '52000000', 0, 72.25, 'Primer tramo, marzo (3/490)'),
    (4, 3, '66230000', 683.41, 0, 'Intereses de marzo a septiembre'),
    (4, 4, '66900000', 1.28, 0, 'Demora de julio'),
    (5, 1, '52000004', 0, 1380.62, 'Pagado en agosto y septiembre'),
    (5, 2, '17000004', 1136.13, 0, 'Capital, cuota 1 de 24'),
    (5, 3, '66230000', 244.49, 0, 'Intereses de agosto y septiembre'),
    (6, 1, '66200000', 0, 1813.66, 'Intereses que no son de empresas del grupo'),
    (6, 2, '66230000', 1278.37, 0, 'Intereses de los préstamos del banco'),
    (6, 3, '66900000', 535.29, 0, 'Intereses del aplazamiento de Hacienda'),
    (7, 1, '17000000', 0, 133.54, 'Cuota de octubre, lo que no es capital'),
    (7, 2, '66230000', 133.22, 0, 'Interés de octubre'),
    (7, 3, '66900000', 0.32, 0, 'Demora de octubre'),
    (8, 1, '52000004', 0, 1372.84, 'Pagado en octubre'),
    (8, 2, '17000004', 1145.13, 0, 'Capital, cuota 2 de 24'),
    (8, 3, '66230000', 227.71, 0, 'Interés de octubre'),
    (9, 1, '17000002', 0, 116.72, 'Cuota de octubre, lo que no es capital'),
    (9, 2, '66230000', 116.16, 0, 'Interés de octubre'),
    (9, 3, '66900000', 0.56, 0, 'Demora de octubre'),
    (10, 1, '52000004', 0, 1416.13, 'Pagado en noviembre'),
    (10, 2, '17000004', 1154.19, 0, 'Capital, cuota 3 de 24'),
    (10, 3, '66230000', 218.65, 0, 'Interés de noviembre'),
    (10, 4, '66900000', 43.29, 0, 'Demora y comisión de noviembre'),
    (11, 1, '17000000', 0, 174.10, 'Cuota de noviembre, lo que no es capital'),
    (11, 2, '66230000', 131.21, 0, 'Interés de noviembre'),
    (11, 3, '66900000', 42.89, 0, 'Demora y comisión de noviembre'),
    (12, 1, '17000002', 0, 114.24, 'Cuota de noviembre, lo que no es capital'),
    (12, 2, '66230000', 114.24, 0, 'Interés de noviembre'),
    (13, 1, '52000004', 0, 1414.91, 'Pagado en diciembre'),
    (13, 2, '17000004', 1163.33, 0, 'Capital, cuota 4 de 24'),
    (13, 3, '66230000', 209.51, 0, 'Interés de diciembre'),
    (13, 4, '66900000', 42.07, 0, 'Demora y comisión de diciembre'),
    (14, 1, '17000000', 0, 171.75, 'Cuota de diciembre, lo que no es capital'),
    (14, 2, '66230000', 129.19, 0, 'Interés de diciembre'),
    (14, 3, '66900000', 42.56, 0, 'Demora y comisión de diciembre');

  for r in select * from _fr_cab order by n loop
    select jsonb_agg(jsonb_build_object('cuenta', cuenta, 'debe', debe, 'haber', haber, 'comun', true, 'concepto', concepto) order by o) into v_lineas from _fr_lin where n = r.n;
    v_entry := (public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', r.fecha, 'series', 4, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', r.porque,
        'razones', jsonb_build_array(jsonb_build_object('decision', 'Encargo de Julio: contabilidad de Frango 2026', 'porque', 'Falta el cuadro del banco: se rehace con lo que ha cobrado y casan los intereses que el banco sí separó.'))),
      v_lineas, '{}'::jsonb, v_quien, null) ->> 'id')::uuid;
    if v_entry is null then raise exception 'Frango · préstamos: el asiento % no ha salido.', r.n; end if;
    perform public._journal_entry_validar(v_entry, v_quien);
    insert into public.conta_respaldo_bteig5_frango (asiento, que, entry_id) values (r.n, r.concepto, v_entry);
  end loop;

  -- LO QUE HA SALIDO ----------------------------------------------------------------------------------------------------------------------------
  select string_agg(code || ' ' || s, ' · ' order by code) into v_txt from (
    select a.code, sum(l.debit - l.credit)::numeric(14,2) s from public.journal_line l join public.journal_entry e on e.id = l.entry_id and e.status = 'validado'
      join public.company_account a on a.id = l.company_account_id
     where e.company_id = v_e and a.code in ('11300000','17000000','17000001','17000002','17000004','52000000','52000004','66200000','66230000','66900000') group by 1) x;
  if v_txt is distinct from v_despues then raise exception 'Frango · préstamos: los saldos quedan en %', v_txt; end if;
  if exists (select 1 from public.conta_respaldo_bteig5_frango b join public.journal_entry e on e.id = b.entry_id join public.journal_line l on l.entry_id = e.id
               join public.company_account a on a.id = l.company_account_id where (e.entry_date < date '2026-10-01' and a.code ~ '^[67]') or l.vat_book is not null) then
    raise exception 'Frango · préstamos: hay gasto antes de octubre, o IVA.';
  end if;
  -- Todos saldrían a ERP10, sin nada que los pare.
  select count(*) into v_n from public.conta_respaldo_bteig5_frango b
    join (select p ->> 'entry_id' as id from jsonb_array_elements(public.conta_erp10_por_salir(v_e, date '2026-12-01') -> 'partidas') p where (p ->> 'sale')::boolean) s on s.id = b.entry_id::text;
  if v_n <> 14 then raise exception 'Frango · préstamos: saldrían a ERP10 % asientos y no 14.', v_n; end if;
  raise notice 'Frango · préstamos: 14 asientos. Deuda con los bancos: 27.743,57 + 26.427,03 + 25.301,22 = 79.471,82.';
end $$;

set constraints all immediate;
