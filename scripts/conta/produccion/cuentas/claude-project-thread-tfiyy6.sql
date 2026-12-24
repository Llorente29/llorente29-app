-- quieta: mira el catálogo y los recuentos de siempre, para antes y después de SOC2. No escribe nada.
select clave, valor from (values
  (1, 'empresas', (select count(*) from public.company)),
  (2, 'empresas activas', (select count(*) from public.company where is_active)),
  (3, 'cargas de otros programas', (select count(*) from public.import_run where kind = 'carga')),
  (4, 'sociedades en la cola', (select count(*) from public.conta_alta_sociedad)),
  (5, 'funciones de la cola de sociedades', (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname ~ '^_?conta_alta_sociedad_')),
  (6, 'cron que despiertan altas', (select count(*) from cron.job where jobname in ('conta-alta-bloque-despertar', 'conta-alta-sociedad-despertar')))
) v(o, clave, valor) order by o;
