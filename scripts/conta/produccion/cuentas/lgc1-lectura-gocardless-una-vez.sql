-- scripts/conta/produccion/cuentas/lgc1-lectura-gocardless-una-vez.sql
--
-- LGC1 · La lectura de GoCardless repasa una vez, no una por ficha · LO QUE CUENTA LA TANDA (0700), antes y después. SOLO LEE.
--   1. El disparador nuevo, por guardado (0 → 1).
--   2. El disparador por ficha, con condición (0 → 1).
--   3. Los disparadores de «Revisada al decidir», en sus siete tablas, que NO cambian (7 → 7).
select clave, valor from (
  -- quieta: solo lo crea esta tanda
  select 1 o, 'LGC1: disparador por guardado' clave, count(*)::text valor from pg_trigger
   where tgrelid = 'public.conta_cobro_cliente'::regclass and tgname = 'conta_lgc1_revisada_lectura' and tgenabled = 'O'
  union all
  -- quieta: solo lo cambia esta tanda
  select 2, 'LGC1: disparador por ficha, con condición', count(*)::text from pg_trigger
   where tgrelid = 'public.conta_cobro_cliente'::regclass and tgname = 'conta_r23r_revisada_al_decidir' and tgenabled = 'O' and tgqual is not null
  union all
  -- quieta: son disparadores, no datos
  select 3, 'Disparadores de «Revisada al decidir» en marcha', count(*)::text from pg_trigger where tgname = 'conta_r23r_revisada_al_decidir' and tgenabled = 'O'
) x order by o;
