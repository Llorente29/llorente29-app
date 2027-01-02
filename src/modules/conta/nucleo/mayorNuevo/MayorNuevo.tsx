// src/modules/conta/nucleo/mayorNuevo/MayorNuevo.tsx
//
// MAY1 · El mayor nuevo, al lado del de siempre (31/12). Lo nuevo es cómo se pide (desde y hasta qué cuenta, por número o por nombre);
// el informe es el de siempre: las mismas funciones (saldosCuentas, movimientos, arbolMayorCon, hojaDe, pdfDeLaHoja,
// excelDeLaHoja), las mismas columnas y el mismo orden. La dirección lleva todo: ?ejercicio=&cuenta=&desde=&hasta=.

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { rutaAsiento, rutaLibros } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useEjercicioElegido } from '@/modules/conta/empresa/ejercicioElegido'
import { useConPropias } from '@/modules/conta/marco/nuevo/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { datosFiscales, leerEjerciciosLibros, movimientos, movimientosConSaldos, nombresPgc, planDeEmpresa, saldosCuentas } from '@/modules/conta/services/librosService'
import { CasillaFecha } from '../ficha/piezas'
import { PanelDocumento } from '../ficha/PanelDocumento'
import { alPonerDesde, cuentaDeListado } from '../ficha/teclas'
import { subtituloHoja, type Arbol, type Fila } from '../listado/arbol'
import { arbolMayorCon, ocultar } from '../listado/arbolOpciones'
import { excelDeLaHoja, hojaDe, nombreDeFichero, pdfDeLaHoja, textoCelda, type Hoja } from '../listado/hoja'
import { OPCIONES, marcada, texto, valoresPorDefecto, type Opcion, type ValoresOpciones } from '../listado/opciones'
import { HojaEnPantalla, Orientacion } from '../listado/HojaEnPantalla'
import { BarraSalidas } from '../listado/salidas'
import { ElegirEjercicio } from '../listado/ElegirEjercicio'
import { fechasAlEscribir } from '../listado/fechaDeOtroAnio'
import { documentoDelAsiento } from '../listado/servicio'
import { mandarPorCorreo, useSalidasPropias, type Salidas } from '../listado/salidasNucleo'
import { cifra } from '../ficha/textos'
import { CajaCuenta } from './CajaCuenta'
import { cifrasDelMayor, cuentasDeLaLista, frasesDelSaldo } from './cifras'
import { botonesDeFechas, cuentaDeRango, fechasDe, rangoDeCuenta } from './fechas'
import './mayorNuevo.css'

/** Hasta cuántas cuentas juntas salen abiertas. */
const ABIERTAS_HASTA = 20
/** Las opciones del mayor de siempre que van en «Más opciones», en este orden. */
const EN_MAS_OPCIONES = ['contrapartida', 'serie', 'ordenacion', 'numeroAsiento', 'saldosACero', 'paginaPorSubcuenta', 'titulo', 'tamano']

const ddmmaaaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`

export default function MayorNuevo() {
  const { accountId } = useCuentaConta()
  const { activa } = useEmpresas()
  const navegar = useNavigate()
  const [params, setParams] = useSearchParams()
  const hoy = hoyEnMadrid()
  useConPropias()

  const ejs = useLeer(accountId && activa ? () => leerEjerciciosLibros(accountId, activa.id) : null, `${accountId}:${activa?.id}`)
  const pedido = useEjercicioElegido(activa?.id ?? null)
  const ejercicio = ejs.datos ? (ejs.datos.find((e) => e.code === pedido) ?? ejs.datos.find((e) => hoy >= e.inicio && hoy <= e.fin) ?? ejs.datos[0] ?? null) : null
  const cuenta = (params.get('cuenta') ?? '').trim()
  const { desde, hasta } = ejercicio ? fechasDe(ejercicio, hoy, params.get('desde'), params.get('hasta')) : { desde: '', hasta: '' }
  const listo = !!(accountId && activa && ejercicio)

  /** La dirección, con lo que cambia; lo demás se queda. */
  const ir = (cambios: Record<string, string | null>) => {
    const n = new URLSearchParams(params)
    for (const [k, v] of Object.entries(cambios)) { if (v) n.set(k, v); else n.delete(k) }
    setParams(n)
  }

  const [vals, setVals] = useState<ValoresOpciones>(() => valoresPorDefecto('mayor', hoy))
  const poner = (id: string, v: string | boolean) => setVals((x) => ({ ...x, [id]: v }))
  const contrapartida = texto(vals, 'contrapartida').trim()

  // ── La lista: las cuentas con saldo o movimiento hasta la fecha final.
  const lista = useLeer(listo ? async () => {
    const saldos = await saldosCuentas(activa!.id, ejercicio!.inicio, hasta)
    const cuentas = cuentasDeLaLista(saldos)
    const plan = await planDeEmpresa(accountId!, activa!.id)
    const nombres = await nombresPgc(plan, [...new Set(cuentas.map((c) => c.codigo.slice(0, 1)))])
    return { cuentas, nombres }
  } : null, `${accountId}:${activa?.id}:${ejercicio?.id}:${hasta}`)
  const cuentas = useMemo(() => lista.datos?.cuentas ?? [], [lista.datos])
  const digitos = cuentas[0]?.codigo.length ?? 8

  // ── El mayor de lo elegido: con las funciones del de siempre.
  const rango = useMemo(() => rangoDeCuenta(cuenta), [cuenta])
  const crudo = useLeer(listo && cuenta ? async () => {
    const [ms, cp] = await Promise.all([
      movimientosConSaldos(accountId!, activa!.id, ejercicio!.inicio, hasta, rango.prefijo),
      contrapartida ? movimientos(accountId!, activa!.id, desde, hasta, contrapartida) : Promise.resolve(null),
    ])
    return { ms, cp: cp ? new Set(cp.map((m) => m.entryId)) : null }
  } : null, `${accountId}:${activa?.id}:${ejercicio?.id}:${desde}:${hasta}:${cuenta}:${contrapartida}`)
  const a = useMemo<Arbol | null>(() => (crudo.datos ? arbolMayorCon(crudo.datos.ms, desde, hasta, rango, vals, crudo.datos.cp) : null),
    [crudo.datos, desde, hasta, rango, vals])
  const av = useMemo(() => (a ? ocultar(a) : null), [a])
  const una = !!av && av.raiz.length === 1 && av.filas.get(av.raiz[0])?.cuenta === cuenta

  // ── Las cajas: desde qué cuenta y hasta cuál. Al poner la primera, la segunda se rellena con ella.
  const caja = useRef<HTMLInputElement>(null)
  const [de = '', ha = de] = cuenta ? cuenta.split('-') : []
  const [sel, setSel] = useState<string | null>(null)
  const [abiertas, setAbiertas] = useState<{ cuenta: string; ids: Set<string> } | null>(null)
  const elegir = (valor: string) => {
    setSel(null); setAbiertas(null)
    ir({ cuenta: valor, ejercicio: ejercicio?.code ?? null })
  }
  const elegirDesde = (v: string) => { if (v.includes('-')) elegir(v); else { const r = alPonerDesde({ desde: de, hasta: ha }, v); elegir(cuentaDeRango(r.desde, r.hasta)) } }
  const elegirHasta = (v: string) => elegir(v.includes('-') ? v : cuentaDeRango(de, v))
  // El cursor, en la caja al entrar sin cuenta (con una abierta, en el móvil taparía el mayor con el teclado).
  useEffect(() => { if (!cuenta) caja.current?.focus() // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [deCuenta, setDeCuenta] = useState(cuenta)
  if (deCuenta !== cuenta) { setDeCuenta(cuenta); setSel(null) }

  const ids = useMemo(() => {
    if (abiertas?.cuenta === cuenta) return abiertas.ids
    return new Set(av && av.raiz.length <= ABIERTAS_HASTA ? av.raiz : [])
  }, [abiertas, cuenta, av])
  const alternar = (id: string) => { const n = new Set(ids); if (n.has(id)) n.delete(id); else n.add(id); setAbiertas({ cuenta, ids: n }) }

  // ── El documento del movimiento marcado.
  const entryId = sel && a ? a.filas.get(sel)?.entryId ?? null : null
  const doc = useLeer(entryId && accountId ? async () => ({ doc: await documentoDelAsiento(accountId, entryId) }) : null, `doc:${entryId}`)
  const panel = useRef<HTMLDivElement>(null)
  const marcar = (id: string) => {
    setSel(id)
    if (window.matchMedia?.('(max-width: 900px)').matches) requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }
  const abrirAsiento = () => { if (entryId) navegar(rutaAsiento(entryId)) }

  // ── Las salidas: la misma hoja que el mayor de siempre.
  const fiscal = useLeer(activa ? () => datosFiscales(activa.id) : null, `fiscal:${activa?.id}`)
  const [hecho, setHecho] = useState<string | null>(null)
  const [apaisado, setApaisado] = useState<boolean | undefined>(undefined)
  useEffect(() => { if (!hecho) return; const t = window.setTimeout(() => setHecho(null), 8000); return () => window.clearTimeout(t) }, [hecho])
  const hacerHoja = (): Hoja | null => (a ? hojaDe(a, 'mayor', {
    empresa: fiscal.datos?.razon || activa?.razonSocial || activa?.nombre || '', nif: fiscal.datos?.nif ?? activa?.nif ?? null,
    subtitulo: subtituloHoja(desde, hasta, rango, 'mayor'), hoy: texto(vals, 'fechaListado') || hoy,
  }, {
    titulo: texto(vals, 'titulo'), primeraPagina: Number(texto(vals, 'primeraPagina')) || 1, letra: Number(texto(vals, 'tamano')) || undefined,
    repetirCabecera: vals.repetirCabecera !== false, porCuenta: marcada(vals, 'paginaPorSubcuenta'), apaisada: apaisado,
  }) : null)
  const paginas = (n: number) => `${n} ${n === 1 ? 'página' : 'páginas'}`
  const nombreDe = (h: Hoja) => nombreDeFichero(h.titulo, desde, hasta)
  const bajarPdf = () => {
    const h = hacerHoja()
    if (!h) return
    pdfDeLaHoja(h).save(`${nombreDe(h)}.pdf`)
    setHecho(`Bajado: ${nombreDe(h)}.pdf, ${paginas(h.paginas.length)}.`)
  }
  const bajarExcel = () => {
    const h = hacerHoja()
    if (!h) return
    setHecho(excelDeLaHoja(h, nombreDe(h)) ? `Bajado: ${nombreDe(h)}.xlsx, ${h.paginas.reduce((x, p) => x + p.lineas.length, 0)} filas.` : 'No había nada que bajar con estas fechas.')
  }
  const imprimir = () => {
    const h = hacerHoja()
    if (!h) return
    const d = pdfDeLaHoja(h)
    d.autoPrint()
    const v = window.open(String(d.output('bloburl')), '_blank')
    setHecho(v ? `Abierta para imprimir: ${paginas(h.paginas.length)}.` : 'El navegador no ha dejado abrir la impresión: baja el PDF e imprímelo desde ahí.')
  }
  const enviar = async () => {
    const h = hacerHoja()
    if (!h) return
    setHecho(await mandarPorCorreo(pdfDeLaHoja(h).output('blob'), `${nombreDe(h)}.pdf`, h.titulo, h.cabecera.empresa, h.cabecera.subtitulo))
  }
  const hayMayor = !!av && av.raiz.length > 0
  // «Ver en pantalla» (Julio, 31/12): el informe como sale en papel, sin bajar nada.
  const [enPantalla, setEnPantalla] = useState(false)
  const hoja = enPantalla && hayMayor ? hacerHoja() : null
  const salidas: Salidas = { listo: hayMayor, enPantalla, pantalla: () => setEnPantalla((x) => !x), imprimir, pdf: bajarPdf, xls: bajarExcel, correo: enviar }
  const enVentana = useSalidasPropias(salidas)
  const [grande, setGrande] = useState(false)

  // ── Fechas.
  const botones = ejercicio ? botonesDeFechas(ejercicio, hoy) : []
  const [otras, setOtras] = useState(false)
  const activo = botones.find((b) => b.desde === desde && b.hasta === hasta)?.id
  const ponerFechas = (d: string, h: string) => ir({ desde: d, hasta: h, ejercicio: ejercicio?.code ?? null })
  const verEjercicio = (code: string) => { setOtras(false); setSel(null); ir({ ejercicio: code, desde: null, hasta: null }) }
  const escribirFecha = (cual: 'desde' | 'hasta', f: string) => {
    if (!f || f === (cual === 'desde' ? desde : hasta)) return
    setOtras(true)
    const r = fechasAlEscribir(ejs.datos ?? [], cual, f, cual === 'desde' ? hasta : desde)
    if (r) ir({ desde: r.desde, hasta: r.hasta, ejercicio: r.ejercicio.code })
    else setHecho(`Esta empresa no tiene abierto el ejercicio del ${ddmmaaaa(f)}.`)
  }

  const anterior = ejs.datos?.find((e) => ejercicio && e.fin < ejercicio.inicio) ?? null
  const pos = cuentas.findIndex((c) => c.codigo === cuenta)
  const viejo = `${rutaLibros('mayor', 'libro-mayor')}?${new URLSearchParams({ ...(cuenta && !cuenta.includes('-') ? { cuenta } : {}), ...(ejercicio ? { ejercicio: ejercicio.code } : {}) })}`

  const cifras = a && hayMayor ? cifrasDelMayor(a) : null
  const saldo = cifras ? frasesDelSaldo(cifras, cifra) : null
  const columnas = (av?.columnas ?? []).map((c) => (una && c.titulo === 'Cuenta' ? { ...c, titulo: 'Fecha' } : una && c.titulo === 'Nombre' ? { ...c, titulo: 'Concepto' } : c))
  const tituloCuenta = !av ? '' : una ? `${cuenta} · ${String(a!.filas.get(av.raiz[0])!.celdas[2])}`
    : `${cuenta.includes('-') ? `De la ${rango.desde} a la ${rango.hasta}` : `${cuenta} · ${lista.datos?.nombres.get(cuenta) ?? 'varias cuentas'}`} · ${av.raiz.length} ${av.raiz.length === 1 ? 'cuenta' : 'cuentas'}`

  const celdas = (f: Fila) => f.celdas.map((v, k) => <td key={k} className={columnas[k]?.cifra ? 'kmn-der' : undefined} data-col={columnas[k]?.titulo}>{columnas[k] ? textoCelda(v, columnas[k]) : ''}</td>)
  const filaDe = (f: Fila) => (
    <tr key={f.id} data-clase={f.clase} tabIndex={0} aria-selected={f.id === sel} onClick={() => marcar(f.id)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); marcar(f.id) } }}>{celdas(f)}</tr>
  )
  const iCifra = Math.max(1, columnas.findIndex((c) => c.cifra))
  const filaDeSuma = (nombre: string, valores: readonly unknown[], clave: string) => (
    <tr key={clave} data-clase="suma"><td colSpan={iCifra}>{nombre}</td>
      {columnas.slice(iCifra).map((c, k) => <td key={c.titulo} className="kmn-der" data-col={c.titulo} data-prueba={`${clave}-${c.titulo}`}>{textoCelda((valores[iCifra + k] ?? null) as number | null, c)}</td>)}
    </tr>
  )

  return (
    <div className="kmn" data-prueba="mayor-nuevo">
      <h1 className="kmn-oculto">Mayor nuevo{ejercicio ? ` · ${ejercicio.code}` : ''}</h1>

      <div className="kmn-pedir">
        <CajaCuenta id="kmn-caja" caja={caja} etiqueta="Desde la cuenta" valor={de} cuentas={cuentas} digitos={digitos} leidas={!!lista.datos} donde={ejercicio?.code} elegir={elegirDesde} />
        <CajaCuenta id="kmn-caja-hasta" etiqueta="Hasta la cuenta" valor={ha} cuentas={cuentas} digitos={digitos} leidas={!!lista.datos} donde={ejercicio?.code} elegir={elegirHasta} />
        {!enVentana && <BarraSalidas s={salidas} />}
        <span className="kmn-hueco" />
        {cuenta && <button type="button" className="kf-enlace" onClick={() => { ir({ cuenta: null }); requestAnimationFrame(() => caja.current?.focus()) }}>Todas las cuentas</button>}
        <Link className="kf-enlace" to={viejo}>Ver en el mayor de siempre</Link>
      </div>

      {ejercicio && (
        <div className="kmn-fechas">
          {cuenta && pos >= 0 && (
            <>
              <button type="button" className="kmn-boton" aria-label="Cuenta anterior" title="Cuenta anterior" disabled={pos === 0} onClick={() => elegir(cuentas[pos - 1].codigo)}>‹</button>
              <button type="button" className="kmn-boton" aria-label="Cuenta siguiente" title="Cuenta siguiente" disabled={pos === cuentas.length - 1} onClick={() => elegir(cuentas[pos + 1].codigo)}>›</button>
            </>
          )}
          <span className="kmn-fechas-grupo" role="group" aria-label="Fechas">
            <ElegirEjercicio ejercicios={ejs.datos ?? []} elegido={ejercicio.code} alElegir={verEjercicio} />
            {botones.map((b) => (
              <button key={b.id} type="button" className="kmn-boton" aria-pressed={!otras && activo === b.id} onClick={() => { setOtras(false); ponerFechas(b.desde, b.hasta) }}>{b.nombre}</button>
            ))}
            <button type="button" className="kmn-boton" aria-pressed={otras || !activo} onClick={() => setOtras(true)}>Otras fechas</button>
            {(otras || !activo) && (
              <span className="kmn-otras">
                del <CasillaFecha id="kmn-desde" etiqueta="Desde" iso={desde} hoy={hoy} casilla={false} poner={(f) => escribirFecha('desde', f)} />
                al <CasillaFecha id="kmn-hasta" etiqueta="Hasta" iso={hasta} hoy={hoy} casilla={false} poner={(f) => escribirFecha('hasta', f)} />
              </span>
            )}
          </span>
          {cuenta && (
            <details className="kmn-mas">
              <summary>Más opciones</summary>
              <MasOpciones vals={vals} poner={poner} digitos={digitos} />
            </details>
          )}
          {hoja && (
            <>
              <span className="kmn-hueco" />
              <Orientacion apaisada={hoja.apaisada} poner={setApaisado} clase="kmn-boton" />
              <button type="button" className="kmn-boton" aria-pressed={grande} onClick={() => setGrande(!grande)}>{grande ? 'Página entera' : 'Más grande'}</button>
              <span className="kmn-apoyo" data-prueba="pagina">{paginas(hoja.paginas.length)}</span>
              <button type="button" className="kf-enlace" onClick={() => setEnPantalla(false)}>Volver al mayor</button>
            </>
          )}
        </div>
      )}

      {hecho && <p className="kmn-hecho" role="status">{hecho}</p>}
      {ejs.error && <p className="kmn-nota" data-tono="mal" role="alert">No se han podido leer los ejercicios: {ejs.error} <button type="button" className="kf-enlace" onClick={ejs.recargar}>Volver a intentarlo</button></p>}
      {ejs.datos && !ejercicio && <p className="kmn-nota">Esta empresa aún no tiene ningún ejercicio.</p>}
      {lista.error && <p className="kmn-nota" data-tono="mal" role="alert">No se han podido leer las cuentas: {lista.error} <button type="button" className="kf-enlace" onClick={lista.recargar}>Volver a intentarlo</button></p>}
      {(!ejs.datos || (listo && !lista.datos && !lista.error)) && !ejs.error && <p className="kmn-nota" aria-busy="true">Leyendo las cuentas…</p>}

      {ejercicio && lista.datos && !cuentas.length && (
        <div className="kmn-nota">
          <p>En {ejercicio.code} todavía no hay nada apuntado{hasta < ejercicio.fin ? ` hasta el ${ddmmaaaa(hasta)}` : ''}.</p>
          {anterior && <button type="button" className="kmn-boton" onClick={() => verEjercicio(anterior.code)}>Ver {anterior.code}</button>}
        </div>
      )}

      {!cuenta && ejercicio && cuentas.length > 0 && (
        <div className="kmn-grupos" data-prueba="mayor-nuevo-lista">
          <p className="kmn-apoyo">{cuentas.length} cuentas con saldo o movimiento. Saldo a {ddmmaaaa(hasta)}: en positivo, deudor; con signo menos, acreedor.</p>
          {[...new Set(cuentas.map((c) => c.codigo[0]))].map((g) => {
            const suyas = cuentas.filter((c) => c.codigo[0] === g)
            return (
              <section key={g}>
                <h2>{g} · {lista.datos!.nombres.get(g) ?? `Grupo ${g}`}
                  <button type="button" className="kf-enlace" onClick={() => elegir(g)}>{suyas.length === 1 ? 'Ver su mayor' : `Ver las ${suyas.length} juntas`}</button>
                </h2>
                <ul>
                  {suyas.map((c) => (
                    <li key={c.codigo}><button type="button" onClick={() => elegir(c.codigo)}><span>{c.codigo}</span><span>{c.nombre}</span><span className="kmn-der">{cifra(c.saldo)}</span></button></li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}

      {cuenta && ejercicio && (
        <>
          {crudo.error && <p className="kmn-nota" data-tono="mal" role="alert">No se ha podido leer el mayor: {crudo.error} <button type="button" className="kf-enlace" onClick={crudo.recargar}>Volver a intentarlo</button></p>}
          {!crudo.datos && !crudo.error && <p className="kmn-nota" aria-busy="true">Leyendo el mayor…</p>}
          {av && !hayMayor && (
            <div className="kmn-nota" data-prueba="mayor-nuevo-vacio">
              <p>{contrapartida || texto(vals, 'serie') ? `Sin movimientos que pasen el filtro en ${cuenta}` : `Sin saldo ni movimientos en ${cuenta}`} entre el {ddmmaaaa(desde)} y el {ddmmaaaa(hasta)}.</p>
              {anterior && <button type="button" className="kmn-boton" onClick={() => verEjercicio(anterior.code)}>Ver {anterior.code}</button>}
            </div>
          )}

          {hoja && (
            <div className="kmn-hoja" data-prueba="mayor-nuevo-hoja">
              <HojaEnPantalla hoja={hoja} entera={!grande} />
            </div>
          )}

          {!hoja && av && hayMayor && saldo && (
            <div className="kmn-resultado">
              <section className="kmn-izquierda" aria-label="El mayor">
                {/* Julio, 31/12: cuenta y saldo en una línea, para ganar altura. */}
                <div className="kmn-resumen">
                  <h2 className="kmn-cuenta" data-prueba="mayor-nuevo-titulo">{tituloCuenta}</h2>
                  <p className="kmn-saldo" data-prueba="mayor-nuevo-saldo">{saldo.titulo} {cifra(saldo.importe)} €</p>
                  <p className="kmn-apoyo">{saldo.cuenta}{contrapartida || texto(vals, 'serie') ? '. Con filtro: solo los movimientos que lo pasan.' : ''}</p>
                </div>
                {!una && av.raiz.length > ABIERTAS_HASTA && (
                  <button type="button" className="kf-enlace" onClick={() => setAbiertas({ cuenta, ids: ids.size === av.raiz.length ? new Set() : new Set(av.raiz) })}>
                    {ids.size === av.raiz.length ? 'Cerrar todas' : 'Abrir todas'}
                  </button>
                )}
                <div className="kmn-rueda">
                  <table className="kmn-tabla">
                    <thead><tr>{columnas.map((c) => <th key={c.titulo} className={c.cifra ? 'kmn-der' : undefined}>{c.titulo}</th>)}</tr></thead>
                    <tbody>
                      {av.raiz.map((id) => {
                        const f = av.filas.get(id)!
                        const hijas = f.hijos.map((h) => av.filas.get(h)!)
                        if (una) return [...hijas.map(filaDe), filaDeSuma('Suma de la cuenta', f.celdas, 'suma')]
                        const vista = ids.has(id)
                        return [
                          <tr key={id} data-clase="cuenta" tabIndex={0} aria-expanded={vista} onClick={() => alternar(id)}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(id) } }}>{celdas(f)}</tr>,
                          ...(vista ? [...hijas.map(filaDe), filaDeSuma('Suma de la cuenta', f.celdas, `suma-${f.cuenta}`)] : []),
                        ]
                      })}
                      {!una && filaDeSuma('Total', av.total, 'total')}
                    </tbody>
                  </table>
                </div>
              </section>
              <div className="kmn-panel" ref={panel}>
                <PanelDocumento unaFila
                  documento={entryId ? (doc.error ? null : doc.datos === null ? undefined : doc.datos.doc) : null}
                  sinDocumentoTexto={entryId ? 'Este movimiento no tiene documento.' : 'Pulsa un movimiento y aquí sale su documento.'}
                  accion={<button type="button" className="kf-enlace" disabled={!entryId} onClick={abrirAsiento}>Abrir el asiento</button>}
                  otra={{ nombre: 'El movimiento', contenido: <p className="kf-panel-nota">{sel ? a!.filas.get(sel)?.celdas.filter((v) => typeof v === 'string' && v).join(' · ') : 'Pulsa un movimiento.'}</p> }} />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

/** «Más opciones»: las del mayor de siempre que ya funcionan, con sus nombres. Lo que falta, se dice. */
function MasOpciones({ vals, poner, digitos }: { vals: ValoresOpciones; poner: (id: string, v: string | boolean) => void; digitos: number }) {
  const todas = OPCIONES.mayor.flatMap((g) => g.opciones)
  const opciones = EN_MAS_OPCIONES.map((id) => todas.find((o) => o.id === id)).filter((o): o is Opcion => !!o && !o.aun)
  return (
    <div className="kmn-mas-cuerpo">
      {opciones.map((o) => {
        const id = `kmn-op-${o.id}`
        const v = vals[o.id]
        if (o.tipo === 'casilla') {
          return <label key={o.id} htmlFor={id} title={o.ayuda}><input id={id} type="checkbox" checked={v === true} onChange={(e) => poner(o.id, e.target.checked)} /> {o.etiqueta}</label>
        }
        return (
          <label key={o.id} htmlFor={id} title={o.ayuda}>{o.etiqueta}
            {o.tipo === 'lista' ? (
              <select id={id} value={String(v ?? '')} onChange={(e) => poner(o.id, e.target.value)}>
                {o.elecciones!.map((x) => <option key={x.valor} value={x.valor}>{x.texto}</option>)}
              </select>
            ) : o.tipo === 'cuenta' ? (
              <input id={id} key={String(v ?? '')} defaultValue={String(v ?? '')} inputMode="numeric" autoComplete="off"
                onBlur={(e) => poner(o.id, cuentaDeListado(e.target.value, digitos) ?? '')}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
            ) : (
              <input id={id} value={String(v ?? '')} onChange={(e) => poner(o.id, e.target.value)} />
            )}
          </label>
        )
      })}
      <p className="kmn-apoyo">Punteo, Detallado, Agrupar contrapartidas y Actividad aún no están en Sumied.</p>
    </div>
  )
}
