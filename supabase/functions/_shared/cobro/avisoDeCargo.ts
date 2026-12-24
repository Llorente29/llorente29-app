// supabase/functions/_shared/cobro/avisoDeCargo.ts
//
// C2 (16/12) · EL AVISO DE CARGO: el correo (HTML en el cuerpo, ni PDF ni Word) que recibe el cliente antes del cargo, con su
// nota de cargo numerada (C1). Puro, sin Deno ni red: lo prueban tests/unit/modules/conta/c2/avisoDeCargo.test.ts.
// Maqueta aprobada por Julio el 16/12 9:58 (/mnt/project-files/facturacion/nota_de_cargo/maqueta_fuente/Aviso*.dc.html):
//   · asunto «Aviso de cargo de <mes> <año> · NC-… · <total>» (con «(y X € pendientes)» si debe algo);
//   · cabecera: logo, «Aviso de cargo», nº de nota, lugar y fecha; el cliente con su NIF;
//   · tabla Concepto / Cantidad / Precio / Importe, base, IVA y retención si la nota la lleva, y el total a cargar;
//   · si debe algo: «tenéis pendiente» nota a nota (+ recargo) y el total pendiente; si no, ese bloque NO sale;
//   · cómo pagar: domiciliación (fecha y cuenta), transferencia (IBAN y concepto = nº de nota), tarjeta o Bizum si hay;
//   · firma, «Este documento no es una factura…» y el aviso de confidencialidad.
//   · PAU1 (24/12, Julio: «un solo correo nuestro»): el mes en que Sumied pasa a cobrar, un párrafo explica el correo de pausa de GoCardless.
// Cada nota se carga por separado y cada pago se aplica a la más antigua. Aplazamientos: no salen de serie.

import { mesAnterior } from './recibo.ts'
import { cuotaPorServicios } from './periodoServicios.ts'

export interface LineaAviso {
  texto: string
  cantidad: number
  /** Céntimos, sin IVA cuando la línea lo trae. */
  precioCent: number
  importeCent: number
  /** No es un servicio del mes anterior (trabajo extra o suelto, cuota anual): no se presenta como tal. */
  aparte?: boolean
}

export interface PendienteAviso {
  /** «NC-2026-00176 · Diciembre 2026» (o solo el mes si esa deuda no tiene nota). */
  concepto: string
  /** «Recibo devuelto el 07/12». */
  situacion: string
  importeCent: number
}

export interface DatosAviso {
  empresa: string
  /** Quién firma: «Anny Zerpa». */
  firma: string
  actividad: string | null
  telefonos: string | null
  correoContacto: string | null
  direccion: string | null
  color: string
  /** URL del logo (cid:logo en el correo) o null. */
  logo: string | null
  lugar: string
  /** AAAA-MM-DD del día del envío. */
  hoy: string
  numero: string
  /** AAAA-MM del cobro. */
  mes: string
  cliente: { nombre: string; nif: string | null; atencion: string | null; primerNombre: string | null }
  trato: 'tu' | 'vosotros'
  lineas: LineaAviso[]
  /** Si la nota lleva lo fiscal desglosado (tarifas sin IVA). */
  fiscal: { baseCent: number; ivaCent: number; retencionCent: number; retencionPct: number; ivaPct: number } | null
  totalCent: number
  /** AAAA-MM-DD */
  cargoEl: string
  /** Últimas cifras de la cuenta domiciliada (GoCardless da 2), o null. */
  cuentaFinal: string | null
  pendientes: PendienteAviso[]
  recargo: { n: number; importeCent: number } | null
  pago: { domiciliacion: boolean; transferencia: boolean; iban: string | null; titular: string; tarjeta: boolean; bizum: boolean; enlace: string | null }
  /** PAU1 · Tiene suscripciones de GoCardless que se van a pausar justo después de este aviso (sePausaAhora): se le explica. */
  sePausa?: boolean
  /** TE3b · Si es el aviso de la nota de un trabajo extra (no de la cuota del mes): lo que cambia es el asunto, la entrada y el título de la tabla. */
  extra?: { concepto: string; /** TE3d · Se paga por el enlace (tarjeta o Bizum): no hay día de cargo ni cuenta; el enlace va en `pago.enlace`. */ porEnlace?: boolean }
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const limpio = (s: string) => s.replace(/[\r\n"<>]/g, ' ').replace(/\s+/g, ' ').trim()

export function euros(cent: number): string {
  // eslint-disable-next-line no-restricted-syntax -- cálculo local: cent es un número que pone la base (nunca null)
  const [e, c] = (Math.abs(cent) / 100).toFixed(2).split('.')
  return `${cent < 0 ? '−' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${c} €`
}
const nombreMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1] ?? mes
const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`
const ddmmaaaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
export const fechaLarga = (f: string) => `${Number(f.slice(8, 10))} de ${MESES[Number(f.slice(5, 7)) - 1]} de ${f.slice(0, 4)}`
const ibanEnGrupos = (iban: string) => iban.replace(/\s+/g, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ')

export function pendienteTotal(d: DatosAviso): number {
  return d.pendientes.reduce((s, p) => s + p.importeCent, 0) + (d.recargo?.importeCent ?? 0)
}

export function asuntoAviso(d: DatosAviso): string {
  if (d.extra) return limpio(`Aviso de cargo · ${d.numero} · trabajo extra · ${euros(d.totalCent)}`)
  const pend = pendienteTotal(d)
  return limpio(`Aviso de cargo de ${nombreMes(d.mes)} ${d.mes.slice(0, 4)} · ${d.numero} · ${euros(d.totalCent)}${pend > 0 ? ` (y ${euros(pend)} pendientes)` : ''}`)
}

/** Quien manda un aviso con las cuentas mal no manda nada: la nota ha de sumar lo que se carga. */
export function errorDeCuadre(d: DatosAviso): string | null {
  if (d.lineas.length === 0) return `la nota ${d.numero} no tiene líneas`
  if (!/^NC-\d{4}-\d{5}$/.test(d.numero)) return `la nota «${d.numero}» no tiene un número de nota de cargo`
  if (d.fiscal) {
    const base = d.lineas.reduce((s, l) => s + l.importeCent, 0)
    if (base !== d.fiscal.baseCent) return `las líneas suman ${euros(base)} y la base de la nota es ${euros(d.fiscal.baseCent)}`
    const total = d.fiscal.baseCent + d.fiscal.ivaCent - d.fiscal.retencionCent
    if (total !== d.totalCent) return `base + IVA − retención da ${euros(total)} y la nota pide ${euros(d.totalCent)}`
  } else {
    const suma = d.lineas.reduce((s, l) => s + l.importeCent, 0)
    if (suma !== d.totalCent) return `las líneas suman ${euros(suma)} y la nota pide ${euros(d.totalCent)}`
  }
  return null
}

export const AVISO_LEGAL = 'Este documento contiene información confidencial dirigida exclusivamente a su destinatario. Si usted no es el destinatario, le rogamos que no haga uso de su contenido y que lo comunique al remitente.'
const NO_ES_FACTURA = 'Este documento no es una factura. La factura se emite al recibir el pago.'

function saludo(d: DatosAviso): string {
  if (d.trato === 'vosotros') return 'Estimados clientes:'
  return d.cliente.primerNombre ? `Hola, ${d.cliente.primerNombre}:` : 'Hola:'
}

function entrada(d: DatosAviso): string[] {
  if (d.extra?.porEnlace) {
    return d.trato === 'tu'
      ? [`Te enviamos la nota de un trabajo extra (${d.extra.concepto}). Puedes pagarla con tarjeta o Bizum en el enlace de más abajo.`]
      : [`Os enviamos la nota de un trabajo extra (${d.extra.concepto}). Podéis pagarla con tarjeta o Bizum en el enlace de más abajo.`]
  }
  if (d.extra) {
    const cuentaX = d.cuentaFinal ? ` en ${d.trato === 'tu' ? 'tu' : 'vuestra'} cuenta domiciliada terminada en ${d.cuentaFinal}` : ''
    return d.trato === 'tu'
      ? [`Te avisamos de un cargo por un trabajo extra (${d.extra.concepto}). Lo cargaremos el ${fechaLarga(d.cargoEl)}${cuentaX}.`]
      : [`Os avisamos de un cargo por un trabajo extra (${d.extra.concepto}). Lo pasaremos al cobro el ${fechaLarga(d.cargoEl)}${cuentaX}.`]
  }
  // Texto elegido por Julio el 22/12: la cuota es por los servicios del mes anterior y vence el día del cargo.
  const tu = d.trato === 'tu'
  const envio = `${tu ? 'Te' : 'Os'} enviamos el detalle de ${loQueSeCobra(d)}`
  if (!d.pago.domiciliacion) return [envio]
  const cuenta = d.cuentaFinal ? ` terminada en ****${d.cuentaFinal}` : ''
  // Con otros conceptos en la nota lo que se carga es «el total», no «la cuota».
  const lo = d.lineas.some((l) => l.aparte) ? 'Lo' : 'La'
  return [`${envio} ${lo} cargaremos ese día en ${tu ? 'tu' : 'vuestra'} cuenta${cuenta}.`]
}

/**
 * PAU1 · Al pausar una suscripción, GoCardless le manda al cliente un correo por cada una, sin más explicación. Texto aprobado por Julio el
 * 24/12 (tarjeta «un solo correo nuestro»): no se cambia sin él. Nunca en un trabajo extra ni si no se le carga en cuenta.
 */
function parrafoPausa(d: DatosAviso): string | null {
  if (!d.sePausa || d.extra || !d.pago.domiciliacion) return null
  const mes = nombreMes(d.mes)
  return d.trato === 'tu'
    ? `Desde ${mes}, el cargo de tu cuota lo hacemos directamente nosotros. Por eso vas a recibir de GoCardless un correo diciendo que tu suscripción se ha puesto en pausa (uno por cada cuota, si tienes varias) y otro con tu próximo pago. Son por este cambio: no tienes que hacer nada, y se carga en la misma cuenta de siempre.`
    : `Desde ${mes}, el cargo de vuestra cuota lo hacemos directamente nosotros. Por eso vais a recibir de GoCardless un correo diciendo que vuestra suscripción se ha puesto en pausa (uno por cada cuota, si tenéis varias) y otro con vuestro próximo pago. Son por este cambio: no tenéis que hacer nada, y se carga en la misma cuenta de siempre.`
}

/** Una suscripción de la copia de GoCardless (conta_gc_suscripcion). */
export interface SuscripcionDelAviso { estado: string | null; intervalo: string | null; cada: number | null; proximo: string | null }

/** PAU1 · ¿Se va a pausar para que este mes cobre Sumied? Solo si está activa; una anual (o de varios meses) solo el mes en que cobra. */
export function sePausaAhora(s: SuscripcionDelAviso, mes: string): boolean {
  if (s.estado !== 'active') return false
  const cadaMes = s.intervalo !== 'yearly' && (s.cada ?? 1) <= 1
  return cadaMes || (s.proximo ?? '').slice(0, 7) === mes
}

/** Trabajos extra, sueltos y anuales no son la cuota mensual del mes anterior: se nombran aparte. */
function loQueSeCobra(d: DatosAviso): string {
  const aparte = d.lineas.filter((l) => l.aparte).length
  const vence = fechaLarga(d.cargoEl)
  const cuota = cuotaPorServicios(d.mes, d.trato === 'tu' ? 'tu' : 'vuestra')
  if (aparte === 0) return `${cuota}, que vence el ${vence}.`
  if (aparte === d.lineas.length) return `lo que vence el ${vence}.`
  return `${cuota} y los demás conceptos que se indican. El total vence el ${vence}.`
}

/** La cabecera del detalle: el mes de los servicios; con otros conceptos en la tabla, el mes en que se factura. */
function tituloDelDetalle(d: DatosAviso): string {
  if (d.extra) return 'Trabajo extra'
  return d.lineas.some((l) => l.aparte) ? `Facturación de ${nombreMes(d.mes)} ${d.mes.slice(0, 4)}` : `Servicios de ${nombreMes(mesAnterior(d.mes))} ${mesAnterior(d.mes).slice(0, 4)}`
}

function formasDePago(d: DatosAviso): string[] {
  const p = d.pago
  const v: string[] = []
  if (p.domiciliacion) {
    const tu = d.trato === 'tu'
    // Con deuda anterior, «nada que hacer» vale solo para esta nota: el cargo no la incluye.
    const debe = pendienteTotal(d) > 0
    v.push(`Domiciliación: ${tu ? 'no tienes' : 'no tenéis'} que hacer nada${debe ? ' por esta nota' : ''}, lo cargamos el ${ddmm(d.cargoEl)}.`)
    if (debe) v.push(`Lo pendiente no va incluido en este cargo: ${tu ? 'escríbenos y te decimos' : 'escribidnos y os decimos'} cómo pagarlo.`)
  }
  // A quien se le carga en cuenta no se le ofrece transferencia (Julio, 22/12): acaba pagando dos veces.
  if (p.transferencia && p.iban && !p.domiciliacion) v.push(`Transferencia: IBAN ${ibanEnGrupos(p.iban)} — ${p.titular}. Concepto: ${d.numero}.`)
  if ((p.tarjeta || p.bizum) && p.enlace) v.push(`${p.tarjeta && p.bizum ? 'Tarjeta o Bizum' : p.bizum ? 'Bizum' : 'Tarjeta'}: ${p.enlace}`)
  return v
}

/** El texto plano, para quien no ve el HTML. */
export function textoAviso(d: DatosAviso): string {
  const L: string[] = []
  L.push(`AVISO DE CARGO · Nota de cargo ${d.numero}`, `${d.lugar}, ${fechaLarga(d.hoy)}`, '', d.cliente.nombre + (d.cliente.nif ? ` · NIF ${d.cliente.nif}` : ''), '', saludo(d), '', ...entrada(d), '')
  const pausa = parrafoPausa(d)
  if (pausa) L.push(pausa, '')
  L.push(`${tituloDelDetalle(d).toUpperCase()} · ${d.numero}`)
  for (const l of d.lineas) L.push(`· ${l.texto}: ${l.cantidad} × ${euros(l.precioCent)} = ${euros(l.importeCent)}`)
  if (d.fiscal) {
    L.push(`Base imponible: ${euros(d.fiscal.baseCent)}`, `IVA ${d.fiscal.ivaPct} %: ${euros(d.fiscal.ivaCent)}`)
    if (d.fiscal.retencionCent > 0) L.push(`Retención IRPF ${d.fiscal.retencionPct} %: −${euros(d.fiscal.retencionCent)}`)
  }
  L.push(`TOTAL A CARGAR: ${euros(d.totalCent)}`, '')
  const pend = pendienteTotal(d)
  if (pend > 0) {
    L.push(`Además, según nuestros registros, ${d.trato === 'tu' ? 'tienes' : 'tenéis'} pendiente:`)
    for (const p of d.pendientes) L.push(`· ${p.concepto} (${p.situacion}): ${euros(p.importeCent)}`)
    if (d.recargo) L.push(`· Recargo por devolución (${d.recargo.n} × ${euros(Math.round(d.recargo.importeCent / d.recargo.n))}): ${euros(d.recargo.importeCent)}`)
    L.push(`TOTAL PENDIENTE: ${euros(pend)}`, `Total de este aviso: ${euros(d.totalCent + pend)}. Cada nota se carga por separado; cada pago se aplica a la más antigua.`, '')
  }
  const f = formasDePago(d)
  if (f.length) L.push('Cómo pagar', ...f.map((x) => `· ${x}`), '')
  L.push(d.trato === 'tu' ? 'Si tienes cualquier duda sobre el detalle, escríbenos y lo revisamos contigo.' : 'Si tenéis cualquier duda sobre el detalle, escribidnos y lo revisamos con vosotros.', '', 'Un saludo,', d.firma)
  const contacto = [d.actividad, d.telefonos, d.correoContacto, d.direccion].filter(Boolean)
  if (contacto.length) L.push(contacto.join(' · '))
  L.push('', NO_ES_FACTURA, '', AVISO_LEGAL)
  return L.join('\n')
}

const TH = (color: string) => `background:${color};color:#fff;font-weight:700;text-align:left;padding:8px 10px`
const TD = 'padding:8px 10px;border-bottom:1px solid #E2EBF0'

/** El HTML del cuerpo (tablas y estilos en línea: los clientes de correo no entienden hojas de estilo). */
export function htmlAviso(d: DatosAviso): string {
  const c = /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : '#17324A'
  const der = 'text-align:right'
  const filaFiscal = (txt: string, importe: string) => `<tr><td style="${TD};color:#4E5E6B">${esc(txt)}</td><td style="${TD}"></td><td style="${TD}"></td><td style="${TD};${der}">${importe}</td></tr>`
  const lineas = d.lineas.map((l) => `<tr><td style="${TD}">${esc(l.texto)}</td><td style="${TD};${der}">${l.cantidad}</td><td style="${TD};${der}">${euros(l.precioCent)}</td><td style="${TD};${der}">${euros(l.importeCent)}</td></tr>`).join('')
  const fis = d.fiscal
    ? filaFiscal('Base imponible', euros(d.fiscal.baseCent)) + filaFiscal(`IVA ${d.fiscal.ivaPct} %`, euros(d.fiscal.ivaCent))
      + (d.fiscal.retencionCent > 0 ? filaFiscal(`Retención IRPF ${d.fiscal.retencionPct} %`, `−${euros(d.fiscal.retencionCent)}`) : '')
    : ''
  const pend = pendienteTotal(d)
  let bloquePendiente = ''
  if (pend > 0) {
    const filas = d.pendientes.map((p) => `<tr><td style="${TD}">${esc(p.concepto)}</td><td style="${TD}">${esc(p.situacion)}</td><td style="${TD};${der}">${euros(p.importeCent)}</td></tr>`).join('')
      + (d.recargo ? `<tr><td style="${TD}">Recargo por devolución (${d.recargo.n} × ${euros(Math.round(d.recargo.importeCent / d.recargo.n))})</td><td style="${TD}"></td><td style="${TD};${der}">${euros(d.recargo.importeCent)}</td></tr>` : '')
    bloquePendiente = `<p style="margin:6px 0 0">Además, según nuestros registros, ${d.trato === 'tu' ? 'tienes' : 'tenéis'} pendiente:</p>`
      + `<table style="width:100%;border-collapse:collapse;font-size:13px;margin:8px 0"><thead><tr><th style="${TH(c)}">Pendiente</th><th style="${TH(c)}">Situación</th><th style="${TH(c)};${der}">Importe</th></tr></thead><tbody>${filas}</tbody>`
      + `<tfoot><tr><td colspan="2" style="${TH(c)}">TOTAL PENDIENTE</td><td style="${TH(c)};${der}">${euros(pend)}</td></tr></tfoot></table>`
      + `<p style="margin:0 0 6px;font-weight:700">Total de este aviso: ${euros(d.totalCent + pend)}</p><p style="margin:0;color:#4E5E6B;font-size:12.5px">Cada nota se carga por separado; cada pago se aplica a la más antigua.</p>`
  }
  const formas = formasDePago(d)
  const bloquePago = formas.length ? `<div style="margin:6px 0"><div style="font-weight:700">Cómo pagar</div>${formas.map((x) => {
    const m = /^([^:]+):\s(.*)$/s.exec(x)
    const resto = m ? esc(m[2]).replace(/(https:\/\/[^\s<]+)/g, '<a href="$1">$1</a>') : esc(x)
    return `<div>· ${m ? `<strong>${esc(m[1])}:</strong> ` : ''}${resto}</div>`
  }).join('')}</div>` : ''
  const pausa = parrafoPausa(d)
  const bloquePausa = pausa ? `<p style="margin:0 0 10px;background:#EEF6F7;border-radius:4px;padding:8px 10px">${esc(pausa)}</p>` : ''
  const logo = d.logo ? `<img src="${esc(d.logo)}" alt="${esc(d.empresa)}" height="72" style="height:72px;width:auto;border:0;display:block">` : `<strong style="font-size:18px;color:${c}">${esc(d.empresa)}</strong>`
  const contacto = [d.actividad, [d.telefonos, d.correoContacto].filter(Boolean).join(' · ') || null, d.direccion].filter(Boolean).map((x) => esc(String(x))).join('<br>')
  const duda = d.trato === 'tu' ? 'Si tienes cualquier duda sobre el detalle, escríbenos y lo revisamos contigo.' : 'Si tenéis cualquier duda sobre el detalle, escribidnos y lo revisamos con vosotros.'
  return `<div style="font-family:Lato,Carlito,Arial,sans-serif;font-size:13.5px;line-height:1.45;color:#1C2B38;max-width:700px">`
    + `<table style="width:100%;border-collapse:collapse"><tr><td style="vertical-align:top">${logo}</td><td style="text-align:right;vertical-align:top">`
    + `<div style="font-size:21px;font-weight:700;color:${c}">Aviso de cargo</div><div style="color:#4E5E6B">Nota de cargo <strong style="color:#1C2B38">${esc(d.numero)}</strong></div><div style="color:#4E5E6B">${esc(d.lugar)}, ${fechaLarga(d.hoy)}</div></td></tr></table>`
    + `<div style="margin:14px 0"><div style="font-weight:700;font-size:15px">${esc(d.cliente.nombre.toUpperCase())}</div><div style="color:#4E5E6B;font-size:12.5px">${[d.cliente.atencion ? `A la atención de ${esc(d.cliente.atencion)}` : null, d.cliente.nif ? `NIF ${esc(d.cliente.nif)}` : null].filter(Boolean).join(' · ')}</div></div>`
    + `<p style="margin:0 0 10px">${esc(saludo(d))}</p>${entrada(d).map((x) => `<p style="margin:0 0 10px">${esc(x)}</p>`).join('')}${bloquePausa}`
    + `<table style="width:100%;border-collapse:collapse;font-size:13px;margin:8px 0"><thead><tr><th style="${TH(c)};width:58%">${esc(tituloDelDetalle(d))} · ${esc(d.numero)}</th><th style="${TH(c)};${der}">Cantidad</th><th style="${TH(c)};${der}">Precio</th><th style="${TH(c)};${der}">Importe</th></tr></thead>`
    + `<tbody>${lineas}${fis}</tbody><tfoot><tr><td colspan="3" style="${TH(c)}">TOTAL A CARGAR</td><td style="${TH(c)};${der}">${euros(d.totalCent)}</td></tr></tfoot></table>`
    + bloquePendiente + bloquePago
    + `<p style="margin:12px 0">${duda}</p><p style="margin:0 0 6px">Un saludo,</p>`
    + `<div style="font-size:12px;color:#4E5E6B;line-height:1.5"><div style="font-weight:700;font-size:13.5px;color:${c}">${esc(d.firma)}</div>${contacto}</div>`
    + `<div style="background:#EEF6F7;border-radius:4px;padding:8px 10px;margin:14px 0 8px;font-size:12px;font-weight:700;color:#17324A">${NO_ES_FACTURA}</div>`
    + `<div style="font-size:10px;font-style:italic;color:#7A8790">${AVISO_LEGAL}</div></div>`
}

export interface CorreoAviso { asunto: string; texto: string; html: string }
export function componerAvisoDeCargo(d: DatosAviso): CorreoAviso {
  return { asunto: asuntoAviso(d), texto: textoAviso(d), html: htmlAviso(d) }
}

/** El texto de una línea de recibo como «18 × 24,20 €» → cantidad y precio; si no tiene esa forma, 1 × importe. */
export function cantidadYPrecio(cuenta: string | null | undefined, importeCent: number): { cantidad: number; precioCent: number } {
  const m = /^\s*(\d+)\s*[×x]\s*([\d.]+,\d{2})\s*€/.exec(cuenta ?? '')
  if (m) {
    const n = Number(m[1])
    const p = Math.round(Number(m[2].replace(/\./g, '').replace(',', '.')) * 100)
    if (n > 0 && n * p === importeCent) return { cantidad: n, precioCent: p }
  }
  return { cantidad: 1, precioCent: importeCent }
}

/** ¿Está la empresa abierta para mandar avisos de cargo a clientes (secreto AVISO_CARGO_REAL, ids separados por comas)? */
export function avisoRealAbierto(secreto: string | null | undefined, empresa: string): boolean {
  return (secreto ?? '').split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean).includes(empresa.toLowerCase())
}

/**
 * ¿La empresa cobra por domiciliación? (conta_formas_pago: encendida y lista). NO mira «En el aviso», que decide qué se OFRECE
 * en los avisos de recobro: el aviso de cargo tiene que decir lo que de verdad va a pasar con la cuenta del cliente.
 */
export function domiciliacionEnUso(catalogo: unknown): boolean {
  const formas = (catalogo as { formas?: unknown } | null | undefined)?.formas
  return Array.isArray(formas) && formas.some((f: Record<string, unknown>) => f?.forma === 'domiciliacion' && f?.encendida === true && f?.estado === 'lista')
}

/** ¿La línea de la nota NO es un servicio del mes anterior? `sueltos`: ids de conta_linea de tipo «suelto». */
export function lineaAparte(l: Record<string, unknown>, sueltos: ReadonlySet<string>): boolean {
  const id = String(l.asignacionId ?? '')
  return !!l.extraId || sueltos.has(id.replace(/^linea:/, '')) || / al año, se cobra en /.test(String(l.cuenta ?? ''))
}

/**
 * El día que de verdad se carga, como lo calcula conta_cobro_para_enviar: el día propio del cliente
 * (conta_cobro_dia_cargo) dentro del mes; sin día propio, la fecha de la nota o la del mes.
 */
export function fechaDeCargo(mes: string, diaPropio: number | null | undefined, sinDiaPropio: string | null): string | null {
  if (!diaPropio) return sinDiaPropio
  const ultimo = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()
  return `${mes}-${String(Math.min(diaPropio, ultimo)).padStart(2, '0')}`
}

export { ddmm, ddmmaaaa }
