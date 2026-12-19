-- scripts/conta/produccion/cuentas/cb6-datos-cobro-anny.sql
--
-- CB6 · las cuatro tandas de datos del cobro de Anny · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Cada medida es lo que FALTA para el objetivo: después, todo a 0, salvo la 5, que es una constante: el mes de enero de 2027 de Anny
-- (la suma de sus cuotas vivas) tiene que ser el mismo antes y después. Sin Anny (staging), 0 antes y después.
--   1. Fichas que frenan el cobro de enero de 2027 (comprobaciones de CB1): 5 → 0.
--   2. Cuotas vivas de enero en la ficha del administrador de BubbleDetail SL: 15 → 0.
--   3. Fichas con cuotas en enero, NIF de sociedad y sin tipo dicho: 8 → 0 (BubbleDetail SL entra en la tanda 1 y sale en la 4).
--   4. Fichas con cuotas en enero y sin correo de factura: 5 → 0 (la de Alimentos NUDM, las tres de persona y la del administrador, que se queda sin cuotas).
--   5. El mes de enero de 2027 de Anny, la suma de sus cuotas vivas: igual.
with f as (select exists (select 1 from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644') hay),
filas as (select x from f, jsonb_array_elements(case when f.hay then public._conta_cobro_comprobar_filas('dc43e21d-2992-4eb3-a378-c867f86d6644', '2027-01', null) else '[]'::jsonb end) x)
select clave, valor from (
  -- quieta: el cobro de enero de 2027 está sin preparar ni enviar hasta el 4/01; solo lo cambian estas tandas
  select 1 o, 'Fichas de Anny que frenan el cobro de enero de 2027' clave, (select count(*) from filas where x ->> 'estado' = 'frena')::text valor
  union all
  -- quieta: las cuotas de enero de la ficha del administrador solo las mueve esta tanda
  select 2, 'Cuotas de enero en la ficha del administrador de BubbleDetail SL',
    (select case when not (select hay from f) then 0 else count(*) end
       from public._conta_cobro_cuotas_vivas('dc43e21d-2992-4eb3-a378-c867f86d6644', 'f15f44e5-264b-40af-8403-eda8e178dd62', '2027-01'))::text
  union all
  -- quieta: el tipo de cliente de estas fichas solo lo dice esta tanda
  select 3, 'Fichas con cuotas en enero y NIF de sociedad sin tipo dicho',
    (select count(*) from filas where x ->> 'tipo_dicho' is null and left(upper(coalesce(x ->> 'nif', '')), 1) ~ '^[ABCDEFGHJNPQRSUVW]$')::text
  union all
  -- quieta: el correo de factura de estas fichas solo lo pone esta tanda
  select 4, 'Fichas con cuotas en enero y sin correo de factura', (select count(*) from filas where nullif(btrim(coalesce(x ->> 'correo', '')), '') is null)::text
  union all
  -- quieta: las cuotas de enero de 2027 de Anny están cerradas hasta el 4/01; la tanda no cambia su suma
  select 5, 'Mes de enero de 2027 de Anny (suma de cuotas vivas, en euros)',
    (select case when not (select hay from f) then 0 else coalesce(sum(public.conta_linea_al_mes(x.id, date '2027-01-01')), 0) end
       from public.conta_linea x
      where x.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and x.desde <= date '2027-01-31'
        and (x.hasta is null or x.hasta >= date '2027-01-01') and (x.baja_el is null or x.baja_el >= date '2027-01-01'))::text
) x order by o;
