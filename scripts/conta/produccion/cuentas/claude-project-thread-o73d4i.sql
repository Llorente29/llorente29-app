-- quieta: mira el catálogo y los recuentos de siempre, para antes y después de SOC1. No escribe nada.
select clave, valor from (values
  (1, 'empresas', (select count(*) from public.company)),
  (2, 'empresas activas', (select count(*) from public.company where is_active)),
  (3, 'cargas de otros programas', (select count(*) from public.import_run where kind = 'carga')),
  (4, 'cargas con sumas de la lectura completa', (select count(*) from public.import_run where detail->>'sumas_de' = 'lectura_completa')),
  (5, 'tablas de la cola de sociedades', (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname in ('conta_alta_sociedad', 'conta_alta_sociedad_pagina'))),
  (6, 'funciones de la cola de sociedades', (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname ~ '^_?conta_alta_sociedad_'))
) v(o, clave, valor) order by o;
