# Ficha v4 · PR 2 (completa) frente a la maqueta C v4.2

`comparar-*.png`: a la izquierda, la vista real; a la derecha, la misma vista de la maqueta (`ficha_v4_maqueta.html?d=c42`, en e410cb3a; son las `maqueta-*.png` del PR 1, la misma vista y el mismo tamaño).

- **Origen:** las reales salen de la e2e 50529346420 (staging, commit fe74181f), tras la segunda revisión experta, con los clientes inventados de `seed_ficha_v4_staging.sql`, abiertos desde la lista de Clientes.
- **Vistas:** 1440 claro y oscuro, 1366 claro, móvil claro y oscuro, y el suspendido (1440 claro y oscuro, y móvil).
- **Estados nuevos del PR 2:**
  - `real-pr2-posponer.png`: el menú de posponer, en horizontal sobre su fila;
  - `real-pr2-escribir.png`: el escritor abierto con N, la nota interna en ámbar;
  - `real-pr2-bajado.png`: la cabecera mínima;
  - `real-pr2-a-quien.png`: «¿A quién escribes por WhatsApp?»;
  - `real-pr2-final-{claro,oscuro}.png`: bajando hasta el final.

## Lo que ya cuadra con la maqueta
- «Necesita atención»:
  - el plazo legal vencido va el primero, con fondo tintado, raya roja y «Abrir el 111» en azul;
  - lleva la fila «N más · x por revisar · Ver todos»;
  - la insignia («Activo · 3 urgentes») cuenta solo los urgentes; el bloque, todos.
- El reloj de posponer en cada aviso. El menú tapa el texto, nunca los botones.
- Un solo bloque Tareas, con «Abiertas N» y «Sugeridas».
- El escritor plegado en una línea con N y T.
- Los filtros Todo, Mensajes, Notas, Tareas, Cobros y Documentos.
- La cabecera mínima al bajar.
- La banda del suspendido con la frase de la maqueta y «No se pospone».

## Arreglado tras la revisión experta (c41c1dbf)
- **Oscuro:** el selector «Todos los meses» lleva la piel oscura. El blanco de antes salía porque la foto se hacía a mitad de la transición de color; ahora la e2e espera y mide su fondo: rgb(17, 17, 19).
- **El lienzo** llena la columna central entera; ya no se corta con el escritor abierto ni al bajar.
- **Las cuatro cifras de la cabecera**, en una línea, sin cortes: «1 vencido» y «según contrato» pasan al tooltip, y «Ninguno» pasa a ser «Nada».
- **Línea de tiempo:**
  - «Fijar arriba», «Soltar» y «Borrar» salen solo al pasar el ratón o con el foco del teclado, en el sitio de la hora;
  - se quita la línea «Ficha · … · expediente», que pasa al tooltip del título.
- **El escritor abierto** tiene un solo borde de foco, el de la caja.
- **El aviso de deuda** dice lo que ofrece («revisa los cobros o llama») y lleva «Llamar» con el teléfono de la ficha. No manda el enlace de pago.
- **El menú de posponer** repite el título del aviso, en una línea.

## Arreglado tras la segunda revisión experta (fe74181f)
- **El lienzo llega hasta abajo.** `.crm-principal` es una columna flex que hace scroll, y la ficha se encogía al alto de la pantalla. Ahora crece con su contenido. Comprobado bajando hasta el final, en claro y en oscuro: `real-pr2-final-claro.png` y `real-pr2-final-oscuro.png`. La e2e comprueba además que la ficha no desborda su caja.
- **«Plazo»:**
  - sin plazo, dice «Sin plazo»;
  - la fecha del próximo plazo va en su color: el rojo queda para los vencidos;
  - sin próximo plazo y con algo vencido, la casilla dice «Vencidos · 2».
- **Ninguna cifra se corta en 300 px**, medido con Inter en Chromium. La e2e lo comprueba en el cliente lleno y en el suspendido.
- **«No se pospone»** va a la izquierda de los botones de la banda, como en la maqueta; en el móvil no sale, como en la maqueta.

## Diferencias que quedan
- **Datos de la semilla, no de la maqueta:**
  - avisos: certificados, la deuda (185 €, una cuota devuelta) y un 111 vencido; no hay un 202 en riesgo;
  - las cuotas son las de staging;
  - el suspendido sale con 0 € (`conta_clientes_suspendidos` la calcula con los recibos de hoy) y sin avisos.
- **Iconos de gravedad:** la maqueta marca la gravedad con un punto; la ficha real, con el icono de FD9 (triángulo o círculo), del mismo color. Se deja el icono porque también lo lee quien no distingue colores (nombre accesible «Urgente», «Por revisar»).
- **Textos de los avisos de FD9:** los de certificados son más largos que en la maqueta. Son los de FD9, sin tocar.
- **Filtros:** llevan su número y una pastilla con borde; los que están a cero salen en tenue. La maqueta los pinta sin número.
- **El escritor** conserva «Llamada», que la maqueta no tiene, para no perder una función.
- **Sugeridas:** solo las que deduce la ficha de hoy (cobro, relaciones, revisar).
- **Del PR 1, sin tocar aquí:** los datos que la base no guarda (CNAE, IVA, retención, canal preferido).
- **Las Sugeridas desde WhatsApp y notas** van al PR 3.
