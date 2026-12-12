// src/modules/conta/piel/aspecto.ts
//
// D1 · El interruptor «aspecto nuevo» (decisión de Julio, 06/12, «piel nueva + forma de trabajar de ERP10»).
//
// POR PERSONA, no por cuenta: Julio entra en la cuenta de QBO y QBO no lo tiene que ver. Por eso no va en
// feature_flags (que es de la cuenta, como `conta_nucleo`) ni en conta_user_pref (que es de cuenta y persona y pediría
// una columna nueva, y SQL): va en el PERFIL de la persona, el user_metadata de su usuario, igual que «Novedades vistas
// hasta» (src/shell/version/novedades.ts). Sigue a la persona de un ordenador a otro y en todas sus cuentas, nadie más
// lo ve, y no hace falta tanda.
//
// D6 (Julio, 09/12) · ENCENDIDO de fábrica para todos. Las pantallas de antes se conservan, sin borrar nada:
//   · cada persona vuelve a ellas desde el menú de su nombre, «Volver al aspecto anterior» (y «Usar el aspecto nuevo»
//     para volver); lo que elige queda en su perfil y se respeta siempre, también lo que eligió antes de este cambio;
//   · la dirección `?aspecto=hoy` / `?aspecto=nuevo` hace lo mismo y lo deja guardado (lo usan las pruebas);
//   · el interruptor GENERAL (`VITE_SUMIED_ASPECTO_NUEVO=apagado` en Vercel, y volver a desplegar) lo apaga a todos a
//     la vez, sin tocar lo que cada uno eligió: al quitarlo, cada persona vuelve a lo suyo.
// Sin sesión (las capturas en local con datos simulados), vale lo del navegador (localStorage).
//
// Núcleo puro: se prueba sin base ni navegador (tests/unit/modules/conta/d1piel/aspecto.test.ts).

export type Aspecto = 'hoy' | 'nuevo'

/** La clave en el perfil de la persona (user_metadata de su usuario). */
export const CLAVE_PERFIL = 'sumied_aspecto'
/** La clave en este navegador (sin sesión, o mientras se lee el perfil). */
export const CLAVE_NAVEGADOR = 'sumied.aspecto'
/** El parámetro de la dirección que lo enciende (`nuevo`) o lo apaga (`hoy`). */
export const PARAMETRO = 'aspecto'

/** De fábrica, para todos: el nuevo (D6, 09/12). */
export const DE_FABRICA: Aspecto = 'nuevo'

const esAspecto = (v: unknown): v is Aspecto => v === 'hoy' || v === 'nuevo'

/** Lo que pide la dirección (`?aspecto=nuevo` / `?aspecto=hoy`), o null si no dice nada que valga. */
export function aspectoDeLaDireccion(search: string): Aspecto | null {
  const v = new URLSearchParams(search).get(PARAMETRO)
  return esAspecto(v) ? v : null
}

/** El valor de la variable de entorno que apaga el aspecto nuevo a todos (el interruptor general). */
export const VALOR_APAGADO = 'apagado'

/** ¿Está echado el interruptor general? Solo con `apagado` exacto; cualquier otra cosa (o nada), no. */
export const apagadoParaTodos = (variable: unknown): boolean => variable === VALOR_APAGADO

/**
 * El aspecto que se pinta. Con el interruptor general echado, el de antes para todos, diga lo que diga lo demás. Si no,
 * manda la dirección (y se guarda); luego el perfil de la persona; si el perfil no dice nada, lo de este navegador; si
 * nada dice nada, el de fábrica (el nuevo). Lo que no se entiende, como si no estuviera.
 */
export function aspectoQueVale({ direccion, perfil, navegador, apagado = false }: { direccion: unknown; perfil: unknown; navegador: unknown; apagado?: boolean }): Aspecto {
  if (apagado) return 'hoy'
  if (esAspecto(direccion)) return direccion
  if (esAspecto(perfil)) return perfil
  if (esAspecto(navegador)) return navegador
  return DE_FABRICA
}

/**
 * ¿Sale el cambio de aspecto en el menú de la persona? A todos (D6, 09/12), salvo con el interruptor general echado:
 * entonces no hay nada que elegir.
 */
export const saleElInterruptor = ({ apagado }: { apagado: boolean }): boolean => !apagado

/** Lo que dice la línea del menú de la persona: lo que hace al pulsarla y, debajo, qué cambia. */
export function lineaDelMenu(aspecto: Aspecto): { texto: string; nota: string; pasaA: Aspecto } {
  return aspecto === 'nuevo'
    ? { texto: 'Volver al aspecto anterior', nota: 'Las pantallas de antes, como estaban. Puedes volver al nuevo cuando quieras.', pasaA: 'hoy' }
    : { texto: 'Usar el aspecto nuevo', nota: 'Pantallas más limpias, la cinta que se pliega y un Inicio en cada módulo.', pasaA: 'nuevo' }
}

// ── La cinta plegable (como Office y ERP10) ─────────────────────────────────────────────────────────────────────────
//   · plegada: solo la fila de las pestañas; la ventana gana los 84 px de los botones;
//   · flotando: un clic en una pestaña (o en «Mostrar cinta») despliega los botones ENCIMA de la ventana, sin moverla;
//     un clic fuera, Esc, pulsar un botón o abrir otra pantalla la vuelven a plegar;
//   · fija: la chincheta (o Ctrl+F1, o doble clic en una pestaña) la deja siempre a la vista, como hoy. Se recuerda.

export type ModoCinta = 'plegada' | 'flotando' | 'fija'

export type GestoCinta =
  | { que: 'pestana'; misma: boolean }
  | { que: 'doble' }
  | { que: 'ver' }
  | { que: 'chincheta' }
  | { que: 'ctrlF1' }
  | { que: 'fuera' }
  | { que: 'esc' }
  | { que: 'boton' }
  | { que: 'abrir' }

/** Lo que hace cada gesto con la cinta (la maqueta aprobada del marco completo, 06/12). */
export function siguienteModo(modo: ModoCinta, g: GestoCinta): ModoCinta {
  switch (g.que) {
    case 'pestana': return modo === 'fija' ? 'fija' : modo === 'flotando' && g.misma ? 'plegada' : 'flotando'
    case 'doble': case 'ctrlF1': return modo === 'fija' ? 'plegada' : 'fija'
    case 'ver': return modo === 'plegada' ? 'flotando' : 'plegada'
    case 'chincheta': return 'fija'
    // Fuera, Esc, un botón de la cinta o abrir otra pantalla: si flotaba, se pliega; si está fija, se queda.
    case 'fuera': case 'esc': case 'boton': case 'abrir': return modo === 'flotando' ? 'plegada' : modo
  }
}

/** Al entrar: fija si la persona la dejó fija; si no, plegada (la maqueta). */
export const modoAlEntrar = (guardado: unknown): ModoCinta => (guardado === 'fija' ? 'fija' : 'plegada')

/** Lo que se recuerda de la cinta: solo si está fija o no (flotando es de un momento). */
export const modoAGuardar = (m: ModoCinta): 'fija' | 'plegada' => (m === 'fija' ? 'fija' : 'plegada')

/** La clave del perfil donde se recuerda si la cinta está fija. */
export const CLAVE_CINTA = 'sumied_cinta'

// ── El panel del PDF en las fichas ───────────────────────────────────────────────────────────────────────────────────
// Ajuste de Julio (06/12): algo más ancho que en la maqueta (a 1366, ~420 px en vez de 341) y con separador arrastrable,
// recordado por persona (el de siempre: conta_user_pref.reparto_documento, ConDocumento). Por encima, lo de la maqueta:
// la ficha se queda en su ancho (1116 px) y lo que sobra es del PDF.

export const PDF_MINIMO_1366 = 420
export const FICHA_ANCHO = 1116
/** Lo que el marco quita al ancho del navegador antes de la ventana (módulos 76 + márgenes de la ventana 16 + bordes). */
export const MARCO_LADO = 94

/** El ancho del PDF (px) al abrir, para una ventana del navegador de este ancho, si la persona no ha movido el separador. */
export function anchoPdfAlAbrir(anchoNavegador: number): number {
  const ventana = Math.max(0, anchoNavegador - MARCO_LADO)
  return Math.round(Math.max(PDF_MINIMO_1366, ventana - FICHA_ANCHO))
}

/** Lo mismo como parte (0–1) de la caja de la ficha y el PDF, que es lo que guarda y usa el separador (ConDocumento). */
export function parteDelPdfAlAbrir(anchoNavegador: number): number {
  const ventana = Math.max(1, anchoNavegador - MARCO_LADO)
  return Math.min(0.6, anchoPdfAlAbrir(anchoNavegador) / ventana)
}
