-- scripts/conta/produccion/cuentas/eje1-abrir-el-ano.sql
--
-- EJE1 · abrir el ejercicio que sigue y las series desde el 1 · LO QUE CUENTA LA TANDA (1010), antes y después. SOLO LEE.
--   1. Empresas activas con ejercicio y sin el del año que viene (medido 24/12: 12 → 0).
--   2. Series que vuelven a empezar cada año y no empiezan en el 1 (medido 24/12: 9 → 0).
--   3. Series de quien factura con Sumied sin contador del año que viene (medido 24/12: 9 → 0).
--   4. Contadores de 2026 de QBO y de la autónoma por debajo de lo medido el 24/12: ninguno, ni antes ni después.
select clave, valor from (
  -- quieta: un ejercicio solo se abre a mano, en Tu empresa
  select 1 o, 'Empresas activas sin el ejercicio del año que viene' clave,
         (select count(*) from public.company c where c.is_active and exists (select 1 from public.fiscal_year f where f.company_id = c.id)
            and not exists (select 1 from public.fiscal_year f where f.company_id = c.id and f.ends_on > make_date(extract(year from now())::int, 12, 31)))::text valor
  union all
  -- quieta: el «Empieza en» solo se cambia a mano
  select 2, 'Series por año que no empiezan en el 1', (select count(*) from public.invoice_series where coalesce(reset_yearly, true) and starts_at > 1)::text
  union all
  -- quieta: del año que viene aún no emite nadie
  select 3, 'Series de quien factura con Sumied sin contador del año que viene',
         (select count(*) from public.invoice_series i join public.conta_gestoria_ajustes a on a.company_id = i.company_id and a.factura_sumied_desde is not null
           where i.is_active and coalesce(i.reset_yearly, true) and i.formato = '{año}/{serie}/{número}'
             and not exists (select 1 from public.customer_invoice_counter c where c.company_id = i.company_id and c.series_code = i.code and c.fiscal_year = extract(year from now())::int + 1))::text
  union all
  -- quieta: un contador solo sube; se cuentan los que quedan por debajo de lo medido el 24/12, y no baja ninguno
  select 4, 'Contadores de 2026 de QBO y de la autónoma por debajo de lo medido',
         (select count(*) from (values ('58e574ec-012a-4483-9f5b-3501cc023ba4'::uuid, '1', 3141), ('58e574ec-012a-4483-9f5b-3501cc023ba4', '2', 39), ('58e574ec-012a-4483-9f5b-3501cc023ba4', '3', 153),
            ('58e574ec-012a-4483-9f5b-3501cc023ba4', '4', 12), ('58e574ec-012a-4483-9f5b-3501cc023ba4', '5', 6), ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'S', 4),
            ('dc43e21d-2992-4eb3-a378-c867f86d6644', '1', 689), ('dc43e21d-2992-4eb3-a378-c867f86d6644', '2', 19), ('dc43e21d-2992-4eb3-a378-c867f86d6644', '3', 18)) m (e, s, n)
            join public.company co on co.id = m.e
            left join public.customer_invoice_counter c on c.company_id = m.e and c.series_code = m.s and c.fiscal_year = 2026 where coalesce(c.last_number, 0) < m.n)::text
) x order by o;
