// supabase/functions/_shared/hacienda/acciones.ts
//
// I01a · 6 · LO QUE SE HACE CON HACIENDA, EN SU ORDEN. Núcleo sin Deno: la
// función conta-hacienda pone la base, el almacén, la puerta y dónde se guarda
// el PDF; las pruebas, sus dobles.
//
//   probar     «Probar con Hacienda» (tablero 8): abre el certificado con su
//              token y consulta los 303 de su NIF del año pasado (la consulta
//              exige un modelo y un ejercicio). Si contesta, aunque sea con 0,
//              funciona.
//   presentar  El 303 (tablero 9), 111, 115, 130, 131 y 390: los mismos pasos, y de cada
//              modelo solo cambia su fichero (PIEZAS). En este orden, y cada paso para si falla:
//                1. la base dice si se puede (token de esa persona para ESA
//                   declaración, «Revisado», sin errores) y da los datos;
//                2. el fichero se genera y se comprueba contra el diseño de
//                   registro; la comprobación se apunta (file_layout). Si no
//                   vale, no se abre el certificado;
//                3. se abre el certificado (el token se gasta: uso apuntado);
//                4. se CONSULTA antes: si Hacienda ya tiene ese modelo, no se
//                   presenta otra vez (sería complementaria) y se dice. Si no
//                   se puede consultar, no se presenta: no ha salido nada;
//                5. se presenta. Con errores: no se grabó nada, y se enseñan.
//                   Sin respuesta: NO se sabe si llegó, y se dice así;
//                6. con CSV: «Presentado», y el justificante (urlPdf) a
//                   conta-documentos. Si el PDF no sale, se pide subirlo. Si la
//                   base no lo apunta, se enseña el CSV: está presentado. En el
//                   entorno de pruebas de Hacienda no se apunta: es una prueba.
//   fichero    I01b · «Descargar el fichero oficial»: generado y comprobado,
//              sin llamar a Hacienda (funciona con la puerta cerrada).
//   fichero190 S02 · Lo mismo con el 190 (diseño del anexo del BOE).
//   fichero180 S02 · Lo mismo con el 180 (diseño del anexo VI del BOE).
//   fichero390 ANU1b · Lo mismo con el 390 (diseño de registro dr390e2026.xlsx de la AEAT).
//   fichero347 ANU1d · Lo mismo con el 347 (diseño de la Orden EHA/3012/2008, con la HAC/1431/2025).
//   fichero349 349a2 · Lo mismo con el 349 (diseño de la Orden EHA/769/2010, con la HFP/1111/2020).
//   ficheroRetenciones  Lo mismo con el 111 y el 115 (diseños dr111e16v18 y DR115e15v13 de la AEAT).
//   fuera      «Ya lo presenté fuera»: con el CSV. Con certificado, se
//              comprueba con la consulta (ese CSV, ese NIF, ese modelo y
//              periodo) y se trae el PDF por la URL del CSV; si no responde,
//              se pide subirlo. Sin certificado, se apunta diciendo que no se
//              ha comprobado.
//
// Cada salida lleva un mensaje para la pantalla, con contenido (regla 8).
// Nunca se escribe en el registro nada del certificado ni el CSV entero.

import type { Abierto, Almacen, ClienteBase } from '../certificados/almacen.ts'
import { AlmacenNoDeja, enmascarar } from '../certificados/almacen.ts'
import { type Forge, firmanteDelPem, CertificadoNoVale } from '../certificados/leerP12.ts'
import { LlamadaFallida } from '../certificados/mtls.ts'
import { comprobar303, FicheroNoVale, generar303, type Datos303 } from '../impuestos/dr303.ts'
import { comprobar390, FicheroNoVale as FicheroNoVale390, generar390, type Datos390 } from '../impuestos/dr390.ts'
import { comprobar347, FicheroNoVale347, generar347, type Datos347 } from '../impuestos/modelo347.ts'
import { comprobar349, FicheroNoVale349, generar349, type Datos349 } from '../impuestos/modelo349.ts'
import { comprobar190, FicheroNoVale as FicheroNoVale190, generar190, type Datos190 } from '../impuestos/modelo190.ts'
import { comprobar180, FicheroNoVale as FicheroNoVale180, generar180, type Datos180, type Inmueble180 } from '../impuestos/modelo180.ts'
import { FicheroNoValeRetenciones, generarRetenciones, type DatosRetenciones, type ModeloRetenciones } from '../impuestos/modeloRetenciones.ts'
import { DR_RETENCIONES } from '../impuestos/drRetenciones.ts'
import { envio130, envio131, type EnvioFraccionado, FicheroNoValeFraccionado } from '../estimacion/ficheroFraccionado.ts'
import { type Hacienda, PuertaCerrada, RespuestaRara, type ResultadoPresentar } from './puerta.ts'

export interface Dependencias {
  /** Cliente de la base con la clave de servicio. */
  base: ClienteBase
  almacen: Almacen
  hacienda: Hacienda
  /** Los modelos que se pueden presentar de verdad (modelosAutorizados); sin decirlo, todos: el doble y las pruebas. */
  modelos?: string[]
  forge: Forge
  /** Sube el PDF a conta-documentos en esa ruta (sin pisar). */
  guardarPdf(ruta: string, pdf: Uint8Array): Promise<void>
  sha256(datos: Uint8Array | string): Promise<string>
  /** El NIF del programa que genera el fichero (cabecera del 303). */
  programa: { version: string; nifDesarrollo: string }
}

export type Salida =
  | { ok: true; mensaje: string; [k: string]: unknown }
  | { ok: false; motivo: string; mensaje: string; [k: string]: unknown }

async function rpc<T>(base: ClienteBase, fn: string, params: Record<string, unknown>): Promise<T> {
  const { data, error } = await base.rpc(fn, params)
  if (error) throw new AlmacenNoDeja(error.message, error.code ?? null)
  return data as T
}

const fechaEs = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '')

function porQueFalla(e: unknown): { motivo: string; mensaje: string; incierto: boolean } {
  if (e instanceof PuertaCerrada) return { motivo: 'cerrada', mensaje: e.message, incierto: false }
  if (e instanceof LlamadaFallida) return { motivo: e.motivo, mensaje: e.message, incierto: e.motivo !== 'certificado' }
  if (e instanceof RespuestaRara) return { motivo: 'rara', mensaje: e.message, incierto: true }
  if (e instanceof AlmacenNoDeja) return { motivo: 'no_deja', mensaje: e.message, incierto: false }
  if (e instanceof CertificadoNoVale) return { motivo: 'certificado', mensaje: e.message, incierto: false }
  return { motivo: 'fallo', mensaje: 'No se ha podido hablar con Hacienda. No se ha enviado nada nuevo; vuelve a intentarlo.', incierto: false }
}

/** Por qué no se ha podido preguntar a Hacienda. Una pregunta no presenta nada: aquí no hay «no sabemos si ha llegado». */
function porQueNoSePregunta(e: unknown): { motivo: string; mensaje: string } {
  const f = porQueFalla(e)
  if (f.motivo === 'tiempo') return { motivo: f.motivo, mensaje: 'Hacienda no ha contestado a tiempo.' }
  if (f.motivo === 'conexion') return { motivo: f.motivo, mensaje: 'Se ha cortado la conexión con Hacienda.' }
  return f
}

/** La hora que da Hacienda es la de España y no lo dice: con su desfase, para que la base no la tome por UTC. */
export function horaDeEspana(local: string | null): string | null {
  if (!local || /(Z|[+-]\d{2}:?\d{2})$/.test(local)) return local
  const utc = new Date(`${local}Z`)
  if (Number.isNaN(utc.getTime())) return null
  // El desfase de ese día en Madrid (GMT+1 o GMT+2).
  const h = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Madrid', timeZoneName: 'shortOffset' }).formatToParts(utc).find((x) => x.type === 'timeZoneName')?.value.match(/\d+/)?.[0]
  return `${local}+${(h ?? '1').padStart(2, '0')}:00`
}

// ── Probar con Hacienda ─────────────────────────────────────────────────────
export async function probar(d: Dependencias, a: { usuario: string; confirmacion: string }): Promise<Salida> {
  let abierto: Abierto
  try {
    abierto = await d.almacen.abrir({ confirmacion: a.confirmacion, usuario: a.usuario })
  } catch (e) {
    const f = porQueFalla(e)
    return { ok: false, motivo: f.motivo, mensaje: f.mensaje }
  }
  try {
    const firmante = firmanteDelPem(d.forge, abierto.material.cert)
    // Con un certificado de representante se pregunta por la entidad, con su nombre (el «O» del
    // certificado); con el de una persona, por ella, con los apellidos delante.
    const sujeto = d.forge.pki.certificateFromPem(abierto.material.cert).subject
    const del = (campo: { name?: string; type?: string }): string => String(sujeto.getField(campo)?.value ?? '').trim()
    const apellidos = del({ type: '2.5.4.4' }), pila = del({ type: '2.5.4.42' })
    const de = firmante.nifEntidad
      ? { nif: firmante.nifEntidad, nombre: del({ name: 'organizationName' }) || firmante.nombre }
      : { nif: firmante.nif, nombre: apellidos && pila ? `${apellidos} ${pila}` : firmante.nombre }
    const ejercicio = new Date().getFullYear() - 1
    const encontradas = await d.hacienda.consultar(abierto.material, { ...de, modelo: '303', ejercicio })
    const hoy = fechaEs(new Date().toISOString())
    const mensaje = `Funciona · probado con Hacienda el ${hoy}` +
      (encontradas.length > 0 ? ` (tiene ${encontradas.length} ${encontradas.length === 1 ? 'declaración' : 'declaraciones'} del 303 de ${ejercicio} de este NIF).` : '.')
    await d.almacen.terminarUso({ usoId: abierto.usoId, resultado: 'ok', mensaje })
    return { ok: true, mensaje, declaraciones: encontradas.length }
  } catch (e) {
    const f = porQueNoSePregunta(e)
    await d.almacen.terminarUso({ usoId: abierto.usoId, resultado: 'error', mensaje: `No funciona: ${f.mensaje}` })
    return { ok: false, motivo: f.motivo, mensaje: `No funciona: ${f.mensaje}` }
  }
}

// ── Presentar: los mismos pasos para todos los modelos ──────────────────────
interface DatosEnvio {
  modelo: string; ejercicio: number; periodo: string; nif: string; nombre: string; iban: string | null
  /** De una persona física, salvo en el 303: aparte de los apellidos. */
  nombre_pila?: string | null
  casillas: Record<string, number>; declaracion: string; cuenta: string; empresa?: string
}
interface DatosFichero extends DatosEnvio {
  tipo: Datos303['tipo']; redeme: boolean; sii: boolean; sin_actividad: boolean
  /** M303S · Solo en el régimen simplificado (nulo o sin venir en los demás). */
  simplificado?: Datos303['simplificado']
}
interface DatosRet extends DatosEnvio { modelo: ModeloRetenciones; tipo: DatosRetenciones['tipo'] }

/** Lo único que cambia de un modelo a otro: su diseño y cómo se escribe su fichero. Lanza con lo que no vale. */
interface PiezaEnvio { diseno: string; escribir(x: DatosEnvio, programa: Dependencias['programa'], base: ClienteBase): string | Promise<string> }

/** Por el envío directo, Hacienda pide el NIF de quien hace el programa (para subirlo a mano va en blanco). */
const SIN_DESARROLLO = 'Falta el NIF de la empresa que hace el programa (lo pone la administración de Sumied).'

/** Lo que dice el fichero cuando no vale, sea del modelo que sea. */
const fallosDe = (e: unknown): string[] =>
  e instanceof FicheroNoVale || e instanceof FicheroNoValeRetenciones || e instanceof FicheroNoVale390 || e instanceof FicheroNoValeFraccionado ? e.fallos : ['No se ha podido generar el fichero.']

const datos303 = (datos: DatosFichero, programa: Dependencias['programa']): Datos303 => ({
  ejercicio: datos.ejercicio, periodo: datos.periodo, nif: datos.nif, nombre: datos.nombre, tipo: datos.tipo, redeme: datos.redeme,
  sii: datos.sii, casillas: datos.casillas, iban: datos.iban, sinActividad: datos.sin_actividad, simplificado: datos.simplificado, programa,
})
const datosRetenciones = (x: Omit<DatosRet, 'declaracion' | 'cuenta'>, programa: Dependencias['programa']): DatosRetenciones => ({
  modelo: x.modelo, ejercicio: x.ejercicio, periodo: x.periodo, nif: x.nif, nombre: x.nombre, nombrePila: x.nombre_pila, tipo: x.tipo, iban: x.iban,
  casillas: Object.fromEntries(Object.entries(x.casillas).map(([k, v]) => [k, Number(v)])), programa,
})
const piezaRetenciones = (modelo: ModeloRetenciones): PiezaEnvio => ({
  diseno: DR_RETENCIONES[modelo].version,
  escribir(x, programa) {
    if (!programa.nifDesarrollo.trim()) throw new FicheroNoValeRetenciones([SIN_DESARROLLO])
    return generarRetenciones(datosRetenciones(x as DatosRet, programa))
  },
})
const piezaFraccionado = (diseno: string, escribir: typeof envio130): PiezaEnvio => ({
  diseno,
  escribir(x, programa) {
    if (!programa.nifDesarrollo.trim()) throw new FicheroNoValeFraccionado([SIN_DESARROLLO])
    return escribir(x as DatosEnvio & EnvioFraccionado, programa)
  },
})

/** El 390, como lo da conta_impuesto_390_fichero. */
interface DatosBase390 {
  ejercicio: number; nif: string; nombre: string; nombre_pila: string | null; redeme: boolean; criterio_caja: boolean
  actividades: { descripcion: string; codigo: string; epigrafe: string }[]; casillas: Record<string, number>
  prorrata?: { tipo: 'G' | 'E'; definitiva: number; con_derecho: number; sin_derecho: number; cnae: string | null } | null
}
/** El fichero del 390, comprobado: el mismo para bajarlo y para mandarlo. */
async function escribir390(base: ClienteBase, empresa: string, x: DatosBase390, programa: Dependencias['programa']): Promise<string> {
  // «D · Declaración anual 347»: sí cuando el 347 de ese año tiene declarados (los mismos que saldrían en su fichero).
  const t347 = await rpc<{ terceros: unknown[] }>(base, 'conta_347_desde_los_libros', { p_company: empresa, p_anio: x.ejercicio })
  const d: Datos390 = {
    ejercicio: x.ejercicio, nif: x.nif, nombre: x.nombre, nombrePila: x.nombre_pila, redeme: x.redeme, criterioCaja: x.criterio_caja, concurso: false,
    ...(x.prorrata ? { prorrata: { tipo: x.prorrata.tipo, definitiva: Number(x.prorrata.definitiva), conDerecho: Number(x.prorrata.con_derecho), cnae: x.prorrata.cnae ?? '',
      operaciones: Math.round((Number(x.prorrata.con_derecho) + Number(x.prorrata.sin_derecho)) * 100) / 100 } } : {}),
    actividades: x.actividades, presenta347: (t347?.terceros?.length ?? 0) > 0,
    casillas: Object.fromEntries(Object.entries(x.casillas).map(([k, v]) => [k, Number(v)])), programa,
  }
  const fichero = generar390(d)
  const c = comprobar390(fichero, d)
  if (!c.ok) throw new FicheroNoVale390(c.fallos)
  return fichero
}

const PIEZAS: Record<string, PiezaEnvio | undefined> = {
  '303': {
    diseno: 'DR303e26v101',
    escribir(x, programa) {
      const d303 = datos303(x as DatosFichero, programa)
      const fichero = generar303(d303)
      const r = comprobar303(fichero, d303)
      if (!r.ok) throw new FicheroNoVale(r.fallos)
      return fichero
    },
  },
  '111': piezaRetenciones('111'),
  '115': piezaRetenciones('115'),
  '130': piezaFraccionado('DR130e15v12', envio130),
  '131': piezaFraccionado('DR131_2026', envio131),
  '390': { diseno: 'dr390e2026', escribir: (x, programa, base) => escribir390(base, x.empresa ?? '', x as DatosEnvio & DatosBase390, programa) },
}

/** Cómo se llama en cada pantalla apuntar lo que ya está en Hacienda. */
const apuntalo = (modelo: string) => (modelo === '130' || modelo === '131' ? '«Marcar como presentado»' : '«Ya lo presenté»')

/** Lo que se dice de un envío al entorno de pruebas de Hacienda: nunca «Presentado». */
const ES_PRUEBA = 'PRUEBA, no es una presentación.'

export async function presentar(d: Dependencias, a: { usuario: string; confirmacion: string; declaracion: string }): Promise<Salida> {
  // 1 · La base dice si se puede, y apunta que sale un envío: dos a la vez de la misma declaración, no.
  let datos: DatosEnvio
  try {
    datos = await rpc<DatosEnvio>(d.base, 'conta_impuesto_envio_preparar', { p_return: a.declaracion, p_user: a.usuario, p_confirmation: a.confirmacion })
  } catch (e) {
    const f = porQueFalla(e)
    return { ok: false, motivo: f.motivo, mensaje: f.mensaje }
  }
  const { modelo } = datos
  const quien = `el ${modelo} del ${datos.periodo}/${datos.ejercicio}`
  const apuntar = (servicio: 'present' | 'query' | 'receipt_pdf', resultado: 'ok' | 'error', mensaje: string, codigos: string[] | null = null, detalle: Record<string, unknown> = {}) =>
    rpc(d.base, 'conta_impuesto_hacienda_apunte', { p_return: a.declaracion, p_user: a.usuario, p_service: servicio, p_result: resultado, p_codes: codigos, p_message: mensaje, p_detail: detalle })

  // 2 · El fichero, contra el diseño de registro.
  const pieza = PIEZAS[modelo]
  if (!pieza || (d.modelos && !d.modelos.includes(modelo))) {
    const mensaje = `El ${modelo} todavía no se presenta desde Sumied. No se ha enviado nada.`
    await apuntar('present', 'error', mensaje).catch(() => {})
    return { ok: false, motivo: 'modelo', mensaje }
  }
  let fichero = ''
  let fallos: string[] = []
  try {
    fichero = await pieza.escribir(datos, d.programa, d.base)
  } catch (e) {
    fallos = fallosDe(e)
  }
  await rpc(d.base, 'conta_impuesto_envio_fichero', {
    p_return: a.declaracion, p_ok: fallos.length === 0, p_fallos: fallos, p_huella: fichero ? await d.sha256(fichero) : null, p_diseno: pieza.diseno,
  })
  if (fallos.length > 0) {
    const mensaje = `No se presenta: el fichero no cumple el diseño de Hacienda. ${fallos.join(' ')}`
    await apuntar('present', 'error', mensaje).catch(() => {})
    return { ok: false, motivo: 'fichero', mensaje, fallos }
  }

  // 3 · El certificado.
  let abierto: Abierto
  try {
    abierto = await d.almacen.abrir({ confirmacion: a.confirmacion, usuario: a.usuario })
  } catch (e) {
    const f = porQueFalla(e)
    await apuntar('present', 'error', `No se ha presentado nada: ${f.mensaje}`).catch(() => {})
    return { ok: false, motivo: f.motivo, mensaje: f.mensaje }
  }
  const cerrarUso = (resultado: 'ok' | 'error', mensaje: string, csv: string | null = null) =>
    d.almacen.terminarUso({ usoId: abierto.usoId, resultado, mensaje, referencia: enmascarar(csv) })

  let enviado = false
  let r: ResultadoPresentar
  try {
    const firmante = firmanteDelPem(d.forge, abierto.material.cert)

    // 4 · ¿Ya lo tiene Hacienda?
    const ya = await d.hacienda.consultar(abierto.material, { nif: datos.nif, nombre: [datos.nombre, datos.nombre_pila].filter(Boolean).join(' '), modelo, ejercicio: datos.ejercicio, periodo: datos.periodo })
    if (ya.length > 0) {
      const p = ya[0]
      const mensaje = `No se ha presentado: Hacienda ya tiene ${quien} de esta empresa (presentado el ${fechaEs(p.fechaHora)}, justificante ${p.justificante ?? '—'}). ` +
        `Si es el tuyo, apúntalo con ${apuntalo(modelo)} y su CSV; otra presentación sería complementaria.`
      await apuntar('query', 'ok', mensaje, null, { encontradas: ya.length })
      await cerrarUso('error', mensaje)
      return { ok: false, motivo: 'ya_presentada', mensaje }
    }

    // 5 · Presentar.
    enviado = true
    r = await d.hacienda.presentar(abierto.material, { modelo, ejercicio: datos.ejercicio, periodo: datos.periodo, fichero, firmante })
  } catch (e) {
    if (!enviado) {
      // No se ha podido preguntar antes: no ha salido nada, y así se dice.
      const f = porQueNoSePregunta(e)
      const mensaje = f.motivo === 'cerrada' ? f.mensaje : `No se ha presentado nada: antes se le pregunta a Hacienda si ya lo tiene, y no se ha podido. ${f.mensaje}`
      await apuntar('query', 'error', mensaje, null, { motivo: f.motivo }).catch(() => {})
      await cerrarUso('error', mensaje).catch(() => {})
      return { ok: false, motivo: f.motivo, mensaje, incierto: false }
    }
    // Ya había salido: lo que no se reconoce tampoco se da por no enviado.
    const f = porQueFalla(e)
    const incierto = f.incierto || f.motivo === 'fallo'
    const mensaje = !incierto ? f.mensaje
      : `${f.motivo === 'fallo' ? 'Se ha cortado al enviarlo y no sabemos si ha llegado a Hacienda.' : f.mensaje} Si al comprobarlo ya está presentado, apúntalo con ${apuntalo(modelo)} y su CSV.`
    await apuntar('present', 'error', mensaje, null, { motivo: f.motivo, incierto }).catch(() => {})
    await cerrarUso('error', mensaje).catch(() => {})
    return { ok: false, motivo: f.motivo, mensaje, incierto }
  }
  if (!r.ok) {
    const mensaje = `Hacienda no lo ha aceptado: no se ha presentado nada. ${r.errores.map((x) => `${x.codigo}: ${x.texto}`).join(' · ')}`
    await apuntar('present', 'error', mensaje, r.errores.map((x) => x.codigo)).catch(() => {})
    await cerrarUso('error', mensaje).catch(() => {})
    return { ok: false, motivo: 'errores', mensaje, errores: r.errores }
  }

  // 6a · En el entorno de pruebas de Hacienda no se ha presentado nada: la declaración se queda como estaba.
  if (d.hacienda.entorno === 'pruebas') {
    const pdf = r.urlPdf ? await d.hacienda.pdf(r.urlPdf).catch(() => null) : null
    const mensaje = `${ES_PRUEBA} El entorno de pruebas de Hacienda acepta ${quien} (justificante ${r.justificante ?? '—'})` +
      `${pdf?.ok ? ' y da su PDF' : ', pero no da su PDF'}. La declaración sigue sin presentar.`
    await apuntar('present', 'ok', mensaje, null, { prueba: true, avisos: r.avisos, advertencias: r.advertencias, representacion: r.tipoRepresentacion }).catch(() => {})
    await cerrarUso('ok', mensaje).catch(() => {})
    return { ok: true, prueba: true, modelo, justificante: r.justificante, avisos: r.avisos, advertencias: r.advertencias, pide_pdf: false, mensaje }
  }

  // 6b · Presentado. Desde aquí ya está en Hacienda: falle lo que falle, el CSV no se pierde y nunca se dice que no se ha enviado.
  let hecho: { mensaje: string } | null = null
  for (let intento = 0; intento < 3 && !hecho; intento++) {
    hecho = await rpc<{ mensaje: string }>(d.base, 'conta_impuesto_presentada', {
      p_return: a.declaracion, p_user: a.usuario, p_use: abierto.usoId, p_csv: r.csv, p_justificante: r.justificante,
      p_expediente: r.expediente, p_fecha: r.fecha && r.hora ? horaDeEspana(`${r.fecha}T${r.hora}`) : null,
      p_respuesta: { tipo_representacion: r.tipoRepresentacion, avisos: r.avisos, advertencias: r.advertencias },
    }).catch(() => null)
  }
  if (!hecho) {
    const dicho = `Hacienda ha aceptado ${quien} (justificante ${r.justificante ?? '—'}), pero Sumied no ha podido apuntarlo como presentado.`
    await apuntar('present', 'ok', dicho, null, { sin_apuntar: true }).catch(() => {})
    await cerrarUso('ok', dicho, r.csv).catch(() => {})
    return {
      ok: false, motivo: 'sin_apuntar', csv: r.csv, justificante: r.justificante,
      mensaje: `${dicho} ESTÁ PRESENTADO: no lo mandes otra vez. Copia su CSV, ${r.csv}, y apúntalo con ${modelo === '130' || modelo === '131' ? apuntalo(modelo) : '«Ya lo presenté fuera»'}.`,
    }
  }
  await cerrarUso('ok', `Presentado ${quien}. Justificante ${r.justificante ?? '—'}.`, r.csv).catch(() => {})
  const pdf = r.urlPdf ? await traerPdf(d, a.declaracion, datos.cuenta, r.urlPdf, (s, m) => apuntar('receipt_pdf', s, m)).catch(() => null) : null
  return {
    ok: true, modelo, csv: r.csv, justificante: r.justificante, avisos: r.avisos, advertencias: r.advertencias,
    pide_pdf: !pdf?.ok,
    mensaje: hecho.mensaje + (pdf?.ok ? ' Justificante guardado.' : ' El justificante no se ha podido bajar de Hacienda: súbelo en PDF.'),
  }
}

async function traerPdf(d: Dependencias, declaracion: string, cuenta: string, url: string,
                        apuntar: (r: 'ok' | 'error', m: string) => Promise<unknown>): Promise<{ ok: boolean }> {
  const r = await d.hacienda.pdf(url)
  if (!r.ok) {
    await apuntar('error', `${r.mensaje} Hay que subirlo a mano.`)
    return { ok: false }
  }
  const huella = await d.sha256(r.pdf)
  const ruta = `${cuenta}/impuestos/${declaracion}/${huella}.pdf`
  await d.guardarPdf(ruta, r.pdf)
  await rpc(d.base, 'conta_impuesto_justificante_guardar', { p_return: declaracion, p_ruta: ruta, p_huella: huella, p_tamano: r.pdf.length })
  await apuntar('ok', 'Justificante bajado de Hacienda y guardado.')
  return { ok: true }
}

// ── «Ya lo presenté fuera» ──────────────────────────────────────────────────
export async function yaPresentadoFuera(d: Dependencias, a: {
  usuario: string; declaracion: string; csv: string; confirmacion?: string | null
  /** De la declaración: lo pone la función leyéndolo con la persona. */
  nif: string; nombre: string; modelo: string; ejercicio: number; periodo: string; cuenta: string
}): Promise<Salida> {
  const csv = a.csv.replace(/\s/g, '').toUpperCase()
  if (!/^[A-Z0-9]{16}$/.test(csv)) {
    return { ok: false, motivo: 'csv', mensaje: 'Ese CSV no tiene la forma de los de Hacienda: son 16 letras y números, como aparecen en el justificante.' }
  }
  let comprobada = false
  let justificante: string | null = null
  let fecha: string | null = null
  let usoId: string | null = null

  if (a.confirmacion) {
    let abierto: Abierto
    try {
      abierto = await d.almacen.abrir({ confirmacion: a.confirmacion, usuario: a.usuario })
    } catch (e) {
      const f = porQueFalla(e)
      return { ok: false, motivo: f.motivo, mensaje: f.mensaje }
    }
    usoId = abierto.usoId
    try {
      const encontradas = await d.hacienda.consultar(abierto.material, { nif: a.nif, nombre: a.nombre, modelo: a.modelo, ejercicio: a.ejercicio, periodo: a.periodo })
      const esa = encontradas.find((x) => x.csv.toUpperCase() === csv)
      if (!esa) {
        const mensaje = encontradas.length > 0
          ? `Hacienda tiene el ${a.modelo} del ${a.periodo}/${a.ejercicio} de esta empresa, pero con otro CSV. Revisa el que has pegado.`
          : `Hacienda no tiene ningún ${a.modelo} del ${a.periodo}/${a.ejercicio} de esta empresa. Revisa el CSV y el periodo.`
        await d.almacen.terminarUso({ usoId, resultado: 'error', mensaje })
        await rpc(d.base, 'conta_impuesto_hacienda_apunte', { p_return: a.declaracion, p_user: a.usuario, p_service: 'outside_check', p_result: 'error', p_codes: null, p_message: mensaje, p_detail: { encontradas: encontradas.length } })
        return { ok: false, motivo: 'no_coincide', mensaje }
      }
      comprobada = true
      justificante = esa.justificante
      fecha = horaDeEspana(esa.fechaHora)
      await d.almacen.terminarUso({ usoId, resultado: 'ok', mensaje: `Hacienda confirma el CSV (justificante ${justificante ?? '—'}).`, referencia: enmascarar(csv) })
    } catch (e) {
      const f = porQueNoSePregunta(e)
      await d.almacen.terminarUso({ usoId, resultado: 'error', mensaje: f.mensaje }).catch(() => {})
      return { ok: false, motivo: f.motivo, mensaje: `No se ha podido comprobar con Hacienda: ${f.mensaje} Si quieres, apúntalo sin comprobar.` }
    }
  }

  const hecho = await rpc<{ mensaje: string }>(d.base, 'conta_impuesto_fuera', {
    p_return: a.declaracion, p_user: a.usuario, p_csv: csv, p_comprobada: comprobada, p_justificante: justificante, p_fecha: fecha, p_use: usoId,
  })
  const pdf = await traerPdf(d, a.declaracion, a.cuenta, d.hacienda.urlPdfDeCsv(csv), (s, m) =>
    rpc(d.base, 'conta_impuesto_hacienda_apunte', { p_return: a.declaracion, p_user: a.usuario, p_service: 'receipt_pdf', p_result: s, p_codes: null, p_message: m, p_detail: {} }))
    .catch(() => ({ ok: false }))
  return {
    ok: true, comprobada, pide_pdf: !pdf.ok,
    mensaje: hecho.mensaje + (pdf.ok ? ' Justificante guardado.' : ' Hacienda no nos da el justificante desde aquí: súbelo en PDF.'),
  }
}

/**
 * I01b · Después de «Presentado» (desde Sumied o fuera): el asiento de
 * liquidación, con la sesión de la persona (journal_entry_validar pide un
 * administrador o encargado de la empresa). Si no se puede, la presentación
 * NO se deshace: queda «Presentado» y se dice por qué no se ha contabilizado,
 * para que lo haga quien pueda desde la declaración.
 */
export async function contabilizarTrasPresentar(persona: ClienteBase, declaracion: string): Promise<{ ok: boolean; mensaje: string }> {
  try {
    const { data, error } = await persona.rpc('conta_impuesto_303_contabilizar', { p_return: declaracion })
    if (error) return { ok: false, mensaje: `Queda «Presentado» sin contabilizar: ${error.message}` }
    const m = (data as { mensaje?: unknown } | null)?.mensaje
    return { ok: true, mensaje: typeof m === 'string' ? m : 'Contabilizado.' }
  } catch {
    return { ok: false, mensaje: 'Queda «Presentado» sin contabilizar: no se ha podido hablar con la base. Contabilízalo desde la declaración.' }
  }
}

/**
 * I01b · «Descargar el fichero oficial» (tablero 9): el fichero del 303 tal
 * como se presentaría, para presentarlo fuera o mirarlo. No llama a Hacienda
 * ni abre el certificado: funciona con la puerta cerrada. La base dice si la
 * persona puede (conta_impuesto_gestiona) y da los datos; el fichero se genera
 * y se comprueba contra el diseño de registro, y si no vale se dice qué falla.
 */
export async function fichero303(base: ClienteBase, programa: Dependencias['programa'], a: {
  usuario: string; declaracion: string
  /** De la declaración: lo lee la función con la clave de servicio. */
  empresa: string
}): Promise<Salida> {
  try {
    const puede = await rpc<boolean>(base, 'conta_impuesto_gestiona', { p_user: a.usuario, p_company: a.empresa })
    if (puede !== true) return { ok: false, motivo: 'no_deja', mensaje: 'No puedes bajar el fichero de los impuestos de esta empresa.' }
    const datos = await rpc<Omit<DatosFichero, 'declaracion' | 'cuenta'>>(base, 'conta_impuesto_303_fichero', { p_return: a.declaracion })
    let fichero: string
    try {
      fichero = await PIEZAS['303']!.escribir(datos as DatosFichero, programa, base)
    } catch (e) {
      const fallos = e instanceof FicheroNoVale ? e.fallos : ['No se ha podido generar el fichero.']
      return { ok: false, motivo: 'fichero', mensaje: `El fichero no cumple el diseño de Hacienda: ${fallos.join(' ')}`, fallos }
    }
    return { ok: true, fichero, nombre: `303_${datos.ejercicio}_${datos.periodo}.txt`, mensaje: `El fichero del 303 del ${datos.periodo}/${datos.ejercicio}, comprobado contra el diseño de Hacienda.` }
  } catch (e) {
    const f = porQueFalla(e)
    return { ok: false, motivo: f.motivo, mensaje: f.mensaje }
  }
}

/**
 * S02 · «Descargar el fichero oficial» del 190: generado recorriendo el diseño
 * del anexo de la Orden EHA/3127/2009 y comprobado releyéndolo. No llama a
 * Hacienda. La base dice si la persona puede (conta_impuesto_gestiona) y da
 * los datos (conta_impuesto_190_fichero, que no los da con un error sin
 * resolver en lo comprobado).
 */
export async function fichero190(base: ClienteBase, a: { usuario: string; declaracion: string; empresa: string }): Promise<Salida> {
  try {
    const puede = await rpc<boolean>(base, 'conta_impuesto_gestiona', { p_user: a.usuario, p_company: a.empresa })
    if (puede !== true) return { ok: false, motivo: 'no_deja', mensaje: 'No puedes bajar el fichero de los impuestos de esta empresa.' }
    const x = await rpc<{
      ejercicio: number; nif: string; nombre: string; numero: string
      contacto: { telefono: string; nombre: string; correo: string }
      perceptores: { nif: string | null; nombre: string | null; provincia: string | null; clave: Datos190['perceptores'][number]['clave']; subclave: string | null
        integra: number; retenciones: number; anio_nacimiento: number | null; gastos?: number | null; situacion_familiar?: string | null; contrato?: string | null }[]
    }>(base, 'conta_impuesto_190_fichero', { p_return: a.declaracion, p_user: a.usuario })
    const d: Datos190 = {
      ejercicio: x.ejercicio, nif: x.nif, nombre: x.nombre, numero: x.numero, contacto: x.contacto,
      perceptores: x.perceptores.map((p) => ({
        nif: p.nif ?? '', nombre: p.nombre ?? '', provincia: p.provincia ?? '', clave: p.clave, subclave: p.subclave,
        integra: Number(p.integra), retenciones: Number(p.retenciones), anioNacimiento: p.anio_nacimiento, gastos: p.gastos === null || p.gastos === undefined ? null : Number(p.gastos),
        // TRA1b: la situación familiar y el contrato de la ficha del trabajador (sin ella, el anexo manda «3» y «1»).
        situacionFamiliar: p.situacion_familiar === '1' || p.situacion_familiar === '2' || p.situacion_familiar === '3' ? p.situacion_familiar : null,
        contrato: p.contrato === '1' || p.contrato === '2' || p.contrato === '3' || p.contrato === '4' ? p.contrato : null,
      })),
    }
    let fichero: string
    try {
      fichero = generar190(d)
    } catch (e) {
      const fallos = e instanceof FicheroNoVale190 ? e.fallos : ['No se ha podido generar el fichero.']
      return { ok: false, motivo: 'fichero', mensaje: `El fichero no cumple el diseño de Hacienda: ${fallos.join(' ')}`, fallos }
    }
    const c = comprobar190(fichero, d)
    if (!c.ok) return { ok: false, motivo: 'fichero', mensaje: `El fichero no cumple el diseño de Hacienda: ${c.fallos.join(' ')}`, fallos: c.fallos }
    return {
      ok: true, fichero, nombre: `190_${x.ejercicio}.txt`,
      mensaje: `El fichero del 190 de ${x.ejercicio}: ${c.perceptores} ${c.perceptores === 1 ? 'perceptor' : 'perceptores'}, comprobado contra el diseño de Hacienda.`,
    }
  } catch (e) {
    const f = porQueFalla(e)
    return { ok: false, motivo: f.motivo, mensaje: f.mensaje }
  }
}

/**
 * ANU1b · «Descargar el fichero oficial» del 390: generado recorriendo el diseño de
 * registro de la AEAT (dr390e2026.xlsx) y comprobado releyéndolo. No llama a Hacienda.
 * La base dice si la persona puede (conta_impuesto_gestiona) y da los datos
 * (conta_impuesto_390_fichero, que no los da con un error sin resolver o un aviso sin
 * mirar en lo comprobado).
 */
export async function fichero390(base: ClienteBase, programa: Dependencias['programa'], a: { usuario: string; declaracion: string; empresa: string }): Promise<Salida> {
  try {
    const puede = await rpc<boolean>(base, 'conta_impuesto_gestiona', { p_user: a.usuario, p_company: a.empresa })
    if (puede !== true) return { ok: false, motivo: 'no_deja', mensaje: 'No puedes bajar el fichero de los impuestos de esta empresa.' }
    const x = await rpc<DatosBase390>(base, 'conta_impuesto_390_fichero', { p_return: a.declaracion, p_user: a.usuario })
    let fichero: string
    try {
      fichero = await escribir390(base, a.empresa, x, programa)
    } catch (e) {
      if (e instanceof AlmacenNoDeja) throw e
      const fallos = fallosDe(e)
      return { ok: false, motivo: 'fichero', mensaje: `El fichero no cumple el diseño de Hacienda: ${fallos.join(' ')}`, fallos }
    }
    return {
      ok: true, fichero, nombre: `390_${x.ejercicio}.txt`,
      mensaje: `El fichero del 390 de ${x.ejercicio}, comprobado contra el diseño de Hacienda. Antes de presentarlo, súbelo al «Importar» de la sede para que lo valide la AEAT.`,
    }
  } catch (e) {
    const f = porQueFalla(e)
    return { ok: false, motivo: f.motivo, mensaje: f.mensaje }
  }
}

/**
 * «Descargar el fichero oficial» del 111 y del 115: generado recorriendo el diseño de
 * registro de la AEAT y comprobado releyéndolo, también contra las casillas de la
 * declaración. No llama a Hacienda. La base dice si la persona puede
 * (conta_impuesto_gestiona) y da los datos (conta_impuesto_retenciones_fichero, que no
 * los da con un error sin resolver o un aviso sin mirar en lo comprobado).
 */
export async function ficheroRetenciones(base: ClienteBase, programa: Dependencias['programa'], a: { usuario: string; declaracion: string; empresa: string }): Promise<Salida> {
  try {
    const puede = await rpc<boolean>(base, 'conta_impuesto_gestiona', { p_user: a.usuario, p_company: a.empresa })
    if (puede !== true) return { ok: false, motivo: 'no_deja', mensaje: 'No puedes bajar el fichero de los impuestos de esta empresa.' }
    const x = await rpc<Omit<DatosRet, 'declaracion' | 'cuenta'>>(base, 'conta_impuesto_retenciones_fichero', { p_return: a.declaracion })
    let fichero: string
    try {
      fichero = generarRetenciones(datosRetenciones(x, programa))
    } catch (e) {
      const fallos = e instanceof FicheroNoValeRetenciones ? e.fallos : ['No se ha podido generar el fichero.']
      return { ok: false, motivo: 'fichero', mensaje: `El fichero no sale: ${fallos.join(' ')}`, fallos }
    }
    return {
      ok: true, fichero, nombre: `${x.nif}_${x.ejercicio}_${x.periodo}.${x.modelo}`,
      mensaje: `el ${x.modelo} del ${x.periodo}/${x.ejercicio}, comprobado contra el diseño de Hacienda.`,
    }
  } catch (e) {
    const f = porQueFalla(e)
    return { ok: false, motivo: f.motivo, mensaje: f.mensaje }
  }
}

/**
 * ANU1d · «Descargar el fichero oficial» del 347: generado con el diseño de la orden y
 * comprobado releyéndolo. No llama a Hacienda. La base dice si la persona puede
 * (conta_impuesto_gestiona) y da los datos (conta_impuesto_347_fichero, que no los da con
 * un error sin resolver o un aviso sin mirar en lo comprobado).
 */
export async function fichero347(base: ClienteBase, a: { usuario: string; declaracion: string; empresa: string }): Promise<Salida> {
  try {
    const puede = await rpc<boolean>(base, 'conta_impuesto_gestiona', { p_user: a.usuario, p_company: a.empresa })
    if (puede !== true) return { ok: false, motivo: 'no_deja', mensaje: 'No puedes bajar el fichero de los impuestos de esta empresa.' }
    const x = await rpc<{
      ejercicio: number; nif: string; nombre: string; numero: string; contacto: { telefono: string; nombre: string }
      declarados: { nif: string; nombre: string | null; provincia: string | null; clave: 'A' | 'B'; importe: number; t1: number; t2: number; t3: number; t4: number
        arrendamiento: boolean; metalico: number | null }[]
    }>(base, 'conta_impuesto_347_fichero', { p_return: a.declaracion, p_user: a.usuario })
    const d: Datos347 = {
      ejercicio: x.ejercicio, nif: x.nif, nombre: x.nombre, numero: x.numero, contacto: x.contacto,
      declarados: x.declarados.map((p) => ({
        nif: p.nif, nombre: p.nombre ?? '', provincia: p.provincia ?? '', clave: p.clave, importe: Number(p.importe),
        t1: Number(p.t1), t2: Number(p.t2), t3: Number(p.t3), t4: Number(p.t4), arrendamiento: p.arrendamiento,
        metalico: p.metalico === null || p.metalico === undefined ? null : Number(p.metalico),
      })),
    }
    let fichero: string
    try {
      fichero = generar347(d)
    } catch (e) {
      const fallos = e instanceof FicheroNoVale347 ? e.fallos : ['No se ha podido generar el fichero.']
      return { ok: false, motivo: 'fichero', mensaje: `El fichero no cumple el diseño de Hacienda: ${fallos.join(' ')}`, fallos }
    }
    const c = comprobar347(fichero, d)
    if (!c.ok) return { ok: false, motivo: 'fichero', mensaje: `El fichero no cumple el diseño de Hacienda: ${c.fallos.join(' ')}`, fallos: c.fallos }
    return {
      ok: true, fichero, nombre: `347_${x.ejercicio}.txt`,
      mensaje: `El fichero del 347 de ${x.ejercicio}: ${c.declarados} ${c.declarados === 1 ? 'declarado' : 'declarados'}, comprobado contra el diseño de Hacienda. Antes de presentarlo, súbelo al «Importar» de la sede para que lo valide la AEAT.`,
    }
  } catch (e) {
    const f = porQueFalla(e)
    return { ok: false, motivo: f.motivo, mensaje: f.mensaje }
  }
}

/**
 * 349a2 · «Descargar el fichero oficial» del 349: generado recorriendo el diseño de la orden y comprobado
 * releyéndolo. No llama a Hacienda. La base dice si la persona puede (conta_impuesto_gestiona) y da los datos
 * (conta_impuesto_349_fichero, que no los da con un error sin resolver, un aviso sin mirar ni un abono sin su
 * factura sin la confirmación guardada).
 */
export async function fichero349(base: ClienteBase, a: { usuario: string; declaracion: string; empresa: string }): Promise<Salida> {
  try {
    const puede = await rpc<boolean>(base, 'conta_impuesto_gestiona', { p_user: a.usuario, p_company: a.empresa })
    if (puede !== true) return { ok: false, motivo: 'no_deja', mensaje: 'No puedes bajar el fichero de los impuestos de esta empresa.' }
    const x = await rpc<{
      ejercicio: number; periodo: string; nif: string; nombre: string; numero: string; contacto: { telefono: string; nombre: string }
      operadores: { pais: string; numero: string; nombre: string | null; clave: 'A' | 'I' | 'E' | 'S'; base: number }[]
      rectificaciones: { pais: string; numero: string; nombre: string | null; clave: 'A' | 'I' | 'E' | 'S'; ejercicio: number; periodo: string; baseRectificada: number; baseAnterior: number }[]
    }>(base, 'conta_impuesto_349_fichero', { p_return: a.declaracion, p_user: a.usuario })
    const d: Datos349 = {
      ejercicio: x.ejercicio, periodo: x.periodo, nif: x.nif, nombre: x.nombre, numero: x.numero, contacto: x.contacto,
      operadores: x.operadores.map((o) => ({ pais: o.pais, numero: o.numero, nombre: o.nombre ?? '', clave: o.clave, base: Number(o.base) })),
      rectificaciones: x.rectificaciones.map((o) => ({
        pais: o.pais, numero: o.numero, nombre: o.nombre ?? '', clave: o.clave, ejercicio: Number(o.ejercicio), periodo: o.periodo,
        baseRectificada: Number(o.baseRectificada), baseAnterior: Number(o.baseAnterior),
      })),
    }
    let fichero: string
    try {
      fichero = generar349(d)
    } catch (e) {
      const fallos = e instanceof FicheroNoVale349 ? e.fallos : ['No se ha podido generar el fichero.']
      return { ok: false, motivo: 'fichero', mensaje: `El fichero no cumple el diseño de Hacienda: ${fallos.join(' ')}`, fallos }
    }
    const c = comprobar349(fichero, d)
    if (!c.ok) return { ok: false, motivo: 'fichero', mensaje: `El fichero no cumple el diseño de Hacienda: ${c.fallos.join(' ')}`, fallos: c.fallos }
    return {
      ok: true, fichero, nombre: `349_${x.ejercicio}_${x.periodo}.txt`,
      mensaje: `El fichero del 349 de ${x.periodo} de ${x.ejercicio}: ${c.operadores} ${c.operadores === 1 ? 'operador' : 'operadores'}${c.rectificaciones ? ` y ${c.rectificaciones} ${c.rectificaciones === 1 ? 'rectificación' : 'rectificaciones'}` : ''}, comprobado contra el diseño de Hacienda. Antes de presentarlo, súbelo al «Importar» de la sede para que lo valide la AEAT.`,
    }
  } catch (e) {
    const f = porQueFalla(e)
    return { ok: false, motivo: f.motivo, mensaje: f.mensaje }
  }
}

/**
 * S02 · «Descargar el fichero oficial» del 180: generado recorriendo el diseño
 * del anexo VI de la Orden de 21/11/2000 y comprobado releyéndolo. No llama a
 * Hacienda. La base dice si la persona puede (conta_impuesto_gestiona) y da
 * los datos (conta_impuesto_180_fichero, que no los da con un error sin
 * resolver o un aviso sin mirar en lo comprobado).
 */
export async function fichero180(base: ClienteBase, a: { usuario: string; declaracion: string; empresa: string }): Promise<Salida> {
  try {
    const puede = await rpc<boolean>(base, 'conta_impuesto_gestiona', { p_user: a.usuario, p_company: a.empresa })
    if (puede !== true) return { ok: false, motivo: 'no_deja', mensaje: 'No puedes bajar el fichero de los impuestos de esta empresa.' }
    type InmuebleBase = Record<string, string | null>
    const x = await rpc<{
      ejercicio: number; nif: string; nombre: string; numero: string
      contacto: { telefono: string; nombre: string }
      perceptores: { nif: string | null; nombre: string | null; provincia: string | null; modalidad: string | null
        base: number; porcentaje: number; retenciones: number; inmueble: InmuebleBase | null }[]
    }>(base, 'conta_impuesto_180_fichero', { p_return: a.declaracion, p_user: a.usuario })
    const inmueble = (i: InmuebleBase | null): Inmueble180 => ({
      situacion: (i?.situacion ?? '') as Inmueble180['situacion'], catastral: i?.catastral, tipoVia: i?.tipo_via, nombreVia: i?.nombre_via ?? '',
      tipoNumeracion: i?.tipo_numeracion, numero: i?.numero, calificador: i?.calificador, bloque: i?.bloque, portal: i?.portal,
      escalera: i?.escalera, planta: i?.planta, puerta: i?.puerta, complemento: i?.complemento, localidad: i?.localidad,
      municipio: i?.municipio ?? '', codigoMunicipio: i?.codigo_municipio, provincia: i?.provincia ?? '', cp: i?.cp ?? '',
    })
    const d: Datos180 = {
      ejercicio: x.ejercicio, nif: x.nif, nombre: x.nombre, numero: x.numero, contacto: x.contacto,
      perceptores: x.perceptores.map((p) => ({
        nif: p.nif ?? '', nombre: p.nombre ?? '', provincia: p.provincia ?? '', modalidad: p.modalidad === '2' ? '2' : '1',
        base: Number(p.base), porcentaje: Number(p.porcentaje), retenciones: Number(p.retenciones), inmueble: inmueble(p.inmueble),
      })),
    }
    let fichero: string
    try {
      fichero = generar180(d)
    } catch (e) {
      const fallos = e instanceof FicheroNoVale180 || e instanceof FicheroNoVale190 ? e.fallos : ['No se ha podido generar el fichero.']
      return { ok: false, motivo: 'fichero', mensaje: `El fichero no cumple el diseño de Hacienda: ${fallos.join(' ')}`, fallos }
    }
    const c = comprobar180(fichero, d)
    if (!c.ok) return { ok: false, motivo: 'fichero', mensaje: `El fichero no cumple el diseño de Hacienda: ${c.fallos.join(' ')}`, fallos: c.fallos }
    return {
      ok: true, fichero, nombre: `180_${x.ejercicio}.txt`,
      mensaje: `El fichero del 180 de ${x.ejercicio}: ${c.perceptores} ${c.perceptores === 1 ? 'arrendador' : 'arrendadores'}, comprobado contra el diseño de Hacienda.`,
    }
  } catch (e) {
    const f = porQueFalla(e)
    return { ok: false, motivo: f.motivo, mensaje: f.mensaje }
  }
}
