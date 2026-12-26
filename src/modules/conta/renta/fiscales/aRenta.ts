// src/modules/conta/renta/fiscales/aRenta.ts
//
// REN21 (25/12) · De los datos fiscales de Hacienda a la renta: quién es, su familia, sus casas y lo que declara (prerenta/ingresos.ts), para no
// preguntárselo al cliente. Lo que no se puede dar por bueno solo con el fichero va a `mirar`, en palabras y con su importe: nada se pierde callado.
// Hacienda avisa de que sus datos se revisan antes de presentar. Sin red ni pantalla.
import type { Fila, Ingresos } from '@/modules/conta/renta/prerenta/ingresos'
import { COMUNIDADES } from '@/modules/conta/renta/presentar/declaracion'
import { centimos, dia, type Codigo, type FicheroFiscal, type Registro } from './leer'

type Sexo = 'H' | 'M'
export interface PersonaFiscal { nif: string; nombre: string; nacimiento: string | null; sexo: Sexo | null; fallecimiento: string | null; discapacidad: number | null; ayuda: boolean }
export interface HijoFiscal extends PersonaFiscal { deLosDos: boolean; otro: { nif: string; nombre: string; sexo: Sexo | null } | null; /** De un año anterior o nacido este. */ recienNacido: boolean }
export interface CasaFiscal {
  referencia: string; direccion: string; municipio: string; uso: 'habitual' | 'alquilada' | 'disposicion' | 'anejo' | 'otro'
  /** El valor catastral entero y el de la construcción, en céntimos. */
  catastral: number; construccion: number; revisado: boolean; propiedad: number; dias: number
  compra?: { fecha: string | null; coste: number; gastos: number; mejoras: number; heredada: boolean }
}
export interface Mirar { titulo: string; que: string }
export interface DatosFiscales {
  ejercicio: number
  titular: PersonaFiscal & { comunidad: string | null; estadoCivil: 'soltero' | 'casado' | 'viudo' | 'separado' | null; iban: string | null } | null
  hijos: HijoFiscal[]; mayores: (PersonaFiscal & { convive: number })[]; casas: CasaFiscal[]
  ingresos: Ingresos
  numerosa: { titulo: string; especial: boolean } | null
  hipoteca: { compra: string; prestamo: string } | null
  /** Para comparar con sus libros: lo que declararon sus clientes, lo ingresado con el 130 y el 131 y las cuotas de autónomos. */
  actividad: { cobrado: number; retenido: number; pagosACuenta: number; cuotas: number }
  /** Doce meses cotizados o cobrando pensión o paro: es lo que piden maternidad y familia numerosa. */
  todoElAnio: 'cotizando' | 'cobrando' | null
  mirar: Mirar[]
}

const euros = (c: number) => `${(c / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} €`
const porcentaje = (v: string) => centimos(v) / 100
const sexo = (v: string): Sexo | null => (v === 'H' || v === 'M' ? v : null)
const grado = (v: string) => (v === '3' ? 65 : v === '1' || v === '2' ? 33 : null)
const persona = (c: Record<string, string>, nombre = 'Apellidos y nombre'): PersonaFiscal => {
  const g = c['Discapacidad-990'] || c['Discapacidad - 990'] || c['Discapacidad-IRPF']
  return { nif: c.NIF, nombre: c[nombre], nacimiento: dia(c['Fecha de nacimiento']), sexo: sexo(c.Sexo ?? ''), fallecimiento: dia(c['Fecha de fallecimiento']), discapacidad: grado(g), ayuda: g === '2' }
}

/** Los que ya se leen, o solo informan de algo que se tiene por otro lado. Los demás van a `mirar`. */
const LEIDOS = new Set<Codigo>(['RTA', 'RTB', 'RTC', 'PP', 'CB', 'LT', 'REA', 'RI', 'SG', 'CT', 'FIE', 'FIC', 'DN', 'PHD', 'PHM', 'PF', 'UR', 'AMI', 'DM', 'FA', 'FN', 'PDB', 'PDC', 'PDD', 'PDK', 'CTP', 'TI', 'DG', 'DE', 'AS', 'DOM', 'DI', 'DDM', 'CR3'])
const IMPORTES = ['Importe', 'Importe Integro', 'Rendimiento', 'Retribución', 'Retribución dineraria', 'Ingresos', 'Importe Recibido', 'Importe de la venta', 'Importe venta', 'Importe de la Venta', 'Rendimiento neto atribuido']

export function datosDeHacienda(f: FicheroFiscal): DatosFiscales {
  const de = (...cs: Codigo[]) => f.registros.filter((r) => cs.includes(r.codigo)).map((r) => r.campos)
  const sueltos: Record<string, number> = {}, listas: Ingresos['listas'] = {}, mirar: Mirar[] = []
  const suma = (k: string, v: number) => { if (v) sueltos[k] = (sueltos[k] ?? 0) + v }
  const pide = (titulo: string, que: string) => { mirar.push({ titulo, que }) }

  // ── Quién es y su familia ──
  const ti = de('TI')[0], dg = de('DG')[0]
  const comunidad = ti ? Object.entries(COMUNIDADES).find(([, x]) => x.codigo === ti['Comunidad autónoma'])?.[0].toLowerCase() ?? null : null
  const estadoCivil = ({ 1: 'soltero', 2: 'casado', 3: 'viudo', 4: 'separado' } as const)[Number(dg?.['Estado civil']) as 1 | 2 | 3 | 4] ?? null
  const titular = ti ? { ...persona(ti, 'Apellidos y Nombre'), comunidad, estadoCivil, iban: /^ES\d{22}$/.test(ti.IBAN) ? ti.IBAN : null } : null
  const limite = `${f.ejercicio}-01-01`
  const hijos = de('DE').filter((c) => !['C', 'E', 'F'].includes(c['Vinculación'])).map((c): HijoFiscal => ({
    ...persona(c), deLosDos: c['Vinculación'] !== 'B', recienNacido: (dia(c['Fecha de nacimiento']) ?? '') >= limite,
    otro: c['Apellidos y nombre otro progenitor'] ? { nif: c['NIF otro progenitor'], nombre: c['Apellidos y nombre otro progenitor'], sexo: sexo(c['Sexo otro progenitor']) } : null,
  }))
  for (const c of de('DE')) if (centimos(c['Volumen de rentas']) > 8_000_00) pide('Hijos', `${c['Apellidos y nombre']} ha ganado más de 8.000 €: no da derecho al mínimo.`)
  const mayores = de('AS').filter((c) => c['Vinculación'] !== 'C').map((c) => ({ ...persona(c), convive: Number(c.Convivencia) || 1 }))
  const fa = de('FA')[0], numerosa = fa ? { titulo: fa['Número de identificación familia numerosa'], especial: fa['Tipo de familia numerosa'] === 'E' } : null

  // ── Trabajo: una fila por pagador y clase ──
  const pagadores = new Map<string, Fila>()
  for (const c of de('RTA')) {
    const k = c['Clave y Subclave de percepcion'], clase = k[0] === 'B' ? 'pension' : k[0] === 'C' ? 'paro' : 'sueldo', id = `${c['NIF pagador']}·${clase}`
    const x = pagadores.get(id) ?? { clase }
    const mas = (campo: string, ...vs: string[]) => { const v = vs.reduce((a, n) => a + centimos(c[n]), 0); if (v) x[campo] = ((x[campo] as number | undefined) ?? 0) + v }
    mas('integro', 'Percepciones dinerarias', 'Retribucion dineraria por Incapacidad Laboral')
    mas('retencion', 'Retenciones', 'Retencion Incapacidad Laboral', 'Ingresos a cuenta efectuados', 'Ingreso a cuenta Incapacidad Laboral')
    mas('seguridadSocial', 'Gastos deducibles'); mas('reduccion', 'Reducciones aplicables')
    mas('especie', 'Retribuciones en especie', 'Retribucion en especie Incapacidad Laboral')
    pagadores.set(id, x)
    if (k[0] === 'F') pide('Cursos, conferencias u obras', `${c['Nombre del pagador']} lo declara como trabajo: si es de su actividad, no va aquí.`)
  }
  if (pagadores.size) listas.pagadores = [...pagadores.values()].map((x) => ({ integro: 0, ...x }))

  // ── Bancos ──
  for (const c of de('CB')) { suma('intereses', centimos(c['Rendimientos dinerarios']) + centimos(c['Rend. Especie'])); suma('retencionBancos', centimos(c.Retenciones) + centimos(c['Ingreso a Cta.'])) }
  for (const c of de('REA')) {
    const k = c['Clave y subclave'], v = centimos(c['Importe Integro'])
    if (k === 'GAS') suma('gastosValores', centimos(c['Gastos deducibles']))
    else if (k[0] === 'A') suma('dividendos', v)
    else if (k[0] === 'B') suma('intereses', v)
    else { pide('Rentas vitalicias u otros rendimientos', `${c['Nombre del Emisor']}: ${euros(v)}`); continue }
    suma('retencionBancos', centimos(c['Retención']))
  }
  let otros = 0
  for (const c of de('LT')) otros += centimos(c.Rendimiento) - centimos(c['Gastos de la operación'])
  for (const c of de('RI')) { otros += centimos(c.Rendimiento); suma('retencionBancos', centimos(c['Retención'])) }
  for (const c of de('SG')) {
    otros += centimos(c.Rendimiento); suma('retencionBancos', centimos(c['Retención e Ingreso a cuenta']))
    if (centimos(c['Reduccción DT.4ª'])) pide('Seguros de ahorro', `${c['Nombre del Declarante']}: tiene una reducción por ser anterior a 1995.`)
  }
  if (otros > 0) suma('otrosAhorro', otros)
  else if (otros < 0) pide('Seguros, letras y bonos', `Han dado una pérdida de ${euros(-otros)}, que Sumied no resta todavía.`)

  // ── Casas ──
  const compras = new Map(de('AMI').map((c) => [c['Referencia Catastral'], { fecha: dia(c['Fecha de adquisición']), coste: centimos(c['Importe de la adquisición']), gastos: centimos(c['Gastos en la adquisición']), mejoras: centimos(c['Importe mejoras años anteriores']), heredada: c['Tipo de adquisición'] === '2' }]))
  const casas = de('UR').map((c): CasaFiscal => {
    const rustica = c['Clase bien'] === 'RU', uso = c['Marca de Uso'], anejo = c.Clave === 'A' && ['1', '3'].includes(c['Clasificación de Almacén'])
    const compra = compras.get(c['Referencia Catastral (NRC)'])
    return {
      referencia: c['Referencia Catastral (NRC)'], municipio: c.Municipio, direccion: [c['Tipo de vía INE'], c['Vía'], c['Número'].replace(/^0+/, ''), c.Escalera && `ESC ${c.Escalera}`, c.Planta, c.Puerta].filter(Boolean).join(' '),
      uso: uso === 'H' || uso === 'C' ? 'habitual' : uso === 'A' ? 'alquilada' : rustica || c.Clave === 'M' || c['Codigo derecho'] === 'NP' || uso === 'D' ? 'otro' : anejo ? 'anejo' : 'disposicion',
      catastral: centimos(c['Valor catastral total']), construccion: centimos(c['Valor catastral construcción']), revisado: c['Marca valor catastral revisado'] === 'S',
      propiedad: porcentaje(c['% Participación']), dias: Number(c['Días']) || 0, ...(compra ? { compra } : {}),
    }
  })
  const vacias = casas.filter((c) => c.uso === 'disposicion' && c.dias > 0)
  // Con decimales en su parte, se apunta ya lo suyo: la ficha solo guarda porcentajes enteros.
  if (vacias.length) listas.casas = vacias.map((c) => ({ uso: 'disposicion', dias: Math.min(365, c.dias), ...(c.revisado ? {} : { antiguo: 1 }), ...(Number.isInteger(c.propiedad) ? { catastral: c.catastral, ...(c.propiedad < 100 ? { parte: c.propiedad } : {}) } : { catastral: Math.round((c.catastral * c.propiedad) / 100) }) }))
  for (const c of casas) {
    const donde = `${c.direccion}, ${c.municipio}`
    if (c.uso === 'alquilada') pide('Casa alquilada', `${donde}: falta lo cobrado y los gastos.`)
    if (c.uso === 'anejo') pide('Garaje o trastero', `${donde}: si no es el de su vivienda, hay que añadirlo a sus casas.`)
  }
  for (const c of de('AR')) pide('Local alquilado', `${c['Nombre del Pagador']} le ha pagado ${euros(centimos(c.Ingresos))}, con ${euros(centimos(c['Retención']))} de retención.`)

  // ── Fondos vendidos ──
  const ventas: Fila[] = []
  for (const r of f.registros.filter((x) => x.codigo === 'FIE' || x.codigo === 'FIC')) {
    const c = r.campos, venta = centimos(c['Importe enajenación'] ?? c['Importe de la Venta']), compra = venta - centimos(c.Ganancia) + centimos(c['Pérdida'])
    if (c['Ganancia Pat. Reducidad (DT9ª Ley 35/2006)'] === 'A' || compra < 0) { pide(r.titulo, `${c['Nombre del Fondo']}: comprado antes de 1995, con reducción.`); continue }
    ventas.push({ clase: 'fondo', venta, compra, ...(/^[A-Z0-9]{9}$/.test(c['NIF del Fondo'] ?? '') ? { nif: c['NIF del Fondo'] } : {}), ...(centimos(c['Retención']) ? { retencionVenta: centimos(c['Retención']) } : {}) })
  }
  if (ventas.length) listas.ventas = ventas

  // ── Planes, donativos e hipoteca ──
  for (const c of de('PP')) {
    const k = c.Clave, s = c.Subclave, v = centimos(c['Aportación'])
    const a = c['NIF persona con discapacidad'] ? null : k === 'H' || k === 'M' || (k === 'A' && (s === '01' || s === '00')) ? 'planPropio' : k === 'A' || (k === 'C' && s === '03') ? 'planEmpleo' : k === 'C' && s === '01' ? 'planEmpresa' : (k === 'C' && s === '02') || k === 'E' ? 'planAutonomo' : null
    if (a) suma(a, v); else pide('Planes de pensiones', `${c['Nombre del Gestor/Promotor']}: ${euros(v)}, de una clase que Sumied no reparte.`)
  }
  const donativos = de('DN').filter((c) => c.Clave === '' || c.Clave === 'A')
  for (const c of donativos) suma('donativos', centimos(c.Importe))
  if (donativos.length && donativos.every((c) => c['Recurrencia donativo'] === '1')) sueltos.donativosFieles = 1
  for (const c of de('DN')) if (!donativos.includes(c)) pide(c.Clave === 'F' || c.Clave === 'G' ? 'Cuotas a partidos' : 'Donativo prioritario', `${c['Nombre Entidad']}: ${euros(centimos(c.Importe))}`)
  const prestamos = de('PHD'), pagado = prestamos.reduce((a, c) => a + centimos(c['Capital amortizado']) + centimos(c.Intereses) + centimos(c['Gastos financieros']), 0) - de('PHM').reduce((a, c) => a + centimos(c['Minoración del principal por la entidad']), 0)
  const comprada = dia(ti?.['Fecha adquisición vivienda habitual']), deducia = ti?.['Deducción en vivienda ejercicio anterior'] === '1'
  if (pagado > 0 && deducia && (!comprada || comprada < '2013-01-01')) suma('viviendaAntigua', pagado)
  const hipoteca = sueltos.viviendaAntigua && comprada ? { compra: comprada, prestamo: ti!['Número de préstamo hipotecario'] || prestamos[0]?.['N. Identificación del préstamo'] || '' } : null

  // ── Maternidad cobrada, premios y años anteriores ──
  suma('maternidadCobrada', de('DM').reduce((a, c) => a + Object.values(c).reduce((b, v) => b + centimos(v), 0), 0))
  for (const c of de('FN')) { const v = Object.entries(c).reduce((a, [n, x]) => a + (n.includes('Importe abonado') ? centimos(x) : 0), 0); if (v) pide('Familia numerosa', `Ya ha cobrado ${euros(v)} por adelantado.`) }
  for (const c of de('RTB')) {
    if (c['Clave y subclave'] === 'K2') { pide('Aprovechamientos forestales', `${c['Nombre del pagador']}: ${euros(centimos(c['Retribución dineraria']))}`); continue }
    suma('ayudas', centimos(c['Retribución dineraria']) + centimos(c['Retribución en especie'])); suma('retencionPremios', centimos(c['Retención']) + centimos(c['Ingreso a cta']))
  }
  const pendientes = ([['PDB', 'perdida_general'], ['PDC', 'perdida_ahorro'], ['PDD', 'rcm_negativo'], ['PDK', 'base_general_negativa']] as const).flatMap(([cod, clase]) =>
    de(cod).flatMap((c) => Object.entries(c).flatMap(([n, v]): Fila[] => { const ano = Number(/^Importe (\d{4})$/.exec(n)?.[1]), importe = Math.abs(centimos(v)); return ano && importe ? [{ clase, ano, importe }] : [] })))
  if (pendientes.length) listas.pendientes = pendientes

  // ── Lo que se compara con sus libros ──
  const actividad = {
    cobrado: de('RTC').reduce((a, c) => a + centimos(c['Retribución dineraria']) + centimos(c['Retribución en especie']), 0), retenido: de('RTC').reduce((a, c) => a + centimos(c['Retención']) + centimos(c['Ingreso a cta']), 0),
    pagosACuenta: de('PF').filter((c) => c.Tipo === 'I').reduce((a, c) => a + centimos(c.Importe), 0), cuotas: de('CT').reduce((a, c) => a + centimos(c.Importe), 0),
  }
  for (const c of de('PF')) if (c.Tipo !== 'I' && c.Tipo !== 'N') pide('Pago a cuenta sin ingresar', `Modelo ${c.Modelo}, ${c['Período']}: ${euros(centimos(c.Importe))}. Si está aplazado o domiciliado, cuenta igual.`)
  const ctp = de('CTP')[0], meses = ctp ? Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')) : []
  const todoElAnio = ctp && meses.every((m) => centimos(ctp[`(${m}) Importe cotizado total`]) >= 100_00) ? 'cotizando' : ctp && meses.every((m) => ctp[`(${m}) Marca de parado/pensionista`] === 'S') ? 'cobrando' : null

  // ── Lo que no tiene sitio: por su nombre y con su importe ──
  const resto = (r: Registro) => { const n = IMPORTES.find((k) => r.campos[k] && /^N?\d+$/.test(r.campos[k])), quien = Object.entries(r.campos).find(([k]) => /^Nombre/i.test(k))?.[1]; return [quien, n && euros(centimos(r.campos[n]))].filter(Boolean).join(': ') || 'Hay datos que revisar.' }
  for (const r of f.registros) if (!LEIDOS.has(r.codigo) && r.codigo !== 'AR') pide(r.titulo, resto(r))
  for (const c of f.sinDiseno) pide('Dato nuevo de Hacienda', `Código ${c}: Sumied no lo conoce.`)

  return { ejercicio: f.ejercicio, titular, hijos, mayores, casas, ingresos: { visto: {}, sueltos, listas, aparte: '' }, numerosa, hipoteca, actividad, todoElAnio, mirar }
}
