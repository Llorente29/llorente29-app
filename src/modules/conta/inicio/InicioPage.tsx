// src/modules/conta/inicio/InicioPage.tsx
//
// C06 · El Inicio del producto vendido solo (maqueta aprobada «Estilo nuevo ·
// Inicio», docs/conta/maquetas/c06/Estilo.dc.html). Con las cifras que hoy se
// pueden calcular de verdad; lo que aún no existe no se enseña (encargo C06, 3):
//
//   · Cabecera: saludo con su nombre, el día y hasta qué mes está cerrada la
//     contabilidad (si hay alguno cerrado). El mes que se mira y «+ Añadir»
//     (subir una factura, un asiento a mano, un cliente o proveedor). Sin los
//     avatares de la maqueta: aún no hay «Personas y asesor» que decir quién entra.
//   · Cuatro tarjetas del libro: en el banco (572), te deben (43/44), debes
//     (40/41) y el IVA del trimestre (477 − 472), con sus seis meses en barritas.
//     Sin «se presenta el…»: no hay calendario de plazos en la serie.
//   · «Solo necesito que me digas esto»: las sugerencias abiertas de la IA (se
//     contestan aquí), los papeles de compras por mirar y los asientos por revisar.
//   · «Lo que he hecho yo desde ayer»: lo que hizo lo automático, contado del
//     libro y del registro. Sin «movimientos del banco casados» ni «cobros
//     reclamados»: aún no existen (Bancos es del frente B).
//   · «Cerrar <mes anterior>»: los pasos del cierre del mes, los del Libro diario.
//
// S01 (paso 4) · Inicio como bandeja: las cuatro cifras arriba (las barritas, a
// un clic: «Ver la evolución»); lo pendiente, cada cosa con su acción, y las
// facturas recibidas con su recorrido «Validar y siguiente» (Asientos ›
// Recibida); y los impuestos que vienen con sus DOS plazos (domiciliando, el 15;
// si no, el 20; lib/plazosImpuestos). Las palabras van por nivel (PorNivel):
// cambian las palabras, no las cajas.
//
// S02 · PR 3 («las cifras», una sola fuente por concepto):
//   · La tarjeta de bancos lee conta_saldo_bancos, la MISMA fila que Bancos y
//     con sus palabras: «En contabilidad» es lo validado, «y X por validar» lo
//     propuesto, y «Según el banco, a dd/mm» el extracto.
//   · «Te deben» y «Debes» leen conta_saldos_terceros: lo deudor de clientes
//     (los anticipos de clientes, aparte) y lo acreedor de proveedores y
//     acreedores (sin la 407; «por localizar», aparte).
//   · «Pendiente de ti» es la lista del «Te toca hoy» (conta_pendientes), con
//     bancos y contactos, y su total es el de la barra de Inicio.
//   · El IVA dice de qué trimestre habla y si está en curso.
// X13 · Una sociedad conectada con ERP10 sin nada contabilizado del ejercicio: «Esta empresa está en ERP10.
// Tráetela», con el botón que lleva a «Traer de ERP10» (la pantalla de un botón).
// Sin empresa todavía, el Inicio no tiene nada que enseñar: lleva al alta
// conversada (N1b), que es donde aterriza el cliente la primera vez.

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { rutaAltaEmpresa, rutaAjustes, rutaApartadoEmpresa, rutaBancos, rutaCompras, rutaImpuestos, rutaLibroDiario, rutaLibros, rutaLiquidacionesVentas, rutaMayor, rutaNuevoAsiento, rutaDocumentos, rutaTerceros } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { leerConexionErp10 } from '@/modules/conta/services/erp10ApiService'
import { tabla } from '@/modules/conta/services/bd'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useCuentasMenu, refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { cargarIa, responderSugerencia } from '@/modules/conta/services/iaService'
import { hechoAlAceptar, type Sugerencia } from '@/modules/conta/ia/tipos'
import { subcuentasSinNombre } from '@/modules/conta/services/pasosDiezService'
import { ayerEnMadrid, cierreDelMes, hechoDesdeAyer, ivaDelTrimestre, ivaPorMes, proximoPago, puntosDeSaldo, type HechoDesdeAyer } from '@/modules/conta/services/inicioService'
import { avisosInicio } from '@/modules/conta/impuestos/avisosInicio'
import type { Calendario } from '@/modules/conta/impuestos/calendario'
import { leerCalendario } from '@/modules/conta/services/impuestosService'
import { PorNivel } from '@/modules/conta/textos/PorNivel'
import { useNivel } from '@/modules/conta/marco/nuevo/contexto'
import { diaMes, euros, eurosExactos, hoyEnMadrid } from '@/modules/conta/lib/formato'
import {
  barras, cambio, diaDeHoy, dudas, finDeMes, frasePago, lineasIva, textoIva, horaEnMadrid, mesYAnio, mesesHasta, primerNombre, resumenDudas, saludo, trimestreDe, type PuntoMes,
} from '@/modules/conta/lib/inicio'
import { cuentasDeLaBarra } from '@/modules/conta/esqueleto/cuentasBarra'
import { leerSaldoBancos, leerSaldosTerceros } from '@/modules/conta/services/cifrasService'
import { apoyoDebes, apoyoTeDeben, cifraBancos, cifrasTerceros, frasePorValidar, fraseSegunElBanco } from '@/modules/conta/lib/cifrasLibro'
import { mesAnterior, nombreMes, type CierreMes, type PasoCierre } from '@/modules/conta/lib/diario'
import { ErrorConReintento, Hueso } from '@/modules/conta/ui/piezas'
import { PasosDiez } from '@/modules/conta/diez/PasosDiez'
import { usePasosDiez } from '@/modules/conta/diez/usePasosDiez'
import { verTarjetaDiez } from '@/modules/conta/lib/pasosDiez'
import { leerCierres } from '@/modules/conta/services/diarioService'
import { useImpuestoEmpresa } from '@/modules/conta/hooks/useImpuestoEmpresa'
import { leerPlataforma } from '@/modules/conta/services/liquidacionesService'
import { fraseSemanaSinFactura, semanasSinFactura } from '@/modules/conta/compras/liquidaciones'
import { useEnPielNueva } from '@/modules/conta/piel/usePielNueva'
import InicioPiel from './piel/InicioPiel'
import { conInicioPropio, useModuloDelMarco } from '@/modules/conta/nucleo/moduloDelMarco'
import InicioDelModulo from './modulos/InicioDelModulo'

type Carga<T> = { estado: 'cargando' } | { estado: 'listo'; v: T } | { estado: 'fallo'; texto: string }

function useCarga<T>(f: (() => Promise<T>) | null, clave: string): [Carga<T>, () => void] {
  // El resultado se guarda con la clave (y la vuelta) que lo pidió: mientras no
  // llega el de la clave de ahora, está «cargando». Sin setState síncrono en el efecto.
  const [vuelta, setVuelta] = useState(0)
  const [r, setR] = useState<{ clave: string; c: Carga<T> } | null>(null)
  const actual = `${clave}#${vuelta}`
  useEffect(() => {
    if (!f) return
    let vivo = true
    f().then((v) => { if (vivo) setR({ clave: actual, c: { estado: 'listo', v } }) },
      (e: unknown) => { if (vivo) setR({ clave: actual, c: { estado: 'fallo', texto: e instanceof Error ? e.message : String(e) } }) })
    return () => { vivo = false }
    // f cambia con la clave: la clave manda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actual])
  return [r && r.clave === actual ? r.c : { estado: 'cargando' }, () => setVuelta((x) => x + 1)]
}

export default function InicioPage() {
  const { accountId, userName } = useCuentaConta()
  const { activa, empresas, cargando } = useEmpresas()
  const hoy = hoyEnMadrid()
  const mesActual = `${hoy.slice(0, 7)}-01`
  const [mes, setMes] = useState(mesActual)
  // D4b · Con el aspecto nuevo y en una ventana del núcleo, el Inicio de la v0 (configurable); si no, el de hoy, tal cual.
  const piel = useEnPielNueva()
  // D5 · Y el Inicio del módulo elegido a la izquierda, si ya tiene el suyo (Despacho…); si no, el de Contabilidad.
  const delMarco = useModuloDelMarco()

  if (cargando) return <div className="cx-tarjeta"><Hueso ancho={220} /></div>
  if (!activa || empresas.length === 0) return <Navigate to={rutaAltaEmpresa()} replace />
  if (!accountId) return null
  if (piel) {
    if (delMarco && conInicioPropio(delMarco.modulo)) return <InicioDelModulo modulo={delMarco.modulo} ctx={delMarco.ctx} />
    return (
      <InicioPiel avisos={<>
        {!activa.completa && (
          <div className="cx-aviso-alta" role="status" aria-label="Alta a medias">
            <span><b>Alta a medias</b> · {activa.razonSocial ?? 'empresa sin nombre todavía'}</span>
            <Link to={rutaAltaEmpresa()} className="cx-boton">Seguir</Link>
          </div>
        )}
        <Diez accountId={accountId} companyId={activa.id} quien={userName} />
        <TraerDeErp10 accountId={accountId} companyId={activa.id} anio={hoy.slice(0, 4)} />
        <FacturasDePlataforma accountId={accountId} companyId={activa.id} hoy={hoy} />
      </>} />
    )
  }

  return (
    <>
      <Cabecera nombre={primerNombre(userName)} hoy={hoy} mes={mes} mesActual={mesActual} alCambiarMes={setMes}
        accountId={accountId} companyId={activa.id} />
      {!activa.completa && (
        <div className="cx-aviso-alta" role="status" aria-label="Alta a medias">
          <span><b>Alta a medias</b> · {activa.razonSocial ?? 'empresa sin nombre todavía'}</span>
          <Link to={rutaAltaEmpresa()} className="cx-boton">Seguir</Link>
        </div>
      )}
      <Diez accountId={accountId} companyId={activa.id} quien={userName} />
      <TraerDeErp10 accountId={accountId} companyId={activa.id} anio={hoy.slice(0, 4)} />
      <FacturasDePlataforma accountId={accountId} companyId={activa.id} hoy={hoy} />
      <Cifras accountId={accountId} companyId={activa.id} mes={mes} hoy={hoy} />
      <div className="cxi-cuerpo">
        <Dudas accountId={accountId} companyId={activa.id} />
        <div className="cxi-columna">
          <Impuestos companyId={activa.id} />
          <HechoYo companyId={activa.id} hoy={hoy} />
          <Cierre accountId={accountId} companyId={activa.id} mes={mesAnterior(mesActual)} />
        </div>
      </div>
    </>
  )
}

// ── Traer de Diez (C06, respuesta 3) ─────────────────────────────────────────

/**
 * Los cuatro pasos antes de traer de Diez, mientras falte alguno, para quien
 * viene de Diez (lo dijo en el alta) o ya tiene su base registrada
 * (verTarjetaDiez, C06 respuesta 4). Hecho todo, no se enseña.
 */
function Diez({ accountId, companyId, quien }: { accountId: string; companyId: string; quien: string | null }) {
  const [e, recargar] = usePasosDiez(accountId, companyId)
  if (e === null || e === 'fallo') return null
  if (!verTarjetaDiez(e.listo, e.programa)) return null
  return <PasosDiez accountId={accountId} companyId={companyId} quien={quien} estado={e} recargar={recargar} />
}

// ── X13 · Una empresa que está en ERP10 y aún no tiene nada aquí ─────────────

/**
 * Con la sociedad conectada con ERP10 (claves, código y conectada) y nada contabilizado del ejercicio (ni un
 * asiento del año, traído o apuntado), una línea con el botón a «Traer de ERP10». Lo demás, nada.
 */
function TraerDeErp10({ accountId, companyId, anio }: { accountId: string; companyId: string; anio: string }) {
  const [c] = useCarga(async () => {
    const con = await leerConexionErp10(accountId, companyId).catch(() => null)
    if (!con || !con.conClaves || !con.codigo.trim() || con.estado !== 'connected') return false
    const { count, error } = await tabla('journal_entry').select('id', { count: 'exact', head: true })
      .eq('account_id', accountId).eq('company_id', companyId).gte('entry_date', `${anio}-01-01`).lte('entry_date', `${anio}-12-31`)
    if (error) return false
    return (count ?? 0) === 0
  }, `${companyId}:${anio}`)
  if (c.estado !== 'listo' || !c.v) return null
  return (
    <div className="cx-aviso-alta" role="status" aria-label="Traer de ERP10">
      <span><b>Esta empresa está en ERP10.</b> Tráetela: un botón, y Sumied la lee entera.</span>
      <Link to={rutaLibros('diario', 'traer-erp10')} className="cx-boton">Traer de ERP10</Link>
    </div>
  )
}

// ── D07 · La factura de comisión de la semana que no ha llegado ─────────────

/**
 * D07 (Julio, 23/10, camino B): la factura de comisión de Uber llega cada
 * semana, con su PDF, y se enlaza con sus liquidaciones. Si una semana no
 * llega (7 días después de acabar), se avisa aquí, con su semana y lo que la
 * espera. Es un aviso que interrumpe: sin semanas pendientes, no sale.
 */
function FacturasDePlataforma({ accountId, companyId, hoy }: { accountId: string; companyId: string; hoy: string }) {
  const [c] = useCarga(() => leerPlataforma(accountId, companyId), `${accountId}|${companyId}|plataforma`)
  if (c.estado === 'fallo') return <p className="cx-aviso" role="alert">No se ha podido mirar si faltan facturas de comisión de las plataformas: {c.texto}</p>
  if (c.estado !== 'listo') return null
  const semanas = semanasSinFactura(c.v, hoy)
  if (!semanas.length) return null
  return (
    <div className="cx-aviso" role="status" aria-label="Facturas de comisión que faltan" data-prueba="falta-factura-plataforma">
      {semanas.slice(0, 3).map((x) => <p key={`${x.canal}|${x.hasta}`}>{fraseSemanaSinFactura(x)}</p>)}
      {semanas.length > 3 && <p>Y {semanas.length - 3} semanas más.</p>}
      <Link to={rutaLiquidacionesVentas()} data-prueba="inicio-a-liquidaciones">Ver las liquidaciones del mes</Link>
    </div>
  )
}

// ── Cabecera ────────────────────────────────────────────────────────────────

function Cabecera({ nombre, hoy, mes, mesActual, alCambiarMes, accountId, companyId }: {
  nombre: string | null; hoy: string; mes: string; mesActual: string; alCambiarMes: (m: string) => void; accountId: string; companyId: string
}) {
  const [abierto, setAbierto] = useState(false)
  const [cierres] = useCarga<CierreMes[]>(() => leerCierres(accountId, companyId), `${accountId}|${companyId}`)
  const ultimoCerrado = cierres.estado === 'listo' ? [...cierres.v].map((c) => c.mes).sort().pop() ?? null : null
  const meses = useMemo(() => mesesHasta(mesActual, 12).reverse(), [mesActual])
  return (
    <header className="cxi-cabecera">
      <div className="cxi-titulos">
        <h1 className="cxi-titulo">{saludo(horaEnMadrid())}{nombre ? `, ${nombre}` : ''}</h1>
        <span className="cxi-subtitulo">
          {diaDeHoy(hoy)}.{ultimoCerrado ? ` Tu contabilidad está cerrada hasta ${nombreMes(ultimoCerrado)}.` : ''}
        </span>
      </div>
      <div className="cxi-acciones">
        <label className="cx-oculto" htmlFor="cxi-mes">Mes que miras</label>
        <select id="cxi-mes" className="cxi-mes" value={mes} onChange={(e) => alCambiarMes(e.target.value)}>
          {meses.map((m) => <option key={m} value={m}>{mesYAnio(m)}</option>)}
        </select>
        <button type="button" className="cx-boton" aria-expanded={abierto} aria-haspopup="menu" onClick={() => setAbierto((v) => !v)}>+ Añadir</button>
        {abierto && (
          <div className="cxi-anadir-menu" role="menu" aria-label="Añadir" onClick={() => setAbierto(false)}>
            <Link role="menuitem" to={`${rutaCompras()}?subir=1`}>Subir una factura</Link>
            <Link role="menuitem" to={rutaNuevoAsiento()}>Un asiento a mano</Link>
            <Link role="menuitem" to={rutaTerceros()}>Un cliente o un proveedor</Link>
          </div>
        )}
      </div>
    </header>
  )
}

// ── Las cuatro tarjetas ─────────────────────────────────────────────────────

function Cifras({ accountId, companyId, mes, hoy }: { accountId: string; companyId: string; mes: string; hoy: string }) {
  // S02 · PR 3: las tarjetas, a la fecha del mes que se mira (su último día, o hoy).
  const hasta = finDeMes(mes) < hoy ? finDeMes(mes) : hoy
  const [puntos, reintentar] = useCarga<(PuntoMes | null)[]>(() => puntosDeSaldo(companyId, mes, hoy), `${companyId}|${mes}|${hoy}`)
  const [bancos] = useCarga(() => leerSaldoBancos(companyId, hasta), `${companyId}|${hasta}|bancos`)
  const [terceros] = useCarga(() => leerSaldosTerceros(companyId, hasta), `${companyId}|${hasta}|terceros`)
  const [iva] = useCarga(() => ivaDelTrimestre(accountId, companyId, mes, hoy), `${accountId}|${companyId}|${mes}|${hoy}`)
  const [pago] = useCarga(() => proximoPago(accountId, hoy), `${accountId}|${hoy}`)
  const [ivaMeses] = useCarga(() => ivaPorMes(accountId, companyId, mes, hoy), `${accountId}|${companyId}|${mes}|${hoy}|ivas`)
  // S01e: en Canarias es IGIC (y en Ceuta y Melilla, IPSI), no IVA.
  const imp = useImpuestoEmpresa(accountId, companyId)
  const lineasIvaDe = (v: { repercutido: number; soportado: number }) => lineasIva(v.repercutido, v.soportado, eurosExactos, imp.nombre)
  // S02 · PR 3: el IVA dice de qué trimestre habla («4.º trimestre de 2026, hasta hoy»).
  const tri = trimestreDe(mes)
  const queTrimestre = `${tri.nombre} de ${mes.slice(0, 4)}${tri.hasta >= hoy ? ', hasta hoy' : ''}`
  // S01 (paso 4): las gráficas, a un clic. De serie, solo las cifras.
  const [graficas, setGraficas] = useState(false)

  if (puntos.estado === 'fallo') return <ErrorConReintento mensaje={puntos.texto} reintentar={reintentar} />
  if (puntos.estado === 'cargando') {
    return <div className="cxi-cifras" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="cxi-cifra"><Hueso ancho={140} /></div>)}</div>
  }
  const p = puntos.v
  const ult = p[p.length - 1]
  const ant = p.length > 1 ? p[p.length - 2] : null
  const serie = (k: 'banco' | 'teDeben' | 'debes') => p.map((x) => (x ? x[k] : null))
  const sinEjercicio = ult === null
  const b = (xs: (number | null)[]) => (graficas ? barras(xs) : [])

  // Bancos: lo validado; debajo, lo propuesto y lo que dice el banco (la cuenta de hoy no sabe ni lo uno ni lo otro).
  const cb = bancos.estado === 'listo' ? cifraBancos(bancos.v.filas) : null
  const apoyoBanco = (() => {
    if (sinEjercicio) return 'sin ejercicio abierto en este mes'
    if (bancos.estado === 'fallo') return bancos.texto
    if (!cb || bancos.estado !== 'listo') return ' '
    const partes = [frasePorValidar(cb.propuesto, euros), bancos.v.fuente === 'base' ? fraseSegunElBanco(cb.extracto, euros) : null].filter((x): x is string => !!x)
    return partes.length ? partes.join(' · ') : cambio(ant?.banco ?? null, cb.validado, euros) ?? 'lo validado en el libro'
  })()
  const ct = terceros.estado === 'listo' ? cifrasTerceros(terceros.v.filas) : null
  const valor = (n: number | undefined, estado: string) => (sinEjercicio ? '—' : n !== undefined ? euros(n) : estado === 'fallo' ? '—' : '…')
  const fallo = (x: typeof terceros) => (x.estado === 'fallo' ? x.texto : null)
  const pagoTexto = pago.estado === 'listo' ? frasePago(pago.v, hoy, diaMes) : null
  return (
    <>
    <div className="cxi-cifras-cabeza">
      <button type="button" className="cx-enlace" aria-pressed={graficas} onClick={() => setGraficas((v) => !v)}>
        <PorNivel clave={graficas ? 'inicio.ocultarGraficas' : 'inicio.verGraficas'} />
      </button>
    </div>
    <div className="cxi-cifras">
      <Cifra etiqueta="Bancos · en contabilidad" clave="inicio.banco" valor={valor(cb?.validado, bancos.estado)} ruta={rutaMayor('572')}
        apoyo={apoyoBanco}
        tono={cb && ant && cb.validado >= ant.banco ? 'verde' : undefined} barras={b(serie('banco'))} />
      <Cifra etiqueta="Te deben" clave="inicio.teDeben" valor={valor(ct?.teDeben, terceros.estado)} ruta={rutaTerceros('clientes')}
        apoyo={sinEjercicio ? 'sin ejercicio abierto en este mes' : fallo(terceros) ?? (ct ? apoyoTeDeben(ct, euros) : ' ')} barras={b(serie('teDeben'))} />
      <Cifra etiqueta="Debes" clave="inicio.debes" valor={valor(ct?.debes, terceros.estado)} ruta={rutaTerceros('proveedores')}
        apoyo={sinEjercicio ? 'sin ejercicio abierto en este mes' : fallo(terceros)
          ?? ([ct ? apoyoDebes(ct, euros) : null, pagoTexto].filter((x): x is string => !!x).join(' · ') || 'proveedores y acreedores')}
        tono={pago.estado === 'listo' && pago.v !== null && pago.v < hoy ? 'ambar' : undefined} barras={b(serie('debes'))} />
      <Cifra etiqueta={`${imp.nombre} del trimestre`} clave="inicio.iva" datos={{ impuesto: imp.nombre }} valor={iva.estado === 'listo' ? euros(iva.v.aPagar) : iva.estado === 'fallo' ? '—' : '…'}
        ruta={rutaLibros('registro', 'expedidas')}
        apoyo={iva.estado === 'listo' ? textoIva(queTrimestre, lineasIvaDe(iva.v)) : iva.estado === 'fallo' ? iva.texto : ' '}
        apoyoNodo={iva.estado === 'listo' ? (
          <span className="cxi-iva">
            <span className="cxi-iva-linea" data-testid="iva-trimestre">{queTrimestre}</span>
            {lineasIvaDe(iva.v).map((l) => (
              <span key={l.etiqueta} className="cxi-iva-linea">
                <span>{l.etiqueta}</span> <span className="cxi-cifra-mono">{l.importe}</span>{l.nota && <span className="cxi-iva-nota"> {l.nota}</span>}
              </span>
            ))}
          </span>
        ) : undefined}
        barras={ivaMeses.estado === 'listo' ? b(ivaMeses.v) : []} ia />
    </div>
    </>
  )
}

function Cifra({ etiqueta, clave, datos, valor, apoyo, apoyoNodo, tono, barras: bs, ruta, ia = false }: {
  etiqueta: string
  /** S01: la etiqueta por nivel (la del lector, `etiqueta`, es la de siempre). */
  clave: 'inicio.banco' | 'inicio.teDeben' | 'inicio.debes' | 'inicio.iva'
  /** Los huecos de la etiqueta por nivel ({impuesto}). */
  datos?: Readonly<Record<string, string>>
  valor: string; apoyo: string; tono?: 'verde' | 'ambar'; barras: { alto: number; ultima: boolean }[]; ruta: string; ia?: boolean
  /** Lo mismo que `apoyo`, pintado (con cifras en mono); el lector oye `apoyo`. */
  apoyoNodo?: ReactNode
}) {
  return (
    <Link to={ruta} className="cxi-cifra" aria-label={`${etiqueta}: ${valor}. ${apoyo}`}>
      <span className="cxi-cifra-texto">
        <span className="cxi-cifra-etiqueta"><PorNivel clave={clave} datos={datos} /></span>
        <span className="cxi-cifra-valor">{valor}</span>
        <span className={`cxi-cifra-apoyo${tono ? ` cxi-cifra-apoyo-${tono}` : ''}`}>{apoyoNodo ?? apoyo}</span>
      </span>
      {bs.length > 0 && (
        <span className="cxi-barras" aria-hidden="true">
          {bs.map((b, i) => <span key={i} className={`cxi-barra${b.ultima ? (ia ? ' cxi-barra-ultima-ia' : ' cxi-barra-ultima') : ''}`} style={{ height: b.alto }} />)}
        </span>
      )}
    </Link>
  )
}

// ── «Solo necesito que me digas esto» ──────────────────────────────────────

function Dudas({ accountId, companyId }: { accountId: string; companyId: string }) {
  const cuentas = useCuentasMenu()
  const [sinNombre] = useCarga<number>(() => subcuentasSinNombre(accountId, companyId), `${accountId}|${companyId}`)
  const [ia, recargar] = useCarga<Sugerencia[]>(() => cargarIa(companyId).then((r) => r.sugerencias), companyId)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const sugerencias = ia.estado === 'listo' ? ia.v : []
  const nSinNombre = sinNombre.estado === 'listo' ? sinNombre.v : 0
  // S02 · PR 3: la lista del «Te toca hoy» (las mismas claves) y su total, el de la barra de Inicio.
  const lista = dudas(sugerencias, cuentas, nSinNombre)
  const contado = 'libros' in cuentas
  const total = cuentasDeLaBarra(cuentas).inicio ?? null

  async function responder(s: Sugerencia, acepta: boolean) {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      const anadidos = await responderSugerencia(s.id, acepta)
      setHecho(acepta ? hechoAlAceptar(s, anadidos) : 'Vale, no lo hago. No te lo vuelvo a proponer por lo mismo.')
      recargar(); refrescarCuentasMenu()
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e))
    } finally { setOcupado(false) }
  }

  return (
    <section className="cxi-seccion" aria-labelledby="cxi-dudas">
      <div className="cxi-seccion-cabeza">
        <h2 id="cxi-dudas" className="cxi-seccion-titulo"><PorNivel clave="inicio.pendiente" /></h2>
        <span className="cxi-seccion-apoyo">{ia.estado === 'cargando' || !contado ? '…' : resumenDudas(total, sugerencias.length + (nSinNombre > 0 ? 1 : 0))}</span>
      </div>
      {ia.estado === 'fallo' && <p className="cx-aviso" role="alert">{ia.texto}</p>}
      {ia.estado === 'listo' && contado && lista.length === 0 && total === 0 && <p className="cxi-nada">Nada que decidir ahora. Si algo me hace dudar, te lo pregunto aquí.</p>}
      {lista.map((d) => {
        const s = sugerencias.find((x) => x.id === d.id)
        let acciones: ReactNode
        if (d.tipo === 'sugerencia' && s) {
          acciones = <>
            <button type="button" className="cx-boton" disabled={ocupado} onClick={() => void responder(s, true)}>Sí, hazlo</button>
            <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => void responder(s, false)}>No, gracias</button>
          </>
        } else if (d.tipo === 'sinNombre') {
          acciones = <Link className="cx-boton" to={rutaAjustes('plan')}>Ponerles nombre</Link>
        } else if (d.tipo === 'recibidas') {
          // S02 · PR 2: las recibidas se revisan en Compras y gastos › Facturas recibidas, no en Asientos.
          acciones = <Link className="cx-boton" to={rutaDocumentos('por-revisar')}>Validarlas una a una</Link>
        } else if (d.tipo === 'aclarar') {
          acciones = <Link className="cx-boton" to={rutaDocumentos('por-aclarar')}>Aclararlas</Link>
        } else if (d.tipo === 'compras') {
          acciones = <Link className="cx-boton" to={rutaCompras()}>Mirarlos</Link>
        } else if (d.tipo === 'bancos') {
          acciones = <Link className="cx-boton" to={rutaBancos()}>Ir a Bancos</Link>
        } else if (d.tipo === 'terceros') {
          acciones = <Link className="cx-boton" to={rutaTerceros()}>Revisarlos</Link>
        } else {
          acciones = <Link className="cx-boton" to={rutaLibroDiario('revisar')}>Revisarlos</Link>
        }
        return (
          <div key={d.id} className="cxi-duda">
            <span className={`cxi-duda-inicial cxi-duda-inicial-${d.inicial.toLowerCase()}`} aria-hidden="true">{d.inicial}</span>
            <span className="cxi-duda-texto"><span className="cxi-duda-titulo">{d.titulo}</span><span className="cxi-duda-apoyo">{d.apoyo}</span></span>
            <span className="cxi-duda-acciones">{acciones}</span>
          </div>
        )
      })}
      {hecho && <p className="cx-guardado" role="status">{hecho}</p>}
      {fallo && <p className="cx-aviso" role="alert">No se ha guardado: {fallo}</p>}
    </section>
  )
}

// ── Los impuestos que vienen (S01, paso 4; I01b, punto 7) ──────────────────

/**
 * I01b · De conta_impuesto_calendario (los festivos de verdad y lo ya
 * presentado): el plazo que toca de cada modelo sin presentar en los próximos
 * 15 días (el de domiciliar si se domicilia), el certificado solo si caduca en
 * 30 días o en 7, y el cargo de lo presentado que no ha llegado al banco
 * (impuestos/avisosInicio.ts). Cada aviso lleva a su sitio.
 */
function Impuestos({ companyId }: { companyId: string }) {
  const nivel = useNivel()
  const [c, reintentar] = useCarga<Calendario>(() => leerCalendario(companyId), `${companyId}|calendario`)
  const avisos = c.estado === 'listo' ? avisosInicio(c.v, nivel) : []
  return (
    <section className="cxi-seccion" aria-labelledby="cxi-impuestos">
      <div className="cxi-seccion-cabeza">
        <h2 id="cxi-impuestos" className="cxi-seccion-titulo" style={{ fontSize: 18 }}><PorNivel clave="inicio.impuestos" /></h2>
        {c.estado === 'listo' && <span className="cxi-seccion-apoyo">{avisos.length ? `${avisos.length} ${avisos.length === 1 ? 'aviso' : 'avisos'}` : 'nada en 15 días'}</span>}
      </div>
      {c.estado === 'cargando' && <Hueso ancho={200} />}
      {c.estado === 'fallo' && <ErrorConReintento mensaje={c.texto} reintentar={reintentar} />}
      {c.estado === 'listo' && c.v.modelos.length === 0 && (
        <p className="cxi-nada">Aún no sé qué modelos presentas: se deciden con tu empresa. <Link to={rutaApartadoEmpresa('impuestos')}>Decírmelo</Link></p>
      )}
      {c.estado === 'listo' && c.v.modelos.length > 0 && avisos.length === 0 && (
        <p className="cxi-nada">En los próximos 15 días no toca presentar nada. <Link to={rutaImpuestos()}>Ver el calendario</Link></p>
      )}
      {avisos.map((a) => (
        <Link key={a.clave} to={a.a} className="cxi-impuesto">
          <span className="cxi-impuesto-modelo">{a.modelo ?? 'cert.'}</span>
          <span className="cxi-duda-texto">
            <span className="cxi-duda-titulo" title={a.titulo}>{a.titulo}</span>
            <span className={`cxi-duda-apoyo${a.tono !== 'neutro' ? ' cxt-ambar' : ''}`}>{a.apoyo}</span>
          </span>
        </Link>
      ))}
    </section>
  )
}

// ── «Lo que he hecho yo desde ayer» ────────────────────────────────────────

function HechoYo({ companyId, hoy }: { companyId: string; hoy: string }) {
  const [h, reintentar] = useCarga<HechoDesdeAyer>(() => hechoDesdeAyer(companyId, ayerEnMadrid(hoy)), `${companyId}|${hoy}`)
  return (
    <section className="cxi-hecho" aria-labelledby="cxi-hecho">
      <div className="cxi-hecho-cabeza"><span className="cxi-hecho-punto" aria-hidden="true" /><h2 id="cxi-hecho" className="cxi-hecho-titulo">Lo que he hecho yo desde ayer</h2></div>
      {h.estado === 'cargando' && <Hueso ancho={200} />}
      {h.estado === 'fallo' && <ErrorConReintento mensaje={h.texto} reintentar={reintentar} />}
      {h.estado === 'listo' && (
        <div className="cxi-hecho-rejilla">
          <Dato n={h.v.asientosSolos} uno="asiento validado solo" varios="asientos validados solos" />
          <Dato n={h.v.asientosParaRevisar} uno="asiento propuesto para revisar" varios="asientos propuestos para revisar" />
          <Dato n={h.v.datosDeLaEmpresa} uno="dato de tu empresa puesto por mí" varios="datos de tu empresa puestos por mí" />
          {/* E04 · Las facturas a nombre de esta sociedad que llegaron a otra y he pasado solas aquí. */}
          {h.v.pasadasSolas !== null && (
            <Dato n={h.v.pasadasSolas} uno="factura pasada sola a su sociedad" varios="facturas pasadas solas a su sociedad"
              a={h.v.pasadasSolas > 0 ? `${rutaDocumentos('todas')}&pasadas=1` : undefined} />
          )}
        </div>
      )}
      <Link className="cxi-hecho-enlace" to={rutaAjustes('folvy')}>Ver todo y deshacer lo que no te guste</Link>
    </section>
  )
}

function Dato({ n, uno, varios, a }: { n: number; uno: string; varios: string; /** E04 · Un enlace a verlas. */ a?: string }) {
  const texto = n === 1 ? uno : varios
  return (
    <div className="cxi-hecho-dato">
      <span className="cxi-hecho-numero">{n}</span>
      {a ? <Link className="cxi-hecho-texto" to={a} data-prueba="hecho-pasadas-solas">{texto}</Link> : <span className="cxi-hecho-texto">{texto}</span>}
    </div>
  )
}

// ── «Cerrar <mes>» ─────────────────────────────────────────────────────────

function Cierre({ accountId, companyId, mes }: { accountId: string; companyId: string; mes: string }) {
  const [c, reintentar] = useCarga<{ pasos: PasoCierre[] } | null>(() => cierreDelMes(accountId, companyId, mes), `${accountId}|${companyId}|${mes}`)
  // M01 (Julio, 16/10): un mes ya cerrado fuera (traído de Diez, ejercicio
  // cerrado…) no se pide cerrar: la tarjeta no sale.
  if (c.estado === 'listo' && c.v === null) return null
  const hechos = c.estado === 'listo' && c.v ? c.v.pasos.filter((p) => p.hecho).length : 0
  const total = c.estado === 'listo' && c.v ? c.v.pasos.length : 0
  return (
    <section className="cxi-seccion cxi-cierre" aria-labelledby="cxi-cierre">
      <div className="cxi-seccion-cabeza" style={{ paddingBottom: 6 }}>
        <h2 id="cxi-cierre" className="cxi-seccion-titulo" style={{ fontSize: 18 }}>Cerrar {nombreMes(mes)}</h2>
        {c.estado === 'listo' && <span className="cx-cifra">{hechos} de {total}</span>}
      </div>
      {c.estado === 'cargando' && <Hueso ancho={200} />}
      {c.estado === 'fallo' && <ErrorConReintento mensaje={c.texto} reintentar={reintentar} />}
      {c.estado === 'listo' && c.v && (
        <>
          <div className="cxi-progreso" role="progressbar" aria-valuenow={Math.round((hechos / Math.max(total, 1)) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Cierre de ${nombreMes(mes)}`}>
            <div className="cxi-progreso-barra" style={{ width: `${(hechos / Math.max(total, 1)) * 100}%` }} />
          </div>
          {c.v.pasos.map((p) => (
            <div key={p.texto} className={`cxi-paso ${p.hecho ? 'cxi-paso-hecho' : 'cxi-paso-falta'}`}>
              <span className="cxi-paso-marca" aria-hidden="true">{p.hecho ? '✓' : ''}</span>
              <span className="cxi-paso-texto">{p.texto}</span>
            </div>
          ))}
          <Link className="cx-enlace" to={rutaLibroDiario()}>Ir al libro diario</Link>
        </>
      )}
    </section>
  )
}
