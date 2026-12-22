# Instrucciones de arranque

REGLA CERO: lee **el índice** `CONTEXTO_CLAUDE.md` (cinco líneas útiles) y, del
contexto en `docs/contexto/`, **solo el tramo que toque el encargo**, buscado con
`grep`. Nunca un trozo entero por si acaso. *(15/12: antes era un fichero de 518 KB
leído entero en cada sesión, el mayor gasto del proyecto.)*

Este fichero va corto a propósito: se carga en cada paso de cada sesión. **Cada
regla, con su incidente, su porqué y sus detalles, está en
`docs/reglas_completas.md`.** Léela allí, buscando por su número, cuando el
encargo la roce. Los números no cambian: el código los cita.

## Consumo (C1–C7, 15/12)

Lo que cuesta es **releer el contexto en cada paso**: tamaño de la conversación ×
número de pasos. La calidad no baja por nada de esto.

C1. **Leer solo lo necesario.** `grep -n` antes de abrir un fichero grande, y
    `Read` con `offset`/`limit`. Nada de leer documentos enteros «para situarse».
C2. **Las salidas largas no entran enteras.** Logs de CI, pruebas, `git log`,
    SQL: siempre por `tail -n 80`, `grep` o `head`. Del registro de una e2e, solo
    los bloques «── Falló: … ──» (T7).
C3. **Un encargo, una sesión.** Al acabar un encargo, se cierra. Si una sesión
    pasa de unos 100 M tokens o cambia de tema, se escribe un resumen de diez
    líneas (rama, PR, qué falta) y se sigue en una sesión nueva.
C4. **El modelo según el trabajo.** Opus para diseñar, decidir arquitectura o un
    fallo que nadie entiende. Sonnet para construir lo ya decidido, arreglos
    acotados, pruebas y documentación. Haiku para vigilar y buscar.
C5. **Vigilar no es pensar** (T7). La espera de una ejecución larga la hace el
    agente `vigia-ejecucion` (Haiku, `.claude/agents/`), que devuelve una línea:
    color, enlace y, si es rojo, los bloques que fallan. La sesión principal no
    despierta cada pocos minutos a mirar.
C6. **Subagentes para barrer.** Una búsqueda por muchos ficheros va a
    `buscador` (Sonnet, `.claude/agents/`), que devuelve la conclusión, no los
    ficheros.
C7. **Sin relleno.** No releer lo que ya está en la conversación ni repetir
    planes. Para respuestas mecánicas, poco esfuerzo de razonamiento.

## Reglas de trabajo (T1–T13)

T1. **El alcance se cierra al recibir el encargo.** Lo que surja va al siguiente.
T2. **Sin agentes en paralelo**, salvo que el encargo lo diga. *(Los subagentes
    de C5 y C6 son de uno en uno y no cuentan.)*
T3. **Siempre en español**, también lo que se piensa en voz alta. Solo el código
    en inglés.
T4. **Tiempo máximo: el del encargo, o 90 min.** Si se pasa, se para y se avisa
    en dos líneas.
T5. **Primero en local:** SQL en `scripts/staging/base-local.sh`, unitarias en
    `antes-de-subir.sh`. La e2e, a staging.
T6. **Un push a staging por paso.** Dos e2e rojas seguidas de una rama: se para
    y se avisa a Julio con los dos enlaces. *(Lo frena `scripts/e2e/dos-rojas.mjs`.
    Si la e2e necesita la base de la tanda, primero la base sola, su «Aplicar SQL
    en staging» y luego el resto.)*
T7. **Cada sesión vigila sus ejecuciones** (e2e, ensayo, staging, Vercel) hasta
    el final y da el resultado con su enlace (con C5). **Con una e2e roja, primero
    se lee la pantalla** en el registro («── Falló: … ──»,
    `scripts/e2e/reporter-pantalla.mjs`). No se propone un arreglo sin leerla.
T8. **Merge, nunca rebase** ni push forzado en las ramas de PR.
    *(`scripts/ci/sin-rebase.mjs`)*
T9. **Nunca una e2e de staging y un ensayo a la vez en la misma rama.**
    *(`scripts/ci/esperar-e2e.mjs`)*
T10. **El real en producción lo lanza la sesión, nunca sin su ensayo en verde**
    del mismo commit, desde `main`, y lo aprueba Julio en GitHub. La sesión lanza
    el ensayo y el real, y vigila los dos (T7). *(21/12; entornos de GitHub, solo
    `main`; `tests/unit/ci/reglasSolas.test.ts`)*
T11. **Ningún dato personal real en el repositorio** (DNI, NIE, NAF, IBAN,
    nombres), ni en commits, PR o capturas: el repositorio es público. Los
    inventados se ven inventados, o van a `scripts/ci/datos-inventados.txt`.
    *(`scripts/ci/datos-personales.mjs`.)* Los nombres de personas y el
    contenido de las capturas no los ve una máquina: se miran a mano.
T12. **Tiempos de e2e, uno por prueba:** `tests/e2e/tiempos/<ruta>.json`.
T13. **«Funciones a desplegar a mano»: «ninguna» vale solo para su grupo**
    (`### Sumied` / `### Folvy`). *(`scripts/pr/funcionesADesplegar.mjs`)*

## Cómo se escribe el código

- No tocar `App.tsx` ni `AppContext.tsx` sin permiso explícito.
- La BBDD es la verdad: `information_schema` antes de decidir sobre el esquema.
- Marcar cada acción operativa (commit, build, push, deploy).
- TypeScript strict, camelCase en el cliente y snake_case en la BBDD.

## Reglas ganadas en producción (detalle e incidentes: `docs/reglas_completas.md`)

1. **Ninguna corrección vive solo en lo desplegado.** Edge function tocada,
   commit antes o justo después. `hubrise-webhook` no sale nunca sola. Se abre
   a mano con dos cerrojos (`funciones` + `la_prohibida`), midiendo antes la
   deriva contra `origin/main` y comprobando el md5 después.
2. **Añadir un parámetro a una función es DROP + CREATE**, nunca CREATE OR
   REPLACE: crea una sobrecarga.
3. **`computed_cost = 0` tapa el `fixed_cost`.** Al rellenar un fijo, computed a NULL.
4. **`sale.sold_at` está en UTC.** Se convierte a `Europe/Madrid` antes de concluir.
5. **Verificar con la query, no con la afirmación.** Se pega el resultado.
6. **Reprocesar consumo con corte en el último conteo aprobado**, salvo
   autorización.
7. **Un umbral ordena, no esconde.** Una pantalla que se abre a propósito nunca
   oculta filas. Solo filtra lo que interrumpe (push, alerta, correo, badge).
8. **Un botón importante confirma o falla en pantalla, con contenido**
   («Publicado. Avisadas 4 personas», no «Hecho»).
9. **Toda consulta que ancle por nombre filtra antes por `account_id`.** La
   plantilla `Folvy Interno` (`00000000-0000-0000-0000-000000000001`) comparte
   tablas y nombres. Los catálogos globales sin `account_id` (`vat_category`,
   `vat_rate`, `family_vat_default`, `connector`) se leen enteros.
10. **Un cambio de coste o de stock se ensaya por sus caminos**, en una
    transacción revertida: cerrar una venta, recibir un albarán, apuntar una
    merma y aprobar un recuento.
30. **La lista con la que se elige no es la lista con la que se lee.** Un
    literal de reserva (`?? 'sin nombre'`) obliga a preguntar en qué lista buscó.
31. **La prueba, contra la población real; el antes y el después, con la misma
    vara**, con las dos cifras pegadas.
40. **`tsc` no mira dentro de las cadenas.** Todo nombre de tabla, columna o
    función entre comillas (`.from`, `.rpc`, `.select` embebido) se comprueba
    contra `pg_class` y `pg_proc`, y se pega.
50. **Una pantalla nace con su botón:** la prueba de navegabilidad y «## Dónde vive»
    lo exigen.

## Producción, tandas y PR (resumen; detalle en `docs/reglas_completas.md`)

- **Base a cualquier hora**, según lo que diga `scripts/conta/produccion/analizar.mjs`:
  «añadir» pasa siempre. «Cambiar en caliente» pasa si la cabecera declara
  `-- cambia: … · prueba: …` (y `autorizo` si es del camino del pedido).
  «Destruir o mover» necesita `autorizo`, y borrar va en dos pasos. Después, la
  comprobación siempre (D1, recuento, agentes, salud del pedido) y `deshacer.sh`
  si falla. Ensayo en `rollback` antes del real, y registro con md5 en
  `schema_migrations`.
- **La tanda se ensaya y se aplica antes de fusionar**, lanzada desde `main` con
  «rama» y «commit». Una línea que empiece por `\` para el análisis.
- **Una tanda por rama**: `supabase/produccion/tandas/<producto>/<rama>/` y
  `supabase/staging/tandas/<producto>/<rama>.txt`. Nadie edita la de otra
  (`tanda.mjs ajenos`).
- **Nombre de migración:** `AAAAMMDDTHHMM_<sesión>_<qué>.sql`, nunca repetido.
- **Fusión hecha = Vercel READY en producción.** Antes de cualquier push a `main`,
  `npm run build` exacto y en limpio (borrando `*.tsbuildinfo`), también para
  solo documentación.
- **OTA:** retener es dejar el manifiesto apuntando a la versión que corren. Un
  paquete ya bajado solo se tapa con uno posterior de número mayor.
- **Aplicado = en producción**, no commiteado. Una edge function la despliega
  la fusión a `main`, que publica también el front.
- **PR a `main`:** `## Funciones a desplegar a mano` (o «ninguna», por grupo) y
  `## Producto` (Sumied, Folvy o Común). Nunca `[skip ci]` en el título ni en el
  mensaje de fusión.
- **Pruebas de un PR:** su zona y sus `.spec.ts` cambiados. Lo común añade la
  rápida de pantallas, pedidos añade la corta, una tanda añade staging, ensayo y
  real. La entera, solo de noche o con la etiqueta `e2e-entera`.
  (`docs/conta/pruebas_de_un_pr.md`)
- **Staging de verdad solo recibe lo que está en producción.** Desde una rama,
  en ROLLBACK, salvo lo que solo añade y se puede pasar dos veces.
- **Una e2e la cancela solo un push más nuevo de su rama.** Una lanzada a mano
  espera.
- **Capturas:** artefacto del run, rama `capturas/<rama>` y a `main` al
  fusionar. La rama del PR no lleva PNG.
