-- supabase/migrations/20261218T2300_a4bld9_anu1a_390_desde_los_libros.sql
-- cambia: public.tax_return_check · prueba: supabase/staging/sql/20261218_anu1a_390_prueba.sql
-- cambia: public.tax_return · prueba: supabase/staging/sql/20261218_anu1a_390_prueba.sql
--
-- ANU1a · EL 390 DESDE LOS LIBROS DEL AÑO (autónomos y sociedades), al céntimo como ERP10 (regla 1 de Julio, 18/12).
-- Especificación: ANU1_especificacion.md §1b y §3.3 v2. Prueba de aceptación: el 390 de 2025 de la autónoma (sustitutiva, presentada
-- el 09/06/2026) sale casilla a casilla igual que el PDF con el corte de §1b (emitidas ≤ 896, recibidas ≤ 82) y contando las dos
-- recibidas repetidas de ERP10 (60 = 52 y 62 = 55). 2025 no se recalcula en producción: ya está presentado fuera.
--
-- QUÉ AÑADE (todo nuevo salvo la lista de comprobaciones, que gana tres claves):
--   0. conta_estimacion_erp10_tipo · el TipoFactura de las 94 recibidas de 2025 de la autónoma (ERP10, leídas el 18/12, run 50398836385).
--   1. conta_impuesto_corte · «hasta qué Numero de ERP10 llegaba cada libro cuando se presentó el último 303 del año», y el disparador
--      que la rellena sola al pasar ese 303 a presentado (en Sumied o apuntando el justificante de uno presentado fuera).
--   2. conta_libro_apuntes_anio · los apuntes del año (la unión de los periodos del 303). FUENTE COMÚN del 390 y, en ANU1c, del 347.
--      (Las recibidas sin I.V.A. y los otros gastos con NIF, que solo pide el 347, entran en ANU1c: el 390 no las usa.)
--   3. _conta_390_lineas · los apuntes del año por TRAMO (nunca por factura), con el corte y las autoliquidadas por el TipoFactura.
--   4. conta_impuesto_390_casillas · las casillas del 390 (la tabla casilla a casilla del PDF, no «sumar el 303»).
--   5. conta_impuesto_390_calcular · crea o actualiza el tax_return 390 del año con sus casillas y «Lo comprobado».
-- Nada cambia en el 303 ni en el camino del pedido. Ningún 390 se calcula solo: lo hace una persona con un botón.
-- Vuelta atrás: supabase/vuelta-atras/20261218T2300_a4bld9_anu1a_390_desde_los_libros.down.sql

-- ── 0 · El TipoFactura de ERP10 de las recibidas de 2025 de la autónoma (actividad 2) ───────────────────────────────────
insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura)
select 'f4e8032d-510a-4e57-914c-4b67732d8655', 'dc43e21d-2992-4eb3-a378-c867f86d6644', 2025, 2, n.n, coalesce(v.tf, 1)
  from generate_series(1, 94) n(n)
  left join (values (1, 5), (2, 5), (9, 7), (10, 7), (17, 5), (18, 5), (21, 7), (22, 5), (23, 5), (24, 7), (25, 7), (29, 5), (30, 5), (31, 7),
                    (32, 5), (33, 5), (34, 5), (35, 7), (36, 5), (37, 5), (38, 7), (39, 7), (40, 7), (41, 7), (42, 7), (43, 7), (44, 7),
                    (46, 5), (47, 5), (51, 5), (52, 5), (53, 5), (54, 5), (55, 5), (60, 5), (62, 5), (64, 5), (67, 5), (68, 5), (71, 5),
                    (75, 5), (76, 5), (77, 5), (78, 5), (79, 5), (80, 5)) v(numero, tf)
    on v.numero = n.n
 where exists (select 1 from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')
on conflict (company_id, ejercicio, actividad, numero) do nothing;

-- ── 1 · El corte del año ───────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_impuesto_corte (
  tax_return_id  uuid not null references public.tax_return (id) on delete cascade,
  account_id     uuid not null,
  company_id     uuid not null,
  fiscal_year    int not null,
  libro          text not null check (libro in ('emitida', 'recibida')),
  actividad      int not null check (actividad between 0 and 9999),
  ultimo_numero  int not null,
  momento        timestamptz not null default now(),
  primary key (tax_return_id, libro, actividad)
);
comment on table public.conta_impuesto_corte is
  'ANU1a · Hasta qué Numero de ERP10 llegaba cada libro (emitidas, recibidas; por actividad) cuando se presentó el último 303 del año. El 390 solo cuenta lo que entró en un 303 presentado: lo que llega a ERP10 después (Numero mayor) no entra en el 390 de ese año.';
alter table public.conta_impuesto_corte enable row level security;
revoke all on public.conta_impuesto_corte from public, anon, authenticated;

create or replace function public._conta_impuesto_corte_al_presentar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Solo el último 303 del año (4T, o el mes 12), la primera vez que pasa a presentado. Nunca debe impedir presentar.
  if new.form_code = '303' and new.sequence = 1 and new.period in ('4T', '12')
     and new.status in ('filed', 'booked', 'paid', 'offset', 'refunded')
     and (tg_op = 'INSERT' or old.status not in ('filed', 'booked', 'paid', 'offset', 'refunded')) then
    begin
      insert into public.conta_impuesto_corte (tax_return_id, account_id, company_id, fiscal_year, libro, actividad, ultimo_numero, momento)
      select new.id, new.account_id, new.company_id, new.fiscal_year, x.tipo, x.actividad, max(x.numero), coalesce(new.filed_at, now())
        from public.conta_estimacion_erp10 x
       where x.account_id = new.account_id and x.company_id = new.company_id and x.ejercicio = new.fiscal_year and x.tipo in ('emitida', 'recibida')
       group by x.tipo, x.actividad
      on conflict do nothing;
    exception when others then
      raise warning 'ANU1a: no se pudo apuntar el corte del 390 de %: %', new.fiscal_year, sqlerrm;
    end;
  end if;
  return new;
end $$;
revoke all on function public._conta_impuesto_corte_al_presentar() from public, anon, authenticated;
drop trigger if exists conta_impuesto_corte_al_presentar on public.tax_return;
create trigger conta_impuesto_corte_al_presentar after insert or update of status on public.tax_return
  for each row execute function public._conta_impuesto_corte_al_presentar();

-- ── 2 · La fuente común: los apuntes del año ─────────────────────────────────────────────────────────────────────────
create or replace function public.conta_libro_apuntes_anio(p_company uuid, p_year int)
returns setof public.vat_book_entry
language plpgsql stable security definer set search_path = public as $$
declare v_pers text[];
begin
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, mira sus impuestos.' using errcode = '42501';
  end if;
  v_pers := case when coalesce(public.conta_impuesto_cadencia_de(p_company, '303'), 'quarterly') = 'monthly'
                 then array['01','02','03','04','05','06','07','08','09','10','11','12'] else array['1T','2T','3T','4T'] end;
  return query
  select v.* from unnest(v_pers) p(per) cross join lateral public.conta_impuesto_303_apuntes(p_company, p_year, p.per) v;
end $$;
revoke all on function public.conta_libro_apuntes_anio(uuid, integer) from public, anon;
grant execute on function public.conta_libro_apuntes_anio(uuid, integer) to authenticated;

-- ── 3 · Los apuntes del año, por tramo ───────────────────────────────────────────────────────────────────────────────
-- p_corte: null (sin corte) o {"emitida": {"<actividad>": n, "*": n}, "recibida": {…}, "momento": "…"}.
-- p_repetidas: contar cada Numero de ERP10 aunque dos apunten a la misma recibida (solo para la prueba contra el PDF de 2025,
--              donde ERP10 tenía dos recibidas metidas dos veces; Sumied cuenta cada documento una vez).
-- p_tipos: {"<Numero>": TipoFactura} que sustituye a la tabla (solo para probar sin tocar nada).
-- Devuelve la familia del 390 (dev, intra_serv, intra_bien_inv, isp, isp_inv, dev_mod, ded_int, ded_inv, rect, vol_*), el tipo, la
-- base, la cuota y lo deducible, una fila por tramo, y el documento.
create or replace function public._conta_390_lineas(p_company uuid, p_year int, p_corte jsonb default null, p_repetidas boolean default false, p_tipos jsonb default null)
returns table (fam text, pct numeric, base numeric, cuota numeric, ded numeric, doc uuid, tipo_doc text)
language plpgsql stable security definer set search_path = public as $$
declare v_mom timestamptz := nullif(p_corte ->> 'momento', '')::timestamptz;
begin
  return query
  with ap as (
    select v as v, x.cajas from public.conta_libro_apuntes_anio(p_company, p_year) v cross join lateral public.conta_impuesto_303_cajas(v) x
  ), r as (
    select a.v, a.cajas, k.numero, k.actividad, k.tf
      from ap a
      left join lateral (
        select x.numero, x.actividad,
               case when p_tipos is not null and p_tipos ? x.numero::text then (p_tipos ->> x.numero::text)::int
                    else (select t.tipo_factura from public.conta_estimacion_erp10_tipo t
                           where t.company_id = x.company_id and t.ejercicio = x.ejercicio and t.actividad = x.actividad and t.numero = x.numero) end as tf
          from public.conta_estimacion_erp10 x
         where (a.v).source_type = 'supplier_invoice' and (a.v).id is null and x.company_id = p_company and x.tipo = 'recibida'
           and x.documento_id = (a.v).source_id and x.ejercicio = p_year
         order by x.numero) k on true
  ), r2 as (   -- el corte: lo que entró en un 303 presentado
    select r.* from r
     where p_corte is null or case
       when (r.v).source_type = 'conta_estimacion_emitida' then
         (select e.numero <= coalesce((p_corte -> 'emitida' ->> e.actividad_erp10::text)::int, (p_corte -> 'emitida' ->> '*')::int, 2147483647)
            from public.conta_estimacion_emitida e where e.id = (r.v).source_id)
       when (r.v).source_type = 'supplier_invoice' and (r.v).id is null then
         case when r.numero is not null then r.numero <= coalesce((p_corte -> 'recibida' ->> r.actividad::text)::int, (p_corte -> 'recibida' ->> '*')::int, 2147483647)
              else v_mom is null or coalesce((select l.llegada_en from public.conta_estimacion_llegada l where l.documento_id = (r.v).source_id), (select s.created_at from public.supplier_invoice s where s.id = (r.v).source_id)) <= v_mom end
       else true end
  ), r3 as (   -- un solo registro por documento (el de menor Numero), salvo que se pidan las repetidas
    select r2.* from r2
     where p_repetidas or (r2.v).source_type <> 'supplier_invoice' or (r2.v).id is not null or r2.numero is null
        or r2.numero = (select min(r4.numero) from r2 r4 where (r4.v).source_id = (r2.v).source_id and (r4.v).source_type = 'supplier_invoice' and (r4.v).id is null and r4.numero is not null)
  ), f as (
    select r3.*, case
        when cardinality(r3.cajas) = 0 then null
        when r3.tf = 7 and cardinality(r3.cajas) = 4 then case when r3.cajas[3] in ('38', '30') then 'isp_inv' else 'isp' end
        when r3.tf = 5 and cardinality(r3.cajas) = 4 then case when r3.cajas[3] in ('38', '30') then 'intra_bien_inv' else 'intra_serv' end
        when r3.cajas[1] in ('01', '04', '07', '150') then 'dev'
        when r3.cajas[1] = '14' then 'dev_mod'
        when r3.cajas[1] = '10' then case when r3.cajas[3] = '38' then 'intra_bien_inv' else 'intra_serv' end
        when r3.cajas[1] = '12' then case when r3.cajas[3] = '30' then 'isp_inv' else 'isp' end
        when r3.cajas[1] = '28' then 'ded_int'
        when r3.cajas[1] = '30' then 'ded_inv'
        when r3.cajas[1] = '40' then 'rect'
        when r3.cajas[1] in ('59', '60', '122', '120') then 'vol_' || r3.cajas[1]
        else null end as familia
      from r3
  )
  select f.familia, t.pct, t.base, t.cuota, t.ded, (f.v).source_id, (f.v).source_type
    from f
    cross join lateral (
      select * from (
        -- una recibida de estimación: sus tramos (una factura mixta tiene un 0 % que no va a la base de ningún tipo)
        select tt.vat_pct as pct,
               case when z.ab then -abs(tt.base) else tt.base end as base,
               case when z.ab then -abs(tt.vat_amount) else tt.vat_amount end as cuota,
               case when z.ab then -abs(tt.vat_amount) else tt.vat_amount end as ded
          from public.supplier_invoice_tax tt
          cross join lateral (select coalesce((select s.doc_kind = 'credit_note' from public.supplier_invoice s where s.id = (f.v).source_id), false) as ab) z
         where (f.v).source_type = 'supplier_invoice' and (f.v).id is null and tt.supplier_invoice_id = (f.v).source_id
        union all
        select (f.v).tax_rate, (f.v).tax_base, (f.v).tax_amount, (f.v).deductible_amount
         where not ((f.v).source_type = 'supplier_invoice' and (f.v).id is null
                    and exists (select 1 from public.supplier_invoice_tax t2 where t2.supplier_invoice_id = (f.v).source_id))
      ) q) t
   where f.familia is not null;
end $$;
revoke all on function public._conta_390_lineas(uuid, integer, jsonb, boolean, jsonb) from public, anon, authenticated;

-- ── 4 · Las casillas del 390 ───────────────────────────────────────────────────────────────────────────────────────
-- (box, value). La tabla de casillas es la del modelo 390 (PDF de 2025 y dr390e2026.xlsx).
create or replace function public.conta_impuesto_390_casillas(p_company uuid, p_year int, p_corte jsonb default null, p_repetidas boolean default false, p_tipos jsonb default null)
returns table (box text, value numeric)
language sql stable security definer set search_path = public as $$
  with m(fam, rol, grp, pct, bb, cb) as (values
    -- devengo, régimen general
    ('dev', 'dev', 'dev', 0, '700', '701'), ('dev', 'dev', 'dev', 2, '667', '668'), ('dev', 'dev', 'dev', 4, '01', '02'),
    ('dev', 'dev', 'dev', 5, '702', '703'), ('dev', 'dev', 'dev', 7.5, '669', '670'), ('dev', 'dev', 'dev', 10, '03', '04'), ('dev', 'dev', 'dev', 21, '05', '06'),
    ('dev_mod', 'dev', 'dev', null, '29', '30'),
    -- adquisiciones intracomunitarias de servicios: devengo y deducción
    ('intra_serv', 'dev', 'dev', 0, '720', '721'), ('intra_serv', 'dev', 'dev', 2, '687', '688'), ('intra_serv', 'dev', 'dev', 4, '545', '546'),
    ('intra_serv', 'dev', 'dev', 5, '722', '723'), ('intra_serv', 'dev', 'dev', 7.5, '689', '690'), ('intra_serv', 'dev', 'dev', 10, '547', '548'), ('intra_serv', 'dev', 'dev', 21, '551', '552'),
    ('intra_serv', 'ded', 'is', 2, '773', '774'), ('intra_serv', 'ded', 'is', 4, '587', '588'), ('intra_serv', 'ded', 'is', 5, '740', '741'),
    ('intra_serv', 'ded', 'is', 7.5, '775', '776'), ('intra_serv', 'ded', 'is', 10, '635', '636'), ('intra_serv', 'ded', 'is', 21, '637', '638'),
    -- adquisiciones intracomunitarias de bienes de inversión
    ('intra_bien_inv', 'dev', 'dev', 0, '716', '717'), ('intra_bien_inv', 'dev', 'dev', 2, '683', '684'), ('intra_bien_inv', 'dev', 'dev', 4, '21', '22'),
    ('intra_bien_inv', 'dev', 'dev', 5, '718', '719'), ('intra_bien_inv', 'dev', 'dev', 7.5, '685', '686'), ('intra_bien_inv', 'dev', 'dev', 10, '23', '24'), ('intra_bien_inv', 'dev', 'dev', 21, '25', '26'),
    ('intra_bien_inv', 'ded', 'ibi', 2, '769', '770'), ('intra_bien_inv', 'ded', 'ibi', 4, '220', '221'), ('intra_bien_inv', 'ded', 'ibi', 5, '738', '739'),
    ('intra_bien_inv', 'ded', 'ibi', 7.5, '771', '772'), ('intra_bien_inv', 'ded', 'ibi', 10, '631', '632'), ('intra_bien_inv', 'ded', 'ibi', 21, '633', '634'),
    -- otras inversiones del sujeto pasivo: devengo en la [27]/[28]; su deducción va DENTRO de los corrientes (o inversión) de su tipo, como ERP10
    ('isp', 'dev', 'dev', null, '27', '28'), ('isp_inv', 'dev', 'dev', null, '27', '28'),
    ('isp', 'ded', 'int', 2, '695', '696'), ('isp', 'ded', 'int', 4, '190', '191'), ('isp', 'ded', 'int', 5, '724', '725'),
    ('isp', 'ded', 'int', 7.5, '697', '698'), ('isp', 'ded', 'int', 10, '603', '604'), ('isp', 'ded', 'int', 21, '605', '606'),
    ('isp_inv', 'ded', 'inv', 2, '749', '750'), ('isp_inv', 'ded', 'inv', 4, '196', '197'), ('isp_inv', 'ded', 'inv', 5, '728', '729'),
    ('isp_inv', 'ded', 'inv', 7.5, '751', '752'), ('isp_inv', 'ded', 'inv', 10, '611', '612'), ('isp_inv', 'ded', 'inv', 21, '613', '614'),
    -- deducible, operaciones interiores corrientes y bienes de inversión
    ('ded_int', 'ded', 'int', 2, '695', '696'), ('ded_int', 'ded', 'int', 4, '190', '191'), ('ded_int', 'ded', 'int', 5, '724', '725'),
    ('ded_int', 'ded', 'int', 7.5, '697', '698'), ('ded_int', 'ded', 'int', 10, '603', '604'), ('ded_int', 'ded', 'int', 21, '605', '606'),
    ('ded_inv', 'ded', 'inv', 2, '749', '750'), ('ded_inv', 'ded', 'inv', 4, '196', '197'), ('ded_inv', 'ded', 'inv', 5, '728', '729'),
    ('ded_inv', 'ded', 'inv', 7.5, '751', '752'), ('ded_inv', 'ded', 'inv', 10, '611', '612'), ('ded_inv', 'ded', 'inv', 21, '613', '614'),
    ('rect', 'ded', 'rect', null, '639', '62')
  ), l as (
    select * from public._conta_390_lineas(p_company, p_year, p_corte, p_repetidas, p_tipos)
  ), uso as (   -- cada línea, una vez por papel (devengo / deducción)
    select l.*, m.rol, m.grp, m.bb, m.cb from l join m on m.fam = l.fam and (m.pct is null or m.pct = l.pct)
  ), s as (
    select bb as box, sum(base) as value from uso group by bb
    union all select cb, sum(case when rol = 'dev' then cuota else ded end) from uso group by cb
  ), g as (
    select grp, sum(base) as b, sum(case when rol = 'dev' then cuota else ded end) as c from uso group by grp
  ), t(box, value) as (
    select '33', coalesce((select b from g where grp = 'dev'), 0) union all
    select '34', coalesce((select c from g where grp = 'dev'), 0) union all
    select '47', coalesce((select c from g where grp = 'dev'), 0) union all
    select '48', coalesce((select b from g where grp = 'int'), 0) union all select '49', coalesce((select c from g where grp = 'int'), 0) union all
    select '50', coalesce((select b from g where grp = 'inv'), 0) union all select '51', coalesce((select c from g where grp = 'inv'), 0) union all
    select '58', coalesce((select b from g where grp = 'ibi'), 0) union all select '59', coalesce((select c from g where grp = 'ibi'), 0) union all
    select '597', coalesce((select b from g where grp = 'is'), 0) union all select '598', coalesce((select c from g where grp = 'is'), 0) union all
    select '64', coalesce((select sum(c) from g where grp <> 'dev'), 0) union all
    select '65', coalesce((select c from g where grp = 'dev'), 0) - coalesce((select sum(c) from g where grp <> 'dev'), 0) union all
    select '84', coalesce((select c from g where grp = 'dev'), 0) - coalesce((select sum(c) from g where grp <> 'dev'), 0) union all
    select '86', coalesce((select c from g where grp = 'dev'), 0) - coalesce((select sum(c) from g where grp <> 'dev'), 0) union all
    -- volumen de operaciones: régimen general (con el 0 %), entregas intracomunitarias, exportaciones, no sujetas, ISP del vendedor
    select '99', coalesce((select sum(base) from l where fam = 'dev'), 0) union all
    select '103', coalesce((select sum(base) from l where fam = 'vol_59'), 0) union all
    select '104', coalesce((select sum(base) from l where fam = 'vol_60'), 0) union all
    select '110', coalesce((select sum(base) from l where fam = 'vol_120'), 0) union all
    select '125', coalesce((select sum(base) from l where fam = 'vol_122'), 0) union all
    select '108', coalesce((select sum(base) from l where fam in ('dev', 'vol_59', 'vol_60', 'vol_120', 'vol_122')), 0)
  )
  select x.box, round(x.value, 2) from (select box, value from s where box is not null union all select box, value from t) x
   where x.value is not null and (x.value <> 0 or x.box in ('33', '34', '47', '64', '65', '84', '86', '99', '108'))
$$;
revoke all on function public.conta_impuesto_390_casillas(uuid, integer, jsonb, boolean, jsonb) from public, anon, authenticated;

-- ── 5 · La comprobación nueva y el cálculo ──────────────────────────────────────────────────────────────────────────
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization',
  'cut_390', 'missing_303_390', 'unmapped_390'   -- ANU1a
]));

create or replace function public.conta_impuesto_390_calcular(p_company uuid, p_year int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.company; o public.tax_obligation; r public.tax_return; v_plazo record; v_quien text := public.conta_impuesto_quien();
  v_cad text; v_pers text[]; v_presentados int; v_corte jsonb := null; v_ult public.tax_return; v_box jsonb;
  v_n int; v_base numeric; v_95 numeric := 0; v_97 numeric := 0; v_98 numeric := 0; v_86 numeric;
  e text := 'FM999G999G990D00';
begin
  select * into c from public.company where id = p_company;
  if c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, calcula sus impuestos.' using errcode = '42501';
  end if;
  if p_year is null or p_year < 2025 then
    raise exception 'El 390 de «%» no se puede calcular: el diseño del fichero es del 2025 en adelante.', p_year using errcode = '22023';
  end if;
  select * into o from public.tax_obligation where company_id = p_company and form_code = '390' and valid_to is null and active;
  if o.id is null then raise exception 'Esta empresa no presenta el 390 (no está en sus modelos).' using errcode = 'P0002'; end if;

  select * into r from public.tax_return where company_id = p_company and form_code = '390' and fiscal_year = p_year and period = '0A' and sequence = 1 for update;
  if r.id is not null and r.status not in ('pending', 'draft', 'reviewed') then
    raise exception 'El 390 de % ya está «%»: no se recalcula.', p_year, public.conta_impuesto_estado_texto(r.status) using errcode = '22023';
  end if;
  if r.id is null then
    select * into v_plazo from public.conta_impuesto_plazo_si_hay('390', o.cadence, p_year, '0A');
    insert into public.tax_return (account_id, company_id, obligation_id, form_code, fiscal_year, cadence, period, due_date,
                                   due_date_direct_debit, due_provisional, alert_on, status)
    values (c.account_id, p_company, o.id, '390', p_year, o.cadence, '0A', coalesce(v_plazo.presentacion, make_date(p_year + 1, 1, 30)), null,
            coalesce(v_plazo.provisional, 'sin festivos cargados: 30 de enero'), coalesce(v_plazo.presentacion, make_date(p_year + 1, 1, 30)), 'draft')
    returning * into r;
  elsif r.status <> 'draft' then
    update public.tax_return set status = 'draft' where id = r.id returning * into r;
  end if;

  -- Los 303 del año y su último periodo.
  v_cad := coalesce(public.conta_impuesto_cadencia_de(p_company, '303'), 'quarterly');
  v_pers := case when v_cad = 'monthly' then array['01','02','03','04','05','06','07','08','09','10','11','12'] else array['1T','2T','3T','4T'] end;
  select count(*) into v_presentados from public.tax_return t
   where t.company_id = p_company and t.form_code = '303' and t.fiscal_year = p_year and t.sequence = 1 and t.period = any (v_pers)
     and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded');
  select * into v_ult from public.tax_return t
   where t.company_id = p_company and t.form_code = '303' and t.fiscal_year = p_year and t.sequence = 1 and t.period = v_pers[cardinality(v_pers)]
     and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded');
  -- El corte: el de la tabla, si el último 303 del año está presentado y lo apuntó.
  if v_ult.id is not null then
    select jsonb_build_object('momento', max(k.momento),
             'emitida', coalesce(jsonb_object_agg(k.actividad::text, k.ultimo_numero) filter (where k.libro = 'emitida'), '{}'),
             'recibida', coalesce(jsonb_object_agg(k.actividad::text, k.ultimo_numero) filter (where k.libro = 'recibida'), '{}'))
      into v_corte from public.conta_impuesto_corte k where k.tax_return_id = v_ult.id having count(*) > 0;
  end if;

  -- Las casillas.
  delete from public.tax_return_box where tax_return_id = r.id and origin = 'calculated';
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, source)
  select r.id, c.account_id, p_company, k.box, k.value,
         jsonb_build_object('de', 'los apuntes del año por tramo' || case when v_corte is not null then ', con el corte del último 303 presentado' else ' (sin corte: falta presentar el 303 del último periodo)' end)
    from public.conta_impuesto_390_casillas(p_company, p_year, v_corte, false, null) k
  on conflict (tax_return_id, box) do nothing;

  -- Los resultados de las autoliquidaciones del año: de los 303 presentados ([95]–[98]).
  select coalesce(sum(t.amount) filter (where t.result_kind = 'to_pay'), 0) into v_95
    from public.tax_return t where t.company_id = p_company and t.form_code = '303' and t.fiscal_year = p_year and t.sequence = 1 and t.period = any (v_pers)
     and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded');
  if v_ult.id is not null then
    v_97 := case when v_ult.result_kind = 'to_offset' then v_ult.amount else 0 end;
    v_98 := case when v_ult.result_kind = 'to_refund' then v_ult.amount else 0 end;
  end if;
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, source)
  select r.id, c.account_id, p_company, x.box, x.v, jsonb_build_object('de', 'los 303 presentados del año')
    from (values ('95', v_95), ('97', v_97), ('98', v_98)) x(box, v) where x.v <> 0
  on conflict (tax_return_id, box) do nothing;

  select value into v_86 from public.tax_return_box where tax_return_id = r.id and box = '86';
  update public.tax_return set result_kind = case when v_86 is null or v_86 = 0 then 'zero' when v_86 > 0 then 'to_pay' else 'to_offset' end,
         amount = abs(coalesce(v_86, 0)), calculated_at = now(), updated_at = now() where id = r.id;

  -- ── Lo comprobado (se rehace entero) ──
  delete from public.tax_return_check where tax_return_id = r.id;

  -- a) Que el resultado del 390 sea la suma de los de los 303 presentados.
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'sum_303_vs_390',
          case when abs(coalesce(v_86, 0) - (v_95 - v_97 - v_98)) < 0.005 then 'ok' else 'error' end,
          case when abs(coalesce(v_86, 0) - (v_95 - v_97 - v_98)) < 0.005
               then 'El resultado del 390 ([86] ' || translate(to_char(coalesce(v_86, 0), e), ',.', '.,') || ' €) es la suma de los 303 presentados del año.'
               else 'El resultado del 390 ([86] ' || translate(to_char(coalesce(v_86, 0), e), ',.', '.,') || ' €) no es la suma de los 303 presentados del año (' ||
                    translate(to_char(v_95 - v_97 - v_98, e), ',.', '.,') || ' €): diferencia de ' ||
                    translate(to_char(coalesce(v_86, 0) - (v_95 - v_97 - v_98), e), ',.', '.,') || ' €.' end,
          jsonb_build_object('casilla_86', v_86, 'suma_303', v_95 - v_97 - v_98, 'casilla_95', v_95, 'casilla_97', v_97, 'casilla_98', v_98));

  -- b) Que estén presentados todos los 303 del año, y el último (sin él no hay corte y el 390 aún puede cambiar).
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'missing_303_390',
          case when v_presentados = cardinality(v_pers) then 'ok' else 'error' end,
          case when v_presentados = cardinality(v_pers) then 'Están presentados los ' || v_presentados || ' 303 del año.'
               when v_ult.id is null then 'Falta presentar el 303 del último periodo: el 390 aún puede cambiar. Hay ' || v_presentados || ' de ' || cardinality(v_pers) || ' presentados.'
               else 'Hay ' || v_presentados || ' de ' || cardinality(v_pers) || ' 303 presentados del año.' end,
          jsonb_build_object('presentados', v_presentados, 'periodos', cardinality(v_pers)));

  -- c) Lo que quedó fuera por el corte (se puede deducir o declarar todavía en un periodo posterior).
  if v_corte is not null then
    select count(distinct a.doc), coalesce(sum(a.base) filter (where a.fam in ('dev', 'ded_int', 'ded_inv')), 0)
      into v_n, v_base
      from public._conta_390_lineas(p_company, p_year, null, false, null) a
     where not exists (select 1 from public._conta_390_lineas(p_company, p_year, v_corte, false, null) b where b.doc = a.doc);
  else v_n := 0; v_base := 0; end if;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'cut_390',
          case when v_corte is null then 'warning' when v_n = 0 then 'ok' else 'warning' end,
          case when v_corte is null then 'Sin corte: el 390 lleva todos los apuntes del año. Se fija al presentar el 303 del último periodo.'
               when v_n = 0 then 'No hay documentos que quedaran fuera del último 303 presentado.'
               else v_n || ' documentos entraron después de presentar el último 303 y no están en el 390 (base ' || translate(to_char(v_base, e), ',.', '.,') ||
                    ' €): su I.V.A. aún se puede deducir o declarar en un periodo posterior.' end,
          jsonb_build_object('corte', v_corte, 'documentos', v_n, 'base', v_base));

  -- d) Tipos de I.V.A. sin casilla (un tipo que el 390 no tiene): no se pierden en silencio.
  select (select count(*) from public._conta_390_lineas(p_company, p_year, v_corte, false, null) l
           where l.fam in ('dev', 'ded_int', 'ded_inv', 'intra_serv', 'intra_bien_inv', 'isp', 'isp_inv') and l.pct is not null
             and l.pct not in (0, 2, 4, 5, 7.5, 10, 21) and l.base <> 0)
         + (select count(*) from public.conta_libro_apuntes_anio(p_company, p_year) v cross join lateral public.conta_impuesto_303_cajas(v) x
             where x.no_sabe is not null)   -- recargo de equivalencia, tipos no previstos, rectificativas: el 303 tampoco los coloca
    into v_n;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'unmapped_390', case when v_n > 0 then 'error' else 'ok' end,
          case when v_n = 0 then 'Cada apunte del año tiene su casilla en el 390.'
               else v_n || ' apuntes del año sin casilla en el 390 (un tipo de I.V.A. que no tiene, recargo de equivalencia o una rectificativa que Sumied aún no coloca): no entran en sus casillas.' end,
          jsonb_build_object('tramos', v_n));

  insert into public.tax_return_event (tax_return_id, account_id, company_id, by_user, by_name, kind, message, detail)
  values (r.id, c.account_id, p_company, auth.uid(), v_quien, 'calculation',
          v_quien || ' calculó el 390 de ' || p_year || ' desde los apuntes del año.', jsonb_build_object('corte', v_corte));

  select jsonb_object_agg(box, value) into v_box from public.tax_return_box where tax_return_id = r.id and value is not null;
  return jsonb_build_object('declaracion', r.id, 'modelo', '390', 'ejercicio', p_year, 'casillas', coalesce(v_box, '{}'),
                            'con_corte', v_corte is not null,
                            'errores', (select count(*) from public.tax_return_check where tax_return_id = r.id and result = 'error'),
                            'avisos', (select count(*) from public.tax_return_check where tax_return_id = r.id and result = 'warning'),
                            'quien', v_quien);
end $$;
revoke all on function public.conta_impuesto_390_calcular(uuid, integer) from public, anon;
grant execute on function public.conta_impuesto_390_calcular(uuid, integer) to authenticated;

do $$ begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in
        ('conta_libro_apuntes_anio', '_conta_390_lineas', 'conta_impuesto_390_casillas', 'conta_impuesto_390_calcular')) <> 4 then
    raise exception 'ANU1a: no están las cuatro funciones, o hay una sobrecarga.';
  end if;
end $$;
