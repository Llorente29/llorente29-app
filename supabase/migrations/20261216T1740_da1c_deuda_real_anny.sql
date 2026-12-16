-- supabase/migrations/20261216T1740_da1c_deuda_real_anny.sql
--
-- DA1c · La deuda real de una empresa de la cuenta de producción, tal como la dejó Julio el 16/12 (papel pijama
-- «deuda_real_por_cliente_16-12.xlsx» y sus respuestas en el hilo). Solo en producción: en una base sin esa empresa
-- no hace nada. Tres cosas, en este orden:
--   1. La deuda anterior a noviembre de 4 clientes (de las cartas del 16/12 y de GoCardless de sep. y oct.), con un
--      recargo de 2 € por cada recibo devuelto antes de noviembre (Julio: «recargos son siempre 2 euros»).
--      Se apunta como haría una persona con «Deuda anterior» (conta_deuda_anterior) y se rehacen los recibos desde
--      diciembre. Cada fila lleva la nota «DA1c · 16/12» para su vuelta atrás. No se repite si ya está.
--   2. Un cliente de GoCardless sin ficha se une a la suya (lo mismo que «Enlazar» en Gestoría): cambia una fila de
--      conta_gc_cliente → autorizo.
--   3. El cruce con la otra empresa (DA1b) se pasa ya, sin esperar a la siguiente pasada del banco: 4 cuotas de
--      noviembre pagadas al banco de la otra empresa dejan de ser deuda (medido en producción en un ensayo revertido).
-- No manda nada a nadie ni toca asientos, facturas ni ERP10.
--
-- Vuelta atrás: supabase/vuelta-atras/20261216T1740_da1c_deuda_real_anny.down.sql

do $$
declare
  v_cuenta constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_gc_sin_ficha constant text := 'CU001KCEB5V1HR';
  v_ficha constant uuid := '0c18c017-f66c-429d-8df9-af5eb61f3e8a';
  v_nota constant text := 'DA1c · 16/12 · deuda real cargada con Julio';
  v_r jsonb;
begin
  if not exists (select 1 from public.company where id = v_anny and account_id = v_cuenta) then
    raise notice 'DA1c: esta base no tiene esa empresa; nada que cargar.';
    return;
  end if;

  -- 1 · Deuda anterior a noviembre.
  insert into public.conta_deuda_anterior (account_id, company_id, party_id, concepto, origen, cent, nota, creado_por_nombre)
  select v_cuenta, v_anny, x.party, x.concepto, x.origen, x.cent, v_nota, 'Julio (cargado por Claude)'
    from (values
      ('6ec6a03e-593c-45e6-9feb-0d1ab34b6a22'::uuid, 'Impuesto de Sociedades', date '2026-07-25', 104500),
      ('6ec6a03e-593c-45e6-9feb-0d1ab34b6a22'::uuid, 'Gestoría mensual · junio a septiembre 2026 (4 cuotas)', date '2026-06-01', 43200),
      ('948ba2a1-dccf-4a1e-a0a9-ef75c88c9b19'::uuid, 'Gestoría · julio a octubre 2026', date '2026-07-01', 34520),
      ('948ba2a1-dccf-4a1e-a0a9-ef75c88c9b19'::uuid, 'Recargo por el recibo devuelto de octubre 2026', date '2026-10-12', 200),
      ('948ba2a1-dccf-4a1e-a0a9-ef75c88c9b19'::uuid, 'Fiscalización IRPF 2024 (150,00 + IVA 31,50)', date '2026-06-30', 18150),
      ('e17f01b3-b414-48b7-8c82-0e4d8e3f1b76'::uuid, 'Gestoría · agosto y septiembre 2026 (287,60), menos 100,00 a cuenta del 01/10', date '2026-08-01', 18760),
      ('f916a25f-e072-4b7e-9184-024f81864eb2'::uuid, 'Servicios mensuales y vigilancia de notificaciones · septiembre 2026 (devueltos el 08/09)', date '2026-09-04', 6510),
      ('f916a25f-e072-4b7e-9184-024f81864eb2'::uuid, 'Recargo por los 2 recibos devueltos de septiembre 2026', date '2026-09-08', 400),
      ('f916a25f-e072-4b7e-9184-024f81864eb2'::uuid, 'Servicios mensuales y vigilancia de notificaciones · octubre 2026 (devueltos el 07/10)', date '2026-10-05', 6510),
      ('f916a25f-e072-4b7e-9184-024f81864eb2'::uuid, 'Recargo por los 2 recibos devueltos de octubre 2026', date '2026-10-07', 400)
    ) as x(party, concepto, origen, cent)
   where exists (select 1 from public.party p where p.id = x.party and p.account_id = v_cuenta)
     and not exists (select 1 from public.conta_deuda_anterior d
                      where d.company_id = v_anny and d.party_id = x.party and d.concepto = x.concepto
                        and d.cent = x.cent and d.quitada_at is null);

  -- 2 · El cliente de GoCardless sin ficha, a su ficha (como conta_gestoria_enlazar).
  if exists (select 1 from public.party where id = v_ficha and account_id = v_cuenta) then
    update public.conta_gc_cliente set party_id = v_ficha, casado_por = 'persona'
     where company_id = v_anny and gc_id = v_gc_sin_ficha and party_id is null;
    if found then
      insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, gc_cliente_id, gc_casado_por, updated_by_name)
      values (v_anny, v_ficha, v_cuenta, 'gocardless', v_gc_sin_ficha, 'persona', 'Julio (cargado por Claude)')
      on conflict (company_id, party_id) do nothing;
      insert into public.conta_gestoria_decision (account_id, company_id, tipo, party_id, gc_cliente_id, frase, quien, quien_name)
      values (v_cuenta, v_anny, 'enlace', v_ficha, v_gc_sin_ficha,
              'Enlazado (DA1c · 16/12): su cliente de GoCardless es su ficha. Desde ahora sus cobros salen en su ficha.', null, 'Julio (cargado por Claude)');
      update public.conta_gestoria_diferencia set vigente = false
       where company_id = v_anny and vigente and tipo = 'gocardless_sin_ficha' and gc_cliente_id = v_gc_sin_ficha;
    end if;
  end if;

  -- 3 · El cruce con la otra empresa, ya (la función pide service_role o una persona de la cuenta).
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('request.jwt.claim.role', 'service_role', true);
  v_r := public.conta_cruce_otra_empresa(v_qbo);
  raise notice 'DA1c: %', v_r ->> 'frase';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.role', '', true);

  -- Los recibos, rehechos desde diciembre con la deuda anterior y el enlace.
  perform public._conta_recibos_control_rehacer_desde(v_anny, date '2026-12-01');
end $$;
