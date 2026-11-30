// src/modules/conta/gestoria/g04/direccion.ts
//
// R23f · La dirección de las facturas de un cliente, en palabras (respuesta 5 al R23, Julio 29/11; y 30/11: la ficha
// de Sumied es la dueña de sus datos fiscales). Lee lo que devuelve conta_cliente_direccion y dice, para un
// administrativo y sin jerga: qué dirección sale en sus facturas, qué falta y, si Sumied propone la ciudad, cuál y por
// qué. Con una propuesta, la factura NO sale hasta que una persona dice «Sí, es …» o escribe la buena. Puro: lo prueba
// tests/unit/modules/conta/gestoria/direccionFactura.test.ts.

type Fila = Record<string, unknown>
const t = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

export interface ModeloDireccion {
  /** Calle, código postal, ciudad y provincia, cada una en su renglón (null: falta). */
  calle: string | null
  cp: string | null
  ciudad: string | null
  provincia: string | null
  /** «bien»: sus facturas salen con esta dirección. «falta»: no salen hasta completarla. */
  tono: 'bien' | 'falta'
  /** La frase de arriba, en una línea. */
  titulo: string
  /** Lo que hay que hacer (o quién puso la ciudad). */
  texto: string
  /** La ciudad que propone Sumied, para el botón «Sí, es …». */
  propuesta: { ciudad: string; porque: string } | null
  /** Se puede escribir la ciudad (hay calle y código postal y falta solo ella). */
  escribirCiudad: boolean
}

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'numeric', year: 'numeric' })

export function modeloDireccion(d: Fila | null): ModeloDireccion | null {
  if (!d || d.estado === 'sin_datos') return null
  const base = { calle: t(d.calle), cp: t(d.cp), ciudad: t(d.ciudad), provincia: t(d.provincia) }
  const prop = (d.propuesta && typeof d.propuesta === 'object' ? d.propuesta : null) as Fila | null
  const ciudadProp = t(prop?.ciudad)
  switch (d.estado) {
    case 'completa':
      return { ...base, tono: 'bien', titulo: 'Sus facturas salen con esta dirección.', texto: 'Está completa: calle, código postal y ciudad.', propuesta: null, escribirCiudad: false }
    case 'confirmada': {
      const c = (d.confirmada ?? {}) as Fila
      const quien = t(c.por)
      const cuando = t(c.cuando)
      return { ...base, tono: 'bien', titulo: 'Sus facturas salen con esta dirección.',
        texto: `La ciudad la puso ${quien ?? 'una persona'}${cuando ? ` el ${fecha(cuando)}` : ''}.`, propuesta: null, escribirCiudad: false }
    }
    case 'propuesta':
      return { ...base, tono: 'falta', titulo: `Falta la ciudad. ¿Es ${ciudadProp}?`,
        texto: `${t(prop?.porque) ?? 'Sumied la propone'}. Sus facturas no salen hasta que lo confirmes.`,
        propuesta: ciudadProp ? { ciudad: ciudadProp, porque: t(prop?.porque) ?? '' } : null, escribirCiudad: true }
    case 'falta_ciudad':
      return { ...base, tono: 'falta', titulo: 'Falta la ciudad. Sus facturas no salen hasta tenerla.', texto: 'Escríbela aquí abajo.', propuesta: null, escribirCiudad: true }
    case 'falta_cp':
      return { ...base, tono: 'falta', titulo: 'Falta el código postal. Sus facturas no salen hasta tenerlo.',
        texto: 'Se completa al rellenar su ficha con los datos de QBO.', propuesta: null, escribirCiudad: false }
    default:
      return { ...base, tono: 'falta', titulo: 'Falta la calle. Sus facturas no salen hasta tenerla.',
        texto: 'Se completa al rellenar su ficha con los datos de QBO.', propuesta: null, escribirCiudad: false }
  }
}
