-- scripts/capturas-hubrise/sembrar.sql · HR2 · SOLO STAGING, en el CARRIL.
-- Siembra en la cuenta A del carril (:cuenta) lo que enseñan las capturas de
-- HubRise. Todo inventado (T11): dos marcas («Brasa Norte» y «La Pita Azul»),
-- sus platos con receta, alérgenos, envase y pasos, y cuatro pedidos vivos de
-- Glovo, Uber Eats y Just Eat en el local «Norte Mercado» (que en la plantilla
-- no tiene pedidos: así no salen los de las e2e). El carril se borra al acabar.
-- Va en una transacción (psql -1). Para si la cuenta no es de un carril.

select set_config('capt.cuenta', :'cuenta', true);
select set_config('folvy.reparto_tal_cual', 'on', true);

create function pg_temp.receta(p_cuenta uuid, p_tipo text, p_nombre text, p_unidad uuid) returns uuid language sql as $$
  insert into public.recipe_item (account_id, type, name, base_unit_id, source)
  values (p_cuenta, p_tipo, p_nombre, p_unidad, 'manual') returning id $$;

create function pg_temp.linea(p_cuenta uuid, p_plato uuid, p_hijo uuid, p_qty numeric, p_unidad uuid, p_pos int) returns uuid language sql as $$
  insert into public.recipe_line (account_id, parent_item_id, child_item_id, quantity_net, unit_id, position)
  values (p_cuenta, p_plato, p_hijo, p_qty, p_unidad, p_pos) returning id $$;

create function pg_temp.alergenos(p_ri uuid, p_lleva text[], p_trazas text[]) returns void language sql as $$
  insert into public.recipe_item_allergen (recipe_item_id, allergen_code, state, source)
  select p_ri, x.a, x.st, 'manual'
    from (select a, 'contains' as st from unnest(p_lleva) a
          union all
          select a, 'may_contain' from unnest(p_trazas) a) x
   where x.a in (select v.value from public.allergen al cross join lateral jsonb_each_text(to_jsonb(al)) v) $$;

create function pg_temp.paso(p_ri uuid, p_pos int, p_texto text, p_tipo text, p_min int, p_temp numeric) returns void language sql as $$
  insert into public.recipe_item_step (recipe_item_id, position, text, kind, duration_min, temperature_c)
  values (p_ri, p_pos, p_texto, p_tipo, p_min, p_temp) $$;

do $$
declare
  c uuid := current_setting('capt.cuenta')::uuid;
  loc uuid; g uuid; ud uuid; ml uuid;
  ch_glovo uuid; ch_uber uuid; ch_je uuid;
  b_brasa uuid; b_pita uuid;
  cat uuid;
  -- ingredientes y envases
  i_brioche uuid; i_ternera uuid; i_cheddar uuid; i_bacon uuid; i_cebolla uuid; i_lechuga uuid; i_tomate uuid; i_salsa uuid;
  i_pollo uuid; i_adobo uuid; i_alitas uuid; i_bbq uuid; i_patata uuid; i_aceite uuid;
  i_pita uuid; i_shawarma uuid; i_yogur uuid; i_tahini uuid; i_garbanzo uuid; i_hummus uuid; i_pepino uuid; i_filo uuid; i_pistacho uuid; i_miel uuid; i_queso uuid; i_rebozado uuid; i_tortilla uuid; i_guaca uuid; i_jalap uuid; e_tarta uuid; r_nachos uuid; m_nachos uuid;
  e_caja uuid; e_bolsa uuid; e_pollo uuid; e_bandeja uuid; e_papel uuid;
  -- platos (receta) y su menu_item
  r_burger uuid; r_pollo uuid; r_alitas uuid; r_patatas uuid; r_pita uuid; r_falafel uuid; r_baklava uuid;
  m_burger uuid; m_pollo uuid; m_alitas uuid; m_patatas uuid; m_pita uuid; m_falafel uuid; m_baklava uuid; m_doble uuid; m_limonada uuid;
  s uuid; l uuid;
begin
  if c::text !~ '^c01a0000-[0-9a-f]{4}-4000-8000-00000000000a$' or c::text = 'c01a0000-0000-4000-8000-00000000000a' then
    raise exception 'HR2: % no es la cuenta A de un carril. Paro.', c;
  end if;

  select id into loc from public.locations where account_id = c and name = 'Norte Mercado';
  if loc is null then raise exception 'HR2: no está el local Norte Mercado en %', c; end if;
  -- Ningún disparador llama a un transportista desde el carril.
  update public.locations set dispatch_mode = 'manual', address = 'Calle Inventada 12, 28000 Madrid', city = 'Madrid'
   where id = loc;

  select id into g  from public.kitchen_unit where account_id = c and abbreviation = 'g';
  select id into ud from public.kitchen_unit where account_id = c and abbreviation = 'ud';
  select id into ml from public.kitchen_unit where account_id = c and abbreviation = 'l';
  select id into ch_glovo from public.sales_channel where account_id = c and slug = 'glovo';
  select id into ch_uber  from public.sales_channel where account_id = c and slug = 'uber';
  select id into ch_je    from public.sales_channel where account_id = c and slug = 'justeat';
  if g is null or ud is null or ch_glovo is null or ch_uber is null or ch_je is null then
    raise exception 'HR2: faltan unidades o canales en %', c;
  end if;

  -- Quien factura en el tique: NIF y dirección inventados, solo en el carril.
  begin
    update public.accounts set cif = 'B00000000' where id = c;
    update public.company set tax_id = 'B00000000'
     where account_id = c and id in (select company_id from public.location_company where location_id = loc and account_id = c);
  exception when others then raise notice 'HR2: no se pudo poner el NIF inventado: %', sqlerrm;
  end;

  -- ── Marcas ────────────────────────────────────────────────────────────────
  insert into public.brand (account_id, name, slug, ownership_type, color, logo_url, is_active, catalog_source, qr_caption, shop_url)
  values (c, 'Brasa Norte', 'brasa-norte', 'own', '#E8642C', 'https://capturas.folvy.invalid/brasa-norte.svg', true, 'folvy',
          'Pide directo y ahorra', 'https://brasa-norte.ejemplo.test')
  returning id into b_brasa;
  insert into public.brand (account_id, name, slug, ownership_type, color, logo_url, is_active, catalog_source, qr_caption, shop_url)
  values (c, 'La Pita Azul', 'la-pita-azul', 'own', '#1D4E89', 'https://capturas.folvy.invalid/la-pita-azul.svg', true, 'folvy',
          'Pide directo y ahorra', 'https://la-pita-azul.ejemplo.test')
  returning id into b_pita;
  insert into public.brand_location_availability (account_id, brand_id, location_id, is_active)
  values (c, b_brasa, loc, true), (c, b_pita, loc, true);

  -- ── Ingredientes y envases (lo que sale en «Ingredientes» del modo cocinero) ─
  i_brioche  := pg_temp.receta(c, 'raw', 'Pan brioche', ud);
  i_ternera  := pg_temp.receta(c, 'raw', 'Carne de ternera picada', g);
  i_cheddar  := pg_temp.receta(c, 'raw', 'Queso cheddar en lonchas', g);
  i_bacon    := pg_temp.receta(c, 'raw', 'Bacon ahumado', g);
  i_cebolla  := pg_temp.receta(c, 'raw', 'Cebolla caramelizada', g);
  i_lechuga  := pg_temp.receta(c, 'raw', 'Lechuga iceberg', g);
  i_tomate   := pg_temp.receta(c, 'raw', 'Tomate en rodajas', g);
  i_salsa    := pg_temp.receta(c, 'raw', 'Salsa de la casa (mostaza y mayonesa)', g);
  i_pollo    := pg_temp.receta(c, 'raw', 'Pollo entero de corral', g);
  i_adobo    := pg_temp.receta(c, 'raw', 'Adobo de pimentón y ajo', g);
  i_alitas   := pg_temp.receta(c, 'raw', 'Alitas de pollo', g);
  i_bbq      := pg_temp.receta(c, 'raw', 'Salsa barbacoa', g);
  i_patata   := pg_temp.receta(c, 'raw', 'Patata agria cortada', g);
  i_aceite   := pg_temp.receta(c, 'raw', 'Aceite de girasol alto oleico', g);
  i_pita     := pg_temp.receta(c, 'raw', 'Pan de pita', ud);
  i_shawarma := pg_temp.receta(c, 'raw', 'Muslo de pollo adobado al shawarma', g);
  i_yogur    := pg_temp.receta(c, 'raw', 'Salsa de yogur y ajo', g);
  i_tahini   := pg_temp.receta(c, 'raw', 'Tahini', g);
  i_garbanzo := pg_temp.receta(c, 'raw', 'Masa de falafel (garbanzo y perejil)', g);
  i_hummus   := pg_temp.receta(c, 'raw', 'Hummus', g);
  i_pepino   := pg_temp.receta(c, 'raw', 'Pepino encurtido', g);
  i_filo     := pg_temp.receta(c, 'raw', 'Bizcocho de vainilla', g);
  i_pistacho := pg_temp.receta(c, 'raw', 'Mezcla de tres leches', g);
  i_miel     := pg_temp.receta(c, 'raw', 'Nata montada', g);
  i_queso    := pg_temp.receta(c, 'raw', 'Salsa de queso cheddar', g);
  i_rebozado := pg_temp.receta(c, 'raw', 'Rebozado crujiente (harina y huevo)', g);
  i_tortilla := pg_temp.receta(c, 'raw', 'Totopos de maíz', g);
  i_guaca    := pg_temp.receta(c, 'raw', 'Guacamole', g);
  i_jalap    := pg_temp.receta(c, 'raw', 'Jalapeños en rodajas', g);
  e_tarta    := pg_temp.receta(c, 'packaging', 'Tarrina de postre con tapa', ud);
  e_caja     := pg_temp.receta(c, 'packaging', 'Caja de burger kraft', ud);
  e_bolsa    := pg_temp.receta(c, 'packaging', 'Bolsa de papel con asas', ud);
  e_pollo    := pg_temp.receta(c, 'packaging', 'Envase térmico de pollo', ud);
  e_bandeja  := pg_temp.receta(c, 'packaging', 'Bandeja de cartón compostable', ud);
  e_papel    := pg_temp.receta(c, 'packaging', 'Papel antigrasa para pita', ud);

  -- ── Platos: receta (por ración), alérgenos y pasos ─────────────────────────
  r_burger := pg_temp.receta(c, 'dish', 'Burger Brasa Clásica', ud);
  perform pg_temp.linea(c, r_burger, i_brioche, 1, ud, 1);
  perform pg_temp.linea(c, r_burger, i_ternera, 180, g, 2);
  perform pg_temp.linea(c, r_burger, i_cheddar, 40, g, 3);
  perform pg_temp.linea(c, r_burger, i_cebolla, 30, g, 4);
  perform pg_temp.linea(c, r_burger, i_lechuga, 15, g, 5);
  perform pg_temp.linea(c, r_burger, i_tomate, 25, g, 6);
  perform pg_temp.linea(c, r_burger, i_salsa, 20, g, 7);
  perform pg_temp.linea(c, r_burger, e_caja, 1, ud, 8);
  perform pg_temp.alergenos(r_burger, array['gluten','eggs','milk','mustard'], array['sesame','soy']);
  perform pg_temp.paso(r_burger, 1, 'Tuesta el pan brioche por la cara del corte en la plancha, 40 segundos.', 'prep', 1, 200);
  perform pg_temp.paso(r_burger, 2, 'Bolea la carne en 180 g, aplástala en la plancha y sala. 2 minutos por cada lado.', 'cooking', 4, 230);
  perform pg_temp.paso(r_burger, 3, 'Pon el cheddar encima en el último minuto y tapa con la campana para fundirlo.', 'cooking', 1, 230);
  perform pg_temp.paso(r_burger, 4, 'Monta: salsa en las dos tapas, lechuga, tomate, carne con queso y cebolla caramelizada. Cierra en su caja.', 'finishing', 1, null);
  update public.recipe_item set prep_time_minutes = 3, cook_time_minutes = 5 where id = r_burger;

  r_pollo := pg_temp.receta(c, 'dish', 'Medio pollo a la brasa', ud);
  perform pg_temp.linea(c, r_pollo, i_pollo, 650, g, 1);
  perform pg_temp.linea(c, r_pollo, i_adobo, 25, g, 2);
  perform pg_temp.linea(c, r_pollo, e_pollo, 1, ud, 3);
  perform pg_temp.alergenos(r_pollo, array['mustard'], array['celery']);
  perform pg_temp.paso(r_pollo, 1, 'Unta el pollo con el adobo la víspera y déjalo en cámara.', 'prep', 10, 4);
  perform pg_temp.paso(r_pollo, 2, 'Ásalo en el asador de brasa hasta 75 °C en el centro del muslo.', 'cooking', 60, 220);
  perform pg_temp.paso(r_pollo, 3, 'Córtalo en dos por el esternón y pinta con su jugo.', 'finishing', 2, null);
  perform pg_temp.paso(r_pollo, 4, 'Sirve en el envase térmico con la piel hacia arriba para que no se ablande.', 'serving', 1, null);

  r_alitas := pg_temp.receta(c, 'dish', 'Pollo crujiente con salsa BBQ', ud);
  perform pg_temp.linea(c, r_alitas, i_alitas, 220, g, 1);
  perform pg_temp.linea(c, r_alitas, i_rebozado, 60, g, 2);
  perform pg_temp.linea(c, r_alitas, i_bbq, 50, g, 3);
  perform pg_temp.linea(c, r_alitas, e_bandeja, 1, ud, 4);
  perform pg_temp.alergenos(r_alitas, array['gluten','eggs','mustard','celery'], array['soy','milk']);
  perform pg_temp.paso(r_alitas, 1, 'Pasa las tiras de pollo por el rebozado y sacude el exceso.', 'prep', 2, null);
  perform pg_temp.paso(r_alitas, 2, 'Fríe a 175 °C durante 5 minutos, hasta 75 °C en el centro.', 'cooking', 5, 175);
  perform pg_temp.paso(r_alitas, 3, 'Escurre y napa con la salsa barbacoa templada.', 'finishing', 1, null);
  perform pg_temp.paso(r_alitas, 4, 'Emplata en la bandeja con la salsa extra aparte.', 'serving', 1, null);

  r_patatas := pg_temp.receta(c, 'dish', 'Patatas cargadas', ud);
  perform pg_temp.linea(c, r_patatas, i_patata, 220, g, 1);
  perform pg_temp.linea(c, r_patatas, i_aceite, 15, g, 2);
  perform pg_temp.linea(c, r_patatas, i_queso, 60, g, 3);
  perform pg_temp.linea(c, r_patatas, i_bacon, 30, g, 4);
  perform pg_temp.linea(c, r_patatas, i_salsa, 20, g, 5);
  perform pg_temp.linea(c, r_patatas, e_bandeja, 1, ud, 6);
  perform pg_temp.alergenos(r_patatas, array['milk','eggs','mustard'], array['gluten']);
  perform pg_temp.paso(r_patatas, 1, 'Primera fritura a 150 °C, 6 minutos. Reserva.', 'cooking', 6, 150);
  perform pg_temp.paso(r_patatas, 2, 'Segunda fritura a 180 °C hasta que doren, 3 minutos.', 'cooking', 3, 180);
  perform pg_temp.paso(r_patatas, 3, 'Cubre con la salsa de queso caliente y el bacon crujiente.', 'finishing', 1, null);
  perform pg_temp.paso(r_patatas, 4, 'Termina con un hilo de salsa de la casa y sirve en bandeja.', 'serving', 1, null);

  r_nachos := pg_temp.receta(c, 'dish', 'Nachos de la casa', ud);
  perform pg_temp.linea(c, r_nachos, i_tortilla, 120, g, 1);
  perform pg_temp.linea(c, r_nachos, i_queso, 70, g, 2);
  perform pg_temp.linea(c, r_nachos, i_guaca, 50, g, 3);
  perform pg_temp.linea(c, r_nachos, i_jalap, 15, g, 4);
  perform pg_temp.linea(c, r_nachos, e_bandeja, 1, ud, 5);
  perform pg_temp.alergenos(r_nachos, array['milk'], array['gluten']);
  perform pg_temp.paso(r_nachos, 1, 'Extiende los totopos en la bandeja.', 'prep', 1, null);
  perform pg_temp.paso(r_nachos, 2, 'Cubre con la salsa de queso caliente.', 'finishing', 1, null);
  perform pg_temp.paso(r_nachos, 3, 'Reparte guacamole y jalapeños por encima y sirve al momento.', 'serving', 1, null);

  r_pita := pg_temp.receta(c, 'dish', 'Pita de pollo shawarma', ud);
  perform pg_temp.linea(c, r_pita, i_pita, 1, ud, 1);
  perform pg_temp.linea(c, r_pita, i_shawarma, 150, g, 2);
  perform pg_temp.linea(c, r_pita, i_yogur, 30, g, 3);
  perform pg_temp.linea(c, r_pita, i_tahini, 10, g, 4);
  perform pg_temp.linea(c, r_pita, i_tomate, 25, g, 5);
  perform pg_temp.linea(c, r_pita, i_pepino, 20, g, 6);
  perform pg_temp.linea(c, r_pita, e_papel, 1, ud, 7);
  perform pg_temp.alergenos(r_pita, array['gluten','milk','sesame'], array['eggs','mustard']);
  perform pg_temp.paso(r_pita, 1, 'Dora el pollo de shawarma en la plancha hasta que quede crujiente por los bordes.', 'cooking', 5, 220);
  perform pg_temp.paso(r_pita, 2, 'Calienta la pita 20 segundos por cada lado y ábrela.', 'prep', 1, 200);
  perform pg_temp.paso(r_pita, 3, 'Rellena: salsa de yogur, pollo, tomate, pepino y un hilo de tahini.', 'finishing', 1, null);
  perform pg_temp.paso(r_pita, 4, 'Envuélvela en el papel antigrasa, con el lado abierto hacia arriba.', 'serving', 1, null);

  r_falafel := pg_temp.receta(c, 'dish', 'Pita de falafel', ud);
  perform pg_temp.linea(c, r_falafel, i_pita, 1, ud, 1);
  perform pg_temp.linea(c, r_falafel, i_garbanzo, 120, g, 2);
  perform pg_temp.linea(c, r_falafel, i_hummus, 40, g, 3);
  perform pg_temp.linea(c, r_falafel, i_tomate, 25, g, 4);
  perform pg_temp.linea(c, r_falafel, i_tahini, 15, g, 5);
  perform pg_temp.linea(c, r_falafel, e_papel, 1, ud, 6);
  perform pg_temp.alergenos(r_falafel, array['gluten','sesame'], array['milk','mustard']);
  perform pg_temp.paso(r_falafel, 1, 'Forma 4 bolas de 30 g con la masa de falafel.', 'prep', 2, null);
  perform pg_temp.paso(r_falafel, 2, 'Fríe a 175 °C hasta que estén doradas, 4 minutos.', 'cooking', 4, 175);
  perform pg_temp.paso(r_falafel, 3, 'Calienta la pita, unta el hummus y rellena con falafel y tomate.', 'finishing', 1, null);
  perform pg_temp.paso(r_falafel, 4, 'Termina con tahini y envuelve en el papel antigrasa.', 'serving', 1, null);

  r_baklava := pg_temp.receta(c, 'dish', 'Tarta tres leches', ud);
  perform pg_temp.linea(c, r_baklava, i_filo, 90, g, 1);
  perform pg_temp.linea(c, r_baklava, i_pistacho, 70, g, 2);
  perform pg_temp.linea(c, r_baklava, i_miel, 30, g, 3);
  perform pg_temp.linea(c, r_baklava, e_tarta, 1, ud, 4);
  perform pg_temp.alergenos(r_baklava, array['gluten','eggs','milk'], array['nuts']);
  perform pg_temp.paso(r_baklava, 1, 'Corta una porción de 190 g de la bandeja del día (bizcocho ya empapado).', 'prep', 1, 4);
  perform pg_temp.paso(r_baklava, 2, 'Riega con una cucharada más de tres leches.', 'finishing', 1, null);
  perform pg_temp.paso(r_baklava, 3, 'Cubre con nata montada y cierra la tarrina. Sale en frío.', 'serving', 1, null);

  -- ── Carta: categorías y platos de cada marca ───────────────────────────────
  insert into public.menu_category (account_id, brand_id, name, position) values (c, b_brasa, 'Burgers', 1) returning id into cat;
  insert into public.menu_item (account_id, brand_id, recipe_item_id, photo_url, name, description, price, vat_rate, menu_category_id, category, position, product_type, source)
  values (c, b_brasa, r_burger, 'https://capturas.folvy.invalid/fotos/cheeseburger.jpg', 'Burger Brasa Clásica', 'Ternera 180 g, cheddar, cebolla caramelizada y salsa de la casa en pan brioche.', 11.90, 10, cat, 'Burgers', 1, 'item', 'manual')
  returning id into m_burger;
  insert into public.menu_item (account_id, brand_id, recipe_item_id, photo_url, name, description, price, vat_rate, menu_category_id, category, position, product_type, source)
  values (c, b_brasa, r_burger, 'https://capturas.folvy.invalid/fotos/cheeseburger.jpg', 'Burger Doble Brasa', 'Doble de ternera, doble de cheddar y bacon ahumado.', 14.50, 10, cat, 'Burgers', 2, 'item', 'manual')
  returning id into m_doble;
  insert into public.menu_category (account_id, brand_id, name, position) values (c, b_brasa, 'Pollo a la brasa', 2) returning id into cat;
  insert into public.menu_item (account_id, brand_id, recipe_item_id, name, description, price, vat_rate, menu_category_id, category, position, product_type, source)
  values (c, b_brasa, r_pollo, 'Medio pollo a la brasa', 'Pollo de corral adobado y asado lentamente en brasa.', 10.50, 10, cat, 'Pollo a la brasa', 1, 'item', 'manual')
  returning id into m_pollo;
  insert into public.menu_item (account_id, brand_id, recipe_item_id, photo_url, name, description, price, vat_rate, menu_category_id, category, position, product_type, source)
  values (c, b_brasa, r_alitas, 'https://capturas.folvy.invalid/fotos/pollo-crujiente.jpg', 'Pollo crujiente con salsa BBQ', 'Tiras de pollo rebozado crujiente con salsa barbacoa.', 7.90, 10, cat, 'Pollo a la brasa', 2, 'item', 'manual')
  returning id into m_alitas;
  insert into public.menu_category (account_id, brand_id, name, position) values (c, b_brasa, 'Para acompañar', 3) returning id into cat;
  insert into public.menu_item (account_id, brand_id, recipe_item_id, photo_url, name, description, price, vat_rate, menu_category_id, category, position, product_type, source)
  values (c, b_brasa, r_patatas, 'https://capturas.folvy.invalid/fotos/patatas-cargadas.jpg', 'Patatas cargadas', 'Patatas fritas con queso fundido, bacon y salsa de la casa.', 3.90, 10, cat, 'Para acompañar', 1, 'item', 'manual')
  returning id into m_patatas;
  insert into public.menu_item (account_id, brand_id, recipe_item_id, photo_url, name, description, price, vat_rate, menu_category_id, category, position, product_type, source)
  values (c, b_brasa, r_nachos, 'https://capturas.folvy.invalid/fotos/nachos.jpg', 'Nachos de la casa', 'Totopos de maíz con queso fundido, guacamole y jalapeños.', 6.90, 10, cat, 'Para acompañar', 2, 'item', 'manual')
  returning id into m_nachos;

  insert into public.menu_category (account_id, brand_id, name, position) values (c, b_pita, 'Pitas', 1) returning id into cat;
  insert into public.menu_item (account_id, brand_id, recipe_item_id, photo_url, name, description, price, vat_rate, menu_category_id, category, position, product_type, source)
  values (c, b_pita, r_pita, 'https://capturas.folvy.invalid/fotos/kebab-pollo.jpg', 'Pita de pollo shawarma', 'Pollo especiado, salsa de yogur, tomate, pepino y tahini.', 9.50, 10, cat, 'Pitas', 1, 'item', 'manual')
  returning id into m_pita;
  insert into public.menu_category (account_id, brand_id, name, position) values (c, b_pita, 'Platos', 2) returning id into cat;
  insert into public.menu_item (account_id, brand_id, recipe_item_id, photo_url, name, description, price, vat_rate, menu_category_id, category, position, product_type, source)
  values (c, b_pita, r_falafel, 'https://capturas.folvy.invalid/fotos/kebab-falafel.jpg', 'Pita de falafel', 'Falafel casero, hummus, tomate y salsa de tahini en pan de pita.', 8.90, 10, cat, 'Platos', 1, 'item', 'manual')
  returning id into m_falafel;
  insert into public.menu_category (account_id, brand_id, name, position) values (c, b_pita, 'Postres', 3) returning id into cat;
  insert into public.menu_item (account_id, brand_id, recipe_item_id, photo_url, name, description, price, vat_rate, menu_category_id, category, position, product_type, source)
  values (c, b_pita, r_baklava, 'https://capturas.folvy.invalid/fotos/tres-leches.jpg', 'Tarta tres leches', 'Bizcocho empapado en tres leches con nata montada.', 4.50, 10, cat, 'Postres', 1, 'item', 'manual')
  returning id into m_baklava;

  -- ── Pedidos vivos (minutos normales: entraron hace 4–16 min) ───────────────
  -- 1 · Glovo · Brasa Norte · en preparación · la reparte Glovo
  insert into public.sale (account_id, location_id, brand_id, channel_id, source, sold_at, opened_at, accepted_at, total, paid, payment_method,
                           status, order_status, service_type, external_channel_text, platform_order_code, platform_order_ref,
                           customer_name, customer_phone, customer_note, raw_tab)
  values (c, loc, b_brasa, ch_glovo, 'hubrise', now() - interval '9 minutes', now() - interval '9 minutes', now() - interval '9 minutes',
          31.70, 31.70, 'Glovo', 'open', 'in_preparation', 'platform_delivery', 'Glovo', '284', '100000004821',
          'Lucía M.', '+34 600 000 001', 'Sin servilletas, gracias', '{"service_type":"delivery","channel":"Glovo"}')
  returning id into s;
  insert into public.sale_line (account_id, sale_id, raw_text, product_name, quantity, unit_price, line_total, menu_item_id, line_type, map_source)
  values (c, s, 'Burger Brasa Clásica', 'Burger Brasa Clásica', 2, 11.90, 23.80, m_burger, 'product', 'manual') returning id into l;
  insert into public.sale_line (account_id, sale_id, raw_text, product_name, quantity, line_type, parent_sale_line_id, map_source)
  values (c, s, 'Sin cebolla', 'Sin cebolla', 1, 'modifier', l, 'manual'),
         (c, s, 'Extra de bacon', 'Extra de bacon', 1, 'modifier', l, 'manual');
  insert into public.sale_line (account_id, sale_id, raw_text, product_name, quantity, unit_price, line_total, menu_item_id, line_type, map_source)
  values (c, s, 'Patatas cargadas', 'Patatas cargadas', 2, 3.90, 7.80, m_patatas, 'product', 'manual');

  -- 2 · Uber Eats · La Pita Azul · aceptado · lo repartimos nosotros, rider asignado
  insert into public.sale (account_id, location_id, brand_id, channel_id, source, sold_at, opened_at, accepted_at, total, paid, payment_method,
                           status, order_status, service_type, external_channel_text, platform_order_code,
                           customer_name, customer_phone, delivery_address, delivery_instructions, raw_tab,
                           dispatch_mode, carrier_code, delivery_state, rider_name, rider_phone, rider_transport_type, has_courier, rider_seen_at, eta_pickup)
  values (c, loc, b_pita, ch_uber, 'hubrise', now() - interval '5 minutes', now() - interval '5 minutes', now() - interval '5 minutes',
          22.90, 22.90, 'Uber Eats', 'open', 'accepted', 'own_delivery', 'Uber Eats', 'A3F9C',
          'Daniel R.', '+34 600 000 002', 'Calle Inventada 45, 3º B, 28000 Madrid', 'Portero automático: 3B', '{"service_type":"delivery","channel":"Uber Eats"}',
          'manual', 'catcher', 'assigned', 'Repartidor 07', '+34 600 000 077', 'moto', true, now() - interval '1 minute', now() + interval '6 minutes')
  returning id into s;
  insert into public.sale_line (account_id, sale_id, raw_text, product_name, quantity, unit_price, line_total, menu_item_id, line_type, map_source)
  values (c, s, 'Pita de pollo shawarma', 'Pita de pollo shawarma', 1, 9.50, 9.50, m_pita, 'product', 'manual'),
         (c, s, 'Pita de falafel', 'Pita de falafel', 1, 8.90, 8.90, m_falafel, 'product', 'manual'),
         (c, s, 'Tarta tres leches', 'Tarta tres leches', 1, 4.50, 4.50, m_baklava, 'product', 'manual');

  -- 3 · Just Eat · Brasa Norte · listo, esperando al repartidor de Just Eat
  insert into public.sale (account_id, location_id, brand_id, channel_id, source, sold_at, opened_at, accepted_at, ready_at, total, paid, payment_method,
                           status, order_status, service_type, external_channel_text, platform_order_code,
                           customer_name, customer_phone, raw_tab)
  values (c, loc, b_brasa, ch_je, 'hubrise', now() - interval '16 minutes', now() - interval '16 minutes', now() - interval '16 minutes', now() - interval '2 minutes',
          18.40, 18.40, 'Just Eat', 'open', 'awaiting_collection', 'platform_delivery', 'Just Eat', '71234567',
          'Marta G.', '+34 600 000 003', '{"service_type":"delivery","channel":"Just Eat"}')
  returning id into s;
  insert into public.sale_line (account_id, sale_id, raw_text, product_name, quantity, unit_price, line_total, menu_item_id, line_type, map_source)
  values (c, s, 'Medio pollo a la brasa', 'Medio pollo a la brasa', 1, 10.50, 10.50, m_pollo, 'product', 'manual'),
         (c, s, 'Pollo crujiente con salsa BBQ', 'Pollo crujiente con salsa BBQ', 1, 7.90, 7.90, m_alitas, 'product', 'manual');

  -- 4 · Glovo · La Pita Azul · recién aceptado · la reparte Glovo
  insert into public.sale (account_id, location_id, brand_id, channel_id, source, sold_at, opened_at, accepted_at, total, paid, payment_method,
                           status, order_status, service_type, external_channel_text, platform_order_code, platform_order_ref,
                           customer_name, customer_phone, raw_tab)
  values (c, loc, b_pita, ch_glovo, 'hubrise', now() - interval '3 minutes', now() - interval '3 minutes', now() - interval '3 minutes',
          19.00, 19.00, 'Glovo', 'open', 'accepted', 'platform_delivery', 'Glovo', '291', '100000004907',
          'Pablo S.', '+34 600 000 004', '{"service_type":"delivery","channel":"Glovo"}')
  returning id into s;
  insert into public.sale_line (account_id, sale_id, raw_text, product_name, quantity, unit_price, line_total, menu_item_id, line_type, map_source)
  values (c, s, 'Pita de pollo shawarma', 'Pita de pollo shawarma', 2, 9.50, 19.00, m_pita, 'product', 'manual') returning id into l;
  insert into public.sale_line (account_id, sale_id, raw_text, product_name, quantity, line_type, parent_sale_line_id, map_source)
  values (c, s, 'Sin pepino', 'Sin pepino', 1, 'modifier', l, 'manual');

  raise notice 'HR2: sembradas 2 marcas, 7 recetas, 9 platos de carta y 4 pedidos en Norte Mercado (%).', loc;
end $$;

select set_config('folvy.reparto_tal_cual', '', true);
