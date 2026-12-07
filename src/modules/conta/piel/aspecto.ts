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
// Apagado de fábrica para todos. Se enciende:
//   · desde el menú de la persona (solo lo ve quien administra la plataforma, o quien ya lo tiene encendido para poder
//     apagarlo): «Aspecto nuevo (en pruebas)»;
//   · o con la dirección `?aspecto=nuevo` (`?aspecto=hoy` lo apaga), que además lo deja guardado.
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

/** De fábrica, para todos: el de hoy. */
export const DE_FABRICA: Aspecto = 'hoy'

const esAspecto = (v: unknown): v is Aspecto => v === 'hoy' || v === 'nuevo'

/** Lo que pide la dirección (`?aspecto=nuevo` / `?aspecto=hoy`), o null si no dice nada que valga. */
export function aspectoDeLaDireccion(search: string): Aspecto | null {
  const v = new URLSearchParams(search).get(PARAMETRO)
  return esAspecto(v) ? v : null
}

/**
 * El aspecto que se pinta. Manda la dirección (y se guarda); si no, el perfil de la persona; si el perfil no dice nada,
 * lo de este navegador; si nada dice nada, el de hoy. Lo que no se entiende, como si no estuviera.
 */
export function aspectoQueVale({ direccion, perfil, navegador }: { direccion: unknown; perfil: unknown; navegador: unknown }): Aspecto {
  if (esAspecto(direccion)) return direccion
  if (esAspecto(perfil)) return perfil
  if (esAspecto(navegador)) return navegador
  return DE_FABRICA
}

/**
 * ¿Sale el interruptor en el menú de la persona? A quien administra la plataforma (Julio), y a quien ya lo tenga
 * encendido, para que pueda apagarlo. Una persona de un despacho (QBO) con él apagado no lo ve nunca.
 */
export const saleElInterruptor = ({ adminPlataforma, aspecto }: { adminPlataforma: boolean; aspecto: Aspecto }): boolean =>
  adminPlataforma || aspecto === 'nuevo'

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
