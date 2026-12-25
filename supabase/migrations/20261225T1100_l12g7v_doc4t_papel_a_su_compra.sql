-- supabase/migrations/20261225T1100_l12g7v_doc4t_papel_a_su_compra.sql
--
-- DOC4T · QBO y Anny: octubre de Drive, leído, y cada papel con la compra que ya está en los libros (Julio, 25/12: «si adelantalo. Hay que tener el
-- 4T completo, conciliado y preparado para el cierre»).
--   1. A 32 compras del 4T que no tenían documento (31 de QBO y 1 de Anny) se les pone el suyo. No cambia ningún importe, asiento ni proveedor.
--      · 17 apuntadas en octubre: el fichero ya está subido y leído, pero se apartó por ser anterior al 01/11. Su llegada y su fichero de Drive, y los
--        de las 7 copias del mismo papel, dicen de qué compra son. Dos papeles llevan fecha de septiembre: uno es del 30/09 y su compra está apuntada
--        el 01/10; el otro es un PDF con varias facturas, y la de esta compra es de octubre. La fecha y el importe de las compras no se tocan.
--      · 15 de noviembre: el papel entró como otra factura y se descartó por estar ya en Cegid (23/12). Se pone en la buena el mismo documento.
--   2. Las dos carpetas se leen desde el 01/10/2026 (antes, desde el 01/11).
--   3. Entran las 9 facturas de octubre que no están en los libros (2 de QBO y 7 de Anny; 152,25 € más una de 20,00
--      dólares, que lo dice en su nota), por el camino de siempre
--      (_conta_drive_factura_desde_lectura), sin volver a leerlas: quedan «en revisión» y las guarda sola, o no, la pasada de siempre con sus frenos.
--      Una copia de una de ellas queda como repetida. Que una entre no quiere decir que se apunte: la pasada también puede apartarla.
--   4. Otros 14 ficheros de octubre que no son una compra por apuntar (recibos, justificantes, un extracto…) dicen por qué.
-- No toca Cegid ni Drive; nada va a clientes.
--
-- El repositorio es público: aquí no hay nombres ni números de factura. Cada fila se busca por el md5 de su id.
--
-- LA GUARDA: cada compra viva, sin documento y del 01/10/2026 en adelante; su papel, subido, con el mismo total, del mismo día (o del de al lado) y con un número que acaba en el de
-- la compra (en el PDF que trae varias facturas la lectura solo da la primera: esa se miró a mano). Y de las 9, que no haya en los libros ninguna con
-- su número, ni del mismo importe a 20 días o menos, ni nada así esperando en Cegid (regla de oro, 22/12). Si una no está así, para sin cambiar nada.
-- Lo de antes, en conta_doc4t_respaldo. Vuelta atrás: supabase/vuelta-atras/20261225T1100_l12g7v_doc4t_papel_a_su_compra.down.sql
--
-- cambia: public.supplier_invoice, public.document_inbox, public.conta_drive_fichero, public.conta_recibida_pdf · prueba: supabase/staging/sql/20261225_l12g7v_doc4t_prueba.sql
-- cambia: public.supplier_invoice_change, public.document_activity, public.conta_drive_carpeta, public.supplier_invoice_tax, public.supplier_invoice_line · prueba: supabase/staging/sql/20261225_l12g7v_doc4t_prueba.sql
create table if not exists public.conta_doc4t_respaldo (
  momento text not null check (momento in ('antes', 'nueva')), tabla text not null, clave uuid not null, fila jsonb not null,
  guardado_at timestamptz not null default now(), primary key (momento, tabla, clave));
alter table public.conta_doc4t_respaldo enable row level security;
revoke all on table public.conta_doc4t_respaldo from public, anon, authenticated;

do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_quien constant text := 'Sumied (papel de Drive, 25/12)';
  v_n int; v_mal int; v_total numeric; v_despues numeric; v_debe numeric; v_debe_despues numeric; v_cuantas int; v_cuantas_despues int; r record; v_id uuid; v_res jsonb; v_texto text; v_exacta boolean; v_nueva uuid;
  v_claims text := current_setting('request.jwt.claims', true);
begin
  if not exists (select 1 from public.company where id = v_qbo) then raise notice 'doc4t: esta base no tiene a QBO; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_doc4t_respaldo) then raise notice 'doc4t: ya aplicada; no se repite.'; return; end if;

  -- compra ← llegada. que: «drive» el papel de octubre que se le pone; «copia» otra copia del mismo; «entro» el que entró en noviembre y se descartó.
  create temp table doc4t_par (compra_md5 text not null, llegada_md5 text not null unique, que text not null check (que in ('drive', 'copia', 'entro'))) on commit drop;
  insert into doc4t_par values
    ('adcdf8de85d41748e387f4d7a5358605', 'b6fb8581d25bccd6d8ccc90ccb5c5b81', 'drive'),
    ('6b70e4f1827c32f87558279d9b4d8551', 'f7f11809901fb2041a058e6451c69891', 'drive'),
    ('8c71b3bd1def546a12669f4ff57e3624', '9accc5e2c4860a08c2ef38b070cf6de3', 'drive'),
    ('8c71b3bd1def546a12669f4ff57e3624', 'e3191d1268f7ea5aa87122e97f52177c', 'copia'),
    ('cf1feed8ec5b64fd0efd0ca7b46cb94d', '259ce1962083f813e276241fc2fe4737', 'drive'),
    ('cf1feed8ec5b64fd0efd0ca7b46cb94d', 'c091251a294605f1c905d045782cb8d1', 'copia'),
    ('cf1feed8ec5b64fd0efd0ca7b46cb94d', 'd805bb9b0be1051c3601f5d9dc529a44', 'copia'),
    ('950fb8edd499d97f334a6688af243cec', '628ef45fa717af904a3e6d73679c1406', 'drive'),
    ('32b4f4022d0e23ba49668bcb11df5f12', '2fbc1788dd26d9273595e8430d90aa80', 'drive'),
    ('5901bbb15e8ff4965333638a17c4b6f4', '7c9759e3031d7f0b0179b991523d7aab', 'drive'),
    ('5901bbb15e8ff4965333638a17c4b6f4', 'c52676a48ecf33b9e2e633fe934c49c4', 'copia'),
    ('594140a66f779279001d426b2bea770b', 'fbb2c82f0f2db72f0e994b744d24d285', 'drive'),
    ('594140a66f779279001d426b2bea770b', 'd87573a6314b83adeed47f636dcc15ef', 'copia'),
    ('594140a66f779279001d426b2bea770b', 'b0274d199150edc3ba55f9e2279af851', 'copia'),
    ('a69ee3a271ab5eac420abd9f5128fdbe', 'cb8f3149d108d68b196dfe534de147ae', 'drive'),
    ('a69ee3a271ab5eac420abd9f5128fdbe', '001c5426f71f7f050ff74e753dca3b5f', 'copia'),
    ('b4f95b88b68022240fe26bc11f35b14b', '8021fb91c858cea49da5b8628c234611', 'drive'),
    ('eeff7d11ed54631e7391a2f0ce2e2b3b', '70385a66bc8a5f3858c186bbe05165e5', 'drive'),
    ('00df0cf8b9bd0ce90c929985d3620705', '0a8c9d9e6c9fb76fe0884355e4eadcaf', 'drive'),
    ('cfeaaee65b807e2e0e55f07b31ec8e6c', '234e7655275bf75e33428240e5e4b824', 'drive'),
    ('4e04cf77edef340f55185077ba59259c', '1b005e1e120d391e7756ff247d33a018', 'drive'),
    ('c50a162ac88c1bf7fe7d66414f10c309', '2558bf4ecbc62a70ede65c89cfea1901', 'drive'),
    ('41881a981249985cbd03224f40d96f3e', '1ba572fd6167a1b0541ce4f43b949538', 'drive'),
    ('70ca9617065fd3d5f09a8fd7c197ff5c', '20cd616fa418a45524085ea40174f9d4', 'drive'),
    ('f00d2def5e0568effed223f3af4a1086', '6a0de0902d56eef890e1777bf8d4079e', 'entro'),
    ('4516db274eaf4594487191959822d221', '98b8e41ec8c65a03f9cb226989a757f6', 'entro'),
    ('b220b818ef3e68acf2c20ed833f0feb4', 'd28d0d5c95ecdf09a326cd662145e8e4', 'entro'),
    ('5610364dd71921a2f7d933baf448968b', '894b4600a04dcdf29b112c9d2f1f071a', 'entro'),
    ('22a66aee88e12cc27a73c7085f9288b3', 'e4b0a828e98134cb540512855b21768b', 'entro'),
    ('116c52601612c456009fb45a5d34e214', '535cd7a95421f99009f9583754ffa4d5', 'entro'),
    ('9d20c0e3e3125bf2f84593eae8f08037', '277f9004fcf7c3eb7c397ff1afad6b74', 'entro'),
    ('92c0d05eb063dc294178bb7f4b217f4e', 'b04475eb1fcb0900e66434f89b46c422', 'entro'),
    ('9536cc3c236863c3dab93d7d5470f943', '84181a96c914e33f5a74474cc1af88fc', 'entro'),
    ('8d1e0d5139bcfd1006cf9f2e85d78b6f', '9d34fa208086ba84d30fd5ed0897f619', 'entro'),
    ('d71cd22f712a99fe17ccab911a59ca84', '89e97a77ce5a3068223d01090b688afc', 'entro'),
    ('e9c7ea5343d2ac4f5cf8d318d194b0ff', 'f40d5153f68e70ef86edbb68e35f27fe', 'entro'),
    ('27461fdca46b77084c4e6f2c6b124cf1', '62e531a1c1b844f112f091f3bdea04cf', 'entro'),
    ('e50d0b876176d07e2b5ac42e5ce347bf', '13377d8d5a3e6c0413988292f7a47913', 'entro'),
    ('42890040bf71eebdd08da3bbce6bac64', '55fddd655bed49e5e8b924b6c23c4100', 'entro');

  -- Lo demás de octubre. que: «nueva» no está en los libros y entra; «nueva_copia» otra copia de una de esas; y por qué no se apunta el resto.
  create temp table doc4t_otra (llegada_md5 text primary key, orden int not null, que text not null check (que in ('nueva', 'nueva_copia', 'justificante', 'extracto', 'fianza', 'del_banco'))) on commit drop;
  insert into doc4t_otra values
    ('77018656ca746cf1dc33b07a6874257e', 1, 'nueva'),
    ('b7a4908cb638c9fb03adcd4e668a96bd', 2, 'nueva'),
    ('032678873e9a1c53cf81b6afec141da8', 3, 'nueva'),
    ('468b6653ab057eedc071fbac84b439ff', 4, 'nueva'),
    ('e793cf1bab3db8d5f902339078bebcac', 5, 'nueva'),
    ('72af65140d3decebb740bb3a4a327b2d', 6, 'nueva'),
    ('0ef0f7ca64d99c02350ac0181a6771ff', 7, 'nueva'),
    ('741132f4c16bc05b12daed9ef4ed45fe', 8, 'nueva'),
    ('b6a382541be843959d5d1ceb807d8019', 9, 'nueva'),
    ('1f3047fcd48acc61165d997784ab3ea7', 10, 'nueva_copia'),
    ('2855c6ee983430de2e78400a560bddf9', 11, 'justificante'),
    ('1dbc42c4ce7823683eb269c304404c6c', 12, 'justificante'),
    ('e4e1dfa12460c52d6a89d0c5aaf22447', 13, 'justificante'),
    ('f6c5df0b6c6116e8f2d8bbc255f73243', 14, 'justificante'),
    ('1ae9be15f37890a4c3082a2fc8c30524', 15, 'justificante'),
    ('909407a94240a929df5515b031a5ca86', 16, 'justificante'),
    ('889f83d985db78afdf4306b587cbe318', 17, 'justificante'),
    ('56fd86e9f953cbb3c3d0e0d09efed7c8', 18, 'justificante'),
    ('5d7f3a3845b0051ac55ce279299a2c12', 19, 'justificante'),
    ('f0d1893e964b90a38cf4b0db9a317f13', 20, 'extracto'),
    ('44a810f73fc3f1d93bf6d077409daf76', 21, 'extracto'),
    ('90fdfe9bb622f109e668bc8c10b0e577', 22, 'fianza'),
    ('a102d9df54a4fe4e17e5068100b6c529', 23, 'del_banco'),
    ('21f8e31881c9e13b3427ccfdfb7aead4', 24, 'del_banco');

  create temp table doc4t_fila on commit drop as
    select p.que, p.compra_md5, c.id compra, c.account_id, c.company_id, c.invoice_number numero, c.grand_total total, c.status, c.invoice_date, c.raw_document_url tenia, c.journal_entry_id asiento,
           i.id llegada, i.file_path ruta, i.file_name nombre, i.status llegada_estado,
           coalesce(d.invoice_number, s.validation -> 'factura' -> 'factura' ->> 'numero') leido,
           (s.validation -> 'factura' -> 'factura' ->> 'fecha')::date leido_dia, i.sha256 huella,
           coalesce(d.grand_total, (s.validation -> 'factura' -> 'factura' ->> 'total')::numeric) leido_total,
           d.status descartada, (select count(*) from public.conta_drive_fichero f where f.inbox_id = i.id and f.company_id = c.company_id and f.estado = 'fuera') ficheros,
           exists (select 1 from storage.objects o where o.bucket_id = 'receipt-uploads' and i.file_bucket = 'receipt-uploads' and o.name = i.file_path) subido
      from doc4t_par p
      join public.supplier_invoice c on c.company_id in (v_qbo, v_anny) and md5(c.id::text) = p.compra_md5
      join public.document_inbox i on i.company_id = c.company_id and md5(i.id::text) = p.llegada_md5
      left join public.goods_receipt_ai_session s on s.id = i.ai_session_id
      left join public.supplier_invoice d on p.que = 'entro' and d.id = i.supplier_invoice_id;
  select count(*) into v_n from doc4t_fila;
  if v_n <> 39 then raise exception 'doc4t: se encuentran % de las 39 parejas; no se cambia nada.', v_n; end if;

  -- Cada una, como se midió.
  select count(*) into v_mal from doc4t_fila
   where status in ('anulada', 'descartada') or tenia is not null or invoice_date < date '2026-10-01' or invoice_date > date '2026-11-30' or not subido
      or ruta is null or left(ruta, 37) <> account_id::text || '/'
      or (que = 'entro' and (descartada is distinct from 'descartada' or llegada_estado <> 'factura'))
      or (que <> 'entro' and (llegada_estado <> 'descartado' or ficheros <> 1));
  if v_mal > 0 then raise exception 'doc4t: % parejas no están como se midieron (compra viva, sin documento, y su papel subido y apartado); no se cambia nada.', v_mal; end if;
  select count(*) into v_mal from doc4t_fila
   where compra_md5 <> '41881a981249985cbd03224f40d96f3e'
     and (leido_total is distinct from total or leido_dia is null or abs(leido_dia - invoice_date) > 1 or coalesce(length(regexp_replace(numero, '[^0-9A-Za-z]', '', 'g')), 0) < 2 or leido is null
          or right(regexp_replace(leido, '[^0-9A-Za-z]', '', 'g'), length(regexp_replace(numero, '[^0-9A-Za-z]', '', 'g'))) <> regexp_replace(numero, '[^0-9A-Za-z]', '', 'g'));
  if v_mal > 0 then raise exception 'doc4t: en % parejas el número, el día o el total del papel no es el de la compra; no se cambia nada.', v_mal; end if;
  if exists (select 1 from doc4t_fila where que <> 'copia' group by compra having count(*) <> 1)
     or (select count(distinct compra) from doc4t_fila where que <> 'copia') <> 32
     or exists (select 1 from doc4t_fila c where que = 'copia' and not exists (select 1 from doc4t_fila b where b.compra = c.compra and b.que = 'drive')) then
    raise exception 'doc4t: no sale un papel por compra; no se cambia nada.';
  end if;

  create temp table doc4t_mas on commit drop as
    select p.que, p.orden, p.llegada_md5, i.id llegada, i.company_id, i.status llegada_estado, i.ai_session_id lectura, i.sha256 huella, i.account_id, f.id fichero, f.carpeta_id carpeta, i.file_path ruta,
           s.validation -> 'factura' -> 'factura' ->> 'numero' leido, (s.validation -> 'factura' -> 'factura' ->> 'total')::numeric total,
           (s.validation -> 'factura' -> 'factura' ->> 'fecha')::date fecha, s.validation -> 'factura' -> 'factura' -> 'proveedor' ->> 'nif' nif
      from doc4t_otra p
      join public.document_inbox i on i.company_id in (v_qbo, v_anny) and md5(i.id::text) = p.llegada_md5
      join public.conta_drive_fichero f on f.inbox_id = i.id and f.company_id = i.company_id and f.estado = 'fuera'
      left join public.goods_receipt_ai_session s on s.id = i.ai_session_id;
  if (select count(*) from doc4t_mas) <> 24 or (select count(distinct llegada) from doc4t_mas) <> 24
     or exists (select 1 from doc4t_mas where llegada_estado <> 'descartado' or fecha is null or fecha not between date '2026-10-01' and date '2026-10-31')
     or (select (count(*), sum(total)) from doc4t_mas where que = 'nueva') is distinct from (9::bigint, 172.25)
     or exists (select 1 from doc4t_mas where que = 'nueva' and not exists (select 1 from storage.objects o where o.bucket_id = 'receipt-uploads' and o.name = ruta)) then
    raise exception 'doc4t: los otros 24 ficheros de octubre no están como se midieron; no se cambia nada.';
  end if;
  -- La regla de oro: ninguna de las 9 está ya, ni con el número corto que se teclea en Cegid.
  select count(*) into v_mal from doc4t_mas m
   where m.que = 'nueva' and (exists (
     select 1 from public.supplier_invoice c
      where c.company_id = m.company_id and c.status not in ('anulada', 'descartada')
        and ((round(c.grand_total, 2) = round(m.total, 2) and length(regexp_replace(c.invoice_number, '[^0-9A-Za-z]', '', 'g')) >= 2
                and right(regexp_replace(m.leido, '[^0-9A-Za-z]', '', 'g'), length(regexp_replace(c.invoice_number, '[^0-9A-Za-z]', '', 'g'))) = regexp_replace(c.invoice_number, '[^0-9A-Za-z]', '', 'g'))
          or public.conta_clave_numero(c.invoice_number) = public.conta_clave_numero(m.leido)
          or (round(c.grand_total, 2) = round(m.total, 2) and abs(c.invoice_date - m.fecha) <= 20)))
     or exists (
     select 1 from (select t.company_id, t.importe, t.fecha from public.conta_erp10_traida_libros_doc t where t.tipo in ('recibida', 'otro_gasto', 'bien') and t.estado in ('espera', 'retenido')
                    union all select t.company_id, t.importe, t.fecha from public.conta_erp10_traida_sola_doc t where t.estado in ('espera', 'retenido')) d
      where d.company_id = m.company_id and abs(abs(d.importe) - m.total) <= 0.02 and abs(d.fecha - m.fecha) <= 20));
  if v_mal > 0 then raise exception 'doc4t: % de las 9 facturas nuevas pueden estar ya en los libros; no se cambia nada.', v_mal; end if;
  -- Dos llegadas con el mismo fichero no pueden estar las dos vivas (document_inbox_huella_uq): la copia exacta se queda descartada, con su porqué.
  if exists (select 1 from doc4t_mas m where m.que = 'nueva_copia' and not exists (select 1 from doc4t_mas n where n.que = 'nueva' and n.huella = m.huella and n.company_id = m.company_id)) then
    raise exception 'doc4t: la copia de una de las 9 no es el mismo fichero; no se cambia nada.';
  end if;
  if (select count(*) from public.conta_drive_carpeta where company_id in (v_qbo, v_anny) and activa and desde = date '2026-11-01') <> 2 then
    raise exception 'doc4t: las dos carpetas no se leen desde el 01/11 como se midió; no se cambia nada.';
  end if;

  select count(*), sum(grand_total) into v_cuantas, v_total from public.supplier_invoice where company_id in (v_qbo, v_anny) and status not in ('anulada', 'descartada');
  select sum(l.debit) into v_debe from public.journal_line l where l.entry_id in (select asiento from doc4t_fila);

  insert into public.conta_doc4t_respaldo (momento, tabla, clave, fila)
    select 'antes', 'supplier_invoice', c.id, to_jsonb(c) from public.supplier_invoice c where c.id in (select compra from doc4t_fila)
    union all select 'antes', 'conta_recibida_pdf', x.invoice_id, to_jsonb(x) from public.conta_recibida_pdf x where x.invoice_id in (select compra from doc4t_fila)
    union all select 'antes', 'document_inbox', i.id, to_jsonb(i) from public.document_inbox i where i.id in (select llegada from doc4t_fila where que <> 'entro' union all select llegada from doc4t_mas)
    union all select 'antes', 'conta_drive_fichero', f.id, to_jsonb(f) from public.conta_drive_fichero f where f.estado = 'fuera' and f.inbox_id in (select llegada from doc4t_fila where que <> 'entro' union all select llegada from doc4t_mas)
    union all select 'antes', 'conta_drive_carpeta', k.id, to_jsonb(k) from public.conta_drive_carpeta k where k.company_id in (v_qbo, v_anny);

  -- El documento de cada compra: lo mismo que hace «Subir el PDF» (conta_recibida_papel_poner), con su línea en el historial.
  for r in select * from doc4t_fila where que <> 'copia' loop
    update public.supplier_invoice
       set raw_document_url = r.ruta, no_document_at = null, no_document_reason = null, no_document_by_name = null, updated_at = now()
     where id = r.compra and raw_document_url is null;
    delete from public.conta_recibida_pdf where invoice_id = r.compra;
    insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios)
    values (r.account_id, r.compra, v_quien, 'papel', jsonb_build_array(jsonb_build_object('campo', 'documento', 'antes', null, 'ahora', r.ruta, 'nombre', r.nombre)))
    returning id into v_id;
    insert into public.conta_doc4t_respaldo values ('nueva', 'supplier_invoice_change', v_id, jsonb_build_object('compra', r.compra, 'ruta', r.ruta));
  end loop;

  -- Octubre: la llegada y el fichero de Drive dicen de qué compra son, como cuando la lectura ve que ya estaba.
  for r in select * from doc4t_fila where que <> 'entro' loop
    v_exacta := r.que = 'copia' and exists (select 1 from doc4t_fila b where b.compra = r.compra and b.que = 'drive' and b.huella = r.huella);
    update public.document_inbox set status = case when v_exacta then 'descartado' else 'repetida' end, duplicate_of_invoice_id = r.compra,
           reason = 'Ya estaba la ' || r.numero || ': no se apunta dos veces.', updated_at = now()
     where id = r.llegada;
    update public.conta_drive_fichero set estado = case when v_exacta then 'repetido' else 'repetida' end, texto = 'Ya estaba la ' || r.numero || ': no se apunta dos veces.'
     where inbox_id = r.llegada and estado = 'fuera';
    insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, action, text, detail)
    values (r.account_id, r.company_id, r.llegada, r.compra, 'folvy', 'repetida', 'Es el documento de la ' || r.numero || ', que ya estaba en los libros: no se apunta dos veces.',
            jsonb_build_object('tanda', 'doc4t', 'copia', r.que = 'copia'))
    returning id into v_id;
    insert into public.conta_doc4t_respaldo values ('nueva', 'document_activity', v_id, jsonb_build_object('compra', r.compra, 'llegada', r.llegada));
  end loop;

  -- Lo que tiene que salir: 32 con documento, las mismas compras, el mismo dinero y los mismos asientos.
  select count(*) into v_n from public.supplier_invoice c join doc4t_fila f on f.compra = c.id and f.que <> 'copia' where c.raw_document_url = f.ruta;
  if v_n <> 32 then raise exception 'doc4t: % de las 32 compras quedan con su documento; no se cambia nada.', v_n; end if;
  select count(*) into v_mal from public.supplier_invoice c join public.conta_doc4t_respaldo b on b.momento = 'antes' and b.tabla = 'supplier_invoice' and b.clave = c.id
   where to_jsonb(c) - array['raw_document_url', 'no_document_at', 'no_document_reason', 'no_document_by_name', 'updated_at']
         is distinct from b.fila - array['raw_document_url', 'no_document_at', 'no_document_reason', 'no_document_by_name', 'updated_at'];
  if v_mal > 0 then raise exception 'doc4t: a % compras les ha cambiado algo más que el documento; no se cambia nada.', v_mal; end if;
  select count(*), sum(grand_total) into v_cuantas_despues, v_despues from public.supplier_invoice where company_id in (v_qbo, v_anny) and status not in ('anulada', 'descartada');
  select sum(l.debit) into v_debe_despues from public.journal_line l where l.entry_id in (select asiento from doc4t_fila);
  if (v_cuantas, v_total, v_debe) is distinct from (v_cuantas_despues, v_despues, v_debe_despues) then
    raise exception 'doc4t: las compras o sus asientos no suman lo mismo que antes; no se cambia nada.';
  end if;

  -- 2 · Las dos carpetas, desde el 01/10. Lo que ya se miró no se vuelve a leer: por eso lo de octubre entra aquí.
  update public.conta_drive_carpeta set desde = date '2026-10-01', cambiada_at = now(), cambiada_por = v_quien where company_id in (v_qbo, v_anny);

  -- 3 · Las 9, por el camino de siempre y como lo llama él (el reloj de Drive entra como service_role).
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  for r in select * from doc4t_mas where que = 'nueva' order by orden loop
    v_res := public._conta_drive_factura_desde_lectura(r.carpeta, r.llegada, r.lectura);
    v_nueva := (v_res ->> 'factura_id')::uuid;
    if v_res ->> 'estado' is distinct from 'factura' or v_nueva is null then
      raise exception 'doc4t: una de las 9 no entra como se esperaba (%); no se cambia nada.', v_res ->> 'estado';
    end if;
    update public.conta_drive_fichero set estado = 'factura', texto = left(v_res ->> 'texto', 1000), visto_at = now() where id = r.fichero;
    insert into public.conta_doc4t_respaldo values ('nueva', 'supplier_invoice', v_nueva, jsonb_build_object('llegada', r.llegada));
    -- La lectura no dice la moneda: el papel de esta está en dólares (mirado a mano el 25/12).
    if r.llegada_md5 = 'b7a4908cb638c9fb03adcd4e668a96bd' then
      update public.supplier_invoice set needs_review = true, notes = concat_ws(' ', notes, 'El papel está en dólares: 20,00 USD, no euros. El importe bueno es el del cargo en el banco o la tarjeta.') where id = v_nueva;
    end if;
    -- Su copia exacta, si la tiene.
    update public.document_inbox i set duplicate_of_invoice_id = v_nueva, reason = 'Ya estaba la ' || r.leido || ': no se apunta dos veces.', updated_at = now()
      from doc4t_mas c where c.que = 'nueva_copia' and c.huella = r.huella and c.company_id = r.company_id and i.id = c.llegada;
    update public.conta_drive_fichero f set estado = 'repetido', texto = 'Ya estaba la ' || r.leido || ': no se apunta dos veces.'
      from doc4t_mas c where c.que = 'nueva_copia' and c.huella = r.huella and c.company_id = r.company_id and f.id = c.fichero;
  end loop;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);

  -- 4 · Lo demás de octubre, con su porqué.
  for r in select * from doc4t_mas where que not in ('nueva', 'nueva_copia') loop
    v_texto := case r.que
      when 'justificante' then 'Es un recibo o un justificante, no una factura: no se apunta.'
      when 'extracto' then 'Es un extracto o un cargo sin factura, no una compra: va con su movimiento del banco.'
      when 'fianza' then 'Es la devolución de una fianza, no una compra: va con su movimiento del banco.'
      else 'Su gasto ya está en los libros con su movimiento del banco: no se apunta dos veces.' end;
    update public.document_inbox set reason = v_texto, updated_at = now() where id = r.llegada;
    update public.conta_drive_fichero set estado = case r.que when 'del_banco' then 'repetido' else 'no_es_factura' end, texto = v_texto where id = r.fichero;
  end loop;

  -- Lo que los disparadores dejan para el final (proveedor, UE, pasar sola), ahora: así las comprobaciones lo ven.
  set constraints all immediate;
  -- Al final: 9 más (152,25 € y 20,00 dólares, que se cuentan como 172,25), todas en revisión y con su documento; y nada de octubre sin decir qué es.
  select count(*) - v_cuantas, sum(grand_total) - v_total into v_n, v_despues from public.supplier_invoice where company_id in (v_qbo, v_anny) and status not in ('anulada', 'descartada');
  if (v_n, v_despues) is distinct from (9, 172.25) then raise exception 'doc4t: entran % compras por % y tenían que ser 9 por 172.25; no se cambia nada.', v_n, v_despues; end if;
  if (select count(*) from public.supplier_invoice c join public.conta_doc4t_respaldo b on b.momento = 'nueva' and b.tabla = 'supplier_invoice' and b.clave = c.id
       where c.status = 'en_revision' and c.journal_entry_id is null and c.raw_document_url is not null) <> 9 then
    raise exception 'doc4t: las 9 no quedan en revisión y con su documento; no se cambia nada.';
  end if;
  select count(*) into v_mal from public.conta_drive_fichero f join public.goods_receipt_ai_session s on s.id = (select i.ai_session_id from public.document_inbox i where i.id = f.inbox_id)
   where f.company_id in (v_qbo, v_anny) and f.estado = 'fuera' and s.validation -> 'factura' -> 'factura' ->> 'fecha' between '2026-10-01' and '2026-12-31';
  if v_mal > 0 then raise exception 'doc4t: quedan % ficheros del 4T apartados por su fecha; no se cambia nada.', v_mal; end if;
  raise notice 'doc4t: 32 compras con su documento, sin cambiar su importe; 9 facturas de octubre en revisión; octubre de Drive, leído entero.';
end $$;
