// src/modules/conta/renta/menu.ts
//
// Renta · P1 · «Renta» en el menú, solo para quien lo tiene encendido. Copia del patrón del CRM (crm/menu.ts), dentro
// de renta/ para no tocar ficheros del CRM (diseño de la primera pantalla, §8 D2).
//
// POR PERSONA: va en el PERFIL (user_metadata de su usuario, `sumied_renta`), no en la cuenta. Sigue a la persona de un
// ordenador a otro; nadie más lo ve; no hace falta SQL.
//
//   · Apagado de fábrica para todos.
//   · Se enciende entrando una vez por `…/conta/renta?renta=encendido` y se apaga con `?renta=apagado`.
//   · La ruta `/conta/renta` abre igual sin el interruptor (la protege la RLS): esto solo decide si sale en el menú.
//
// Núcleo puro: se prueba sin base ni navegador (tests/unit/modules/conta/renta/menu.test.ts).

export type EstadoRenta = 'encendido' | 'apagado'

/** La clave en el perfil de la persona (user_metadata de su usuario). */
export const CLAVE_PERFIL_RENTA = 'sumied_renta'
/** La clave en este navegador (para que no parpadee al entrar, y sin sesión). */
export const CLAVE_NAVEGADOR_RENTA = 'sumied.renta'
/** El parámetro de la dirección que lo enciende (`encendido`) o lo apaga (`apagado`). */
export const PARAMETRO_RENTA = 'renta'

/** De fábrica, para todos: encendido (17/12, Julio: «renta enciéndelo ya»). Quien lo apague con ?renta=apagado lo tiene apagado. */
export const RENTA_DE_FABRICA: EstadoRenta = 'encendido'

/** El nombre en el menú (Julio, D1: «Renta», producto propio). Un solo sitio para la marca. */
export const MARCA_RENTA = { nombre: 'Renta', letra: 'R' } as const

const esEstado = (v: unknown): v is EstadoRenta => v === 'encendido' || v === 'apagado'

/** Lo que pide la dirección (`?renta=encendido` / `?renta=apagado`), o null si no dice nada que valga. */
export function rentaDeLaDireccion(search: string): EstadoRenta | null {
  const v = new URLSearchParams(search).get(PARAMETRO_RENTA)
  return esEstado(v) ? v : null
}

/** Lo que vale: manda la dirección (y se guarda); luego el perfil; si no dice nada, este navegador; si no, de fábrica. */
export function rentaQueVale({ direccion, perfil, navegador }: { direccion: unknown; perfil: unknown; navegador: unknown }): EstadoRenta {
  if (esEstado(direccion)) return direccion
  if (esEstado(perfil)) return perfil
  if (esEstado(navegador)) return navegador
  return RENTA_DE_FABRICA
}

/** Una página de Renta en el menú. Las rutas, relativas al módulo de contabilidad (las de module.tsx). */
export interface PaginaRenta { id: string; etiqueta: string; ruta: string; prefijos: string[]; exacto?: boolean }

/** Las pantallas de Renta que ya existen. REN6: se entra por el «Inicio»; «Declaraciones» es la mesa de rentas; y los ejemplos del motor. */
export const PAGINAS_RENTA: readonly PaginaRenta[] = [
  { id: 'inicio', etiqueta: 'Inicio de Renta', ruta: 'renta', prefijos: ['renta'], exacto: true },
  { id: 'clientes', etiqueta: 'Clientes de Renta', ruta: 'renta/clientes', prefijos: ['renta/clientes'] },
  { id: 'mesa', etiqueta: 'Declaraciones', ruta: 'renta/declaraciones', prefijos: ['renta/declaraciones'] },
  // REN15 · Lo que cuesta cada renta.
  { id: 'tarifas', etiqueta: 'Tarifas de Renta', ruta: 'renta/tarifas', prefijos: ['renta/tarifas'] },
  // REN17 · Apagados hasta que un administrador los enciende.
  { id: 'recordatorios', etiqueta: 'Recordatorios de Renta', ruta: 'renta/recordatorios', prefijos: ['renta/recordatorios'] },
  { id: 'ejemplos', etiqueta: 'Ejemplos inventados', ruta: 'renta/ejemplos', prefijos: ['renta/ejemplos'] },
]
