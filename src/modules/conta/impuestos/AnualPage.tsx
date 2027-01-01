// src/modules/conta/impuestos/AnualPage.tsx
//
// S02 · Impuestos › El año. Los modelos anuales (390, 190, 180, 347 y 349)
// con las piezas del trimestre (TrimestrePage), no una pantalla nueva: arriba,
// el selector del año y la tira de modelos con su estado y su plazo; debajo,
// en tres columnas, la ficha del modelo elegido (casillas en palabras,
// calcular, revisar, «ya lo presenté fuera» y el fichero), en el centro el
// justificante o lo calculado (en el 190, sus perceptores; en el 180, sus
// arrendadores con el local) y a la derecha lo comprobado, cada aviso con el
// asiento o la ficha que lo causa.
//
// Hoy Sumied calcula el 190 (de los 111 del año) y el 180 (de los 115). Los
// demás se presentan fuera y se apuntan aquí con su CSV: quedan presentados y
// con candado.
// Cada botón dice lo que ha hecho, con su cifra (regla 8).

import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { rutaAnual, rutaAsiento, rutaImpuestos, rutaTrimestre } from '@/config/navegacion'
import { Boton, Campo, Chip, Tarjeta } from '@/modules/conta/diseno'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { eurosExactos, fechaLarga } from '@/modules/conta/lib/formato'
import {
  aceptarAviso, calcular180, calcular190, calcular347, calcular390, comprobacionesConAviso, declarados347, hacienda, informativaFuera, leerAnual, perceptores180, perceptores190, ponerInmueble180,
  revisarDeclaracion, type Declarado347, type Inmueble180, type Perceptor180, type Perceptor190,
} from '@/modules/conta/services/impuestosService'
import {
  arrendadoresEnOrden, CALCULA_SUMIED, claveDel347, claveEnPalabras, declaradosEnOrden, ejercicioPorDefecto, faltaEnInmueble, inmuebleEnPalabras, perceptoresEnOrden, porcentajeEnPalabras,
  porQueNoFichero, queFaltaAnual, sinTrabajadorEnPalabras, tarjetaAnual,
} from './anual'
import { estaPresentada, presentadorEnPalabras, type ModeloTrimestre, type Trimestre } from './trimestre'
import { PresentarDirecto } from './PresentarDirecto'
import { BotonCalcular, TablaCasillas, VisorJustificante } from './TrimestrePage'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
type Hecho = { tono: 'ok' | 'falta'; texto: string }
type Check = Awaited<ReturnType<typeof comprobacionesConAviso>>[number]

export default function AnualPage() {
  const { ejercicio: ej, modelo = '' } = useParams<{ ejercicio: string; modelo: string }>()
  const { activa } = useEmpresas()
  const companyId = activa?.id ?? null
  const ejercicio = Number(ej)
  const navegar = useNavigate()
  const [vuelta, setVuelta] = useState(0)
  const pedido = `${companyId}/${ejercicio}/${vuelta}`
  const [leido, setLeido] = useState<{ pedido: string; datos: Trimestre | null; error: string | null } | null>(null)
  const datos = leido?.pedido === pedido ? leido.datos : null
  const error = leido?.pedido === pedido ? leido.error : null
  const [hecho, setHecho] = useState<Hecho | null>(null)
  const [ampliado, setAmpliado] = useState(false)
  const dia = hoy()

  useEffect(() => {
    if (!companyId || !Number.isInteger(ejercicio)) return
    let vivo = true
    leerAnual(companyId, ejercicio).then(
      (d) => { if (vivo) setLeido({ pedido, datos: d, error: null }) },
      (e: unknown) => { if (vivo) setLeido({ pedido, datos: null, error: msg(e) }) })
    return () => { vivo = false }
  }, [companyId, ejercicio, pedido])

  if (!companyId) {
    return <div className="s-pantalla"><Tarjeta titulo="Aún no hay ninguna empresa"><p className="s-apoyo">Da de alta tu empresa y aquí verás sus modelos del año.</p></Tarjeta></div>
  }
  if (!Number.isInteger(ejercicio)) return <Navigate to={rutaAnual(ejercicioPorDefecto(dia), modelo || '190')} replace />

  const ir = (y: number, m: string) => { setHecho(null); navegar(rutaAnual(y, m)) }
  const alHacer = (h: Hecho) => { setHecho(h); if (h.tono === 'ok') setVuelta((v) => v + 1) }
  const modelos = datos?.modelos ?? []
  const elegido = modelos.find((m) => m.modelo === modelo) ?? modelos[0] ?? null
  const anoHoy = Number(dia.slice(0, 4))

  return (
    <div className="s-pantalla s-impuestos s-trimestre s-anual">
      <nav aria-label="Migas" className="s-impuestos-migas">
        <Link to={rutaImpuestos()}>Impuestos</Link> › El año {ejercicio}
      </nav>
      <div className="s-trimestre-cabeza">
        <h1 className="s-impuestos-titulo">Los modelos del año</h1>
        <div className="s-trimestre-selector">
          <label className="s-trimestre-ano">
            <span className="cx-oculto">Ejercicio</span>
            <select className="s-control" value={ejercicio} onChange={(e) => ir(Number(e.target.value), modelo)}>
              {[ejercicio - 1, ejercicio, ...(ejercicio < anoHoy ? [ejercicio + 1] : [])].map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <Link className="s-apoyo" to={rutaTrimestre(ejercicio, '4T')}>Ver los trimestres</Link>
        </div>
      </div>

      {error && (
        <Tarjeta titulo="No se han podido leer los modelos del año" tono="falta" accion={<Boton onClick={() => setVuelta((v) => v + 1)}>Volver a intentar</Boton>}>
          <p className="s-apoyo">{error}</p>
        </Tarjeta>
      )}
      {!error && !datos && <Tarjeta titulo="Leyendo los modelos del año…"><p className="s-apoyo">Un momento.</p></Tarjeta>}
      {hecho && <p className={hecho.tono === 'ok' ? 's-impuestos-hecho' : 's-impuestos-fallo'} role={hecho.tono === 'ok' ? 'status' : 'alert'} data-prueba="anual-hecho">{hecho.texto}</p>}

      {datos && (
        <>
          <ul className="s-trimestre-tira" aria-label={`Modelos de ${ejercicio}`}>
            {modelos.map((m) => {
              const t = tarjetaAnual(m, dia, ejercicio, datos.desde)
              return (
                <li key={m.modelo}>
                  <button type="button" className="s-trimestre-tarjeta" aria-pressed={elegido?.modelo === m.modelo} onClick={() => ir(ejercicio, m.modelo)}>
                    <span className="s-trimestre-tarjeta-nombre">{t.titulo}</span>
                    <span className="s-cifra s-trimestre-tarjeta-importe">{t.importe}</span>
                    <Chip tono={t.chip.tono}>{t.chip.texto}</Chip>
                  </button>
                </li>
              )
            })}
            {modelos.length === 0 && <li className="s-apoyo">Esta empresa no tiene modelos anuales en sus impuestos.</li>}
          </ul>
          {elegido && (
            <Cuerpo key={`${elegido.modelo}/${vuelta}`} m={elegido} d={datos} ejercicio={ejercicio} hoy={dia} ampliado={ampliado}
              alAmpliar={() => setAmpliado((a) => !a)} alHacer={alHacer} />
          )}
        </>
      )}
    </div>
  )
}

/** Las tres columnas del modelo elegido. Lo comprobado y los perceptores se leen una vez y los usan las tres. */
function Cuerpo({ m, d: datos, ejercicio, hoy, ampliado, alAmpliar, alHacer }: {
  m: ModeloTrimestre; d: Trimestre; ejercicio: number; hoy: string; ampliado: boolean; alAmpliar: () => void; alHacer: (h: Hecho) => void
}) {
  const decl = m.declaracion
  const [leido, setLeido] = useState<{ checks: Check[]; perceptores: Perceptor190[]; arrendadores: Perceptor180[]; declarados: Declarado347[]; fallo: string | null } | null>(null)
  useEffect(() => {
    if (!decl) return
    let vivo = true
    Promise.all([
      comprobacionesConAviso(decl.id, decl.cuenta),
      m.modelo === '190' ? perceptores190(decl.id, decl.cuenta) : Promise.resolve([] as Perceptor190[]),
      m.modelo === '180' ? perceptores180(decl.id, decl.cuenta) : Promise.resolve([] as Perceptor180[]),
      m.modelo === '347' ? declarados347(decl.id, decl.cuenta) : Promise.resolve([] as Declarado347[]),
    ]).then(([checks, perceptores, arrendadores, declarados]) => { if (vivo) setLeido({ checks, perceptores, arrendadores, declarados, fallo: null }) },
      (e: unknown) => { if (vivo) setLeido({ checks: [], perceptores: [], arrendadores: [], declarados: [], fallo: msg(e) }) })
    return () => { vivo = false }
  }, [decl, m.modelo])
  return (
    <div className={`s-trimestre-cuerpo${ampliado ? ' s-trimestre-cuerpo--ampliado' : ''}`} data-prueba="cuerpo">
      <div className="s-trimestre-col s-trimestre-col-izq">
        <Ficha m={m} d={datos} ejercicio={ejercicio} hoy={hoy} checks={decl ? leido?.checks ?? null : []} alHacer={alHacer} />
      </div>
      <div className="s-trimestre-col s-trimestre-col-centro">
        {decl?.justificante_pdf
          ? <VisorJustificante ruta={decl.justificante_pdf} nombre={`justificante-${m.modelo}-${ejercicio}.pdf`} titulo={`${m.modelo} · ${ejercicio}`} ampliado={ampliado} alAmpliar={alAmpliar} />
          : m.modelo === '180' && decl && decl.estado !== 'pending'
            ? <Arrendadores companyId={datos.empresa.id} ejercicio={ejercicio} arrendadores={leido?.arrendadores ?? null}
                editable={datos.puede_gestionar && !estaPresentada(decl.estado)} alHacer={alHacer} />
            : <Centro m={m} ejercicio={ejercicio} perceptores={leido?.perceptores ?? null} declarados={leido?.declarados ?? null} />}
      </div>
      <div className="s-trimestre-col s-trimestre-col-der">
        <Comprobado m={m} checks={leido?.checks ?? null} fallo={leido?.fallo ?? null} alHacer={alHacer} />
      </div>
    </div>
  )
}

/** La izquierda: el modelo, su plazo o cuándo se presentó, sus casillas en palabras y lo que se hace con él. */
function Ficha({ m, d: datos, ejercicio, hoy, checks, alHacer }: {
  m: ModeloTrimestre; d: Trimestre; ejercicio: number; hoy: string; checks: Check[] | null; alHacer: (h: Hecho) => void
}) {
  const d = m.declaracion
  const t = tarjetaAnual(m, hoy, ejercicio, datos.desde)
  const presentada = !!d && estaPresentada(d.estado)
  const casillas = useMemo(() => (d?.casillas ?? []).filter((c) => c.valor !== null || c.texto), [d])
  const presentador = d ? presentadorEnPalabras(d.presentador, datos.empresa.nif) : null
  const falta = queFaltaAnual(m)
  const gestiona = datos.puede_gestionar
  return (
    <section className="s-tarjeta s-trimestre-ficha" aria-labelledby="ficha-titulo" data-prueba="ficha-modelo">
      <div className="s-trimestre-ficha-cabeza">
        <h2 id="ficha-titulo" className="s-trimestre-ficha-titulo">{t.titulo} · {ejercicio}</h2>
        <Chip tono={t.chip.tono}>{t.chip.texto}</Chip>
      </div>
      <dl className="s-trimestre-dl">
        <dt>Qué es</dt><dd>{m.nombre}. Es informativo: no se paga.</dd>
        {presentada && d ? (
          <>
            <dt>Presentado</dt><dd>{d.presentada ? fechaLarga(d.presentada.slice(0, 10)) : '—'}{d.por === 'outside' ? ' · fuera de Sumied' : ''}</dd>
            <dt>CSV</dt><dd className="s-impuestos-csv">{d.csv ?? '—'}</dd>
            {d.justificante && <><dt>Justificante</dt><dd className="s-cifra">nº {d.justificante}</dd></>}
            {presentador && <><dt>Presentador</dt><dd>{presentador}</dd></>}
          </>
        ) : (
          <><dt>Plazo</dt><dd>{m.presentacion ? `hasta el ${fechaLarga(m.presentacion)}` : '—'}</dd></>
        )}
      </dl>
      {presentada && <p className="s-apoyo" data-prueba="candado">🔒 Presentado: ya no se recalcula.</p>}
      {!presentada && gestiona && <Preparar m={m} d={datos} ejercicio={ejercicio} checks={checks} alHacer={alHacer} />}
      {!presentada && !gestiona && <p className="s-apoyo">Lo calcula y lo apunta un administrador o encargado de la empresa.</p>}
      {!presentada && !CALCULA_SUMIED.has(m.modelo) && <p className="s-apoyo">{falta.texto}</p>}
      {casillas.length > 0 && <TablaCasillas m={m} casillas={casillas} resultado={undefined} />}
    </section>
  )
}

/** Calcular, revisar, el fichero y «ya lo presenté fuera». Cada botón dice lo que ha hecho. */
function Preparar({ m, d: datos, ejercicio, checks, alHacer }: { m: ModeloTrimestre; d: Trimestre; ejercicio: number; checks: Check[] | null; alHacer: (h: Hecho) => void }) {
  const d = m.declaracion
  const [fuera, setFuera] = useState(false)
  const calcula = CALCULA_SUMIED.has(m.modelo)
  const calcular = async () => {
    try {
      if (m.modelo === '390') {
        const c = await calcular390(datos.empresa.id, ejercicio)
        const cosas = [c.errores ? `${c.errores} ${c.errores === 1 ? 'cosa' : 'cosas'} por resolver` : null, c.avisos ? `${c.avisos} ${c.avisos === 1 ? 'aviso' : 'avisos'}` : null].filter(Boolean)
        alHacer({ tono: 'ok', texto: `Calculado el 390 de ${ejercicio}: resultado ${eurosExactos(c.casillas['86'] ?? 0)}, devengado ${eurosExactos(c.casillas['34'] ?? 0)} y deducible ${eurosExactos(c.casillas['64'] ?? 0)}${cosas.length ? `; ${cosas.join(' y ')} en «Lo comprobado»` : ', y todo cuadra'}.` })
        return
      }
      if (m.modelo === '347') {
        const c = await calcular347(datos.empresa.id, ejercicio)
        const cosas = [c.errores ? `${c.errores} ${c.errores === 1 ? 'cosa' : 'cosas'} por resolver` : null, c.avisos ? `${c.avisos} ${c.avisos === 1 ? 'aviso' : 'avisos'}` : null].filter(Boolean)
        alHacer({ tono: 'ok', texto: `Calculado el 347 de ${ejercicio}: ${c.declarados} ${c.declarados === 1 ? 'declarado' : 'declarados'} por ${eurosExactos(c.casillas['02'] ?? 0)}; ${c.fuera_por_retencion} ${c.fuera_por_retencion === 1 ? 'tercero fuera' : 'terceros fuera'} por llevar retención${cosas.length ? `; ${cosas.join(' y ')} en «Lo comprobado»` : ', y todo cuadra'}.` })
        return
      }
      const c = await (m.modelo === '180' ? calcular180 : calcular190)(datos.empresa.id, ejercicio)
      const cosas = [c.errores ? `${c.errores} ${c.errores === 1 ? 'cosa' : 'cosas'} por resolver` : null, c.avisos ? `${c.avisos} ${c.avisos === 1 ? 'aviso' : 'avisos'}` : null].filter(Boolean)
      const quien = m.modelo === '180' ? (c.perceptores === 1 ? 'arrendador' : 'arrendadores') : (c.perceptores === 1 ? 'línea de perceptor' : 'líneas de perceptor')
      alHacer({ tono: 'ok', texto: `Calculado el ${m.modelo} de ${ejercicio}: ${c.perceptores} ${quien} y ${eurosExactos(c.casillas['03'] ?? 0)} retenidos${cosas.length ? `; ${cosas.join(' y ')} en «Lo comprobado»` : ', y todo cuadra'}.` })
    } catch (e) { alHacer({ tono: 'falta', texto: `No se ha calculado el ${m.modelo} de ${ejercicio}: ${msg(e)}` }) }
  }
  const noFichero = calcula ? porQueNoFichero(m, checks) : null
  const errores = (checks ?? []).filter((c) => c.resultado === 'error').length
  const bajar = async () => {
    const s = await hacienda(m.modelo === '390' ? 'fichero_390' : m.modelo === '347' ? 'fichero_347' : m.modelo === '180' ? 'fichero_180' : 'fichero_190', { declaracion: d!.id })
    if (!s.ok) { alHacer({ tono: 'falta', texto: `No se ha descargado: ${s.mensaje}` }); return }
    const texto = String(s.fichero ?? '')
    const bytes = Uint8Array.from(texto, (ch) => ch.charCodeAt(0) & 0xff) // ISO-8859-1, como pide el anexo
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'text/plain;charset=iso-8859-1' }))
    a.download = String(s.nombre ?? `${m.modelo}_${ejercicio}.txt`)
    a.click()
    URL.revokeObjectURL(a.href)
    alHacer({ tono: 'ok', texto: `Descargado ${a.download}: ${s.mensaje}` })
  }
  return (
    <section className="s-trimestre-preparar" aria-label={`Preparar el ${m.modelo}`} data-prueba="preparar">
      {calcula && (!d || d.estado === 'pending') && (
        <>
          <p className="s-apoyo">{queFaltaAnual(m).texto}</p>
          <p><BotonCalcular texto={`Calcular el ${m.modelo} de ${ejercicio}`} alCalcular={calcular} /></p>
        </>
      )}
      {calcula && d && d.estado === 'draft' && (
        <div className="s-impuestos-fila-botones">
          {d.resultado !== null && errores === 0 && checks && (
            <BotonCalcular texto="Revisado: pasar a presentar" alCalcular={async () => {
              try {
                const r = await revisarDeclaracion(d.id) as { mensaje?: string }
                const dicho = (r?.mensaje ?? 'Revisado.').replace(/Quedan 1 avisos sin dar por buenos/, 'Queda 1 aviso sin dar por bueno')
                alHacer({ tono: 'ok', texto: `${dicho} El ${m.modelo} de ${ejercicio} queda listo para presentar.` })
              } catch (e) { alHacer({ tono: 'falta', texto: `No se ha dado por revisado: ${msg(e)}` }) }
            }} />
          )}
          <BotonCalcular variante="enlace" texto="Volver a calcular con lo que hay ahora en el diario" alCalcular={calcular} />
        </div>
      )}
      {calcula && d && d.estado === 'reviewed' && (
        <div className="s-trimestre-listo">
          <p className="s-trimestre-ok">✓ Revisado: listo para presentar.</p>
          {m.modelo === '390'
            ? <PresentarDirecto modelo="390" declaracion={d.id} empresa={datos.empresa.id} nombre={datos.empresa.nombre} ejercicio={ejercicio} periodo="0A" resultado={d.resultado} importe={d.importe}
                textoImporte={`${eurosExactos(d.casillas.find((c) => c.casilla === '86')?.valor ?? 0)} de resultado del año: es un resumen, no se paga`} hoy={hoy()} domiciliado={null} falta={noFichero} pago="No se paga: es el resumen de los 303 del año." alHacer={alHacer} />
            : <p className="s-apoyo">Presentar el {m.modelo} desde Sumied todavía no se puede. Baja el fichero, preséntalo fuera y apúntalo aquí con su CSV.</p>}
          <BotonCalcular variante="enlace" texto="Volver a calcular (vuelve a borrador)" alCalcular={calcular} />
        </div>
      )}
      {calcula && d && d.estado !== 'pending' && (
        <div className="s-impuestos-fila-botones">
          <BotonCalcular variante="secundario" texto="Descargar el fichero oficial" alCalcular={bajar} />
          {noFichero && <p className="s-impuestos-porque-no" role="note" data-prueba="por-que-no-fichero">{noFichero}</p>}
        </div>
      )}
      {!fuera && <p><Boton variante="enlace" onClick={() => setFuera(true)}>Ya lo presenté fuera · pegar CSV</Boton></p>}
      {fuera && <Fuera companyId={datos.empresa.id} modelo={m.modelo} ejercicio={ejercicio} alCerrar={() => setFuera(false)} alHacer={alHacer} />}
    </section>
  )
}

/** «Ya lo presenté fuera»: el CSV, la fecha y, si se tiene, el número de justificante. */
function Fuera({ companyId, modelo, ejercicio, alCerrar, alHacer }: { companyId: string; modelo: string; ejercicio: number; alCerrar: () => void; alHacer: (h: Hecho) => void }) {
  const [csv, setCsv] = useState('')
  const [fecha, setFecha] = useState('')
  const [justificante, setJustificante] = useState('')
  const [haciendo, setHaciendo] = useState(false)
  const limpio = csv.replace(/\s/g, '').toUpperCase()
  const csvVale = /^[A-Z0-9]{16}$/.test(limpio)
  return (
    <form className="s-trimestre-perceptores" data-prueba="fuera" onSubmit={async (e) => {
      e.preventDefault()
      if (!csvVale || !fecha) return
      setHaciendo(true)
      try {
        const r = await informativaFuera(companyId, modelo, ejercicio, limpio, fecha, justificante.trim() || null)
        alHacer({ tono: 'ok', texto: r.mensaje })
      } catch (x) { alHacer({ tono: 'falta', texto: `No se ha apuntado: ${msg(x)}` }) } finally { setHaciendo(false) }
    }}>
      <p className="s-trimestre-perceptores-titulo">Ya presenté el {modelo} de {ejercicio} fuera de Sumied</p>
      <p className="s-apoyo">Con el CSV del justificante queda apuntado como presentado y ya no se recalcula.</p>
      <div className="s-trimestre-perceptores-campos">
        <Campo etiqueta="CSV del justificante" error={csv && !csvVale ? '16 letras y números, como lo da Hacienda.' : null}>
          {(p) => <input {...p} className="s-control" autoComplete="off" value={csv} onChange={(e) => setCsv(e.target.value)} />}
        </Campo>
        <Campo etiqueta="Fecha de presentación">
          {(p) => <input {...p} type="date" className="s-control" value={fecha} onChange={(e) => setFecha(e.target.value)} />}
        </Campo>
        <Campo etiqueta="Número de justificante" ayuda="Si lo tienes a mano.">
          {(p) => <input {...p} className="s-control s-cifra" inputMode="numeric" value={justificante} onChange={(e) => setJustificante(e.target.value)} />}
        </Campo>
      </div>
      <div className="s-impuestos-fila-botones">
        <Boton type="submit" variante="principal" disabled={haciendo || !csvVale || !fecha}>{haciendo ? 'Guardando…' : 'Apuntar como presentado'}</Boton>
        <Boton variante="enlace" onClick={alCerrar}>Cancelar</Boton>
      </div>
    </form>
  )
}

/** ANU1a · Las casillas del 390 calculado, por apartados, con el nombre del modelo. Se ven todas las que tienen algo. */
const APARTADOS_390: readonly { titulo: string; casillas: readonly [string, string][] }[] = [
  { titulo: 'IVA devengado', casillas: [['700', 'Base 0 %'], ['01', 'Base 4 %'], ['02', 'Cuota 4 %'], ['03', 'Base 10 %'], ['04', 'Cuota 10 %'], ['05', 'Base 21 %'], ['06', 'Cuota 21 %'],
    ['551', 'Adq. intracomunitarias de servicios · base 21 %'], ['552', 'Adq. intracomunitarias de servicios · cuota 21 %'], ['27', 'Otras inversiones del sujeto pasivo · base'],
    ['28', 'Otras inversiones del sujeto pasivo · cuota'],
    // REQ2 · El recargo de equivalencia de las ventas a minoristas en recargo.
    ['35', 'Recargo 0,5 % · base'], ['36', 'Recargo 0,5 % · cuota'], ['599', 'Recargo 1,4 % · base'], ['600', 'Recargo 1,4 % · cuota'],
    ['601', 'Recargo 5,2 % · base'], ['602', 'Recargo 5,2 % · cuota'], ['41', 'Recargo 1,75 % · base'], ['42', 'Recargo 1,75 % · cuota'], ['33', 'Total bases'], ['34', 'Total cuotas devengadas'], ['47', 'Total cuotas y recargo']] },
  { titulo: 'IVA deducible', casillas: [['603', 'Interiores corrientes · base 10 %'], ['604', 'Interiores corrientes · cuota 10 %'], ['605', 'Interiores corrientes · base 21 %'],
    ['606', 'Interiores corrientes · cuota 21 %'], ['48', 'Total bases interiores corrientes'], ['49', 'Total cuotas interiores corrientes'], ['613', 'Bienes de inversión · base 21 %'],
    ['614', 'Bienes de inversión · cuota 21 %'], ['50', 'Total bases bienes de inversión'], ['51', 'Total cuotas bienes de inversión'], ['597', 'Adq. intracomunitarias de servicios · base'],
    ['598', 'Adq. intracomunitarias de servicios · cuota'], ['64', 'Suma de deducciones']] },
  { titulo: 'Resultado', casillas: [['65', 'Resultado régimen general'], ['84', 'Suma de resultados'], ['86', 'Resultado de la liquidación'], ['95', 'Total a ingresar en los 303 del año'],
    ['97', 'A compensar (último periodo)'], ['98', 'A devolver (último periodo)']] },
  { titulo: 'Volumen de operaciones', casillas: [['99', 'Operaciones en régimen general'], ['103', 'Entregas intracomunitarias'], ['104', 'Exportaciones y exentas con derecho a deducción'],
    ['110', 'No sujetas por localización'], ['125', 'Con inversión del sujeto pasivo'], ['108', 'Total volumen de operaciones']] },
  // CAJ1 · Informativas: las facturas del año de un proveedor en criterio de caja (se deducen al pagarlas, arriba).
  { titulo: 'Operaciones específicas', casillas: [['656', 'Compras a proveedores en criterio de caja · base'], ['657', 'Compras a proveedores en criterio de caja · cuota']] },
]

function Centro390({ m, ejercicio }: { m: ModeloTrimestre; ejercicio: number }) {
  const valor = new Map((m.declaracion?.casillas ?? []).map((c) => [c.casilla, c.valor] as const))
  return (
    <section className="s-tarjeta s-trimestre-derecha" aria-labelledby="derecha-titulo" data-prueba="casillas-390">
      <div className="s-trimestre-derecha-cabeza">
        <h2 id="derecha-titulo" className="s-trimestre-derecha-titulo">Las casillas del 390 de {ejercicio}</h2>
        <span className="s-apoyo">De los apuntes del año, por tramo de I.V.A.</span>
      </div>
      {APARTADOS_390.map((ap) => {
        const filas = ap.casillas.filter(([k]) => valor.get(k) !== undefined && valor.get(k) !== null)
        if (filas.length === 0) return null
        return (
          <div key={ap.titulo}>
            <h3 className="s-trimestre-cartera-titulo">{ap.titulo}</h3>
            <table className="s-trimestre-casillas" aria-label={ap.titulo}>
              <tbody>
                {filas.map(([k, nombre]) => (
                  <tr key={k}><th scope="row">[{k}] {nombre}</th><td>{eurosExactos(valor.get(k) ?? 0)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      })}
    </section>
  )
}

/** ANU1c · El centro del 347: cada declarado con su total y sus trimestres; lo que tenga algo que corregir, arriba. */
function Declarados347Centro({ ejercicio, declarados }: { ejercicio: number; declarados: Declarado347[] | null }) {
  const filas = declaradosEnOrden(declarados ?? [])
  const con = filas.filter((p) => p.falta.length > 0).length
  return (
    <section className="s-tarjeta s-trimestre-derecha" aria-labelledby="derecha-titulo" data-prueba="declarados-347">
      <div className="s-trimestre-derecha-cabeza">
        <h2 id="derecha-titulo" className="s-trimestre-derecha-titulo">Los declarados del 347 de {ejercicio}</h2>
        <span className="s-apoyo">{declarados === null ? 'Leyendo…' : `${filas.length} ${filas.length === 1 ? 'declarado' : 'declarados'}${con ? ` · ${con} con algo que corregir, arriba` : ''}`}</span>
      </div>
      {declarados !== null && filas.length === 0 && <p className="s-apoyo">Ningún tercero pasa de 3.005,06 € en el año.</p>}
      {filas.length > 0 && (
        <table className="s-trimestre-casillas s-anual-perceptores" aria-label="Declarados del 347">
          <thead><tr><th scope="col">Quién</th><th scope="col" className="s-tabla-cifra">Año</th><th scope="col" className="s-tabla-cifra">1T</th><th scope="col" className="s-tabla-cifra">2T</th><th scope="col" className="s-tabla-cifra">3T</th><th scope="col" className="s-tabla-cifra">4T</th></tr></thead>
          <tbody>{filas.map((p, i) => (
            <tr key={`${p.clave}/${p.nif ?? ''}/${i}`} data-falta={p.falta.length ? 'si' : undefined}>
              <td>
                <strong>{p.nombre ?? 'Sin nombre'}</strong>
                <span className="s-tabla-apoyo">{p.nif ?? 'sin NIF'}{p.provincia ? ` · provincia ${p.provincia}` : ''}</span>
                <span className="s-tabla-apoyo">{p.clave} · {claveDel347(p.clave)} · {p.facturas} {p.facturas === 1 ? 'factura' : 'facturas'}</span>
                {p.falta.length > 0 && <span className="s-impuestos-aviso">! {p.falta.join(', ')}</span>}
              </td>
              <td className="s-tabla-cifra s-cifra">{eurosExactos(p.importe)}</td>
              <td className="s-tabla-cifra s-cifra">{eurosExactos(p.t1)}</td>
              <td className="s-tabla-cifra s-cifra">{eurosExactos(p.t2)}</td>
              <td className="s-tabla-cifra s-cifra">{eurosExactos(p.t3)}</td>
              <td className="s-tabla-cifra s-cifra">{eurosExactos(p.t4)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </section>
  )
}

/** El centro sin justificante: en el 190, sus perceptores (lo que irá en el fichero); en los demás, qué falta. */
function Centro({ m, ejercicio, perceptores, declarados }: { m: ModeloTrimestre; ejercicio: number; perceptores: Perceptor190[] | null; declarados: Declarado347[] | null }) {
  const d = m.declaracion
  if (m.modelo === '347' && d && d.estado !== 'pending') return <Declarados347Centro ejercicio={ejercicio} declarados={declarados} />
  if (m.modelo === '390' && d && d.estado !== 'pending') return <Centro390 m={m} ejercicio={ejercicio} />
  if (m.modelo !== '190' || !d || d.estado === 'pending') {
    const f = queFaltaAnual(m)
    return (
      <section className="s-tarjeta s-trimestre-derecha s-trimestre-falta" aria-labelledby="derecha-titulo" data-prueba="que-falta">
        <h2 id="derecha-titulo" className="s-trimestre-derecha-titulo">{estaPresentada(d?.estado) ? 'Presentado fuera, sin el PDF' : f.titulo}</h2>
        <p className="s-apoyo">{estaPresentada(d?.estado) ? `Está apuntado con su CSV. El PDF del justificante de los anuales aún no se lee en Sumied.` : f.texto}</p>
      </section>
    )
  }
  const filas = perceptoresEnOrden(perceptores ?? [])
  const con = filas.filter((p) => p.falta.length > 0).length
  return (
    <section className="s-tarjeta s-trimestre-derecha" aria-labelledby="derecha-titulo" data-prueba="perceptores-190">
      <div className="s-trimestre-derecha-cabeza">
        <h2 id="derecha-titulo" className="s-trimestre-derecha-titulo">Los perceptores del {ejercicio}</h2>
        <span className="s-apoyo">{perceptores === null ? 'Leyendo…' : `${filas.length} ${filas.length === 1 ? 'línea' : 'líneas'}${con ? ` · ${con} con algo que corregir, arriba` : ''}`}</span>
      </div>
      {perceptores !== null && filas.length === 0 && <p className="s-apoyo">En el año no hay nada retenido a nadie.</p>}
      {filas.length > 0 && (
        <table className="s-trimestre-casillas s-anual-perceptores" aria-label="Perceptores del 190">
          <thead><tr><th scope="col">Quién</th><th scope="col" className="s-tabla-cifra">Pagado</th><th scope="col" className="s-tabla-cifra">Retenido</th></tr></thead>
          <tbody>{filas.map((p, i) => (
            <tr key={`${p.clave}/${p.nif ?? ''}/${i}`} data-falta={p.falta.length ? 'si' : undefined}>
              <td>
                {p.sin_trabajador ? <strong>{sinTrabajadorEnPalabras(p).titulo}</strong> : <strong>{p.nombre ?? 'Sin nombre'}</strong>}
                <span className="s-tabla-apoyo">{p.sin_trabajador ? sinTrabajadorEnPalabras(p).apoyo : `${p.nif ?? 'sin NIF'}${p.provincia ? ` · provincia ${p.provincia}` : ''}`}</span>
                <span className="s-tabla-apoyo">Clave {p.clave}{p.subclave ? `.${p.subclave}` : ''} · {claveEnPalabras(p.clave, p.subclave)}</span>
                {p.falta.length > 0 && <span className="s-impuestos-aviso">! {p.falta.join(', ')}</span>}
              </td>
              <td className="s-tabla-cifra s-cifra">{eurosExactos(p.integra)}</td>
              <td className="s-tabla-cifra s-cifra">{eurosExactos(p.retenciones)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </section>
  )
}

/** El centro del 180: cada arrendador con lo pagado, el porcentaje, lo retenido y su local (o el formulario para ponerlo). */
function Arrendadores({ companyId, ejercicio, arrendadores, editable, alHacer }: {
  companyId: string; ejercicio: number; arrendadores: Perceptor180[] | null; editable: boolean; alHacer: (h: Hecho) => void
}) {
  const [editando, setEditando] = useState<string | null>(null)
  const filas = arrendadoresEnOrden(arrendadores ?? [])
  const con = filas.filter((p) => p.falta.length > 0).length
  return (
    <section className="s-tarjeta s-trimestre-derecha" aria-labelledby="derecha-titulo" data-prueba="arrendadores-180">
      <div className="s-trimestre-derecha-cabeza">
        <h2 id="derecha-titulo" className="s-trimestre-derecha-titulo">Los arrendadores del {ejercicio}</h2>
        <span className="s-apoyo">{arrendadores === null ? 'Leyendo…' : `${filas.length} ${filas.length === 1 ? 'arrendador' : 'arrendadores'}${con ? ` · ${con} con algo que corregir, arriba` : ''}`}</span>
      </div>
      {arrendadores !== null && filas.length === 0 && <p className="s-apoyo">En el año no hay ningún alquiler con retención.</p>}
      {filas.length > 0 && (
        <div className="s-anual-tabla">
        <table className="s-trimestre-casillas s-anual-perceptores" aria-label="Arrendadores del 180">
          <thead><tr><th scope="col">Quién y el local</th><th scope="col" className="s-tabla-cifra">Pagado</th><th scope="col" className="s-tabla-cifra">Retenido</th></tr></thead>
          <tbody>{filas.map((p, i) => {
            const clave = p.proveedor ?? p.perceptor ?? String(i)
            return (
              <tr key={clave} data-falta={p.falta.length ? 'si' : undefined}>
                <td>
                  <strong>{p.nombre ?? 'Sin nombre'}</strong>
                  <span className="s-tabla-apoyo">{p.nif ?? 'sin NIF'}{p.provincia ? ` · provincia ${p.provincia}` : ''}</span>
                  {p.inmueble
                    ? <span className="s-tabla-apoyo" data-prueba="local">Local: {inmuebleEnPalabras(p.inmueble)}</span>
                    : <span className="s-tabla-apoyo">El 180 lleva el local alquilado: su referencia catastral y su dirección.</span>}
                  {p.falta.length > 0 && <span className="s-impuestos-aviso">! {p.falta.join(', ')}</span>}
                  {editable && p.proveedor && editando !== clave && (
                    <Boton variante="enlace" onClick={() => setEditando(clave)}>{p.inmueble ? 'Cambiar el local' : 'Poner el local'}</Boton>
                  )}
                  {editable && !p.proveedor && <span className="s-tabla-apoyo">Sin ficha de proveedor: enlaza su subcuenta a su ficha para poner el local.</span>}
                </td>
                <td className="s-tabla-cifra s-cifra">{eurosExactos(p.base)}</td>
                <td className="s-tabla-cifra s-cifra">{eurosExactos(p.retenciones)}<span className="s-tabla-apoyo">al {porcentajeEnPalabras(p.porcentaje)}</span></td>
              </tr>
            )
          })}</tbody>
        </table>
        </div>
      )}
      {/* El formulario, debajo de la tabla y a todo el ancho: en el móvil no cabe en una celda. */}
      {filas.filter((p) => p.proveedor && (p.proveedor ?? p.perceptor) === editando).map((p) => (
        <FormInmueble key={p.proveedor} companyId={companyId} proveedor={p.proveedor!} nombre={p.nombre} actual={p.inmueble} alCerrar={() => setEditando(null)} alHacer={alHacer} />
      ))}
    </section>
  )
}

const SITUACIONES: { valor: Inmueble180['situacion']; texto: string }[] = [
  { valor: '1', texto: 'Con referencia catastral (fuera del País Vasco y Navarra)' },
  { valor: '2', texto: 'Con referencia catastral, en el País Vasco' },
  { valor: '3', texto: 'Con referencia catastral, en Navarra' },
  { valor: '4', texto: 'Sin referencia catastral' },
]

/** El local alquilado de un arrendador, con lo que pide el anexo VI. Lo comprueba la base al guardar, y dice qué ha guardado. */
function FormInmueble({ companyId, proveedor, nombre, actual, alCerrar, alHacer }: {
  companyId: string; proveedor: string; nombre: string | null; actual: Inmueble180 | null; alCerrar: () => void; alHacer: (h: Hecho) => void
}) {
  const [i, setI] = useState<Partial<Inmueble180>>(actual ?? { situacion: '1' })
  const [haciendo, setHaciendo] = useState(false)
  const falta = faltaEnInmueble(i)
  const poner = (k: keyof Inmueble180) => (e: { target: { value: string } }) => setI((x) => ({ ...x, [k]: e.target.value }))
  const texto = (k: keyof Inmueble180, etiqueta: string, ayuda?: string, modo?: 'numeric') => (
    <Campo etiqueta={etiqueta} ayuda={ayuda}>
      {(p) => <input {...p} className="s-control" inputMode={modo} autoComplete="off" value={String(i[k] ?? '')} onChange={poner(k)} />}
    </Campo>
  )
  return (
    <form className="s-trimestre-perceptores" data-prueba="form-inmueble" onSubmit={async (e) => {
      e.preventDefault()
      if (falta.length) return
      setHaciendo(true)
      try {
        const r = await ponerInmueble180(companyId, proveedor, { ...i, catastral: i.situacion === '4' ? null : i.catastral ?? null })
        alHacer({ tono: 'ok', texto: r.mensaje })
      } catch (x) { alHacer({ tono: 'falta', texto: `No se ha guardado el local: ${msg(x)}` }) } finally { setHaciendo(false) }
    }}>
      <p className="s-trimestre-perceptores-titulo">El local alquilado a {nombre ?? 'este arrendador'}</p>
      <div className="s-trimestre-perceptores-campos">
        <Campo etiqueta="Situación">
          {(p) => (
            <select {...p} className="s-control" value={i.situacion ?? ''} onChange={poner('situacion')}>
              {SITUACIONES.map((s) => <option key={s.valor} value={s.valor}>{s.texto}</option>)}
            </select>
          )}
        </Campo>
        {i.situacion !== '4' && texto('catastral', 'Referencia catastral', '20 letras y cifras, como en el recibo del IBI.')}
        {texto('tipo_via', 'Tipo de vía', 'CL, AV, PZ…')}
        {texto('nombre_via', 'Calle')}
        {texto('numero', 'Número')}
        {texto('planta', 'Planta')}
        {texto('puerta', 'Puerta')}
        {texto('cp', 'Código postal', undefined, 'numeric')}
        {texto('municipio', 'Municipio')}
        {texto('provincia', 'Provincia', 'Dos cifras: 28 es Madrid.', 'numeric')}
        {texto('codigo_municipio', 'Código de municipio del INE', 'Cinco cifras, si lo sabes.', 'numeric')}
      </div>
      {falta.length > 0 && <p className="s-impuestos-porque-no" role="note">Falta {falta.join(', ')}.</p>}
      <div className="s-impuestos-fila-botones">
        <Boton type="submit" variante="principal" disabled={haciendo || falta.length > 0}>{haciendo ? 'Guardando…' : 'Guardar el local'}</Boton>
        <Boton variante="enlace" onClick={alCerrar}>Cancelar</Boton>
      </div>
    </form>
  )
}

/** Lo comprobado: cada aviso con lo que lo causa (el asiento o el perceptor), y «Dar por bueno» en los avisos. */
function Comprobado({ m, checks, fallo, alHacer }: { m: ModeloTrimestre; checks: Check[] | null; fallo: string | null; alHacer: (h: Hecho) => void }) {
  const decl = m.declaracion
  const orden = { error: 0, warning: 1, ok: 2 } as const
  const lista = [...(checks ?? [])].sort((a, b) => orden[a.resultado] - orden[b.resultado])
  return (
    <section className="s-tarjeta s-trimestre-comprobado" aria-labelledby="comp-titulo" data-prueba="comprobado">
      <h3 id="comp-titulo" className="s-trimestre-cartera-titulo">Lo comprobado</h3>
      {!decl && <p className="s-apoyo">{m.modelo === '180'
        ? 'Al calcularlo, Sumied comprueba que suma lo mismo que los 115 del año y que cada arrendador tiene su NIF, su provincia y su local.'
        : m.modelo === '347' ? 'Al calcularlo, Sumied comprueba que cada declarado tiene su NIF y su provincia, que los trimestres suman el año, y dice cuánto queda fuera por llevar retención.'
        : m.modelo === '390' ? 'Al calcularlo, Sumied comprueba que su resultado es la suma de los 303 presentados, que están presentados todos, y cuenta lo que quedó fuera por llegar después.'
        : CALCULA_SUMIED.has(m.modelo) ? 'Al calcularlo, Sumied comprueba que suma lo mismo que los 111 del año y que cada perceptor tiene su NIF y su provincia.' : `Del ${m.modelo} no hay comprobaciones todavía.`}</p>}
      {decl && !checks && !fallo && <p className="s-apoyo">Leyendo…</p>}
      {fallo && <p className="s-impuestos-fallo" role="alert">{fallo}</p>}
      {lista.length > 0 && (
        <ul className="s-trimestre-checks" aria-label="Lo que comprobó Sumied al calcularlo">
          {lista.map((c) => <li key={c.id} data-resultado={c.resultado}><Aviso c={c} presentada={estaPresentada(decl?.estado)} alHacer={alHacer} /></li>)}
        </ul>
      )}
    </section>
  )
}

type Asiento = { asiento: string; fecha: string; serie: number | null; numero: number | null }

/** Un aviso: su frase, lo que lo causa con enlace, y «Dar por bueno» si es un aviso (no un error). */
function Aviso({ c, presentada, alHacer }: { c: Check; presentada: boolean; alHacer: (h: Hecho) => void }) {
  const [motivo, setMotivo] = useState('')
  const [abierto, setAbierto] = useState(false)
  const det = c.detalle ?? {}
  const asientos: Asiento[] = [
    ...((det.asientos as Asiento[] | undefined) ?? []),
    ...(((det.lineas as { asientos?: Asiento[] }[] | undefined) ?? []).flatMap((l) => l.asientos ?? [])),
  ]
  const perceptores = ((det.perceptores as Perceptor190[] | undefined) ?? [])
  // El cuadre por periodos: el 190 contra los 111 y el 180 contra los 115.
  const de = c.clave === 'sum_115_vs_180' ? '115' : '111'
  const periodos = c.clave === 'sum_111_vs_190' || c.clave === 'sum_115_vs_180'
    ? ((det.periodos as Record<string, unknown>[] | undefined) ?? []).map((p) => ({
        periodo: String(p.periodo), declaracion: (p.declaracion as string | null) ?? null,
        base_111: Number(p[`base_${de}`] ?? 0), retenido_111: Number(p[`retenido_${de}`] ?? 0),
        base_diario: Number(p.base_diario ?? 0), retenido_diario: Number(p.retenido_diario ?? 0),
      }))
    : []
  const casa = (a: number, b: number) => Math.abs(a - b) < 0.005
  return (
    <>
      {c.resultado === 'ok' ? '✓ ' : '! '}{c.titulo}
      {c.aceptado && <span className="s-tabla-apoyo">Dado por bueno: {c.motivo}</span>}
      {c.resultado !== 'ok' && perceptores.length > 0 && (
        <ul className="s-anual-causa">{perceptores.map((p, i) => <li key={i}>{p.nombre ?? 'Sin nombre'} · {p.nif ?? 'sin NIF'}{p.clave === 'G' || c.clave === 'payees_180_nif' || c.clave === 'payees_180_province' ? ' · corrígelo en su ficha de proveedor' : c.clave === 'lease_180' ? ' · pon su local en su fila, en el centro' : ''}</li>)}</ul>
      )}
      {c.resultado !== 'ok' && asientos.length > 0 && (
        <ul className="s-anual-causa">{asientos.slice(0, 12).map((a) => (
          <li key={a.asiento}><Link to={rutaAsiento(a.asiento)}>Asiento {a.serie ?? ''}/{a.numero ?? ''} · {fechaLarga(a.fecha)}</Link></li>
        ))}{asientos.length > 12 && <li className="s-apoyo">y {asientos.length - 12} más</li>}</ul>
      )}
      {c.resultado === 'warning' && periodos.length > 0 && (
        <table className="s-trimestre-cuadre" aria-label={`El ${de === '115' ? '180' : '190'} y los ${de}`}>
          <thead><tr><th scope="col">Periodo</th><th scope="col" className="s-tabla-cifra">El {de}</th><th scope="col" className="s-tabla-cifra">El diario</th></tr></thead>
          <tbody>{periodos.map((p) => {
            const vacio = !p.declaracion && casa(p.base_diario, 0) && casa(p.retenido_diario, 0)
            const bien = vacio || (!!p.declaracion && casa(p.base_111, p.base_diario) && casa(p.retenido_111, p.retenido_diario))
            return (
              <tr key={p.periodo} data-casa={bien ? 'si' : 'no'}>
                <th scope="row">{bien ? '✓ ' : '! '}{p.periodo}{p.declaracion ? '' : ` · sin ${de}`}</th>
                <td className="s-tabla-cifra s-cifra">{p.declaracion ? <>{eurosExactos(p.retenido_111)}<span className="s-tabla-apoyo">base {eurosExactos(p.base_111)}</span></> : '—'}</td>
                <td className="s-tabla-cifra s-cifra">{eurosExactos(p.retenido_diario)}<span className="s-tabla-apoyo">base {eurosExactos(p.base_diario)}</span></td>
              </tr>
            )
          })}</tbody>
        </table>
      )}
      {c.resultado === 'warning' && !c.aceptado && !presentada && (abierto ? (
        <form className="s-impuestos-fila-botones" onSubmit={async (e) => {
          e.preventDefault()
          try { const r = await aceptarAviso(c.id, motivo.trim()) as { mensaje?: string }; alHacer({ tono: 'ok', texto: r?.mensaje ?? 'Dado por bueno.' }) } catch (x) { alHacer({ tono: 'falta', texto: `No se ha dado por bueno: ${msg(x)}` }) }
        }}>
          <Campo etiqueta="Por qué está bien">{(p) => <input {...p} className="s-control" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
          <Boton type="submit" disabled={!motivo.trim()}>Dar por bueno</Boton>
        </form>
      ) : <Boton variante="enlace" onClick={() => setAbierto(true)}>Dar por bueno…</Boton>)}
    </>
  )
}
