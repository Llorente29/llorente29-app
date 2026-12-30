-- supabase/migrations/20261230T2100_vvtwk1_ven3_las_demas.sql
--
-- VEN3 · LAS DEMÁS VENTAS EN PAPEL (Julio, 30/12). La primera (20261230T2000) se ha visto en ERP10 y de vuelta en Sumied, igual.
--   1. Da por buenas las 31 propuestas de las empresas que tienen encendida su salida a ERP10. Las 9 de los tres clientes de módulos esperan: su salida está apagada.
--   2. Pide también 16 papeles cuya venta YA ESTÁ en los libros (mismo número, día y total): la cola lo comprueba en ERP10, no escribe nada, y su fichero pasa a [CONTABILIZADA].
-- No escribe en los libros: lo hace la cola, de una en una y después de mirar en ERP10; de cada empresa sale una sola hasta verla volver. No se envía nada a ningún cliente.
-- Vuelta atrás: supabase/vuelta-atras/20261230T2100_vvtwk1_ven3_las_demas.down.sql
do $$
declare
  v_ids uuid[]; v_n int; v_t numeric;
  v_ya constant uuid[] := array[
    'ab49e3ca-f966-462a-9ed7-0f84ed66bcfa', 'd2672827-d48a-442f-ace9-0fd468950bc7', '77e1ee7a-61bf-4411-ba6e-706e53d6583c', '1928e04e-5a9b-43d9-af28-25161c4e3acf',
    '88c09b78-08e2-49c3-b308-bfba6f51d74b', '92ca42a0-5067-4532-bb91-54ff0fd22748', '0d27861e-0816-4893-8117-d73c0f8baa44', '5f54ce2e-494e-4492-8505-ccfd6a4b0993',
    '93b60857-5ef1-4d7d-a779-e3968d6c01c1', '975bf447-9a0e-4adf-8085-97a087a8df7a', '27be8d96-0704-4d02-9f0e-84e8a795ad0b', '35524c76-c203-4928-9265-b6859f7094f4',
    '03d4cac7-ed54-41ec-a27c-9994686c4959', 'b2b17783-ae81-416f-b598-586db11ab071', '5d368c6b-c04f-4469-ae56-dae7bbdd5be8', 'a5305bdc-274b-47f4-a286-d28a6a720396'
  ]::uuid[];
begin
  if not exists (select 1 from public.conta_drive_fichero where id = any (v_ya)) then raise notice 'VEN3: aquí no están esos ficheros: nada que hacer.'; return; end if;
  select array_agg(v.fichero_id), count(*), sum((v.venta ->> 'total')::numeric) into v_ids, v_n, v_t from public.conta_venta_papel v
    join public.conta_erp10_salida_empresa z on z.company_id = v.company_id and z.account_id = v.account_id and z.encendida
   where v.estado = 'propuesta';
  if v_n <> 31 or v_t <> 27374.98 then raise exception 'VEN3: tenían que ser 31 y salen % por %. No se toca nada.', v_n, v_t; end if;
  if public._conta_venta_papel_pedir(v_ids, 'lista') <> 31 then raise exception 'VEN3: no se han dado por buenas las 31. No se toca nada.'; end if;
  if public._conta_venta_papel_pedir(v_ya, 'lista') <> 16 then raise exception 'VEN3: los que ya estaban no son los 16 mirados. No se toca nada.'; end if;
  raise notice 'VEN3: 31 dadas por buenas y 16 por comprobar.';
end $$;
