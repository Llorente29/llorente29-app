-- supabase/vuelta-atras/20261220T0745_crmf4_nif_indices.down.sql · Quita los dos índices de la 0745 (no hay datos que perder).
-- Va antes que la vuelta atrás de la 2330 (los índices usan conta_nif_normal).
-- sin prueba con datos: solo quita dos índices; ninguna fila cambia ni hay datos que comprobar (los mide la cuenta de la tanda).
drop index if exists public.conta_cegid_factura_nif_normal_idx;
drop index if exists public.conta_cegid_cliente_nif_normal_idx;
