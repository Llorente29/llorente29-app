// supabase/functions/_shared/hacienda/doble.ts
//
// I01a · 6 · EL DOBLE DE HACIENDA. Contesta como la AEAT sin salir a la red:
// escribe la respuesta con la forma de los ejemplos oficiales (el JSON del §1.3
// y el XML de consultas.xsd) y la lee con lo mismo que la de verdad (puerta.ts).
// Lo usan las pruebas y, con CONTA_HACIENDA=doble, staging: nunca producción
// (lo impide comprobarPuerta).
//
// Hace lo que la AEAT dice que hace con una presentación (Especificaciones
// v3.0, §1.2 y §1.3; informe I01 paso 1, §1.2):
//   · rechaza el fichero si lleva saltos de línea o tabuladores, si FIRNIF o
//     FIRNOMBRE faltan, o si el fichero no es del modelo, ejercicio y periodo
//     que dice la petición;
//   · con errores, no graba nada y no da CSV;
//   · una segunda presentación del mismo NIF, modelo y periodo ya no es la
//     primera: la AEAT la trata como complementaria, y el doble la rechaza
//     para que se vea (Sumied consulta antes de presentar);
//   · lo grabado aparece en la consulta, con su CSV y su justificante.
// Y lo que puede salir mal: que no conteste a tiempo, que conteste algo raro,
// que el certificado no le valga o que el PDF no salga. Con `falla` se dice si
// eso pasa en todo (lo normal), solo al preguntar o solo al presentar.
//
// El CSV del doble empieza por «DOBLE»: no se confunde con uno de verdad.

import { LlamadaFallida, type MaterialCertificado } from '../certificados/mtls.ts'
import {
  cuerpoConsultar, cuerpoPresentar, type Hacienda, leerConsulta, leerPresentacion, type PeticionConsultar, type PeticionPresentar,
  type Presentada, type ResultadoPdf, type ResultadoPresentar,
} from './puerta.ts'

/** Una página de acceso en vez de la respuesta: lo que no se entiende. */
const PAGINA = '<!DOCTYPE html><html><body>Identificación</body></html>'

export type Escenario = 'bien' | 'errores' | 'tiempo' | 'rara' | 'certificado' | 'pdf_no_responde'

export interface LlamadaDoble {
  servicio: 'presentar' | 'consultar' | 'pdf'
  /** Lo que se le mandó, sin el certificado (que el doble ni guarda). */
  peticion: Record<string, unknown>
  conCertificado: boolean
}

const PDF_DOBLE = new TextEncoder().encode('%PDF-1.4\n% Justificante del DOBLE de Hacienda: no vale para nada.\n%%EOF\n')

export class HaciendaDoble implements Hacienda {
  readonly entorno = 'doble' as const
  readonly llamadas: LlamadaDoble[] = []
  readonly presentadas: Presentada[]
  escenario: Escenario
  readonly falla: 'todo' | 'consultar' | 'presentar'
  private n = 0

  constructor(o: { escenario?: Escenario; falla?: HaciendaDoble['falla']; presentadas?: Presentada[]; ahora?: () => Date } = {}) {
    this.escenario = o.escenario ?? 'bien'
    this.falla = o.falla ?? 'todo'
    this.presentadas = [...(o.presentadas ?? [])]
    this.ahora = o.ahora ?? (() => new Date())
  }

  private readonly ahora: () => Date

  /** Si en esta llamada toca contestar algo que no se entiende. */
  private rara(servicio: 'consultar' | 'presentar'): boolean {
    return this.escenario === 'rara' && (this.falla === 'todo' || this.falla === servicio)
  }

  private fallos(m: MaterialCertificado | null, servicio: 'consultar' | 'presentar') {
    if (m && (!m.cert || !m.key)) throw new LlamadaFallida('certificado', 'No se ha podido preparar la conexión con este certificado.', 5)
    if (this.falla !== 'todo' && this.falla !== servicio) return
    if (this.escenario === 'tiempo') throw new LlamadaFallida('tiempo', 'Hacienda no ha contestado en 30 segundos. No sabemos si ha llegado: compruébalo antes de repetir.', 30_000)
    if (this.escenario === 'certificado') throw new LlamadaFallida('certificado', 'No se ha podido preparar la conexión con este certificado. Vuelve a subirlo; si se repite, puede que esté dañado.', 5)
  }

  presentar(m: MaterialCertificado, p: PeticionPresentar): Promise<ResultadoPresentar> {
    this.llamadas.push({
      servicio: 'presentar', conCertificado: Boolean(m?.cert),
      peticion: cuerpoPresentar(p),
    })
    return (async () => {
      this.fallos(m, 'presentar')
      if (this.rara('presentar')) return leerPresentacion(PAGINA)
      const errores: { codigo: string; texto: string }[] = []
      if (/[\r\n\t]/.test(p.fichero)) errores.push({ codigo: 'E00001', texto: 'El fichero contiene caracteres no permitidos (saltos de línea o tabuladores).' })
      if (!p.firmante.nif || !p.firmante.nombre) errores.push({ codigo: 'E00002', texto: 'Faltan los datos del firmante (FIRNIF, FIRNOMBRE).' })
      const cabecera = `<T${p.modelo}0${p.ejercicio}${p.periodo}0000>`
      if (!p.fichero.startsWith(cabecera)) errores.push({ codigo: 'E00003', texto: `El fichero no corresponde al modelo ${p.modelo}, ejercicio ${p.ejercicio} y periodo ${p.periodo}.` })
      // El NIF va en el mismo sitio de la primera página en el 303, el 111 y el 115: detrás de su marca, el indicador y el tipo.
      const pagina = p.fichero.indexOf(`<T${p.modelo}01000>`) + 11
      const nif = p.fichero.slice(pagina + 2, pagina + 11).trim()
      if (this.presentadas.some((d) => d.nif === nif && d.modelo === p.modelo && d.ejercicio === String(p.ejercicio) && d.periodo === p.periodo)) {
        errores.push({ codigo: 'E00004', texto: 'Ya existe una declaración presentada de este NIF, modelo y periodo: esta sería complementaria.' })
      }
      if (this.escenario === 'errores') errores.push({ codigo: 'E00099', texto: 'La casilla [71] no coincide con el resultado de la liquidación.' })
      if (errores.length > 0) {
        return leerPresentacion(JSON.stringify({ respuesta: { errores: errores.map((e) => `E00 - Error.  Código de error: ${e.codigo} ${e.texto}`) } }))
      }

      this.n += 1
      const csv = `DOBLE${String(this.n).padStart(3, '0')}${p.periodo}${String(p.ejercicio).slice(2)}XXXX`.slice(0, 16).padEnd(16, 'X')
      const justificante = `${p.modelo}${String(p.ejercicio).slice(2)}${String(this.n).padStart(8, '0')}`
      // Como la AEAT: el día y la hora de España, sin decir que lo son.
      const ahora = this.ahora().toLocaleString('sv-SE', { timeZone: 'Europe/Madrid' }).replace(' ', 'T')
      this.presentadas.push({
        ejercicio: String(p.ejercicio), modelo: p.modelo, periodo: p.periodo, nif, csv, expediente: `DOBLE-${this.n}`,
        justificante, justificanteAnterior: null, fechaHora: ahora,
      })
      // El nombre del CSV lleva el espacio final del ejemplo oficial.
      return leerPresentacion(JSON.stringify({ respuesta: { correcta: {
        'CodigoSeguroVerificacion ': csv, Fecha: ahora.slice(0, 10), Hora: ahora.slice(11, 16), Expediente: `DOBLE-${this.n}`,
        NIFPresentador: p.firmante.nif, ApellidosNombrePresentador: p.firmante.nombre, TipoRepresentacion: p.firmante.nif === nif ? 'Nombre propio' : 'Apoderado',
        NIFDeclarante: nif, Modelo: p.modelo, Ejercicio: String(p.ejercicio), Periodo: p.periodo, Justificante: justificante,
        NRCPago: p.nrc ?? '', Idioma: 'ES', urlPdf: `https://prewww2.aeat.es/doble/justificante?CSV=${csv}`, avisos: [], advertencias: [],
      } } }))
    })()
  }

  async consultar(m: MaterialCertificado, p: PeticionConsultar): Promise<Presentada[]> {
    const peticion = cuerpoConsultar(p)
    this.llamadas.push({ servicio: 'consultar', conCertificado: Boolean(m?.cert), peticion })
    this.fallos(m, 'consultar')
    if (this.rara('consultar')) return leerConsulta(PAGINA)
    const suyas = this.presentadas.filter((d) => d.nif === peticion.NIF && d.modelo === peticion.MOD && d.ejercicio === peticion.EJF && (!peticion.PER || d.periodo === peticion.PER))
    return leerConsulta('<?xml version="1.0" encoding="UTF-8"?><servicioConsultasDirectas>' + suyas.map((d) =>
      `<respuestaCorrecta><ejercicio>${d.ejercicio}</ejercicio><modelo>${d.modelo}</modelo><periodo>${d.periodo}</periodo><nif>${d.nif}</nif><csv>${d.csv}</csv>` +
      `<expediente>${d.expediente ?? ''}</expediente><justificante>${d.justificante ?? ''}</justificante>` +
      (d.justificanteAnterior ? `<just_anterior>${d.justificanteAnterior}</just_anterior>` : '') +
      `<fechaYHoraPresentacion>${d.fechaHora ?? ''}</fechaYHoraPresentacion></respuestaCorrecta>`).join('') + '</servicioConsultasDirectas>')
  }

  pdf(url: string): Promise<ResultadoPdf> {
    this.llamadas.push({ servicio: 'pdf', conCertificado: false, peticion: { url } })
    return (async () => {
      if (this.escenario === 'pdf_no_responde') return { ok: false, motivo: 'no_responde', mensaje: 'Hacienda no da el justificante desde aquí.' }
      const csv = new URL(url).searchParams.get('CSV') ?? ''
      if (!this.presentadas.some((d) => d.csv === csv)) return { ok: false, motivo: 'no_responde', mensaje: 'Hacienda no da el justificante desde aquí.' }
      return { ok: true, pdf: PDF_DOBLE }
    })()
  }

  urlPdfDeCsv(csv: string): string {
    return `https://prewww2.aeat.es/doble/justificante?CSV=${encodeURIComponent(csv)}`
  }
}
