-- supabase/migrations/20261224T1410_pvt87t_frango_banco_revisado.sql
--
-- FRANGO 2026 · EN BANCOS, LO REVISADO UNO A UNO. Solo la empresa bd73d3ae-… (1557 en ERP10).
-- Julio, 24/12 0:52: la conciliación tiene que servir para detectar cualquier documento que falte.
--
-- Los 1.752 movimientos de los dos bancos (01/01 a 22/12/2026) se revisaron uno a uno el 24/12 contra los cierres de caja de Revo, las
-- facturas de Sumied y los libros de ERP10. Aquí entra ese resultado, para que Bancos › Sin justificante diga lo mismo que la revisión:
--   387 con documento · 251 apuntados en ERP10 sin que tengamos el PDF · 517 que no lo necesitan · 597 que faltan (1.068.649,76 €).
--
-- SOLO AÑADE filas en conta_justificante_revision. NO crea ni cambia ningún asiento ni movimiento: nada sale a ERP10. PARA, sin tocar nada, si
-- algo no es lo medido. Se puede pasar dos veces.
-- Cada línea: estado | f, falta una factura; c, comisión; t, traspaso | nº en la lista del cliente | qué documento | movimientos (banco y día:
-- céntimos, y cuál si hay varios iguales ese día). Los números de cuenta y de préstamo van sin escribir enteros (T11).
--
-- Vuelta atrás: supabase/vuelta-atras/20261224T1410_pvt87t_frango_banco_revisado.down.sql

do $$
declare
  v_e constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_el constant timestamptz := '2026-12-24 00:20:00+00';
  v_cuenta uuid; v_n int; v_sale text;
  v_datos constant text := '
con_documento|||Cierre de caja de Revo del 31/12: tarjeta 353,96 €|C0101:35396
no_lleva|c||Comisión del banco: basta el extracto|C0101:-219 C0101:-4 C0102:-330 C0103:-586 C0104:-697 C0105:-734 S0105:-4 C0106:-493 C0107:-327 C0108:-165 C0109:-351 C0110:-424 C0111:-311 C0112:-729 C0113:-456 C0114:-498 S0114:-4 C0115:-300 S0115:-600 C0116:-226 C0117:-687 C0118:-937 C0119:-305 C0120:-375 C0121:-414 C0122:-300 C0122:-295 C0123:-300 C0123:-546 C0124:-438 C0125:-604 C0126:-790 C0127:-361 C0128:-644 C0129:-383 C0130:-306 C0131:-231 C0201:-260 C0202:-690 C0203:-450 C0204:-480 C0204:-5445 C0205:-163 C0206:-395 C0207:-458 C0208:-220 C0209:-627 C0210:-226 C0211:-269 C0212:-363 C0213:-490 C0214:-488 C0215:-422 C0216:-1822 C0217:-245 C0218:-415 C0219:-423 C0220:-309 C0221:-484 C0222:-456 C0223:-851 C0224:-90 C0225:-367 C0226:-336 C0227:-299 C0228:-603 C0301:-973 C0302:-1103 C0303:-580 C0304:-362 C0304:-5445 C0305:-490 C0306:-308 C0307:-438 C0308:-563 C0309:-576 C0310:-471 C0311:-120 C0312:-292 C0313:-519 S0313:-15000 S0313:-10000 C0314:-403 C0315:-594 C0316:-824 C0317:-242 C0318:-252 C0319:-342 C0320:-362 S0320:-2 C0321:-395 C0322:-622 C0323:-1226 S0323:-5 C0324:-188 C0325:-322 S0325:-2 C0326:-196 S0326:-4 C0327:-552 C0328:-548 C0329:-506 C0330:-987 C0331:-257 S0331:-4034 C0401:-515 C0401:-8 C0402:-184 C0403:-597 C0404:-127 C0404:-5445 C0405:-1044 C0406:-857 C0407:-308 C0408:-745 S0408:-3 C0409:-727 C0410:-340 S0410:-2 C0411:-349 C0412:-634 C0413:-839 C0414:-415 C0415:-467 S0415:-2 C0416:-211 C0417:-389 C0418:-284 C0419:-793 C0420:-738 C0421:-424 C0422:-438 C0423:-263 C0424:-301 C0425:-732 C0426:-782 C0427:-778 C0428:-349 C0429:-333 C0430:-405 S0430:-6748 C0501:-591 C0502:-769 C0503:-590 C0504:-424 S0504:-6 C0505:-191 C0506:-710 C0506:-5445 C0507:-421 C0508:-232 C0509:-732 C0510:-811 C0511:-626 C0512:-488 C0513:-673 C0514:-249 C0515:-888 C0516:-498 C0517:-333 C0518:-810 C0519:-709 C0520:-489 C0521:-240 S0521:-2 S0521:-7 C0522:-251 C0523:-689 C0524:-678 C0525:-931 C0526:-527 C0527:-584 C0528:-270 C0529:-555 C0530:-458 C0531:-612 S0531:-8685 C0601:-940 C0602:-654 C0603:-565 C0603:-5445 C0604:-386 C0605:-278 C0606:-506 C0607:-438 C0608:-632 C0609:-545 C0610:-112 C0611:-510 C0612:-500 C0613:-549 C0614:-543 C0615:-650 C0616:-223 C0617:-266 C0618:-401 C0619:-319 C0620:-546 C0621:-516 C0622:-805 C0623:-372 C0624:-322 C0625:-293 C0626:-391 C0627:-694 C0628:-711 C0629:-267 S0629:-8 C0630:-865 S0630:-6710 C0701:-3 C0701:-456 C0702:-450 S0702:-3 C0703:-147 C0703:-5445 C0704:-697 C0705:-1394 C0706:-792 C0707:-662 C0708:-277 C0709:-977 C0710:-361 C0711:-520 C0712:-363 C0713:-401 C0714:-303 C0715:-829 C0716:-440 S0716:-7 C0717:-230 C0718:-569 C0719:-677 C0720:-528 C0721:-439 C0722:-359 C0723:-220 C0724:-376 C0725:-450 C0726:-455 C0727:-456 C0728:-570 C0729:-175 C0730:-350 C0731:-241 S0731:-6867 C0801:-366 C0802:-273 C0803:-514 C0803:-5445 C0804:-475 C0805:-595 C0806:-609 C0807:-585 C0808:-1133 C0809:-1019 C0810:-1038 S0810:-2 C0811:-370 C0812:-734 C0813:-235 C0814:-270 C0815:-771 C0816:-603 C0817:-564 S0817:-2 C0818:-404 C0819:-630 C0820:-140 C0821:-158 C0822:-655 C0823:-589 C0824:-462 C0825:-369 S0825:-7 C0826:-791 C0827:-548 S0827:-7 C0828:-658 C0829:-577 C0830:-478 C0831:-592 S0831:-7348 C0901:-610 C0902:-186 C0903:-542 C0903:-5445 C0904:-325 C0905:-616 C0906:-762 C0907:-408 C0908:-247 C0909:-390 C0910:-319 C0911:-551 C0915:-412 C0915:-3300 C0916:-484 C0917:-313 C0918:-469 C0919:-272 C0922:-532 C0923:-394 C0924:-279 C0925:-714 C0929:-374 C0930:-237 S0930:-29 S0930:-7519 C1001:-35 C1001:-1081 C1001:-147 C1002:-379 C1003:-692 C1003:-5445 S1005:-2 C1006:-1093 C1007:-480 C1008:-528 C1009:-275 C1013:-742 C1014:-583 C1015:-410 C1016:-317 S1016:-17 C1020:-575 C1021:-495 C1022:-501 C1023:-326 S1023:-26 C1027:-299 C1028:-447 C1029:-613 C1030:-316 S1031:-7018 C1103:-620 C1103:-5445 C1104:-411 C1105:-123 C1106:-167 C1107:-371 S1109:-8 C1110:-584 C1111:-518 C1112:-139 C1113:-242 C1117:-608 C1118:-579 S1118:-2 C1119:-346 C1120:-289 C1124:-341 C1125:-161 C1126:-224 C1127:-537 S1130:-6725 C1201:-460 C1202:-443 C1203:-302 C1203:-5445 C1204:-256 S1207:-18 C1208:-620 C1209:-207 C1210:-384 C1211:-150 C1212:-411 C1213:-778 C1215:-394 C1216:-561 C1217:-335 C1218:-433 C1222:-274
no_lleva|c||Bonificación del banco: basta el extracto|C0101:933 C0201:922 C0301:301 C0401:164 C0501:261 C0601:241 C0701:271 C0801:166 C0901:695 C1001:207 C1101:279 C1201:39
falta||25|Falta el contrato y el cuadro del préstamo acabado en 6156|C0101:-57183 C0201:-57183 C0301:-57183 C0402:-53125 C0404:-4063 C0502:-53228 C0503:-3955 C0601:-57183 C0701:-57183 C0801:-57182 C0905:-29158 C0906:-32137 C1003:-57215 C1111:-61472 C1210:-61439
falta||65|Falta la póliza y su recibo|C0101:-15721 S0113:-13790 S0123:-18589 C0201:-15721 S0212:-13790 C0301:-15721 S0312:-14684 C0401:-15721 S0414:-14684 S0423:-18506 C0501:-15721 S0512:-14684 C0602:-15721 S0612:-14684 C0701:-15721 S0714:-14684 S0723:-18506 C0801:-424 C0801:-24752 S0812:-14684 C0901:-24752 S0914:-14684 C1001:-24752 S1013:-14684 S1023:-18506 C1106:-24752 S1112:-14684 C1203:-24752 S1214:-14684
con_documento|||Cierre de caja de Revo del 01/01: tarjeta 430,70 €|C0102:43070
con_documento|||Cierre de caja de Revo del 02/01: tarjeta 891,20 €|C0103:89120
con_documento|||Cierre de caja de Revo del 03/01: tarjeta 1.141,15 €|C0104:114115
con_documento|||Cierre de caja de Revo del 04/01: tarjeta 1.019,60 €; abonado ese día +1,00 €|C0105:102060
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 05/01|C0105:-410000
apuntado|||Factura y liquidación FP-2266228 (Cegid 2025 2/494)|S0105:39111
falta||66|No coincide con ningún cierre de Revo: falta la liquidación de ese TPV|S0105:2150 S0114:2026 S0320:590 S0323:2300 S0325:893 S0326:2025 S0408:1450 S0410:580 S0415:1106 S0504:3000 S0521:590 S0521:1592 S0629:4130 S0702:1640 S0716:631 S0810:1193 S0817:443 S0825:490 S0827:550 S0930:7360 S1005:1000 S1016:4280 S1023:6420 S1109:3850 S1118:413 S1207:4480
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 05/01|S0105:410000
falta||10|Falta la liquidación de la plataforma que explica este abono|S0105:213457 S0105:126995 S0107:709651 S0107:67521 S0112:98192 S0112:254349 S0113:79124 S0119:228869 S0120:527147 S0120:62855 S0120:150418 S0126:321141 S0127:67167 S0202:398005 S0203:110188 S0204:183222 S0205:522493 S0209:236457 S0210:106280 S0210:70750 S0216:327803 S0217:67773 S0217:217378 S0219:872038 S0223:300756 S0224:34207 S0302:347599 S0303:65870 S0304:124274 S0305:915649 S0309:267887 S0310:104790 S0310:48413 S0316:365062 S0317:28558 S0318:162433 S0319:653798 S0323:294571 S0324:53639 S0330:312022 S0331:63088 S0402:1091754 S0402:184037 S0407:323400 S0407:62640 S0410:99174 S0413:294488 S0414:31543 S0417:938218 S0417:230585 S0420:251087 S0421:30789 S0427:221538 S0428:31110 S0504:279702 S0505:928909 S0505:57199 S0506:150463 S0511:98193 S0511:262405 S0512:55667 S0518:291590 S0519:723980 S0519:32129 S0520:142967 S0525:181794 S0526:42348 S0601:398258 S0602:48201 S0603:89854 S0605:769142 S0608:272441 S0609:56675 S0610:95764 S0615:335736 S0616:46858 S0618:135610 S0622:1076914 S0622:555171 S0623:54311 S0629:458969 S0630:67180 S0703:626771 S0703:105316 S0706:439845 S0707:39192 S0710:82232 S0713:402401 S0714:50666 S0717:750077 S0720:116535 S0720:403168 S0721:53544 S0727:293819 S0728:33540 S0803:310822 S0804:747699 S0804:48612 S0804:131600 S0810:66271 S0810:243010 S0811:30782 S0814:869489 S0817:242501 S0818:37323 S0818:61979 S0824:254580 S0825:23372 S0831:311049 S0901:63880 S0903:79708 S0903:744180 S0908:311201 S0908:49455 S0910:82232 S0914:305664 S0915:41417 S0917:888370 S0917:76728 S0921:316594 S0922:51592 S0928:315771 S0929:79849 S1002:830668 S1002:89530 S1005:331953 S1006:40336 S1013:73905 S1013:245066 S1013:52122 S1019:661805 S1019:304068 S1020:48695 S1020:5462 S1026:277787 S1027:52710 S1102:215290 S1103:54970 S1103:64497 S1104:632099 S1109:323962 S1110:77721 S1110:33583 S1116:245548 S1117:61792 S1117:47850 S1119:668878 S1123:245183 S1124:14105 S1125:28880 S1130:262536 S1201:43677 S1202:24747 S1203:581726 S1207:251383 S1209:34981 S1209:28100 S1210:74599 S1214:318068 S1215:70121 S1216:35959 S1217:675856 S1221:258883 S1222:24734
falta||32|Falta la carta de pago o la resolución del aplazamiento|S0105:-193033 S0205:-193687 S0305:-194278 S0406:-194933 S0505:-195566 S0605:-196220 S0706:-196853 S0805:-197508 S0907:-198166 S1127:-8920 S1127:-36000
apuntado|||Factura 2520615298 (Cegid 2026 2/1)|S0105:-44486
falta|f|28|Falta la factura|S0105:-73013 S0202:-73013
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/31)|S0105:-270000
falta||25|Falta el contrato y el cuadro del préstamo acabado en 4013|S0105:-63480 S0130:-3500 S0202:-62289
apuntado|||Factura 2601C01027041 (Cegid 2026 2/109)|S0105:-5180
falta|f|50|Falta la factura|S0105:-11979 S0729:-11979 S0831:-11979
con_documento|||Cierre de caja de Revo del 05/01: tarjeta 737,65 €; abonado ese día +1,00 €|C0106:73865
con_documento|||Cierre de caja de Revo del 06/01: tarjeta 580,85 €|C0107:58085
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 07/01|C0107:-130000
apuntado|||Factura 2025122015 (Cegid 2025 2/388)|S0107:-15295
apuntado|||Factura INV-36378 (Cegid 2025 2/508)|S0107:-16894
falta|f|35|Falta la factura 2713990365|S0107:-7007
apuntado|||Nómina de Diciembre 2025 (Cegid 2025 9/25)|S0107:-532741
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/50)|S0107:-200000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 07/01|S0107:130000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/55)|S0107:35000
falta|f|19|Falta factura o contrato que justifique este pago de alquiler|S0107:-293870 S0127:-293870 S0209:-293870 S0306:-293870 S0327:-293870 S0522:-293870 S0618:-1800000 S0717:-103000 S0717:-120000 S0717:-104000 S0717:-75000 S0717:-50000 S0818:-120000 S0818:-104000 S0818:-125000 S0921:-120000 S0921:-105000 S0921:-125000 S1216:-120000 S1216:-105000 S1216:-125000
con_documento|||Cierre de caja de Revo del 07/01: tarjeta 405,47 €|C0108:40547
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/77)|S0108:77000
apuntado|||Factura 2252591 (Cegid 2025 2/441)|S0108:-83475
con_documento|||Cierre de caja de Revo del 08/01: tarjeta 331,45 €|C0109:33145
con_documento|||Cierre de caja de Revo del 09/01: tarjeta 843,68 €; abonado ese día +0,51 €|C0110:84419
con_documento|||Cierre de caja de Revo del 10/01: tarjeta 573,30 €|C0111:57330
con_documento|||Cierre de caja de Revo del 11/01: tarjeta 1.197,25 €; abonado ese día -17,75 €|C0112:117950
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 12/01|C0112:-333000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 12/01|S0112:333000
apuntado|||Factura @25064229 (Cegid 2025 2/386)|S0112:-48256
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/100)|S0112:-400000
apuntado|||Factura FV25-016284 (Cegid 2025 2/480) + FV25-017021 (Cegid 2025 2/379)|S0112:-66723
falta|f|38|Falta la factura|S0112:-7220 S0210:-7337 S0310:-7370 S0409:-7370 S0508:-7370 S0610:-7370 S0709:-7370 S0714:-747 S0810:-7370 S0812:-800 S0909:-7370 S0914:-800 S1008:-7370 S1015:-800 S1110:-7370 S1112:-800 S1211:-7370 S1215:-800
falta|f|46|Falta la factura|S0112:-9261 S0226:-5743 S0507:-9160 S0708:-4389 S1007:-4809 S1207:-1555
con_documento|||Cierre de caja de Revo del 12/01: tarjeta 703,45 €|C0113:70345
con_documento|||Cierre de caja de Revo del 13/01: tarjeta 478,30 €|C0114:47830
apuntado|||Factura es-I-000443962 (Cegid 2026 2/3)|S0114:-24382
falta|f|68|Falta la factura|S0114:-36162 S0204:-27104
con_documento|||Cierre de caja de Revo del 14/01: tarjeta 327,38 €|C0115:32738
falta|f|35|Falta la factura 2714927465|S0115:-23653
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/128)|S0115:-45000
con_documento|||Cierre de caja de Revo del 15/01: tarjeta 379,05 €|C0116:37905
con_documento|||Cierre de caja de Revo del 16/01: tarjeta 674,90 €|C0117:67490
con_documento|||Cierre de caja de Revo del 17/01: tarjeta 1.238,30 €|C0118:123830
con_documento|||Cierre de caja de Revo del 18/01: tarjeta 886,85 €|C0119:88685
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 19/01|C0119:-465000
apuntado|||Factura 26/99 (Cegid 2026 2/8)|S0119:-14404
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 19/01|S0119:465000
con_documento|||Cierre de caja de Revo del 19/01: tarjeta 576,28 €|C0120:57628
apuntado|||Factura 2026/0747 (Cegid 2026 2/2)|S0120:-23639
apuntado|||Factura 9041N 15023022026 (Cegid 2026 2/4)|S0120:-46793
apuntado|||Factura 2025/ASN/3245 (Cegid 2025 2/431)|S0120:-28036
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/157)|S0120:-500000
falta||31|Falta el modelo 111 presentado|S0120:-106407 S0420:-153585 S0720:-167459 S1020:-116881
falta||31|Falta el modelo 115 presentado|S0120:-57000 S0420:-57000 S0720:-57000 S1020:-57000
apuntado|||Factura 25/3789 (Cegid 2025 2/485)|S0120:-31808
con_documento|||Cierre de caja de Revo del 20/01: tarjeta 529,00 €|C0121:52900
falta|f|35|Falta la factura 2715024543|S0121:-12291
con_documento|||Cierre de caja de Revo del 21/01: tarjeta 274,90 €|C0122:27490
apuntado|||Factura FV25-018280 (Cegid 2025 2/385)|S0122:-40381
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/180)|S0122:-200000
con_documento|||Cierre de caja de Revo del 22/01: tarjeta 710,61 €|C0123:71061
con_documento|||Cierre de caja de Revo del 23/01: tarjeta 664,98 €|C0124:66498
con_documento|||Cierre de caja de Revo del 24/01: tarjeta 1.191,80 €|C0125:119180
con_documento|||Cierre de caja de Revo del 25/01: tarjeta 1.210,61 €|C0126:121061
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 26/01|C0126:-512000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 26/01|S0126:512000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/196)|S0126:-350000
con_documento|||Cierre de caja de Revo del 26/01: tarjeta 444,30 €|C0127:44430
apuntado|||Factura 2200899947 (Cegid 2025 2/387)|S0127:-72328
falta|f|67|Falta la factura|S0127:-820343
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/206)|S0127:200000
con_documento|||Cierre de caja de Revo del 27/01: tarjeta 674,20 €|C0128:67420
con_documento|||Cierre de caja de Revo del 28/01: tarjeta 538,45 €|C0129:53845
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 29/01|C0129:-164500
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 29/01|S0129:164500
apuntado|||Factura 25035726 (Cegid 2025 2/389); pago de una parte|S0129:-41600 S0129:-200
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/219)|S0129:-30000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/221)|S0129:-100000
con_documento|||Cierre de caja de Revo del 29/01: tarjeta 416,50 €; abonado ese día +0,01 €|C0130:41651
con_documento|||Cierre de caja de Revo del 30/01: tarjeta 459,91 €|C0131:45991
con_documento|||Cierre de caja de Revo del 31/01: tarjeta 824,90 €; abonado ese día -366,45 €|C0201:45845
con_documento|||Cierre de caja de Revo del 01/02: tarjeta 880,66 €; abonado ese día +366,35 €|C0202:124701
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 02/02|C0202:-185000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 02/02|S0202:185000
con_documento|||Factura YI26-001212104 (FAC-00139)|S0202:-6194
apuntado|||Factura FM26/1723 (Cegid 2026 2/40)|S0202:-11979
falta|f|26|Falta la factura|S0202:-44486 S0901:-44486 S1002:-44486 S1102:-44486 S1201:-44486
apuntado|||Cuota de la nómina del mes anterior; cuadra al céntimo o por redondeo|S0202:-234222 S0302:-219497 S0331:-182653 S0505:-290873 S0529:-298149 S0630:-214701 S0804:-167551 S0831:-168876 S0930:-9290 S1005:-193742 S1104:-278318 S1130:-322855
con_documento|||Cierre de caja de Revo del 02/02: tarjeta 628,85 €|C0203:62885
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 03/02|C0203:-62500
falta|f|35|Falta la factura 2715233512|S0203:-17272
falta||9|Falta el recibo de la cuota|S0203:-3000 S0415:-3000 S0715:-3000 S1020:-3000
apuntado|||Factura y liquidación FP-2289491 (Cegid 2026 2/54)|S0203:11754
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 03/02|S0203:62500
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/264)|S0203:490000
apuntado|||Nómina de Enero (Cegid 9/1)|S0203:-503922
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/260)|S0203:-200000
con_documento|||Cierre de caja de Revo del 03/02: tarjeta 502,10 €|C0204:50210
falta|f|35|Falta la factura 2715254274|S0204:-1471
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/277)|S0204:-100000
con_documento|||Cierre de caja de Revo del 04/02: tarjeta 493,55 €; abonado ese día -0,50 €|C0205:49305
apuntado|||Factura 2026002167 (Cegid 2026 2/46)|S0205:-15331
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/287)|S0205:-300000
falta||71|Falta saber qué es: préstamo, anticipo o pago|S0205:-100000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/295)|S0205:-50000
con_documento|||Cierre de caja de Revo del 05/02: tarjeta 557,43 €|C0206:55743
apuntado|||Factura INV-37221 (Cegid 2026 2/41)|S0206:-16995
con_documento|||Cierre de caja de Revo del 06/02: tarjeta 531,00 €|C0207:53100
con_documento|||Cierre de caja de Revo del 07/02: tarjeta 506,95 €|C0208:50695
con_documento|||Cierre de caja de Revo del 08/02: tarjeta 1.057,29 €|C0209:105729
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 09/02|C0209:-357000
apuntado|||Factura 2602C00943456 (Cegid 2026 2/113)|S0209:-5180
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 09/02|S0209:357000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/317)|S0209:-160000
apuntado|||Factura 2252983 (Cegid 2025 2/469)|S0209:-70416
apuntado|||Factura A-10136 (Cegid 2025 2/391)|S0209:-64614
con_documento|||Cierre de caja de Revo del 09/02: tarjeta 323,50 €|C0210:32350
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri Prosperidad. El movimiento sí consta en sus libros (3/253)|S0210:-100000
con_documento|||Cierre de caja de Revo del 10/02: tarjeta 287,50 €|C0211:28750
falta|f|35|Falta la factura 2716367877|S0211:-25854
con_documento|||Cierre de caja de Revo del 11/02: tarjeta 394,95 €|C0212:39495
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 12/02|C0212:-99800
falta|f|35|Falta la factura 2716395195|S0212:-21873
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 12/02|S0212:99800
apuntado|||Factura es-I-000452645 (Cegid 2026 2/58)|S0212:-19929
apuntado|||Factura 2025/ASN/3952 (Cegid 2025 2/433)|S0212:-26160
apuntado|||Factura FV25-018910 (Cegid 2025 2/390)|S0212:-33519
con_documento|||Cierre de caja de Revo del 12/02: tarjeta 625,90 €|C0213:62590
falta||4|Retirada de cajero: falta en qué se gastó|S0213:-25000 S0305:-60000 S0310:-50000 S0407:-60000 S0513:-60000 S0525:-50000 S0604:-60000 S0605:-60000 S0608:-60000 S0703:-50000 S0703:-50000:2 S0713:-30000 S0729:-60000 S0729:-60000:2 S0804:-60000 S0807:-30000 S0811:-60000 S0811:-60000:2 S0907:-60000 S0907:-30000 S0907:-20000 S0909:-60000 S0914:-60000 S0914:-60000:2 S0915:-60000 S1007:-60000 S1009:-60000 S1013:-60000 S1014:-60000 S1109:-60000
con_documento|||Cierre de caja de Revo del 13/02: tarjeta 493,45 €|C0214:49345
con_documento|||Cierre de caja de Revo del 14/02: tarjeta 1.380,90 €; abonado ese día -776,70 €|C0215:60420
con_documento|||Cierre de caja de Revo del 15/02: tarjeta 1.564,60 €; abonado ese día +776,70 €|C0216:234130
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 16/02|C0216:-403000
falta|f|36|Falta la factura|S0216:-87974 S0327:-275493 S0601:-65364
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 16/02|S0216:403000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/368)|S0216:-300000
con_documento|||Cierre de caja de Revo del 16/02: tarjeta 451,40 €|C0217:45140
con_documento|||Cierre de caja de Revo del 17/02: tarjeta 699,27 €|C0218:69927
apuntado|||Factura 26002732 (Cegid 2026 2/43)|S0218:-20832
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/385)|S0218:-200000
con_documento|||Cierre de caja de Revo del 18/02: tarjeta 401,55 €|C0219:40155
falta|f|35|Falta la factura 2716513869|S0219:-24790
con_documento|||Cierre de caja de Revo del 19/02: tarjeta 339,00 €|C0220:33900
apuntado|||Factura FV26-000262 (Cegid 2026 2/5)|S0220:-36348
falta|f|37|Falta la factura|S0220:-58600 S0224:-58600 S0311:-58636
con_documento|||Cierre de caja de Revo del 20/02: tarjeta 543,85 €|C0221:54385
con_documento|||Cierre de caja de Revo del 21/02: tarjeta 935,48 €|C0222:93548
con_documento|||Cierre de caja de Revo del 22/02: tarjeta 1.332,28 €|C0223:133228
con_documento|||Cierre de caja de Revo del 23/02: tarjeta 161,80 €|C0224:16180
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 24/02|C0224:-483400
falta|f|35|Falta la factura 2716602804|S0224:-32831
apuntado|||Factura 26/742 (Cegid 2026 2/141)|S0224:-14404
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 24/02|S0224:483400
apuntado|||Factura @26005223 (Cegid 2026 2/50)|S0224:-45240
apuntado|||Factura FV26-001006 (Cegid 2026 2/47)|S0224:-43779
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/427)|S0224:-800000
con_documento|||Cierre de caja de Revo del 24/02: tarjeta 292,10 €|C0225:29210
falta|f|49|Falta la factura|S0225:-10285 S0519:-16940 S1203:-10890
apuntado|||Factura 2200946063 (Cegid 2026 2/6)|S0225:-60839
apuntado|||Factura 2602460 (Cegid 2026 2/48)|S0225:-877693
con_documento|||Cierre de caja de Revo del 25/02: tarjeta 386,90 €|C0226:38690
apuntado|||Factura 2026/1328 (Cegid 2026 2/57)|S0226:-23639
con_documento|||Cierre de caja de Revo del 26/02: tarjeta 362,55 €|C0227:36255
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 27/02|C0227:-103200
con_documento|||Factura YI26-002504798 (FAC-00152)|S0227:-6360
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 27/02|S0227:103200
con_documento|||Cierre de caja de Revo del 27/02: tarjeta 865,40 €|C0228:86540
con_documento|||Cierre de caja de Revo del 28/02: tarjeta 1.307,00 €; abonado ese día +0,02 €|C0301:130702
con_documento|||Cierre de caja de Revo del 01/03: tarjeta 1.663,50 €; abonado ese día -2,00 €|C0302:166150
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 02/03|C0302:-308100
apuntado|||Factura 2620090473 (Cegid 2026 2/232)|S0302:-44486
apuntado|||Factura FM26/1866 (Cegid 2026 2/66)|S0302:-11979
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 02/03|S0302:308100
apuntado|||Factura 1099165303 (Cegid 2026 2/49)|S0302:-75851
apuntado|||Factura 260301183002975 (Cegid 2026 2/77)|S0302:-73013
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/483)|S0302:-253000
con_documento|||Cierre de caja de Revo del 02/03: tarjeta 570,33 €|C0303:57033
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 03/03|C0303:-56400
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 03/03|S0303:56400
apuntado|||Factura 2618525 (Cegid 2026 2/30)|S0303:-5260
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/499)|S0303:200000
apuntado|||Nómina de Febrero (Cegid 9/2)|S0303:-392295 S0306:-15402
con_documento|||Cierre de caja de Revo del 03/03: tarjeta 523,75 €|C0304:52375
apuntado|||Factura FP-2309354 (Cegid 2026 2/78)|S0304:-2685
con_documento|||Cierre de caja de Revo del 04/03: tarjeta 425,10 €|C0305:42510
apuntado|||Factura INV-38111 (Cegid 2026 2/72)|S0305:-16295
apuntado|||Factura 2026013503 (Cegid 2026 2/68)|S0305:-15294
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/522)|S0305:-150000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/523)|S0305:-75000
apuntado|||Factura 2026/ASN/174 (Cegid 2026 2/23)|S0305:-26962
apuntado|||Factura MT 26066 (Cegid 2026 2/79)|S0305:-47955
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/533)|S0305:-360000
con_documento|||Cierre de caja de Revo del 05/03: tarjeta 476,20 €|C0306:47620
falta|f|35|Falta la factura 2716820613|S0306:-10493
apuntado|||Factura 2603C00866038 (Cegid 2026 2/123)|S0306:-5180
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/559)|S0306:320000
con_documento|||Cierre de caja de Revo del 06/03: tarjeta 699,73 €; abonado ese día +0,01 €|C0307:69974
con_documento|||Cierre de caja de Revo del 07/03: tarjeta 889,30 €|C0308:88930
con_documento|||Cierre de caja de Revo del 08/03: tarjeta 1.130,31 €; abonado ese día +18,25 €|C0309:114856
con_documento|||Cierre de caja de Revo del 09/03: tarjeta 446,64 €|C0310:44664
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 10/03|C0310:-452000
apuntado|||Factura SINES2602845 (Cegid 2026 2/80)|S0310:-23639
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/583)|S0310:-400000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 10/03|S0310:452000
con_documento|||Cierre de caja de Revo del 10/03: tarjeta 180,98 €|C0311:18098
falta|f|53|Falta la factura de marzo de TheFork|S0311:-17400
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/595)|S0311:-400000
con_documento|||Cierre de caja de Revo del 11/03: tarjeta 325,98 €|C0312:32598
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 12/03|C0312:-50000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 12/03|S0312:50000
falta|f|35|Falta la factura 2717886735|S0312:-33016
con_documento|||Cierre de caja de Revo del 12/03: tarjeta 569,75 €|C0313:56975
falta||24|Falta el contrato y el cuadro del préstamo acabado en 7032|S0313:3000000 S0331:-7225 S0430:-56752 S0529:-56752 S0630:-56752 S0803:-56880 S0831:-56752 S0930:-56752 S1030:-19500 S1102:-37308 S1130:-56752
con_documento|||Cierre de caja de Revo del 13/03: tarjeta 552,00 €; abonado ese día +0,05 €|C0314:55205
con_documento|||Cierre de caja de Revo del 14/03: tarjeta 1.162,36 €; abonado ese día -0,90 €|C0315:116146
con_documento|||Cierre de caja de Revo del 15/03: tarjeta 1.498,00 €|C0316:149800
con_documento|||Cierre de caja de Revo del 16/03: tarjeta 369,25 €|C0317:36925
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 17/03|C0317:-413000
falta|f|35|Falta la factura 2717974025|S0317:-24719
apuntado|||Factura 26/1384 (Cegid 2026 2/142)|S0317:-14404
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 17/03|S0317:413000
apuntado|||Factura 2253368 (Cegid 2025 2/377)|S0317:-79665
falta|f|69|Falta la factura|S0317:-65054
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/631)|S0317:-300000
con_documento|||Cierre de caja de Revo del 17/03: tarjeta 263,58 €|C0318:26358
con_documento|||Cierre de caja de Revo del 18/03: tarjeta 413,00 €|C0319:41300
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/648)|S0319:-300000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/655)|S0319:-1000000
falta||7|Falta el extracto de la cuenta Sabadell acabada en 42|S0319:-3000000 S0430:22500 S0504:430000 S0618:570000
con_documento|||Cierre de caja de Revo del 19/03: tarjeta 490,30 €|C0320:49030
con_documento|||Cierre de caja de Revo del 20/03: tarjeta 633,28 €|C0321:63328
con_documento|||Cierre de caja de Revo del 21/03: tarjeta 1.221,83 €; abonado ese día -473,55 €|C0322:74828
con_documento|||Cierre de caja de Revo del 22/03: tarjeta 1.394,70 €; abonado ese día +473,56 €|C0323:186826
con_documento|||Cierre de caja de Revo del 23/03: tarjeta 306,95 €|C0324:30695
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 24/03|C0324:-469000
falta|f|35|Falta la factura 2718101483|S0324:-16020
apuntado|||Factura 2621648 (Cegid 2026 2/33)|S0324:-10863
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 24/03|S0324:469000
con_documento|||Cierre de caja de Revo del 24/03: tarjeta 424,10 €|C0325:42410
apuntado|||Factura 2605260 (Cegid 2026 2/69)|S0325:-863491
con_documento|||Cierre de caja de Revo del 25/03: tarjeta 198,95 €; abonado ese día +1,75 €|C0326:20070
con_documento|||Cierre de caja de Revo del 26/03: tarjeta 439,50 €; abonado ese día +0,15 €|C0327:43965
apuntado|||Factura 26005498 (Cegid 2026 2/71)|S0327:-42137
apuntado|||Factura FV26-002288 (Cegid 2026 2/61)|S0327:-41528
apuntado|||Factura 26029 (Cegid 2026 2/65)|S0327:-27830
apuntado|||Factura 26010448 (Cegid 2026 2/28)|S0327:-70876
apuntado|||Factura 59 (Cegid 2026 2/87)|S0327:-84800
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/690)|S0327:-555000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/695)|S0327:-150000
con_documento|||Cierre de caja de Revo del 27/03: tarjeta 832,95 €|C0328:83295
con_documento|||Cierre de caja de Revo del 28/03: tarjeta 725,91 €|C0329:72591
con_documento|||Cierre de caja de Revo del 29/03: tarjeta 1.063,05 €|C0330:106305
apuntado|||Factura 1099185030 (Cegid 2026 2/75)|S0330:-60805
apuntado|||Factura 144/2026 (Cegid 2026 2/88)|S0330:-31460
con_documento|||Cierre de caja de Revo del 30/03: tarjeta 414,41 €|C0331:41441
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 31/03|C0331:-406700
falta|f|35|Falta la factura 2718231539|S0331:-36690
con_documento|||Factura YI26-003992988 (FAC-00182)|S0331:-6360
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 31/03|S0331:406700
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/734)|S0331:-350000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/736)|S0331:80000
con_documento|||Cierre de caja de Revo del 31/03: tarjeta 691,10 €|C0401:69110
apuntado|||Nómina de Marzo (Cegid 9/3)|S0401:-392295 S0401:107223 S0402:-107223 S0402:-231030
apuntado|||Factura 2620145512 (Cegid 2026 2/100)|S0401:-44486
apuntado|||Factura 260401183002940 (Cegid 2026 2/101)|S0401:-73013
con_documento|||Cierre de caja de Revo del 01/04: tarjeta 347,70 €|C0402:34770
apuntado|||Factura FM26/2006 (Cegid 2026 2/90)|S0402:-11979
apuntado|||Factura FV26-002811 (Cegid 2026 2/70)|S0402:-36700
apuntado|||Factura MT 26101 (Cegid 2026 2/102)|S0402:-47955
apuntado|||Factura 2026/ASN/537 (Cegid 2026 2/24)|S0402:-25026
apuntado|||Factura A-12502 (Cegid 2025 2/493)|S0402:-65934
con_documento|||Cierre de caja de Revo del 02/04: tarjeta 938,55 €|C0403:93855
con_documento|||Cierre de caja de Revo del 03/04: tarjeta 744,65 €; abonado ese día -534,30 €|C0404:21035
con_documento|||Cierre de caja de Revo del 04/04: tarjeta 896,75 €; abonado ese día +534,75 €|C0405:143150
con_documento|||Cierre de caja de Revo del 05/04: tarjeta 1.175,68 €; abonado ese día +1,12 €|C0406:117680
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/786)|S0406:-100000
con_documento|||Cierre de caja de Revo del 06/04: tarjeta 300,90 €|C0407:30090
falta|f|35|Falta la factura 2718358794|S0407:-26854
apuntado|||Factura 2604C00543527 (Cegid 2026 2/129)|S0407:-5180
falta|f|48|Falta la factura|S0407:-10863 S0429:-7866 S0811:-9835 S1006:-12784 S1021:-11431 S1120:-6886 S1211:-12784
con_documento|||Cierre de caja de Revo del 07/04: tarjeta 704,70 €|C0408:70470
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 08/04|C0408:-495000
apuntado|||Factura FP-2329562 (Cegid 2026 2/103)|S0408:-3750
apuntado|||Factura 2026024741 (Cegid 2026 2/97)|S0408:-15240
apuntado|||Factura INV-39221 (Cegid 2026 2/92)|S0408:-15061
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 08/04|S0408:495000
con_documento|||Cierre de caja de Revo del 08/04: tarjeta 539,40 €|C0409:53940
apuntado|||Factura SINES2603375 (Cegid 2026 2/104)|S0409:-23639
apuntado|||Factura 2253817 (Cegid 2025 2/492); se pagó 0,04 € de menos respecto a la factura|S0409:-93020
apuntado|||Factura FV26-004118 (Cegid 2026 2/85)|S0409:-40639
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/821)|S0409:-550000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/815)|S0409:-100000
con_documento|||Cierre de caja de Revo del 09/04: tarjeta 571,56 €; abonado ese día +0,01 €|C0410:57157
con_documento|||Cierre de caja de Revo del 10/04: tarjeta 513,60 €|C0411:51360
con_documento|||Cierre de caja de Revo del 11/04: tarjeta 595,40 €|C0412:59540
con_documento|||Cierre de caja de Revo del 12/04: tarjeta 1.166,80 €|C0413:116680
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 13/04|C0413:-338000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 13/04|S0413:338000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/853)|S0413:-1000000
con_documento|||Cierre de caja de Revo del 13/04: tarjeta 536,00 €|C0414:53600
con_documento|||Cierre de caja de Revo del 14/04: tarjeta 448,75 €|C0415:44875
apuntado|||Factura 2719385325 (Cegid 2026 2/131)|S0415:-37307
apuntado|||Factura es-I-000470158 (Cegid 2026 2/134)|S0415:-22228
con_documento|||Cierre de caja de Revo del 15/04: tarjeta 353,75 €|C0416:35375
apuntado|||Factura 26/2088 (Cegid 2026 2/144)|S0416:-14404
apuntado|||Factura 2719417903 (Cegid 2026 2/133)|S0416:-15800
con_documento|||Cierre de caja de Revo del 16/04: tarjeta 513,30 €|C0417:51330
con_documento|||Cierre de caja de Revo del 17/04: tarjeta 631,65 €; abonado ese día -371,20 €|C0418:26045
con_documento|||Cierre de caja de Revo del 18/04: tarjeta 917,08 €; abonado ese día +320,20 €|C0419:123728
con_documento|||Cierre de caja de Revo del 19/04: tarjeta 1.113,60 €|C0420:111360
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 20/04|C0420:-443000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 20/04|S0420:443000
falta||31|Falta el modelo 202 presentado|S0420:-428929 S1020:-232572 S1221:-232572
con_documento|||Cierre de caja de Revo del 20/04: tarjeta 516,10 €|C0421:51610
con_documento|||Cierre de caja de Revo del 21/04: tarjeta 497,65 €|C0422:49765
con_documento|||Cierre de caja de Revo del 22/04: tarjeta 307,78 €|C0423:30778
apuntado|||Factura @26015941 (Cegid 2026 2/95)|S0423:-90480
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/913)|S0423:-265000
con_documento|||Cierre de caja de Revo del 23/04: tarjeta 337,20 €|C0424:33720
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/926)|S0424:-100000
apuntado|||Factura FV26-004672 (Cegid 2026 2/94)|S0424:-51210
con_documento|||Cierre de caja de Revo del 24/04: tarjeta 1.059,45 €|C0425:105945
con_documento|||Cierre de caja de Revo del 25/04: tarjeta 1.059,65 €; abonado ese día -0,30 €|C0426:105935
con_documento|||Cierre de caja de Revo del 26/04: tarjeta 1.137,55 €|C0427:113755
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 27/04|C0427:-488000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 27/04|S0427:488000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/938)|S0427:-350000
con_documento|||Cierre de caja de Revo del 27/04: tarjeta 489,45 €|C0428:48945
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/955)|S0428:-560000
con_documento|||Cierre de caja de Revo del 28/04: tarjeta 342,70 €|C0429:34270
con_documento|||Cierre de caja de Revo del 29/04: tarjeta 480,95 €|C0430:48095
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 30/04|C0430:-130000
apuntado|||Factura 2608171 (Cegid 2026 2/99); pago de una parte|S0430:-510074
apuntado|||Factura 26008547 (Cegid 2026 2/93)|S0430:-20832
falta|f|43|Falta la factura|S0430:-45000
con_documento|||Factura YI26-005427918 (FAC-00133)|S0430:-6360
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 30/04|S0430:130000
apuntado|||Factura 1099209261 (Cegid 2026 2/105)|S0430:-107764
con_documento|||Cierre de caja de Revo del 30/04: tarjeta 687,82 €|C0501:68782
con_documento|||Cierre de caja de Revo del 01/05: tarjeta 1.348,26 €; abonado ese día +2,15 €|C0502:135041
con_documento|||Cierre de caja de Revo del 02/05: tarjeta 823,60 €|C0503:82360
con_documento|||Cierre de caja de Revo del 03/05: tarjeta 818,40 €|C0504:81840
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 04/05|C0504:-293500
falta|f|44|Falta la factura|S0504:-28453 S0504:-11522
apuntado|||Factura 2620201876 (Cegid 2026 2/153)|S0504:-44486
apuntado|||Factura 260501183002900 (Cegid 2026 2/140)|S0504:-73013
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 04/05|S0504:293500
apuntado|||Nómina de Abril (Cegid 9/5)|S0504:-136686 S0504:-150959 S0504:-231030 S0504:-107223
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1001)|S0504:-430000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1007)|S0504:120000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1009)|S0504:110000
con_documento|||Cierre de caja de Revo del 04/05: tarjeta 213,25 €|C0505:21325
apuntado|||Factura 2026035787 (Cegid 2026 2/149)|S0505:-14968
apuntado|||Factura 2715139072 (Cegid 2026 2/7)|S0505:-23469
apuntado|||Factura FM26/2148 (Cegid 2026 2/138)|S0505:-11979
con_documento|||Cierre de caja de Revo del 05/05: tarjeta 733,60 €|C0506:73360
con_documento|||Factura 2605C00489432 (FAC-00329)|S0506:-5180
apuntado|||Factura 2200966279 (Cegid 2026 2/91)|S0506:-42846
con_documento|||Cierre de caja de Revo del 06/05: tarjeta 584,30 €|C0507:58430
apuntado|||Factura INV-40700 (Cegid 2026 2/156)|S0507:-13789
apuntado|||Factura FP-2346199 (Cegid 2026 2/154)|S0507:-5888
apuntado|||Factura A-00943 (Cegid 2026 2/45)|S0507:-76703
apuntado|||Factura MT 26127 (Cegid 2026 2/152)|S0507:-47955
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1047)|S0507:-150000
falta|f|57|Falta la factura|S0507:-63104 S0722:-39494
con_documento|||Cierre de caja de Revo del 07/05: tarjeta 335,05 €|C0508:33505
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 08/05|C0508:-179600
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 08/05|S0508:179600
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1056)|S0508:-360000
con_documento|||Cierre de caja de Revo del 08/05: tarjeta 864,95 €|C0509:86495
con_documento|||Cierre de caja de Revo del 09/05: tarjeta 1.091,80 €; abonado ese día +0,01 €|C0510:109181
con_documento|||Cierre de caja de Revo del 10/05: tarjeta 928,25 €|C0511:92825
apuntado|||Factura SINES2604419 (Cegid 2026 2/167)|S0511:-23639
con_documento|||Cierre de caja de Revo del 11/05: tarjeta 561,80 €|C0512:56180
con_documento|||Cierre de caja de Revo del 12/05: tarjeta 678,35 €; abonado ese día +0,11 €|C0513:67846
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 13/05|C0513:-409000
apuntado|||Factura es-I-000479166 (Cegid 2026 2/171)|S0513:-20848
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 13/05|S0513:409000
falta||72|Falta saber a qué cuenta propia fueron los 400,00|S0513:-40000
con_documento|||Cierre de caja de Revo del 13/05: tarjeta 393,20 €|C0514:39320
apuntado|||Factura 30/2025 (Cegid 2026 2/84)|S0514:-43560
apuntado|||Factura 2026/ASN/1289 (Cegid 2026 2/255)|S0514:-40998
con_documento|||Cierre de caja de Revo del 14/05: tarjeta 932,40 €|C0515:93240
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1101)|S0515:-250000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1102)|S0515:-340000
con_documento|||Cierre de caja de Revo del 15/05: tarjeta 686,60 €|C0516:68660
con_documento|||Cierre de caja de Revo del 16/05: tarjeta 522,80 €|C0517:52280
con_documento|||Cierre de caja de Revo del 17/05: tarjeta 1.049,65 €|C0518:104965
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 18/05|C0518:-355900
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 18/05|S0518:355900
apuntado|||Factura 26/2732 (Cegid 2026 2/139)|S0518:-14404
con_documento|||Cierre de caja de Revo del 18/05: tarjeta 703,55 €|C0519:70355
falta|f|45|Falta la factura del notario|S0519:-18971 S0519:-14595
apuntado|||Factura 2630526 (Cegid 2026 2/211)|S0519:-10472
con_documento|||Cierre de caja de Revo del 19/05: tarjeta 400,15 €|C0520:40015
apuntado|||Factura 2200975992 (Cegid 2026 2/137)|S0520:-43717
con_documento|||Cierre de caja de Revo del 20/05: tarjeta 216,40 €|C0521:21640
con_documento|||Cierre de caja de Revo del 21/05: tarjeta 296,65 €|C0522:29665
apuntado|||Factura FV26-006699 (Cegid 2026 2/151)|S0522:-50884
apuntado|||Factura 26011450 (Cegid 2026 2/147)|S0522:-20693
con_documento|||Cierre de caja de Revo del 22/05: tarjeta 819,65 €|C0523:81965
con_documento|||Cierre de caja de Revo del 23/05: tarjeta 817,90 €|C0524:81790
con_documento|||Cierre de caja de Revo del 24/05: tarjeta 1.101,20 €|C0525:110120
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 25/05|C0525:-431500
apuntado|||Factura 2610944 (Cegid 2026 2/163)|S0525:-971541
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 25/05|S0525:431500
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1182)|S0525:-350000
con_documento|||Cierre de caja de Revo del 25/05: tarjeta 754,75 €|C0526:75475
con_documento|||Cierre de caja de Revo del 26/05: tarjeta 528,05 €|C0527:52805
apuntado|||Factura @26021361 (Cegid 2026 2/148)|S0527:-78416
con_documento|||Cierre de caja de Revo del 27/05: tarjeta 469,20 €|C0528:46920
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 29/05|C0528:-173800
con_documento|||Cierre de caja de Revo del 28/05: tarjeta 645,05 €|C0529:64505
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 28/05|S0529:173800
con_documento|||Factura YI26-006827716 (FAC-00199)|S0529:-6360
apuntado|||Factura FM26/2294 (Cegid 2026 2/185)|S0529:-11979
con_documento|||Cierre de caja de Revo del 29/05: tarjeta 463,90 €|C0530:46390
con_documento|||Cierre de caja de Revo del 30/05: tarjeta 989,05 €|C0531:98905
con_documento|||Cierre de caja de Revo del 31/05: tarjeta 1.310,70 €; abonado ese día +0,23 €|C0601:131093
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 01/06|C0601:-281400
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 01/06|S0601:281400
apuntado|||Factura 9041N 15270431026 (Cegid 2026 2/184)|S0601:-27229
apuntado|||Factura 2620257506 (Cegid 2026 2/189)|S0601:-44486
apuntado|||Factura 260601183002885 (Cegid 2026 2/188)|S0601:-73013
con_documento|||Cierre de caja de Revo del 01/06: tarjeta 630,00 €|C0602:63000
apuntado|||Nómina de Mayo (Cegid 9/8)|S0602:-155040 S0602:-141700 S0602:-107223 S0602:-76168
falta||74|Los pagos de mayo suman 793,96 más que la nómina apuntada: falta el justificante de estos 800,00|S0602:-80000
apuntado|||Factura A260000211 (Cegid 2026 2/351)|S0602:-5260
con_documento|||Cierre de caja de Revo del 02/06: tarjeta 667,65 €; abonado ese día +1,00 €|C0603:66865
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1263)|S0603:80000
apuntado|||Factura MT 26139 (Cegid 2026 2/206) + A 2026142 (Cegid 2026 2/169)|S0603:-53560
apuntado|||Factura 2026/ASN/921 (Cegid 2026 2/25)|S0603:-40998
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1265)|S0603:60000
con_documento|||Cierre de caja de Revo del 03/06: tarjeta 329,55 €|C0604:32955
apuntado|||Factura FP-2368339 (Cegid 2026 2/205)|S0604:-4892
apuntado|||Factura INV-41396 (Cegid 2026 2/196)|S0604:-15242
con_documento|||Cierre de caja de Revo del 04/06: tarjeta 369,45 €|C0605:36945
apuntado|||Factura 2026047547 (Cegid 2026 2/198)|S0605:-15058
apuntado|||Factura 2606C00410750 (Cegid 2026 2/220)|S0605:-5180
con_documento|||Cierre de caja de Revo del 05/06: tarjeta 632,45 €|C0606:63245
con_documento|||Cierre de caja de Revo del 06/06: tarjeta 627,51 €; abonado ese día -0,01 €|C0607:62750
con_documento|||Cierre de caja de Revo del 07/06: tarjeta 1.065,85 €|C0608:106585
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 08/06|C0608:-407700
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 08/06|S0608:407700
apuntado|||Factura FV26-005922 (Cegid 2026 2/136)|S0608:-49924
apuntado|||Factura A-02170 (Cegid 2026 2/67)|S0608:-67258
apuntado|||Factura 2260367 (Cegid 2026 2/42)|S0608:-74042
con_documento|||Cierre de caja de Revo del 08/06: tarjeta 659,93 €|C0609:65993
apuntado|||Factura SINES2605399 (Cegid 2026 2/203)|S0609:-23639
con_documento|||Cierre de caja de Revo del 09/06: tarjeta 274,60 €; abonado ese día -20,00 €|C0610:25460
falta|f|40|Falta la factura|S0610:-11900 S0717:-11900 S0817:-11900 S0915:-13800 S1013:-13800 S1110:-13800 S1210:-13800
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1333)|S0610:-900000
apuntado|||Factura FV26-007820 (Cegid 2026 2/179)|S0610:-39295
con_documento|||Cierre de caja de Revo del 10/06: tarjeta 671,40 €|C0611:67140
con_documento|||Cierre de caja de Revo del 11/06: tarjeta 525,46 €|C0612:52546
falta|f|73|Falta la factura de Visalia de junio|S0612:-51596
con_documento|||Cierre de caja de Revo del 12/06: tarjeta 507,35 €|C0613:50735
con_documento|||Cierre de caja de Revo del 13/06: tarjeta 847,65 €|C0614:84765
con_documento|||Cierre de caja de Revo del 14/06: tarjeta 928,95 €|C0615:92895
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 15/06|C0615:-436000
apuntado|||Factura es-I-000487850 (Cegid 2026 2/223)|S0615:-10963
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 15/06|S0615:436000
con_documento|||Cierre de caja de Revo del 15/06: tarjeta 397,93 €|C0616:39793
apuntado|||Factura 26/3378 (Cegid 2026 2/204)|S0616:-14404
con_documento|||Cierre de caja de Revo del 16/06: tarjeta 240,55 €|C0617:24055
apuntado|||Factura 2722488558 (Cegid 2026 2/224)|S0617:-20276
con_documento|||Cierre de caja de Revo del 17/06: tarjeta 468,38 €|C0618:46838
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1382)|S0618:350000
con_documento|||Cierre de caja de Revo del 18/06: tarjeta 390,25 €|C0619:39025
apuntado|||Factura FV26-008616 (Cegid 2026 2/187)|S0619:-40385
con_documento|||Cierre de caja de Revo del 19/06: tarjeta 517,25 €|C0620:51725
con_documento|||Cierre de caja de Revo del 20/06: tarjeta 669,65 €|C0621:66965
con_documento|||Cierre de caja de Revo del 21/06: tarjeta 992,25 €|C0622:99225
falta|f|51|Falta la factura|S0622:-20693 S1215:-15148
con_documento|||Cierre de caja de Revo del 22/06: tarjeta 474,85 €|C0623:47485
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1416)|S0623:-100000
con_documento|||Cierre de caja de Revo del 23/06: tarjeta 409,60 €|C0624:40960
apuntado|||Factura 2722651691 (Cegid 2026 2/228)|S0624:-12526
con_documento|||Cierre de caja de Revo del 24/06: tarjeta 489,15 €|C0625:48915
apuntado|||Factura 2612399 (Cegid 2026 2/197); se pagó 97,78 € de más respecto a la factura|S0625:-902524
con_documento|||Cierre de caja de Revo del 25/06: tarjeta 565,05 €|C0626:56505
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 26/06|C0626:-557000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 26/06|S0626:557000
con_documento|||Cierre de caja de Revo del 26/06: tarjeta 641,13 €|C0627:64113
con_documento|||Cierre de caja de Revo del 27/06: tarjeta 637,05 €; abonado ese día +0,02 €|C0628:63707
con_documento|||Cierre de caja de Revo del 28/06: tarjeta 835,35 €; abonado ese día -344,45 €|C0629:49090
con_documento|||Cierre de caja de Revo del 29/06: tarjeta 509,45 €; abonado ese día +344,45 €|C0630:85390
apuntado|||Factura @26026673 (Cegid 2026 2/194)|S0630:-67860
con_documento|||Factura YI26-008077426 (FAC-00195)|S0630:-6360
con_documento|||Cierre de caja de Revo del 30/06: tarjeta 517,15 €; abonado ese día +5,00 €|C0701:52215
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 01/07|C0701:-239000
apuntado|||Factura 2620315523 (Cegid 2026 2/248)|S0701:-44486
apuntado|||Factura 2722809819 (Cegid 2026 2/231)|S0701:-18052
apuntado|||Factura 2200986149 (Cegid 2026 2/186)|S0701:-45859
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 01/07|S0701:239000
con_documento|||Cierre de caja de Revo del 01/07: tarjeta 559,65 €|C0702:55965
apuntado|||Factura FM26/2444 (Cegid 2026 2/234)|S0702:-11979
con_documento|||Cierre de caja de Revo del 02/07: tarjeta 315,75 €|C0703:31575
apuntado|||Nómina de Junio (Cegid 9/9)|S0703:-155040 S0703:-67224 S0703:-141725
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1494)|S0703:-1050000
apuntado|||Factura 2722873376 (Cegid 2026 2/233)|S0703:-34236
apuntado|||Factura 260701183003107 (Cegid 2026 2/244)|S0703:-73013
apuntado|||Factura A260006373 (Cegid 2026 2/365)|S0703:-8482
apuntado|||Factura 2026/ASN/2038 (Cegid 2026 2/257)|S0703:-30108
apuntado|||Factura MT 26192 (Cegid 2026 2/247)|S0703:-47955
con_documento|||Cierre de caja de Revo del 03/07: tarjeta 613,35 €|C0704:61335
con_documento|||Cierre de caja de Revo del 04/07: tarjeta 1.357,10 €; abonado ese día +57,20 €|C0705:141430
con_documento|||Cierre de caja de Revo del 05/07: tarjeta 986,50 €; abonado ese día +11,00 €|C0706:99750
apuntado|||Factura 2026060068 (Cegid 2026 2/250)|S0706:-15990
con_documento|||Factura 2607C00414422 (FAC-00362)|S0706:-5180
apuntado|||Factura INV-43208 (Cegid 2026 2/262)|S0706:-15370
apuntado|||Factura FP-2387760 (Cegid 2026 2/246)|S0706:-4538
apuntado|||Factura 2200955955 (Cegid 2026 2/64)|S0706:-79721
con_documento|||Cierre de caja de Revo del 06/07: tarjeta 715,10 €|C0707:71510
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 07/07|C0707:-452000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1545)|S0707:-250000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 07/07|S0707:452000
con_documento|||Cierre de caja de Revo del 07/07: tarjeta 334,55 €|C0708:33455
falta|f|27|Falta la factura del renting|S0708:-61306 S0804:-63862 S0901:-79191 S1002:-79191 S1102:-79191 S1202:-79191
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1554)|S0708:-750000
apuntado|||Factura FV26-010008 (Cegid 2026 2/226)|S0708:-37718
apuntado|||Factura 2260766 (Cegid 2026 2/81)|S0708:-113638
con_documento|||Cierre de caja de Revo del 08/07: tarjeta 954,46 €; abonado ese día +20,03 €|C0709:97449
con_documento|||Cierre de caja de Revo del 09/07: tarjeta 445,00 €|C0710:44500
apuntado|||Factura 2723778292 (Cegid 2026 2/253)|S0710:-35510
apuntado|||Factura SINES2606865 (Cegid 2026 2/254)|S0710:-23639
con_documento|||Cierre de caja de Revo del 10/07: tarjeta 411,75 €|C0711:41175
con_documento|||Cierre de caja de Revo del 11/07: tarjeta 541,46 €|C0712:54146
con_documento|||Cierre de caja de Revo del 12/07: tarjeta 449,10 €|C0713:44910
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 13/07|C0713:-312800
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 13/07|S0713:312800
con_documento|||Factura VIS-SCV-2026/030754 (FAC-00146)|S0713:-85116
con_documento|||Cierre de caja de Revo del 13/07: tarjeta 366,73 €|C0714:36673
apuntado|||Factura es-I-000497004 (Cegid 2026 2/266)|S0714:-15331
con_documento|||Cierre de caja de Revo del 14/07: tarjeta 870,15 €|C0715:87015
apuntado|||Factura 26/4042 (Cegid 2026 2/245)|S0715:-14404
con_documento|||Cierre de caja de Revo del 15/07: tarjeta 379,05 €|C0716:37905
con_documento|||Cierre de caja de Revo del 16/07: tarjeta 423,45 €|C0717:42345
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 17/07|C0717:-200000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 17/07|S0717:200000
apuntado|||Factura A-03483 (Cegid 2026 2/182)|S0717:-80001
con_documento|||Cierre de caja de Revo del 17/07: tarjeta 563,40 €|C0718:56340
con_documento|||Cierre de caja de Revo del 18/07: tarjeta 828,05 €; abonado ese día +32,00 €|C0719:86005
con_documento|||Cierre de caja de Revo del 19/07: tarjeta 794,85 €|C0720:79485
apuntado|||Factura FV26-010587 (Cegid 2026 2/243)|S0720:-37070
apuntado|||Factura MT 26202 (Cegid 2026 2/296)|S0720:-47955
con_documento|||Cierre de caja de Revo del 20/07: tarjeta 516,20 €|C0721:51620
apuntado|||Factura A260009051 (Cegid 2026 2/370)|S0721:-10078
con_documento|||Cierre de caja de Revo del 21/07: tarjeta 345,55 €|C0722:34555
apuntado|||Factura 2724089337 (Cegid 2026 2/267)|S0722:-10872
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1652)|S0722:-250000
apuntado|||Factura 26018043 (Cegid 2026 2/237)|S0722:-22497
apuntado|||Factura 40/2026 (Cegid 2026 2/230)|S0722:-63600
apuntado|||Factura 26069 (Cegid 2026 2/168)|S0722:-35090
con_documento|||Cierre de caja de Revo del 22/07: tarjeta 391,30 €|C0723:39130
con_documento|||Cierre de caja de Revo del 23/07: tarjeta 520,65 €|C0724:52065
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 24/07|C0724:-398000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 24/07|S0724:398000
con_documento|||Cierre de caja de Revo del 24/07: tarjeta 643,15 €|C0725:64315
con_documento|||Cierre de caja de Revo del 25/07: tarjeta 615,89 €|C0726:61589
con_documento|||Cierre de caja de Revo del 26/07: tarjeta 774,40 €|C0727:77440
apuntado|||Factura 2616493 (Cegid 2026 2/235)|S0727:-893374
con_documento|||Cierre de caja de Revo del 27/07: tarjeta 645,85 €|C0728:64585
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 28/07|C0728:-266000
apuntado|||Factura 2724228807 (Cegid 2026 2/271)|S0728:-39732
falta|f|70|Falta la factura de este importe|S0728:-49276
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 28/07|S0728:266000
con_documento|||Cierre de caja de Revo del 28/07: tarjeta 321,90 €; abonado ese día +0,55 €|C0729:32245
apuntado|||Factura @26032285 (Cegid 2026 2/238); se pagó 0,08 € de menos respecto a la factura|S0729:-100950
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1693)|S0729:-400000
con_documento|||Cierre de caja de Revo del 29/07: tarjeta 572,75 €|C0730:57275
apuntado|||Nómina de Julio (Cegid 9/13)|S0730:-155040 S0730:-141742 S0803:-67001
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. No hemos podido verlo en sus libros|S0730:70000 S0803:-170000 S0804:-180000 S0930:-800000 S0930:70000 S0930:-65000 C1002:-250000 S1002:-10000 S1002:-450000 S1006:-350000 S1009:-150000 S1013:-260000 S1014:-65000 S1019:-120000 S1020:-350000 S1026:-50000 S1026:-50000:2 S1028:-250000 S1029:-160000 S1104:-210000 C1106:-100000 S1117:-190000 S1125:-200000 S1204:-40000 S1204:-550000 S1207:-75000 S1209:-200000 S1210:-300000 S1211:-50000 S1215:-200000 S1215:-150000
con_documento|||Cierre de caja de Revo del 30/07: tarjeta 314,05 €; abonado ese día +0,02 €|C0731:31407
falta||25|Falta el contrato y el cuadro del préstamo acabado en 7070|C0731:2990000 C0801:-778 C0902:-41200 C0903:-31564 C0904:-47858 C0905:-16337 C0906:-325 C1002:-58778 C1003:-78506 C1101:-39796 C1107:-48950 C1109:-52867 C1201:-42871 C1204:-42577 C1206:-32865 C1210:-23178
falta||72|Falta saber a qué cuenta propia fueron los 29.900,00 del préstamo del 31/07|C0731:-2990000
con_documento|||Factura YI26-009550828 (FAC-00171)|S0731:-6360
con_documento|||Cierre de caja de Revo del 31/07: tarjeta 462,00 €|C0801:46200
con_documento|||Cierre de caja de Revo del 01/08: tarjeta 400,30 €|C0802:40030
con_documento|||Cierre de caja de Revo del 02/08: tarjeta 721,70 €; abonado ese día -25,00 €|C0803:69670
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 04/08|C0803:-186500
con_documento|||Cierre de caja de Revo del 03/08: tarjeta 518,00 €|C0804:51800
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 03/08|S0804:186500
apuntado|||Factura FP-2404938 (Cegid 2026 2/292); vales menos comisión|S0804:401
apuntado|||Factura 2026/ASN/1660 (Cegid 2026 2/256)|S0804:-30108
apuntado|||Factura 2620371471 (Cegid 2026 2/279)|S0804:-44486
apuntado|||Factura 260801183003083 (Cegid 2026 2/278)|S0804:-73013
con_documento|||Cierre de caja de Revo del 04/08: tarjeta 724,10 €; abonado ese día +1,70 €|C0805:72580
apuntado|||Factura SINES2607378 (Cegid 2026 2/293)|S0805:-23639
con_documento|||Cierre de caja de Revo del 05/08: tarjeta 541,55 €|C0806:54155
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1765)|S0806:-250000
falta|f|52|Falta la factura|S0806:-15990
con_documento|||Cierre de caja de Revo del 06/08: tarjeta 700,85 €|C0807:70085
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 07/08|C0807:-246500
con_documento|||Factura 2608C00500169 (FAC-00345)|S0807:-5180
apuntado|||Factura INV-44054 (Cegid 2026 2/284)|S0807:-15190
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 07/08|S0807:246500
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1776)|S0807:-200000
con_documento|||Cierre de caja de Revo del 07/08: tarjeta 1.185,75 €; abonado ese día -0,27 €|C0808:118548
con_documento|||Cierre de caja de Revo del 08/08: tarjeta 1.532,95 €|C0809:153295
con_documento|||Cierre de caja de Revo del 09/08: tarjeta 1.030,85 €|C0810:103085
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 11/08|C0811:-371800
con_documento|||Cierre de caja de Revo del 10/08: tarjeta 431,10 €|C0811:43110
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 11/08|S0811:371800
con_documento|||Cierre de caja de Revo del 11/08: tarjeta 807,90 €; abonado ese día +3,80 €|C0812:81170
apuntado|||Factura 2724256639 (Cegid 2026 2/273) + 2725284455 (Cegid 2026 2/294)|S0812:-30861
con_documento|||Factura VIS-SCV-2026/038758 (FAC-00147)|S0812:-117885
falta|f|53|Falta la factura|S0812:-10273
apuntado|||Factura FV26-011924 (Cegid 2026 2/269)|S0812:-56894
con_documento|||Cierre de caja de Revo del 12/08: tarjeta 284,65 €|C0813:28465
con_documento|||Cierre de caja de Revo del 13/08: tarjeta 249,15 €|C0814:24915
con_documento|||Cierre de caja de Revo del 14/08: tarjeta 931,50 €|C0815:93150
con_documento|||Cierre de caja de Revo del 15/08: tarjeta 648,30 €; abonado ese día +0,50 €|C0816:64880
con_documento|||Cierre de caja de Revo del 16/08: tarjeta 770,74 €; abonado ese día -20,50 €|C0817:75024
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 17/08|C0817:-407000
apuntado|||Factura 26/4710 (Cegid 2026 2/291)|S0817:-14404
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 17/08|S0817:407000
con_documento|||Cierre de caja de Revo del 17/08: tarjeta 393,70 €|C0818:39370
apuntado|||Factura de alquiler AGOSTO 26 (Cegid 2026 2/405)|S0818:-102000
con_documento|||Cierre de caja de Revo del 18/08: tarjeta 639,75 €|C0819:63975
con_documento|||Cierre de caja de Revo del 19/08: tarjeta 246,53 €|C0820:24653
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1854)|S0820:-900000
apuntado|||Factura 2261183 (Cegid 2026 2/96)|S0820:-92121
con_documento|||Cierre de caja de Revo del 20/08: tarjeta 240,85 €|C0821:24085
con_documento|||Cierre de caja de Revo del 21/08: tarjeta 638,50 €; abonado ese día +0,01 €|C0822:63851
con_documento|||Cierre de caja de Revo del 22/08: tarjeta 728,10 €|C0823:72810
con_documento|||Cierre de caja de Revo del 23/08: tarjeta 734,85 €|C0824:73485
con_documento|||Cierre de caja de Revo del 24/08: tarjeta 347,60 €|C0825:34760
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 25/08|C0825:-393500
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 25/08|S0825:393500
apuntado|||Factura 2618783 (Cegid 2026 2/285)|S0825:-972346
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1884)|S0825:-200000
con_documento|||Cierre de caja de Revo del 25/08: tarjeta 783,25 €|C0826:78325
falta||6|Falta el extracto de la cuenta que cobra la tarjeta de los fines de semana|S0826:300000 S0914:275000 S0921:160000 S0928:250000 S1005:215000 S1013:330000 S1019:245000 S1027:300000 S1104:255000 S1112:150000 S1116:310000 S1124:200000 S1130:260000 S1210:250000 S1215:100000
falta|f|8|Falta factura, contrato o explicación|S0826:125168 S1019:83500
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1891)|S0826:-320000
con_documento|||Cierre de caja de Revo del 26/08: tarjeta 563,10 €|C0827:56310
con_documento|||Cierre de caja de Revo del 27/08: tarjeta 706,35 €|C0828:70635
con_documento|||Factura YI26-010949083 (FAC-00230)|S0828:-6360
apuntado|||Factura 2725664498 (Cegid 2026 2/300)|S0828:-35320
con_documento|||Cierre de caja de Revo del 28/08: tarjeta 547,10 €|C0829:54710
con_documento|||Cierre de caja de Revo del 29/08: tarjeta 698,35 €; abonado ese día +3,11 €|C0830:70146
con_documento|||Cierre de caja de Revo del 30/08: tarjeta 994,50 €|C0831:99450
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 31/08|C0831:-426000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 31/08|S0831:426000
con_documento|||Cierre de caja de Revo del 31/08: tarjeta 656,75 €|C0901:65675
apuntado|||Factura 2725723781 (Cegid 2026 2/302)|S0901:-41799
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1908)|S0901:-250000
apuntado|||Factura FV26-012670 (Cegid 2026 2/290)|S0901:-50763
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1911)|S0901:-25000
apuntado|||Factura 260901183003030 (Cegid 2026 2/314)|S0901:-73013
con_documento|||Cierre de caja de Revo del 01/09: tarjeta 332,25 €; abonado ese día -14,75 €|C0902:31750
con_documento|||Cierre de caja de Revo del 02/09: tarjeta 538,45 €|C0903:53845
con_documento|||Cierre de caja de Revo del 03/09: tarjeta 458,20 €|C0904:45820
apuntado|||Nómina de Agosto (Cegid 9/14)|S0904:-155040 S0904:-67001 S0904:-141742 S0907:-26590 S0907:-26853
apuntado|||Factura FP-2421043 (Cegid 2026 2/319); vales menos comisión|S0904:19750
con_documento|||Factura 2609C00530297 (FAC-00364)|S0904:-5180
apuntado|||Factura A260015126 (Cegid 2026 2/385)|S0904:-11431
con_documento|||Cierre de caja de Revo del 04/09: tarjeta 667,90 €|C0905:66790
con_documento|||Cierre de caja de Revo del 05/09: tarjeta 782,67 €|C0906:78267
con_documento|||Cierre de caja de Revo del 06/09: tarjeta 601,85 €|C0907:60185
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 07/09|C0907:-170000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1963)|S0907:-350000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 07/09|S0907:170000
con_documento|||Cierre de caja de Revo del 07/09: tarjeta 260,75 €; abonado ese día +0,50 €|C0908:26125
falta||5|Falta el extracto de la CaixaBank 3856|C0908:1000000 C0914:700000 C1002:251000 C1002:110000 C1011:100000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1992)|C0908:-1000000
apuntado|||Factura 2026085311 (Cegid 2026 2/316)|S0908:-15881
apuntado|||Factura SINES2608339 (Cegid 2026 2/320)|S0908:-23639
apuntado|||Factura INV-45674 (Cegid 2026 2/303)|S0908:-14080
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1982)|S0908:-230000
con_documento|||Cierre de caja de Revo del 08/09: tarjeta 525,40 €|C0909:52540
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/1996)|S0909:100000
con_documento|||Factura VIS-SCV-2026/047217 (FAC-00145)|S0909:-84735
con_documento|||Cierre de caja de Revo del 09/09: tarjeta 530,88 €|C0910:53088
apuntado|||Factura 1099289980 (Cegid 2026 2/241) + 1099319725 (Cegid 2026 2/277)|S0910:-87421
con_documento|||Cierre de caja de Revo del 10/09: tarjeta 497,40 €; abonado ese día +0,02 €|C0911:49742
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 11/09|C0911:-180000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 11/09|S0911:180000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/2013)|S0911:-75000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/2030)|C0914:-700000
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri España. El movimiento sí consta en sus libros (4/2031)|S0914:60000
apuntado|||Factura A-09144 (Cegid 2026 2/275)|S0914:-68574
apuntado|||Factura @26037461 (Cegid 2026 2/274)|S0914:-97760
apuntado|||Factura FV26-013745 (Cegid 2026 2/298); se pagó 9,90 € de más respecto a la factura|S0914:-53529
con_documento|||Cierre de caja de Revo del 14/09: tarjeta 453,43 €|C0915:45343
con_documento|||Cierre de caja de Revo del 15/09: tarjeta 476,05 €|C0916:47605
apuntado|||Factura 26/5379 (Cegid 2026 2/318)|S0916:-14404
apuntado|||Factura es-I-000515062 (Cegid 2026 2/327)|S0916:-12572
falta|f|35|Falta la factura 2725780032|S0916:-87
apuntado|||Factura A260017776 (Cegid 2026 2/390); se pagó 0,02 € de más respecto a la factura|S0916:-5535
con_documento|||Cierre de caja de Revo del 16/09: tarjeta 407,10 €|C0917:40710
falta|f|41|Falta la factura|S0917:-52314 S1006:-21611
con_documento|||Cierre de caja de Revo del 17/09: tarjeta 589,00 €|C0918:58900
con_documento|||Cierre de caja de Revo del 18/09: tarjeta 441,03 €|C0919:44103
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 21/09|C0921:-232000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 21/09|S0921:232000
apuntado|||Factura A-06245 (Cegid 2026 2/195)|S0921:-61760
falta||57|Pago repetido: la factura 1099289980 ya se cobró en el recibo de 874,21 del 10/09|S0921:-40293
apuntado|||Factura 2026/2408 (Cegid 2026 2/348)|S0921:-26236
apuntado|||Factura FV26-014382 (Cegid 2026 2/313)|S0921:-51831
apuntado|||Factura de alquiler SEPT 2026 (Cegid 2026 2/406)|S0921:-102000
falta|f|39|Falta la factura|S0921:-98532
con_documento|||Cierre de caja de Revo del 21/09: tarjeta 509,30 €|C0922:50930
apuntado|||Factura MT 26226 (Cegid 2026 2/315)|S0922:-47955
con_documento|||Cierre de caja de Revo del 22/09: tarjeta 420,30 €|C0923:42030
apuntado|||Factura 2727065332 (Cegid 2026 2/332) + 2727065320 (Cegid 2026 2/333)|S0923:-24447
con_documento|||Cierre de caja de Revo del 23/09: tarjeta 431,60 €|C0924:43160
con_documento|||Cierre de caja de Revo del 24/09: tarjeta 607,75 €|C0925:60775
apuntado|||Factura 2620824 (Cegid 2026 2/304)|S0925:-835924
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 28/09|C0928:-195000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 28/09|S0928:195000
con_documento|||Cierre de caja de Revo del 28/09: tarjeta 352,85 €|C0929:35285
con_documento|||Cierre de caja de Revo del 29/09: tarjeta 263,05 €|C0930:26305
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 30/09|C0930:-61000
apuntado|||Nómina de Septiembre (Cegid 9/15)|S0930:-155040 S0930:-141742 S1002:-101041 S1013:-76653 S1013:-3524
apuntado|||Factura @26041460 (Cegid 2026 2/307)|S0930:-90168
con_documento|||Factura YI26-012294397 (FAC-00219)|S0930:-6360
apuntado|||Factura FM26/2897 (Cegid 2026 2/335)|S0930:-11979
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 30/09|S0930:61000
con_documento|||Cierre de caja de Revo del 30/09: tarjeta 842,38 €|C1001:2350 C1001:81888
con_documento|||Cierre de caja de Revo del 01/10: tarjeta 314,03 €|C1002:31403
con_documento|||Factura 261001183002984 (FAC-00081)|S1002:-83519
apuntado|||Factura FV26-015728 (Cegid 2026 2/329)|S1002:-49455
con_documento|||Cierre de caja de Revo del 02/10: tarjeta 719,50 €|C1003:71950
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 05/10|C1005:-72000
con_documento|||Factura FP-2439037 (FAC-00091); vales menos comisión|S1005:25691
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 05/10|S1005:72000
con_documento|||Cierre de caja de Revo del 05/10: tarjeta 1.021,95 €; abonado ese día -32,90 €|C1006:98905
con_documento|||Factura 2610C00570658 (FAC-00360)|S1006:-5180
con_documento|||Factura 2026097478 (FAC-00035)|S1006:-15954
con_documento|||Factura INV-47038 (FAC-00050)|S1006:-15385
con_documento|||Cierre de caja de Revo del 06/10: tarjeta 479,00 €|C1007:47900
con_documento|||Cierre de caja de Revo del 07/10: tarjeta 627,95 €|C1008:62795
con_documento|||Cierre de caja de Revo del 08/10: tarjeta 339,90 €; abonado ese día +1,60 €|C1009:34150
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 09/10|C1009:-241000
con_documento|||Factura SINES2609727 (FAC-00067)|S1009:-23639
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 09/10|S1009:241000
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 13/10|C1011:-100000 C1013:-96200
con_documento|||Cierre de caja de Revo del 12/10: tarjeta 965,20 €|C1013:96520
falta||9|Falta el justificante|S1013:-27500
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 11/10|S1013:100000
falta|f|34|Falta la factura 2728021902|S1013:-23664
con_documento|||Factura es-I-000523816 (FAC-00078)|S1013:-14181
apuntado|||Factura A-07727 (Cegid 2026 2/239)|S1013:-62860
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 13/10|S1013:96200
con_documento|||Cierre de caja de Revo del 13/10: tarjeta 533,30 €|C1014:53330
con_documento|||Cierre de caja de Revo del 14/10: tarjeta 283,95 €|C1015:28395
con_documento|||Cierre de caja de Revo del 15/10: tarjeta 384,90 €|C1016:38490
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 16/10|C1016:-118900
con_documento|||Factura 26/6049 (FAC-00090)|S1016:-14404
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 16/10|S1016:118900
con_documento|||Factura DFB_63 (FAC-00122)|S1019:-84800
con_documento|||Factura 261009938000008 (FAC-00105)|S1019:70051
con_documento|||Factura VIS-SCV-2026/059582 (FAC-00150)|S1019:-72806
apuntado|||Factura 26024876 (Cegid 2026 2/306)|S1019:-22497
apuntado|||Factura 2026/3129 (Cegid 2026 2/350)|S1019:-30108
con_documento|||Cierre de caja de Revo del 19/10: tarjeta 505,75 €|C1020:50575
con_documento|||Cierre de caja de Revo del 20/10: tarjeta 398,85 €; abonado ese día -0,70 €|C1021:39815
falta|f|34|Falta la factura 2728218689|S1021:-26477
con_documento|||Cierre de caja de Revo del 21/10: tarjeta 403,15 €|C1022:40315
con_documento|||Cierre de caja de Revo del 22/10: tarjeta 253,85 €|C1023:25385
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 26/10|C1026:-154000
con_documento|||Factura 2623686 (FAC-00366)|S1026:-827717
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 26/10|S1026:154000
con_documento|||Cierre de caja de Revo del 26/10: tarjeta 445,90 €|C1027:44590
con_documento|||Cierre de caja de Revo del 27/10: tarjeta 645,20 €|C1028:64520
falta|f|34|Falta la factura 2728372549|S1028:-37166
apuntado|||Factura A-04877 (Cegid 2026 2/164)|S1028:-68574
apuntado|||Factura 2201017454 (Cegid 2026 2/301)|S1028:-41018
con_documento|||Factura FV26-016559 (FAC-00005)|S1028:-58725
con_documento|||Cierre de caja de Revo del 28/10: tarjeta 719,90 €|C1029:71990
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 29/10|C1029:-180000
con_documento|||Factura FM26/3055 (FAC-00172)|S1029:-11979
con_documento|||Factura YI26-013616812 (FAC-00234)|S1029:-6360
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 29/10|S1029:180000
con_documento|||Factura @26047227 (FAC-00093)|S1029:-90558
con_documento|||Cierre de caja de Revo del 29/10: tarjeta 401,05 €|C1030:40105
con_documento|||Cierre de caja de Revo del 02/11: tarjeta 1.034,84 €|C1103:103484
con_documento|||Factura FP-2456416 (FAC-00221); vales menos comisión|S1103:43831
con_documento|||Factura 261009151000004 (FAC-00104)|S1103:-7078
con_documento|||Cierre de caja de Revo del 03/11: tarjeta 390,60 €|C1104:39060
apuntado|||Nómina de Octubre (Sumied, serie 9)|S1104:-155040 S1104:-145266 S1104:-104528 S1104:-76420 S1104:-104528:2
con_documento|||Cierre de caja de Revo del 04/11: tarjeta 168,60 €|C1105:16860
con_documento|||Factura 261009983000009 (FAC-00106) + 261009951000001 (FAC-00080)|S1105:102560
con_documento|||Cierre de caja de Revo del 05/11: tarjeta 207,85 €|C1106:20785
con_documento|||Factura 2611C00603971 (FAC-00302)|S1106:-5180
con_documento|||Cierre de caja de Revo del 06/11: tarjeta 558,90 €|C1107:55890
con_documento|||Factura INV-48440 (FAC-00260)|S1109:-15131
con_documento|||Cierre de caja de Revo del 09/11: tarjeta 830,74 €; abonado ese día -0,01 €|C1110:83073
con_documento|||Factura SINES2610320 (FAC-00264)|S1110:-23639
con_documento|||Cierre de caja de Revo del 10/11: tarjeta 664,20 €|C1111:66420
con_documento|||Factura es-I-000532591 (FAC-00269)|S1111:-16020
con_documento|||Cierre de caja de Revo del 11/11: tarjeta 127,20 €|C1112:12720
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 12/11|C1112:-102000
falta||9|Falta saber quién lo cobra|S1112:-3260
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 12/11|S1112:102000
apuntado|||Factura 2262038 (Cegid 2026 2/202)|S1112:-88980
con_documento|||Factura FV26-017946 (FAC-00127)|S1112:-50801
con_documento|||Cierre de caja de Revo del 12/11: tarjeta 258,00 €|C1113:25800
con_documento|||Factura CM-2026-111591 (FAC-00206)|S1113:-16335
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 16/11|C1116:-22700
con_documento|||Factura VIS-SCV-2026/066191 (FAC-00511)|S1116:-81025
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 16/11|S1116:22700
con_documento|||Cierre de caja de Revo del 16/11: tarjeta 577,30 €|C1117:57730
con_documento|||Factura 26/6729 (FAC-00276)|S1117:-14404
con_documento|||Factura MT 26259 (FAC-00063)|S1117:-47955
apuntado|||Factura 2262431 (Cegid 2026 2/240)|S1117:-108083
con_documento|||Cierre de caja de Revo del 17/11: tarjeta 548,80 €; abonado ese día +0,10 €|C1118:54890
falta|f|34|Falta la factura 2729384628|S1118:-18883
con_documento|||Cierre de caja de Revo del 18/11: tarjeta 444,65 €; abonado ese día +2,55 €|C1119:44720
falta|f|42|Falta la factura|S1119:-48984
con_documento|||Cierre de caja de Revo del 19/11: tarjeta 267,40 €|C1120:26740
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 23/11|C1123:-185200
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 23/11|S1123:185200
con_documento|||Cierre de caja de Revo del 23/11: tarjeta 509,05 €|C1124:50905
con_documento|||Factura FV26-018817 (FAC-00227)|S1124:-57563
con_documento|||Cierre de caja de Revo del 24/11: tarjeta 160,65 €; abonado ese día +0,90 €|C1125:16155
con_documento|||Factura 2626703 (FAC-00365)|S1125:-846186
con_documento|||Cierre de caja de Revo del 25/11: tarjeta 285,18 €|C1126:28518
con_documento|||Cierre de caja de Revo del 26/11: tarjeta 611,98 €; abonado ese día +0,60 €|C1127:61258
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 30/11|C1130:-155600
con_documento|||Factura YI26-015062397 (FAC-00513)|S1130:-6360
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 30/11|S1130:155600
con_documento|||Factura @26053034 (FAC-00202)|S1130:-93600
con_documento|||Cierre de caja de Revo del 30/11: tarjeta 432,90 €|C1201:43290
con_documento|||Factura FM26/3210 (FAC-00378)|S1201:-11979
con_documento|||Factura 2026/1/3138 de QBO, 403,00 en siete recibos; falta contabilizarla como recibida|S1201:-4000 S1204:-21780 S1204:-2420 S1204:-2420:2 S1204:-2420:3 S1204:-2420:4 S1204:-2420:5 S1204:-2420:6
con_documento|||Cierre de caja de Revo del 01/12: tarjeta 434,15 €; abonado ese día -0,40 €|C1202:43375
con_documento|||Factura 2729640006 (FAC-00381)|S1202:-26847
falta|f|15|No hay factura de este importe; las más parecidas son 2201029862 (464,75) y 2201043508 (464,86, de la tienda de Prosperidad)|S1202:-46452
con_documento|||Cierre de caja de Revo del 02/12: tarjeta 301,05 €|C1203:30105
con_documento|||Factura FP-2476546 (FAC-00416); vales menos comisión|S1203:16391
con_documento|||Factura 551 (FAC-00241)|S1203:-20570
falta||29|Falta la nómina de noviembre|S1203:-155040 S1203:-145266 S1203:-104528 S1204:-104528 S1207:-104528:2
con_documento|||Cierre de caja de Revo del 03/12: tarjeta 331,21 €|C1204:33121
con_documento|||Factura INV-49859 (FAC-00444)|S1204:-14428
falta|f|59|Falta la factura|S1204:-5180
falta||64|Falta el contrato de préstamo o cuenta corriente con Piripiri Prosperidad. No hemos podido verlo en sus libros|S1204:104528
falta||62|Segunda transferencia igual en cuatro días: falta saber qué es|S1207:-104528
con_documento|||Cierre de caja de Revo del 07/12: tarjeta 817,45 €|C1208:81745
con_documento|||Factura SINES2611250 (FAC-00445)|S1208:-23639
con_documento|||Cierre de caja de Revo del 08/12: tarjeta 614,05 €|C1209:61405
con_documento|||Factura CM-2026-122631 (FAC-00417)|S1209:-16408
con_documento|||Cierre de caja de Revo del 09/12: tarjeta 402,65 €|C1210:40265
con_documento|||Cierre de caja de Revo del 10/12: tarjeta 172,50 €|C1211:17250
con_documento|||Cierre de caja de Revo del 11/12: tarjeta 582,20 €; abonado ese día -2,00 €|C1212:58020
con_documento|||Cierre de caja de Revo del 12/12: tarjeta 877,72 €; abonado ese día +0,04 €|C1213:87776
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 14/12|C1214:-259200
con_documento|||Factura es-I-000541441 (FAC-00489)|S1214:-13492
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 14/12|S1214:259200
con_documento|||Cierre de caja de Revo del 14/12: tarjeta 549,95 €|C1215:54995
con_documento|||Factura FV26-020242 (FAC-00319)|S1215:-31433
con_documento|||Factura MT 26286 (FAC-00246)|S1215:-47955
con_documento|||Cierre de caja de Revo del 15/12: tarjeta 558,85 €|C1216:55885
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 16/12|C1216:-110000
con_documento|||Factura VIS-SCV-2026/077486 (FAC-00508)|S1216:-96967
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 16/12|S1216:110000
apuntado|||Factura de alquiler (Sumied FAC-00491)|S1216:-102000
con_documento|||Cierre de caja de Revo del 16/12: tarjeta 332,20 €; abonado ese día -6,30 €|C1217:32590
con_documento|||Factura MT 26347 (FAC-00407)|S1217:-47955
con_documento|||Cierre de caja de Revo del 17/12: tarjeta 494,95 €|C1218:49495
con_documento|||Factura 2730662408 (FAC-00492)|S1218:-24009
con_documento|||Factura 26/7398 (FAC-00437)|S1218:-14404
falta|f|37|Falta la factura, o es un pago de más|S1221:-47955
con_documento|||Cierre de caja de Revo del 21/12: tarjeta 343,75 €|C1222:34375
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en Sabadell 1549 el 22/12|C1222:-115400
no_lleva|t||Traspaso entre cuentas propias: la otra parte está en CaixaBank 9431 el 22/12|S1222:115400
';
begin
  select account_id into v_cuenta from public.company where id = v_e;
  if v_cuenta is null then raise notice 'Frango · revisión del banco: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_justificante_revision where company_id = v_e) then
    raise notice 'Frango · revisión del banco: ya estaba puesta: nada que hacer.'; return; end if;

  create temp table _fr_rev on commit drop as
  select x.p[1] as estado, x.p[2] as clase, nullif(x.p[3], '')::int as lista, x.p[4] as documento,
         case left(q.c, 1) when 'S' then 'Sabadell 1549' else 'CaixaBank 9431' end as banco,
         to_char(to_date('2026' || substr(q.c, 2, 4), 'YYYYMMDD'), 'YYYY-MM-DD') || '|' || split_part(q.c, ':', 2) || '||||' || coalesce(nullif(split_part(q.c, ':', 3), ''), '1') as huella
    from (select string_to_array(l, '|') p from regexp_split_to_table(btrim(v_datos, E'\n'), E'\n') l) x
    cross join lateral regexp_split_to_table(x.p[5], ' ') q(c);
  select count(*) || ' ' || count(distinct banco || huella) into v_sale from _fr_rev;
  if v_sale <> '1752 1752' then raise exception 'Frango · revisión del banco: la lista tiene % movimientos y no 1.752.', v_sale; end if;

  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, motivo, pide_factura, lista, asiento, quien, el)
  select m.id, v_cuenta, v_e, f.estado, f.documento,
         case f.clase when 'c' then 'Comisión o bonificación del banco' when 't' then 'Traspaso entre cuentas propias' end,
         f.clase = 'f', f.lista,
         (select b.journal_entry_id from public.bank_match b where b.movement_id = m.id and b.status = 'vivo'),
         'Revisión de los dos bancos, 24/12/2026', v_el
    from _fr_rev f
    join public.treasury_account t on t.company_id = v_e and t.name = f.banco
    join public.bank_movement m on m.company_id = v_e and m.treasury_account_id = t.id and m.fingerprint = f.huella;

  -- Lo que ha salido, contra lo revisado: cuántos y cuánto suman, y cada uno con su asiento.
  select string_agg(format('%s %s %s', z.estado, z.n, z.s), ' · ' order by z.estado) into v_sale
    from (select r.estado, count(*) n, sum(m.amount) s from public.conta_justificante_revision r join public.bank_movement m on m.id = r.movement_id
           where r.company_id = v_e group by r.estado) z;
  if v_sale is distinct from 'apuntado 251 -221233.28 · con_documento 387 162807.54 · falta 597 47774.86 · no_lleva 517 -3008.45' then
    raise exception 'Frango · revisión del banco: sale «%» y no lo revisado. No se toca nada.', v_sale; end if;
  select count(*) into v_n from public.conta_justificante_revision where company_id = v_e and asiento is null;
  if v_n > 0 then raise exception 'Frango · revisión del banco: % movimientos sin su asiento. No se toca nada.', v_n; end if;
  raise notice 'Frango · revisión del banco: 1.752 movimientos (387 con documento, 251 sin el PDF, 517 que no lo necesitan y 597 que faltan).';
end $$;
