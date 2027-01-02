// supabase/functions/_shared/conector/tapar.ts
//
// IAN5 · Lo que una factura cuenta de una PERSONA no sale hacia la IA. El concepto y el cliente de una factura son texto libre: ahí van
// nombres de viajeros, pacientes o alumnos sin ningún campo que los señale. Buscar nombres se deja alguno, así que es al revés: del
// concepto solo salen las palabras de una lista (VOCABULARIO), los números cortos y las fechas; lo demás se tapa. Una palabra útil que
// falte se añade a la lista, mirando antes que no sea nombre ni apellido de nadie. Puro.
import { taparIdentificadores } from '../crm/resumenFicha.ts'

export const TAPADO = '[tapado]'
const llano = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

// Sin nombres ni apellidos corrientes: fuera Rosa, Mar, Luz, Domingo, León, Santiago, Valencia, Florencia, Milán, Israel, Francia…
const VOCABULARIO = new Set(`
a al ante bajo con contra de del desde dia dias e el en entre es esta este fin hasta hora horas la las lo los mas menos mes meses mi no o os para por que segun semana
semanas ser sin sobre su sus total un una unas uno unos y ya ano anos trimestre anual mensual semanal diario primer primera segundo segunda tercer tercera
enero febrero marzo mayo junio agosto septiembre octubre noviembre diciembre lunes martes miercoles jueves viernes sabado
abono abonos adicional adicionales administracion agencia agencias ajuste albaran alojamiento alojamientos alquiler alta anticipo anulacion anulada apartamento apartamentos asesoria asiento asientos
asistencia atencion autobus autocar autocares avion baja banco bancaria bancarias base billete billetes bono bonos bus cambio cancelacion cantidad cargo cargos certificado circuito circuitos
cliente clientes cobro codigo comida comidas comision comisiones compra compras concepto consultoria consumo contabilidad contrato coste costes crucero cruceros cuota cuotas cena cenas
desayuno desayunos descuento desplazamiento destino devolucion dieta dietas diseno doble dobles documento emision empresa energia entrada entradas envio equipaje equipajes especial estancia
estancias excursion excursiones exento exenta expediente extra extras factura facturas ferry ferries fra formacion gasto gastos gasolina gestion gestoria grupo grupos guia guias habitacion habitaciones
hosting honorarios hotel hoteles ida importe impuesto impuestos individual inscripcion instalacion internet iva igic irpf itinerario kilometros licencia limpieza limusina localizador
mantenimiento maquinaria margen material materiales media media-pension mediacion mercancia minibar mobiliario noche noches numero obra oficina operador operadores opcional organizacion pack pago paquete paquetes parking
pasaje pasajes pasajero pasajeros pax pension completa pendiente pernocta pernoctaciones persona personas plazas poliza portes precio presupuesto producto productos proyecto publicidad
reav recargo rectificacion rectificativa referencia regimen regreso reparacion reserva reservas resort restaurante resumen retencion ropa salida salidas seguro seguros senal servicio servicios sencilla
software suministro suministros suplemento suplementos suplido suplidos tarifa tasa tasas taxi taxis telefonia telefono ticket tickets tour tours tramite transfer transfers transporte transportes traslado
traslados tren trenes triple turistica turistico turismo unidad unidades varios vehiculo vehiculos venta ventas viaje viajes viajero viajeros vip visita visitas visado visados vuelo vuelos vuelta web agua gas
electricidad alimentacion bebidas adulto adultos nino ninos bebe bebes senior incluido incluida incluidos incluidas aeropuerto estacion puerto ciudad centro playa islas europa internacional nacional
city tax fee fees flight flights room rooms night nights booking service services travel invoice insurance breakfast dinner lunch refund deposit ticketing airport train bus car rental hotels tour group adult adults child children
madrid barcelona malaga granada alicante ibiza mallorca menorca tenerife lanzarote fuerteventura canarias baleares andalucia galicia asturias cantabria
espana roma paris londres berlin munich amsterdam praga viena budapest lisboa oporto venecia napoles atenas estambul dublin edimburgo bruselas copenhague estocolmo oslo helsinki varsovia cracovia
marrakech marruecos egipto cairo tunez italia grecia alemania austria suiza croacia irlanda escocia islandia noruega finlandia polonia turquia mexico cancun peru habana cuba caribe punta cana riviera
tailandia bangkok japon tokio kioto bali maldivas dubai vietnam singapur nueva york miami disneyland
iberia vueling ryanair renfe easyjet airbnb expedia amadeus hotelbeds
eur euros sl sa slu ref exp bsp iata km kg h hs nº n
`.split(/\s+/).filter(Boolean).map(llano))

const CORREO_O_WEB = /\S+@\S+|\bhttps?:\/\/\S+|\bwww\.\S+/gi
// Un teléfono, una tarjeta o un DNI con puntos: siete cifras o más, con o sin separadores.
const LARGO = /\+?\d(?:[ .-]?\d){6,}/g
// Un expediente con su año delante (2026-00123) no es nada de eso.
const CON_ANO = /\b20[1-4]\d[-/]\d{1,6}\b(?![-/.]?\d)/g
/** El año con dos o cuatro cifras de una fecha que puede ser de nacimiento: todo lo anterior a 2016. */
const anoViejo = (a: string) => (a.length === 4 ? Number(a) < 2016 : Number(a) > 40 || Number(a) < 16)
const FECHA = /\b(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})\b/g
const ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/g

/** El concepto de una factura, con solo lo que está en la lista. Vacío si no había nada escrito. */
export function conceptoTapado(x: unknown): string {
  const crudo = String(x ?? '').normalize('NFC').replace(/[[\]]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!crudo) return ''
  // Las fechas que valen se apartan antes, para que no se confundan con un teléfono. Las marcas son privadas: lo escrito no puede traerlas.
  const fechas: string[] = []
  const aparta = (f: string) => `\uE000${String.fromCharCode(0xE100 + fechas.push(f) - 1)}`
  const t = taparIdentificadores(crudo.replace(/[\uE000-\uF8FF]/g, ' ')).replace(/\[[A-Z]+\]/g, '\uE001').replace(CORREO_O_WEB, '\uE001')
    .replace(ISO, (f, a: string) => (anoViejo(a) ? '\uE001' : aparta(f)))
    .replace(FECHA, (f, _d, _s, _m, a: string) => (anoViejo(a) ? '\uE001' : aparta(f)))
    .replace(CON_ANO, aparta).replace(LARGO, '\uE001')
  const visto = t.replace(/[\p{L}\p{M}\p{N}]+/gu, (p, en: number) => {
    if (/^\d+$/.test(p)) return p.length > 6 || (p.length === 4 && Number(p) >= 1900 && Number(p) < 2016) ? '\uE001' : p
    // Un vuelo (IB3170), una línea (T4): pocas letras y pocas cifras. Un pasaporte o un localizador, no.
    if (/^[A-Za-z]{1,3}\d{1,4}$/.test(p) || /^\d{1,4}[A-Za-zº]$/.test(p)) return p
    const q = llano(p)
    // Abril y Julio son también nombres: solo con su año detrás.
    if (q === 'julio' || q === 'abril') return /^\s*(?:del?\s+|[/-]\s*)?20\d\d\b/i.test(t.slice(en + p.length)) ? p : '\uE001'
    return VOCABULARIO.has(q) ? p : '\uE001'
  })
  // Un número de cinco o seis cifras pegado a algo tapado puede ser el resto de un pasaporte.
  return visto.replace(/\uE001[\s-]*\d{5,6}(?!\d)/g, '\uE001').replace(/\uE001(?:[\s.,'’&·-]*\uE001)*/g, TAPADO)
    .replace(/\uE000(.)/g, (_, c: string) => fechas[c.charCodeAt(0) - 0xE100] ?? TAPADO).replace(/\s+/g, ' ').trim().slice(0, 240)
}

/** El número de una factura: cifras y prefijos cortos. Una palabra larga, un teléfono o un identificador se tapan. */
export const numeroTapado = (x: unknown): string => taparIdentificadores(String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 60))
  .replace(CORREO_O_WEB, TAPADO).replace(/(?<!\[)[\p{L}\p{M}]{5,}(?!\])/gu, (p) => (VOCABULARIO.has(llano(p)) ? p : TAPADO))

// ── Con quién es la factura ─────────────────────────────────────────────────────────────────────────────────────────────
// Sociedades y entidades. Fuera, a propósito: E (comunidades de bienes y herencias) y J (sociedades civiles), que suelen llamarse como sus
// dueños; y K, L, M, X, Y, Z y los DNI, que son personas.
const NIF_ENTIDAD = /^(?:ES)?[ABCDFGHNPQRSUVW]\d{7}[0-9A-J]$/
const NIF_ESPANOL = /^(?:ES)?(?:\d{8}[A-Z]|[A-Z]\d{7}[0-9A-Z])$/
const FORMA = /(?:^|[\s,])(?:s\.?\s?l\.?(?:\s?u\.?|\s?p\.?)?|s\.?\s?a\.?(?:\s?u\.?)?|sociedad limitada|sociedad anonima|s\.?\s?coop\.?|ltd\.?|limited|plc|inc\.?|llc|corp\.?|gmbh|ag|b\.?v\.?|n\.?v\.?|sarl|sas|s\.?r\.?l\.?|s\.?p\.?a\.?|lda\.?|dac|a\/s|oy|ab)$/

/** ¿Es una empresa y no una persona? Con un NIF español manda el NIF; si no lo hay o es de fuera, la forma jurídica del nombre. Ante la duda, no. */
export function esEmpresa(nombre: string | null | undefined, nif: string | null | undefined): boolean {
  const n = String(nif ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (NIF_ENTIDAD.test(n)) return true
  if (NIF_ESPANOL.test(n)) return false
  return FORMA.test(llano(String(nombre ?? '')).trim())
}

/** La ficha donde se apuntan juntos los clientes sin nombre: no es una persona. Solo si el nombre entero es uno de estos. */
const GENERICOS = /^(?:(?:clientes?|ventas?|publico)(?: (?:varios|varias|contado|al contado|de contado|general|generico|genericos|particulares|mostrador))?|varios clientes)$/
export const esGenerico = (nombre: string | null | undefined): boolean => GENERICOS.test(palabras(nombre).map((p) => p.q).join(' '))

const palabras = (x: string | null | undefined) => [...String(x ?? '').matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((m) => ({ q: llano(m[0]), en: m.index, fin: m.index + m[0].length }))

/** «S.L.U.» y «SLU» son lo mismo. */
const juntaForma = (x: string) => x.replace(/(?<![\p{L}\p{N}])(s)\.\s?([la])\.?(?:\s?(u)\.?)?(?![\p{L}\p{N}])/giu, (_, a: string, b: string, u?: string) => a + b + (u ?? ''))

/**
 * El concepto sin el nombre que ya sale en su columna, entero o cortado por el final. Solo quita, nunca enseña: lo que queda se tapa igual.
 * Con una sola palabra en común no basta, si el nombre tiene más.
 */
export function sinElNombre(concepto: unknown, nombres: readonly string[]): string {
  let t = juntaForma(String(concepto ?? ''))
  for (const nombre of nombres) {
    const n = palabras(juntaForma(nombre)).map((p) => p.q), c = palabras(t)
    if (!n.length) continue
    for (let i = 0; i < c.length; i++) {
      let k = 0
      while (k < n.length && c[i + k]?.q === n[k]) k++
      // La última palabra puede venir cortada, si ahí acaba el concepto.
      const resto = c[i + k]
      if (k > 0 && k < n.length && i + k === c.length - 1 && (k > 1 || resto.q.length > 1) && n[k].startsWith(resto.q)) k++
      if (k < Math.min(2, n.length)) continue
      t = `${t.slice(0, c[i].en)} ${t.slice(c[i + k - 1].fin)}`
      break
    }
  }
  return t.replace(/\s+/g, ' ').replace(/^[\s.,;:/-]+|[\s.,;:/-]+$/g, '')
}
