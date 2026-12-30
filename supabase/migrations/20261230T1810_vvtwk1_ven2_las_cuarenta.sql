-- supabase/migrations/20261230T1810_vvtwk1_ven2_las_cuarenta.sql
--
-- VEN2 · Las 40 ventas de Drive que no están en los libros de su cliente, miradas una a una el 30/12 contra Sumied y ERP10 (por número, también corto, y por cliente, total y
-- fecha). SOLO SE PROPONEN: no sale ninguna. Se dan por buenas en la tanda siguiente, con la función ya desplegada: la de hoy no conoce { ventas: true } y al despertarla
-- haría otra pasada de emitidas a la vez que la suya.
-- Aquí solo van las señas de los ficheros: el número, el cliente y el importe salen de lo leído. Para sin tocar nada si no son 40 o no suman lo mirado.
-- Vuelta atrás: supabase/vuelta-atras/20261230T1810_vvtwk1_ven2_las_cuarenta.down.sql
do $$
declare v_n int; v_t numeric; v_todas constant uuid[] := array[
    '1dc13db9-5fab-49c0-979f-dec3616c2bba', '2564eebe-2a8c-4255-9cd3-65b153c199cf', '2660dc16-a970-4763-ba65-0f518b716adf',
    '35ca2615-db18-4e32-a382-7e7942491dfb', '49158c67-bb6e-436a-8e56-011e179bb6d2', '4ba5ac03-b7a1-425a-94a6-e6a5cfa0a5a1',
    '52ba1366-db79-46db-a169-eb8808fbf3de', '54452038-53cb-4b32-9a39-1b9360b1b328', '5be65b36-e185-4f7e-a3e2-1e8e64a53893',
    '5ed0453f-68c4-4960-866e-1b81fe0a0c78', '673b2c18-54ef-4734-9612-37637d29ffa6', '6996ece7-15ff-404e-ac53-66ac2ea18793',
    '7a063d52-b9d3-4c68-aa56-4dd9b43b486b', '7c1021dc-0d60-4a98-a99a-ea9ebad15268', '7dcb887d-4c6e-4cc2-a79c-8bcfe243fdc9',
    '7e754e87-c60f-49bd-9cd1-32bbd6c9c6d0', '8e240120-ece6-4756-b8ed-f83f6bd08e6d', '91236e0c-8596-4729-afbb-a70e6b964415',
    '9450bcd7-1a34-4285-a5e5-be0db8e2c80d', '98971bb1-0479-41dd-925c-ed40e6012b45', '9b87d873-b11a-4bbc-b58a-2baacd0739f7',
    'a303933f-c7f5-4ab7-911b-ede086a47262', 'a50c4988-b057-4992-a3bc-f281373daa75', 'a67cd9d7-cecd-4c5b-a530-1c22ee596618',
    'b4b719d5-71a9-435d-b71a-9044fc877c67', 'b5220d53-cf56-445d-822d-7e6e2f04e60a', 'b72a6530-8c5a-42d6-83ff-c42252217e11',
    'b8accb97-67c1-4881-b3d9-1ec4129162a4', 'c174fa35-9b2e-4990-876d-00cdbfd3d8b3', 'caac712c-6cc1-4a87-8399-c4e17862e333',
    'ccc53577-adbf-4353-947d-65dea2bc7133', 'ce4926ce-e770-4235-b591-b2fc69f0a4b8', 'de1e6237-e0be-4bc9-a5d2-67212b73a959',
    'ebcad68a-36dd-401b-adbb-4524ed2f36b2', 'ec76eead-467b-4e45-93ff-bd91a2f4e828', 'f048d743-0584-4446-80a3-38ae76edbfa7',
    'f54a3292-1ab6-470e-a445-2efd1c59e4ee', 'f7e6aece-d5c3-45bb-b63f-215ca6989117', 'fa5c5c81-17d8-437a-9f5f-de8956c40114',
    'fe10404e-57a8-49cf-bc34-7bf7575e35ab'
  ]::uuid[];
begin
  if not exists (select 1 from public.conta_drive_fichero where id = any (v_todas)) then raise notice 'VEN2: aquí no están esos ficheros: nada que proponer.'; return; end if;
  perform public._conta_venta_papel_pedir(v_todas, 'propuesta');
  -- Miradas en su papel: mismo cliente y total que otra, pero son otro trabajo. Dos del 01/10 (servicios de días distintos) y una de un precio fijo que se repite.
  update public.conta_venta_papel set son_dos = true
   where fichero_id in ('1dc13db9-5fab-49c0-979f-dec3616c2bba', '52ba1366-db79-46db-a169-eb8808fbf3de', 'ec76eead-467b-4e45-93ff-bd91a2f4e828');
  select count(*), sum((venta ->> 'total')::numeric) into v_n, v_t from public.conta_venta_papel where fichero_id = any (v_todas) and estado = 'propuesta';
  if v_n <> 40 or v_t <> 39389.36 then raise exception 'VEN2: tenían que ser 40 por 39.389,36 y salen % por %. No se toca nada.', v_n, v_t; end if;
  if exists (select 1 from public.conta_venta_papel where estado <> 'propuesta') then raise exception 'VEN2: aquí solo se propone, y hay alguna que saldría.'; end if;
  raise notice 'VEN2: 40 propuestas, y no sale ninguna.';
end $$;
