# Ficha del cliente v4 · tres direcciones de diseño

Maqueta: `docs/conta/crm/ficha_v4_maqueta.html` (estática, con la piel del CRM y un
selector arriba: dirección A/B/C y claro/oscuro; también `?d=b&tema=oscuro`).
Capturas: rama `capturas/crm/ficha-v4-maqueta`, carpeta `docs/conta/capturas/crm/ficha-v4/`.
Todos los datos son inventados y se ven inventados (T11): «Talleres Ejemplo del Norte»,
NIF B00000000, Villaejemplo, Ana Prueba, Luis Ficticio, Marta Ejemplo, Pablo Inventado.

Solo diseño: no toca base ni código de producto.

## El problema, en una frase

La v3 lo tiene todo pero lo dice todo al mismo volumen: ocho franjas (~600 px) antes de
las pestañas, cajas blancas iguales sin fondo que las separe, el color gastado en todo
(«Activo» en verde encima de un aviso rojo), equipo y servicios repetidos, y ruido
(etiquetas de origen en cada fila, textos de ayuda grises, un resumen en párrafo).

## Lo que comparten las tres direcciones

| Decisión | Por qué |
|---|---|
| **Lienzo gris claro** (`#F3F3F1`) con tarjetas blancas y sombra de 1 px más aro | La separación la hace el fondo, no el borde. Cada sección se ve como un objeto. |
| **Tres tamaños de letra**: 24 (nombre), 15 (títulos de sección y cifras), 13 (todo lo demás) | Jerarquía por tamaño y peso, no por cajas. Títulos en 15/600 en vez de 13 gris. |
| **Un solo estado** que tiene en cuenta lo peor: «● Activo · 1 urgente» | El punto se pone rojo si hay algo urgente; ya no hay un verde que contradiga al rojo de debajo. «Por qué» se abre del propio chip (con «estimado», los tres motivos ✓ y «Corregir»). |
| **Color solo cuando significa algo** | Rojo = urgente, ámbar = revisar, azul = acción o enlace. Las cifras van en tinta; «Debe 0,00 €» no se pinta. El minigráfico, en gris. |
| **Equipo y servicios, una sola vez** | Avatares superpuestos (con «Quién lo lleva» y «Cambiar» al pulsarlos) y «8 servicios» como enlace. En C, el equipo vive en la columna izquierda y no en la cabecera. |
| **Etiqueta de origen al pasar el ratón** | Sumied/Bitrix24/Cegid/GoCardless aparece como una pastilla flotante sobre la fila (captura `…-origen`). Ya no ocupa una columna en cada fila. |
| **Resumen IA en tres puntos**, cada uno con su fuente como pastilla enlazada | Lo que no está en las cifras; nunca las repite. «Rehacer» y «Corregir» se quedan. |
| **Siguiente paso destacado** | Una tarea propuesta con responsable, fecha y «Crear»; las otras sugerencias, en fila con «Crear» al pasar el ratón. |
| **Pestañas fijas**: Ficha, Actividad, Obligaciones, Cobros, Trámites, Documentos y «Más» | Seis más un menú, con contador; ya no hace falta barra horizontal. «Ver como» a la derecha de la barra. Lo que va a «Más»: Contratado (detalle), Notas de cargo, Renta, Certificados y notificaciones, Personas y empresas, Notas. |
| **Iconos de un solo juego** (trazo 1,75, esquinas redondas, 16 px) | Mismo grosor y tamaño en toda la ficha. |
| **Un botón negro por pantalla** | El botón primario (tinta) es solo la acción urgente. «Nuevo» pasa a secundario. El azul queda para «Crear» del siguiente paso. |
| **Personalizar ficha** en el menú «…» | Junto a «Ver como…» y «Corregir el estado». |
| **Modo oscuro** con los tokens oscuros de la piel | Captura de cada dirección en oscuro. |

## Dirección A · Sobria premium (referente: Attio, Linear)

1. Cabecera y cifras en **una sola tarjeta**: dos líneas (nombre + estado + acciones; ficha
   en gris con servicios y equipo) y, separada por una raya, la banda de seis cifras con
   separadores verticales.
2. «Necesita atención (3)» como lista: un punto de color, la frase, la consecuencia y el
   botón; «Ver 3 avisos más, de menos prisa» al pie.
3. Debajo, dos columnas: Datos y Contratado a la izquierda; Siguiente paso (la única
   tarjeta con sombra alta) y Resumen a la derecha.

Protagonista: el aviso urgente, que es lo único con color y con el botón negro.
Antes de las pestañas: **2 bloques, ~560 px con tres avisos** (la v3: 8 franjas).

## Dirección B · Centrada en la acción (referente: Karbon, TaxDome)

1. Cabecera de dos líneas, sin tarjeta, y debajo una **línea de pulso** con las seis
   cifras en texto («185,00 €/mes | Cobro 1 ene | Debe 0,00 € …»).
2. Un único bloque **«Foco»** con sombra alta: a la izquierda, el aviso urgente en grande
   (icono, frase, plazo, «Pedir renovación» y «Ya está renovado») y los demás en fila; a
   la derecha, en un panel gris, Siguiente paso y la lista «Después».
3. La ficha empieza con «Lo que hay que saber» (resumen) y Contratado lado a lado, y
   Datos a lo ancho en tres grupos.

Protagonista: el aviso urgente con su botón. Las cifras pasan a ser contexto, no
tarjetas. Es la más rápida para «abrir, actuar, cerrar»; la más floja si no hay avisos
(entonces el Foco muestra solo el Siguiente paso a lo ancho).

## Dirección C · Tres columnas (referente: HubSpot, Folk)

1. **Izquierda (300 px, fija):** identidad (avatar, nombre, ficha, estado), cuatro
   accesos con nombre (WhatsApp, Correo, Llamar, Nuevo), las seis cifras como lista
   clave–valor, Datos compactos con «Ver los 24 datos», y Quién lo lleva.
2. **Centro:** pestañas fijas, empezando por **Actividad**; «Necesita atención» fijada
   arriba, el compositor (Nota, WhatsApp, Correo, Tarea) y la línea de tiempo por fechas.
3. **Derecha (320 px):** Siguiente paso (la única tarjeta blanca con sombra), Resumen y
   Contratado con «8 servicios» y el grupo.

Protagonista: la conversación con el cliente. No hay nada antes de las pestañas: cero
franjas. Es la mejor para quien trabaja todo el día dentro de la ficha; la que más
cambia la costumbre del equipo.

## Qué cambia frente a la v3

| v3 | A · Sobria | B · Acción | C · Tres columnas |
|---|---|---|---|
| 8 franjas, ~600 px antes de las pestañas | 2 bloques | Cabecera, pulso y Foco | Ninguna: las pestañas arriba del centro |
| Franja de estado verde «Activo» + «Por qué» | Chip «● Activo · 1 urgente» con «Por qué» desplegable | Igual que A | Igual, en la columna izquierda |
| 6 tarjetas de cifras | Banda con separadores dentro de la cabecera | Línea de pulso en texto | Lista clave–valor en la columna izquierda |
| 3 avisos a todo lo ancho, rojo y ámbar de fondo | Tarjeta «Necesita atención» con un punto de color por fila | El urgente en grande; el resto en fila | Fijada arriba de la actividad |
| Chips de servicios y de equipo, y otra vez «Quién lo lleva» | «8 servicios» y avatares, una vez | Igual que A | Equipo solo en la izquierda; servicios en Contratado |
| Botones WhatsApp, Correo, Llamar, «+ Nuevo», «…» | Iconos con nombre al pasar el ratón; «Nuevo» secundario | Igual que A | Cuatro accesos con nombre |
| ~11 pestañas con barra horizontal | 6 + «Más», fijas | 6 + «Más», fijas | 5 + «Más», empezando por Actividad |
| Etiquetas de origen en cada fila | Al pasar el ratón | Al pasar el ratón | Al pasar el ratón |
| Resumen IA en párrafo | 3 puntos con fuente | 3 puntos, «Lo que hay que saber» | 3 puntos cortos |
| Siguiente paso, tarjeta más | Tarjeta con sombra alta y tarea propuesta | Panel del Foco, a la altura del aviso | Primera tarjeta de la derecha |
| Personalizar ficha en la cabecera | En «…» | En «…» | En «…» |
| Cajas blancas iguales sobre blanco | Tarjetas blancas sobre lienzo gris | Igual | Columnas blancas, centro gris |

## Lo que no se pierde

Avisos con su botón · estado con «Por qué», «estimado» y «Corregir» · las seis cifras
(con minigráfico de Debe en A) · Contratado con Cuotas, Trabajos sueltos y Total · el
resumen con sus fuentes, «Rehacer» y «Corregir» · Siguiente paso con «Crear» ·
Quién lo lleva con «Cambiar» · Personalizar ficha · Ver como · modo oscuro · móvil.

## Capturas

En `capturas/crm/ficha-v4-maqueta`, carpeta `docs/conta/capturas/crm/ficha-v4/`:

- `comparar-{a,b,c}-ordenador.png` y `comparar-{a,b,c}-movil.png`: la ficha de hoy (captura
  real: fd17 en ordenador, fd4 en móvil) al lado de la misma vista en v4.
- `v4-{a,b,c}-ordenador-{claro,oscuro}.png` (1440×900), con `-entera` la página completa.
- `v4-{a,b,c}-movil-{claro,oscuro}.png` (iPhone 13).
- `v4-a-ordenador-claro-porque.png` (el «Por qué» abierto) y `v4-a-ordenador-claro-origen.png`
  (la etiqueta de origen al pasar el ratón).

De los referentes (Attio, HubSpot, Karbon…) no se guardan capturas: son productos de
terceros. La comparación lado a lado es con la ficha real de hoy.

## Revisión antes de entregar

Cada captura se pasó por las cinco preguntas: secciones distinguibles de un vistazo, una
sola protagonista, color con significado, sin sobras, detalle cuidado (alineaciones,
espaciado de 4 en 4, un solo juego de iconos, estados al pasar el ratón). Las tres pasan.
Arreglado durante la revisión: avatares que se tapaban, origen que robaba ancho a la
columna, «Ver como» que se salía en C y la cabecera del móvil de A.

---

# C · v4.1 (19/12): la dirección elegida, afinada

Se sigue solo con C. En el selector, «C · v4.1» (`?d=c41`); A, B y C quedan como estaban.
Cambios de Julio, de la revisión de diseño y de quien usa la ficha todo el día.

| # | Pedido | Cómo queda | Por qué así |
|---|---|---|---|
| 1 | Menú lateral replegable | Carril de 56 px solo con iconos. Al pasar el ratón se despliega a 216 px **por encima** del contenido, con sombra, sin empujarlo. Abajo, «Dejar el menú abierto», que se recuerda en el navegador (`crm.menuFijo`) | Los 160 px ganados van a la columna central (de ~600 a ~760 px). |
| 2 | Un solo color de acción principal | El azul de la piel (`#2457F5`), el mismo en claro y en oscuro, para «Pedir renovación», «Guardar» y «Crear tarea». El negro desaparece como color de acción | El azul ya es el del CRM (enlaces, marca). Con letra blanca da 5,6:1 en los dos temas. |
| 3 | La urgente, destacada | Fondo rojo tintado suave y una raya roja de 3 px a la izquierda; el botón principal en azul. Las ámbar, como estaban | Se ve la jerarquía sin repetir el bloque grande de B. |
| 4 | Más peso para el dinero | «Paga al mes» y «Debe» en dos casillas de 15/600 encima de la lista. «Debe» pasa a rojo solo si es mayor que cero (aquí 0,00 €, en tinta) | Es lo primero que se mira al llamar al cliente. |
| 5 | Escribir, plegado | Una línea «Escribe una nota, WhatsApp o correo…» con `N` al lado. Al pulsar (o con N, o T para tarea) se abre el cuadro con Nota, WhatsApp, Correo y Tarea | Ocupa 44 px en vez de 150 px mientras no se usa. |
| 6 | Cabecera mínima al bajar | En ordenador, la columna izquierda es fija: nombre y estado nunca se van, y la barra de herramientas y las pestañas quedan fijas arriba del centro. En móvil, al bajar, aparece una franja con avatar, nombre y «● 1 urgente» encima de las pestañas | En ordenador, repetir el nombre en la cabecera fija sería duplicarlo: ya está a la vista. |
| 7 | Móvil compacto | Avatar de 32 px en línea con el nombre, el estado debajo y los cuatro accesos como fila de iconos. Las cifras bajan detrás de la actividad. La primera pantalla llega a «Necesita atención», con el aviso urgente y su botón | Lo que se hace desde el móvil es actuar, no consultar datos. |
| 8 | Lo que C perdió de la v3 | Barra de herramientas fija sobre las pestañas: «↑ ↓ 12 de 244» (K y J), «Buscar o hacer… Ctrl K», «Ver como: Todo» con texto y «Personalizar». «Personalizar ficha» también en «…» | Todo en una línea de 48 px que no se mueve. |
| 9 | Tareas abiertas | Arriba de la columna derecha, «Tareas abiertas (2)»: casilla para completar, título, avatar, responsable y fecha. «+» con atajo T | Antes de proponer el siguiente paso, se ve lo que ya hay. |
| 10 | Posponer avisos | Cada aviso tiene un reloj, «Posponer este aviso»: 1 día, 7 días, «Hasta una fecha…» | Que lo sabido no moleste cada día. |
| 11 | Copiar datos | Al pasar el ratón por un dato, el icono de copiar a la derecha y su origen junto a la etiqueta («NIF · Sumied»). Al copiar, aviso abajo: «NIF copiado» | Un clic, con confirmación con contenido (regla 8). |
| 12 | Filtro de la actividad | Pastillas Todo, Mensajes, Notas, Tareas, Cobros y Documentos, encima de la línea de tiempo | — |
| 13 | Contratado, abajo y plegable | Último en la derecha, plegado, con el total a la vista (185 €/mes) | Se mira poco; el total basta casi siempre. |
| 14 | Atajos visibles | Tooltips con atajo: «Siguiente · J», «Anterior · K», «Nota N · Tarea T», «Tarea · T»; `Ctrl K` y `N` como teclas dibujadas | — |

**Revisión premium de la v4.1.** Una sola protagonista, la fila urgente: es lo único con
fondo de color, y su botón es el único azul de la columna central. El color siempre
significa algo: rojo urgente, ámbar revisar y azul acción. Arreglado en la revisión: el
carril plegado dejaba asomar el principio de los textos, el reloj de arena de
«Posponer» no se entendía (ahora es un reloj) y el menú de posponer no tenía título.

**Capturas de la v4.1** (en la misma rama de capturas, carpeta `ficha-v4/`):
- `comparar-c41-{ordenador,movil}-{claro,oscuro}.png`: C v4 al lado de C v4.1.
- `v41-c-ordenador-{claro,oscuro}-{plegado,desplegado,fijo}.png`: el menú en sus tres estados.
- `v41-c-movil-{claro,oscuro}.png` y `…-bajado.png`, con la cabecera mínima.
- `v41-c-ordenador-claro-{posponer,escribir,copiar,atajo}.png`: los estados nuevos.

**Ajustes de la revisión de la v4.1 (19/12):**
- Menú plegado: ahora se ve solo el icono «C», centrado; antes se encogía y asomaba «C Cl».
- Menú desplegado por encima: lleva un borde y una sombra hacia la derecha (más honda en oscuro, donde además toma el fondo `--suave`) para no fundirse con la ficha.
- Siguiente paso no repite un aviso: si lo propuesto ya está en «Necesita atención», propone el siguiente distinto («Aclarar la retención con el cliente») y lo explica en una línea. Su «Crear tarea» pasa a secundario: queda un solo botón azul por pantalla.
