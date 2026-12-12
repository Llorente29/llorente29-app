-- scripts/capturas-hubrise/alergenos.sql · HR2 · el catálogo de alérgenos de
-- staging-conta, igual que el de producción (los 14 del Anexo II del Reglamento
-- UE 1169/2011, leídos de producción el 12/12). Va DE VERDAD, fuera del carril:
-- staging tiene que tenerlo como producción. Solo añade lo que falta.
insert into public.allergen (code, name_es, name_en, icon, eu_reference, position) values
  ('gluten',      'Gluten',            'Cereals containing gluten', 'allergen-gluten',      'Anexo II.1',  1),
  ('crustaceans', 'Crustáceos',        'Crustaceans',               'allergen-crustaceans', 'Anexo II.2',  2),
  ('eggs',        'Huevos',            'Eggs',                      'allergen-eggs',        'Anexo II.3',  3),
  ('fish',        'Pescado',           'Fish',                      'allergen-fish',        'Anexo II.4',  4),
  ('peanuts',     'Cacahuetes',        'Peanuts',                   'allergen-peanuts',     'Anexo II.5',  5),
  ('soy',         'Soja',              'Soybeans',                  'allergen-soy',         'Anexo II.6',  6),
  ('milk',        'Lácteos',           'Milk',                      'allergen-milk',        'Anexo II.7',  7),
  ('nuts',        'Frutos de cáscara', 'Tree nuts',                 'allergen-nuts',        'Anexo II.8',  8),
  ('celery',      'Apio',              'Celery',                    'allergen-celery',      'Anexo II.9',  9),
  ('mustard',     'Mostaza',           'Mustard',                   'allergen-mustard',     'Anexo II.10', 10),
  ('sesame',      'Sésamo',            'Sesame',                    'allergen-sesame',      'Anexo II.11', 11),
  ('sulphites',   'Sulfitos',          'Sulphites',                 'allergen-sulphites',   'Anexo II.12', 12),
  ('lupin',       'Altramuces',        'Lupin',                     'allergen-lupin',       'Anexo II.13', 13),
  ('molluscs',    'Moluscos',          'Molluscs',                  'allergen-molluscs',    'Anexo II.14', 14)
on conflict (code) do nothing;
