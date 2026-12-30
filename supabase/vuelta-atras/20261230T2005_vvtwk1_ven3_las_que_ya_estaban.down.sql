-- supabase/vuelta-atras/20261230T2005_vvtwk1_ven3_las_que_ya_estaban.down.sql
-- sin prueba con datos: nombra ficheros que solo están en producción; se prueba en el ensayo, en ROLLBACK.
-- VEN3 · Los 22 vuelven a decir lo que decían (los 22, lo mismo).
update public.conta_drive_fichero set texto = 'La ha emitido el propio cliente: no es una factura recibida.'
 where texto like 'Su venta ya está en los libros:%' and id in ('ab49e3ca-f966-462a-9ed7-0f84ed66bcfa', '2a97f73d-ea3b-4e0c-836e-136fec3db14e', '6f0e683d-7430-4cd8-864a-c9dc58f56a9d', 'd2672827-d48a-442f-ace9-0fd468950bc7', '77e1ee7a-61bf-4411-ba6e-706e53d6583c', '1928e04e-5a9b-43d9-af28-25161c4e3acf', '88c09b78-08e2-49c3-b308-bfba6f51d74b',
   '92ca42a0-5067-4532-bb91-54ff0fd22748', '0d27861e-0816-4893-8117-d73c0f8baa44', '5f54ce2e-494e-4492-8505-ccfd6a4b0993',
   '93b60857-5ef1-4d7d-a779-e3968d6c01c1',
   '975bf447-9a0e-4adf-8085-97a087a8df7a', '27be8d96-0704-4d02-9f0e-84e8a795ad0b', '35524c76-c203-4928-9265-b6859f7094f4', '03d4cac7-ed54-41ec-a27c-9994686c4959', 'b2b17783-ae81-416f-b598-586db11ab071', '5d368c6b-c04f-4469-ae56-dae7bbdd5be8', 'a5305bdc-274b-47f4-a286-d28a6a720396', 'fc73776b-a2d6-4a7c-bb3a-f912563e5200', '2c8b4337-082c-4281-b9e2-4f0d4eff3598', '092e9916-d25f-431d-8c46-16abf06f5532', 'c587acc4-9436-435f-9772-37ee64c5e5c9');
