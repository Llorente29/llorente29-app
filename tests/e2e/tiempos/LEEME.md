# Los tiempos de las e2e, un fichero por prueba

W12 (29/10). Cada prueba de `tests/e2e` tiene aquí su tiempo medido, en un
fichero con su misma ruta y `.json` detrás:
`tests/e2e/tiempos/conta/b01/agregador.spec.ts.json` → `{ "segundos": 10, "medido": "…" }`.
Los usa `scripts/e2e/trozos.mjs` (`tiemposDelRepo()`) para repartir la entera
en trozos parecidos. Una prueba sin fichero cuenta como la mediana.

**Por qué un fichero por prueba:** hasta el 29/10 todos los tiempos vivían en un
solo `tests/e2e/tiempos.json`, y dos PR que añadían un tiempo chocaban siempre:
los dos cambiaban la misma nota y la última línea (8 de los 53 PR fusionados del
15 al 29/10 lo tocaron; el #390 chocó con el #387). Ahora dos PR solo chocan si
miden la misma prueba.

**La vara:** segundos de la prueba sumando los dos tamaños (ordenador y móvil),
como los da el paso «Medidos ahora, que no tenían tiempo» de una e2e en verde
(artefacto «tiempos-propuestos»: los ficheros nuevos, con su ruta, para copiar
aquí tal cual). En `medido`, de qué run y commit sale.

**Cómo llegan aquí (08/12):** solos. La e2e de la noche sobre main mide lo que
no tenía tiempo y ha salido EN VERDE (aunque la noche salga en rojo: un fichero
rojo o «flaky» no se mide, sus reintentos inflan el tiempo), y su job «tiempos»
lo deja en main en un commit «Tiempos medidos · e2e <run>»
(`scripts/e2e/tiempos-a-main.sh`; Vercel no lo construye). Solo añade, y solo si
con ellos pasan las unitarias de los trozos; si no (casi siempre, el techo), no
empuja y sale en rojo: subir el techo es una decisión, a mano. Hasta el 08/12 se
copiaban a mano y nadie lo hacía: «sin medir» llegó a 60 de 238.

**El techo** (`_techo.json`): el trozo más largo de 4 con lo medido. Solo
cambia cuando cambia lo medido, y lo comprueba `tests/unit/e2e/trozos.test.ts`.

## De dónde sale cada tiempo de antes del 29/10

La nota que llevaba `tiempos.json`, tal cual:

Segundos de cada fichero (los dos tamaños) en la entera del run 38882161539 (16/10, B, 33,3 min, 1 worker). Los usa scripts/e2e/trozos.mjs para repartir la entera en trozos parecidos. Un fichero que no está aquí cuenta como la mediana. Se rehace con: node scripts/e2e/inflacion.mjs <informe json de playwright> --tiempos. Tres añadidos el 17/10 (S01) con la misma vara, la suma de las duraciones de cada prueba en los dos tamaños, leída de los registros de la entera 39022025121 (M01, cf02e51f): conta/c06/promociones (4 pruebas), conta/d01/referencia (2) y reparto/direccion-falta (14). S01d (18/10): s01c/capturas 153 s y s01d/capturas 113 s, el paso «Pruebas (ordenador y móvil)» de su run solo (564 y 577); I01b (18/10), con la misma vara, de los registros de la entera 39153669213 (694e2bf0): i01b/impuestos 72,0 s (14 pruebas), s01/diseno 15,2 (4), s01/esqueleto 286,5 (28) y s01d/flujos 32,0 (7). s01e/capturas aún sin medir (no estaba en esa entera): cuenta como la mediana. I01c (19/10), con la misma vara: i01c/trimestre 21,9 s (1 prueba en los dos tamaños, 10,8 + 11,1, de la e2e 664 en verde, c9b8a77a). S01f (20/10), con la misma vara, de los registros de la entera 673 (39385193238, 5fd026cf; comprobada la vara: i01c/trimestre sale 21,9 s, como arriba): i01c/csv 108,4 s (7 pruebas), i01c/justificantes 31,5 (2), p01/despacho 65,1 (11) y s01e/capturas 329,2 (68). s01f/pestanas, nueva: cuenta como la mediana. Dos añadidos el 20/10 (I01b) con la misma vara, de los registros de la entera 39459913673 (S01g, 74e061c1): conta/s01f/pestanas y conta/s01g/ancho. I01g (21/10), con la misma vara: i01g/retenciones 25,0 s (2 pruebas, una en cada tamaño: 18,8 en ordenador + 6,2 en móvil, de la e2e 729 en verde, 62b2d7e9). I01h (21/10), con la misma vara: i01h/sociedades 26,5 s (2 pruebas, una en cada tamaño: 19,4 en ordenador + 7,1 en móvil, de la e2e 39597659008 en verde, 75d2f0b3). Autoconteo (21/10), con la misma vara: inventario/autoconteo 55,9 s (2 pruebas en los dos tamaños: 17,0 + 11,9 en ordenador, 14,9 + 12,1 en móvil, de la e2e 761 en verde, 7c505b40). I01d (21/10), con la misma vara: i01h/en-vivo 20,6 s (2 pruebas, una en cada tamaño: 10,8 en ordenador + 9,8 en móvil, de la e2e 39605272228 en verde, 584295c8). i01d/impuestos-2025, nueva: cuenta como la mediana. C07 (22/10), con la misma vara: c06/diezTodo 85,0 s (3 pruebas en los dos tamaños: 5,8 + 23,0 + 8,6 en ordenador, 6,2 + 33,3 + 8,1 en móvil, de la e2e 39735848930, la primera, con la del móvil en rojo hasta el arreglo de la tarjeta). D03 (23/10), con la misma vara: d01/ficha-recibida 103,3 s (7 pruebas en los dos tamaños: 10,6 + 8,2 + 10,3 + 6,0 + 6,8 + 5,2 + 5,1 en ordenador, 9,9 + 8,2 + 10,2 + 6,0 + 6,8 + 5,1 + 4,9 en móvil, de la e2e 39928803790 en verde, f2ce77a6). D06 y D07 (24/10, N1), con la misma vara, de la e2e 39980636692 en verde (b1277eed): d01/validar-en-bloque 130,2 s (4 pruebas en los dos tamaños: 36,5 + 11,8 + 12,4 + 5,7 en ordenador, 32,7 + 12,5 + 12,6 + 6,0 en móvil) y d01/plataforma 6,8 (1 prueba: 3,4 + 3,4). d01/nif-de-la-ficha, nueva: cuenta como la mediana. D01 «Sus tiendas» (24/10, al traer main al #221), con la misma vara, de la e2e 39000878159 en verde (c86dd206): d01/sin-plataformas 21,8 s (1 prueba: 12,0 en ordenador + 9,8 en móvil) y d01/tiendas 13,8 (1 prueba: 7,0 + 6,8). V01 (25/10, al traer main con el C12 al #325), con la misma vara, de la entera 40142597258 en verde (1d60998f): v01/facturas 42,6 s (8 pruebas en los dos tamaños, 3 saltadas: 4,0 + 23,8 + 5,1 en ordenador, 3,9 + 5,8 en móvil), v01/cierres 20,5 (6, 1 saltada: 3,7 + 3,6 + 5,7 en ordenador, 3,8 + 3,7 en móvil) y v01/liquidaciones 31,0 (6: 4,2 + 7,1 + 2,9 en ordenador, 4,4 + 9,3 + 3,1 en móvil). V03 · E2 (26/10), con la misma vara, de la e2e 40268812432 (8cfd66a5): v03/verifactu 18,9 s (4 pruebas en los dos tamaños, 2 saltadas —«sin IVA a Suiza», hasta que staging tenga la 0146—: 4,5 + 4,9 en ordenador, 4,2 + 5,3 en móvil). La cola (26/10), con la misma vara: conta/humo/pantallas 67,3 s (2 pruebas, una en cada tamaño: 33,7 en ordenador + 33,6 en móvil, 37 pantallas, de la e2e 40328678034 en verde, 36613ce3). F01c (28/10), con la misma vara: marcas/recetas-y-codigo 46,2 s (la suma de sus pruebas en los dos tamaños, como la dio el paso «Medidos ahora, que no tenían tiempo» de la e2e 40674812740 en verde, 14d1bb2c). Uno añadido el 28/10 (S01b2) con la misma vara: conta/s01b/alta-desde-factura, 42 s (21,5 + 20,5, sus dos pruebas en los dos tamaños, en el registro de la e2e del push 40700794652 sobre dd7561d5, #379). S01b2 (28/10), con la misma vara: s01b2/releer-al-dar-de-alta 11,8 s (la suma de sus pruebas en los dos tamaños, como la dio el paso «Medidos ahora, que no tenían tiempo» de la e2e 40732011204 en verde, 68bdedcd). B01c (29/10), con la misma vara: conta/b01/agregador.spec.ts 10 s (1 prueba, solo en ordenador: la columna «ahora» de «¿Aguanta staging?» de la e2e 40842566072 en verde, 233f0ffe, redondeada a segundos).
