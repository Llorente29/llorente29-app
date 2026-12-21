// src/modules/conta/fichaCliente/FichaClientePage.tsx
//
// Sumied (21/12) · La ficha del cliente (lienzo «Sumied, sistema de diseño (paso 1)», tablero Ficha): un cliente entero en
// una pantalla, con la forma de trabajar de Hoy y la Bandeja. Lo hecho primero: lo que he hecho yo desde ayer en este
// cliente, lo que espera tu sí (con «Una a una» y «Aprobar N», que aprueba en bloque lo que está listo, con «Deshacer») y
// los impuestos que vienen. Arriba, su nombre, cómo está, «Cambiar de cliente» y las pestañas de sus áreas, que abren la
// pantalla de siempre de ESTA empresa (la eligen antes).
//
// Detrás de las marcas, sin quitar nada: con la cinta verde (`sumied_cinta`) o la barra clara (`sumied_barra`), y en el
// móvil con cualquiera de las dos. Sin ellas, esta dirección lleva a Despacho › Empresas, como hasta hoy. Los asientos no
// cambian: se aprueban con lo mismo que la Bandeja (bandejaService.aprobar), y se abren en su pantalla de siempre.
//
// Las cuentas, puras: fichaCliente.ts. Las lecturas: services/fichaClienteService.ts y las del Inicio de una empresa
// (cifrasService, inicioService). El aspecto: el de Hoy (hoy.css) y fichaCliente.css (solo --s-*).

import { useEffect, useMemo } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  CONTA, rutaBancos, rutaConta, rutaDocumentos, rutaFichaCliente, rutaImpuestos, rutaLibroDiario, rutaNuevoAsiento,
} from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas, type EmpresaResumen } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { usePielBarra } from '@/modules/conta/barra/interruptor'
import { usePiel } from '@/modules/conta/cinta360/interruptor'
import { useSumiedMovil } from '@/modules/conta/movil/interruptor'
import { FichasMovil } from '@/modules/conta/movil/SegunMovil'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { trimestreDe } from '@/modules/conta/lib/inicio'
import { apoyoDebes, apoyoTeDeben, cifraBancos, cifrasTerceros, frasePorValidar, fraseSegunElBanco } from '@/modules/conta/lib/cifrasLibro'
import { leerSaldoBancos, leerSaldosTerceros } from '@/modules/conta/services/cifrasService'
import { ivaDelTrimestre } from '@/modules/conta/services/inicioService'
import { leerFichaCliente } from '@/modules/conta/services/fichaClienteService'
import { useImpuestoEmpresa } from '@/modules/conta/hooks/useImpuestoEmpresa'
import { formatoImporte } from '@/modules/conta/nucleo/piezas/logica'
import { AvisoHecho, Boton, FilaTrabajo } from '@/modules/conta/diseno'
import { useAprobarConDeshacer } from '@/modules/conta/bandeja/useAprobarConDeshacer'
import { DE_SIEMPRE } from '@/modules/conta/hoy/rutasHoy'
import { numeroEs } from '@/modules/conta/hoy/hoyDespacho'
import {
  PESTANAS_CLIENTE, contadorPestana, estadoCliente, fechaEs, filasDelCliente, impuestosQueVienen, inicialesCliente, porAprobar, vencenYa,
  type DestinoPestana, type LeidoCliente,
} from './fichaCliente'
import '@/modules/conta/hoy/hoy.css'
import './fichaCliente.css'

const AUN_NO = 'Aún no está en Sumied.'
const euros = (n: number): string => `${formatoImporte(n)} €`

export default function FichaClientePage() {
  const barra = usePielBarra()
  const cinta = usePiel()
  const movil = useSumiedMovil()
  if (movil) return <FichasMovil><Ficha /></FichasMovil>
  // Sin la barra clara ni la cinta, como hasta hoy: la lista de empresas del despacho.
  if (barra !== 'barra' && cinta !== 'cinta') return <Navigate to={rutaConta(CONTA.rutas.despachoEmpresas)} replace />
  if (barra === 'barra') return <Ficha />
  // Con la cinta, las fichas del sistema (--s-* de .s-despacho), como Hoy y la Bandeja.
  return <div className="cx-colores s-despacho" data-tema="claro" data-densidad="comoda"><Ficha /></div>
}

function Ficha() {
  const { empresa: pedida } = useParams()
  const { empresas, activa, cargando } = useEmpresas()
  if (cargando) return <div className="sh fcl"><p className="sh-vacio" aria-busy="true">Buscando el cliente…</p></div>
  if (!cargando && empresas.length === 0) return <Navigate to={rutaConta(CONTA.rutas.alta)} replace />
  const cliente = pedida ? empresas.find((e) => e.id === pedida) ?? null : activa
  if (!cliente) {
    return (
      <div className="sh fcl" data-prueba="ficha-cliente">
        <section className="sh-caja sh-proximo" role="alert">
          <strong>No encuentro ese cliente entre los tuyos.</strong>
          <span className="sh-apoyo">Puede que ya no esté en el despacho o que el enlace sea de otra cuenta.</span>
          <Link className="sh-enlace" to={rutaConta(CONTA.rutas.despachoEmpresas)}>Ver tus empresas</Link>
        </section>
      </div>
    )
  }
  return <FichaDe key={cliente.id} cliente={cliente} empresas={empresas} />
}

function FichaDe({ cliente, empresas }: { cliente: EmpresaResumen; empresas: readonly EmpresaResumen[] }) {
  const { accountId, userName, userId } = useCuentaConta()
  const { activa, elegir } = useEmpresas()
  const navegar = useNavigate()
  const hoy = hoyEnMadrid()
  const id = cliente.id

  const leido = useLeer<LeidoCliente>(accountId ? () => leerFichaCliente(accountId, { id, nombre: cliente.nombre }, hoy) : null, `${accountId}|${id}|${hoy}|ficha`)
  const quien = useMemo(() => ({ accountId: accountId ?? '', nombre: userName, userId: userId ?? null }), [accountId, userName, userId])
  const { fuera, aviso, setAviso, aprobarEstos, deshacer, puedeDeshacer } = useAprobarConDeshacer(quien)

  const datos = useMemo(() => {
    if (!leido.datos) return null
    const { filas, sinLeer } = filasDelCliente(leido.datos, fuera)
    const impuestos = leido.datos.avisos ? impuestosQueVienen(leido.datos.avisos, hoy) : null
    return { filas, sinLeer, impuestos, hecho: leido.datos.hecho, estado: estadoCliente(filas, sinLeer.length) }
  }, [leido.datos, fuera, hoy])

  /** Elige esta empresa (si hace falta) y abre la pantalla. */
  const ir = (ruta: string) => {
    if (id !== activa?.id) elegir(id)
    navegar(ruta)
  }
  const rutaDe = (d: Exclude<DestinoPestana, null>): string => ({
    resumen: rutaFichaCliente(id), diario: rutaLibroDiario(), impuestos: rutaImpuestos(), laboral: rutaConta(CONTA.rutas.laboral),
    bancos: rutaBancos(), documentos: rutaDocumentos(),
  })[d]

  // Tecla M: el asiento manual, siempre a un clic (fuera de un campo), en este cliente.
  useEffect(() => {
    const alPulsar = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey || escribiendo(ev.target)) return
      if (ev.key === 'm' || ev.key === 'M') {
        ev.preventDefault()
        if (id !== activa?.id) elegir(id)
        navegar(rutaNuevoAsiento())
      }
    }
    window.addEventListener('keydown', alPulsar)
    return () => window.removeEventListener('keydown', alPulsar)
  }, [id, activa?.id, elegir, navegar])

  const otras = empresas.filter((e) => !e.inactiva || e.id === id)
  const nAprobar = datos ? porAprobar(datos.filas) : null
  const nVencen = datos?.impuestos ? vencenYa(datos.impuestos) : null

  return (
    <div className="sh fcl" data-prueba="ficha-cliente">
      <section className="fcl-cabeza" aria-labelledby="fcl-nombre">
        <div className="fcl-cabeza-fila">
          <span className="fcl-iniciales" aria-hidden="true">{inicialesCliente(cliente.nombre)}</span>
          <div className="fcl-titulos">
            <p className="sh-dia">
              <Link className="sh-enlace" to={rutaConta(CONTA.rutas.despachoEmpresas)}>Clientes</Link>
              {cliente.nif && <> · <span className="fcl-mono">{cliente.nif}</span></>}
              {cliente.razonSocial && cliente.razonSocial !== cliente.nombre && <> · {cliente.razonSocial}</>}
            </p>
            <h1 className="fcl-nombre" id="fcl-nombre">{cliente.nombre}</h1>
            <p className="fcl-estado">
              {datos
                ? <span className="sh-chip fcl-chip" data-tono={datos.estado.tono} data-prueba="ficha-estado">{datos.estado.texto}</span>
                : <span className="sh-apoyo">Mirando cómo está…</span>}
              {cliente.inactiva && <span className="sh-chip">Inactiva: se mira, no se cambia</span>}
            </p>
          </div>
          <div className="fcl-acciones">
            <label className="fcl-cambiar">
              <span className="fcl-cambiar-texto">Cambiar de cliente</span>
              <select value={id} onChange={(ev) => navegar(rutaFichaCliente(ev.target.value))} data-prueba="ficha-cambiar">
                {otras.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select>
            </label>
            <Boton variante="secundario" tecla="M" atajo="M" onClick={() => ir(rutaNuevoAsiento())}>Asiento manual</Boton>
          </div>
        </div>
        <nav className="fcl-pestanas" aria-label={`Áreas de ${cliente.nombre}`}>
          {PESTANAS_CLIENTE.map((p) => {
            const c = contadorPestana(p.id, nAprobar, nVencen)
            const contenido = <>{p.nombre}{c && <span className="fcl-contador s-cifra" data-tono={c.tono}>{numeroEs(c.n)}</span>}</>
            if (p.destino === 'resumen') return <span key={p.id} className="fcl-pestana" aria-current="page">{contenido}</span>
            if (p.destino === null) return <span key={p.id} className="fcl-pestana" aria-disabled="true" title={AUN_NO}>{contenido}</span>
            const destino = p.destino
            return (
              <a key={p.id} className="fcl-pestana" href={rutaDe(destino)} data-prueba={`ficha-pestana-${p.id}`}
                onClick={(ev) => { ev.preventDefault(); ir(rutaDe(destino)) }}>{contenido}</a>
            )
          })}
        </nav>
      </section>

      {aviso && (
        <div className="fcl-aviso">
          <AvisoHecho tono={aviso.tono} deshacer={puedeDeshacer(aviso.deshacer) ? () => deshacer(aviso.deshacer as number) : undefined}
            cerrar={() => setAviso(null)}>{aviso.texto}</AvisoHecho>
        </div>
      )}

      {leido.error && (
        <div className="sh-aviso" role="alert">
          No he podido leer este cliente: {leido.error}
          <Boton variante="secundario" onClick={leido.recargar}>Volver a intentarlo</Boton>
        </div>
      )}

      <Cifras accountId={accountId ?? ''} companyId={id} hoy={hoy} />

      <section className="sh-dos">
        <div className="sh-caja sh-trabajo">
          <div className="sh-caja-cabeza">
            <h2 className="sh-caja-titulo">Solo necesito que me digas esto</h2>
            <span className="sh-apoyo">de {cliente.nombre}</span>
          </div>
          {!datos && !leido.error && <p className="sh-vacio" aria-busy="true">Contando lo de este cliente…</p>}
          {datos && datos.filas.length === 0 && datos.sinLeer.length === 0 && <p className="sh-vacio">Nada espera tu sí en este cliente.</p>}
          {datos?.filas.map((f) => (
            <div key={f.clave} className="fcl-fila" data-prueba={`ficha-trabajo-${f.clave}`}>
              <FilaTrabajo numero={f.numero} aprobables={f.listas.length} que={f.titulo} quien={f.quien} tono={f.tono}
                unaAUna={() => ir(DE_SIEMPRE[f.clave]())}
                aprobar={f.tipo && f.listas.length > 0 ? () => aprobarEstos(f.tipo as NonNullable<typeof f.tipo>, f.listas) : undefined} />
            </div>
          ))}
          {datos && datos.sinLeer.length > 0 && (
            <p className="sh-pie" role="alert">No he podido leer: {datos.sinLeer.join(', ')}. <button type="button" className="sh-cliente" onClick={leido.recargar}>Volver a intentarlo</button></p>
          )}
        </div>

        <div className="sh-columna">
          <div className="sh-caja">
            <div className="sh-caja-cabeza"><h2 className="sh-caja-titulo">Lo que he hecho yo desde ayer</h2></div>
            {!datos && <p className="sh-vacio">…</p>}
            {datos && !datos.hecho && <p className="sh-vacio">No he podido leerlo.</p>}
            {datos?.hecho && (
              <dl className="sh-hecho">
                <Hecho n={datos.hecho.asientosSolos} que="asientos validados solos" />
                <Hecho n={datos.hecho.asientosParaRevisar} que="asientos propuestos para revisar" />
                <Hecho n={datos.hecho.datosDeLaEmpresa} que="datos del cliente puestos por mí" />
                {datos.hecho.pasadasSolas !== null && <Hecho n={datos.hecho.pasadasSolas} que="facturas pasadas solas a su sociedad" />}
              </dl>
            )}
          </div>
          <div className="sh-caja sh-proximo">
            <span className="sh-chip" data-tono="accion">Aún no está en Sumied</span>
            <strong>Relación con el cliente</strong>
            <span className="sh-apoyo">Las horas que le dedicas, el margen, las conversaciones y lo que le conviene contratar saldrán aquí.</span>
          </div>
        </div>
      </section>

      <section className="sh-caja sh-tabla-caja" aria-labelledby="fcl-impuestos">
        <div className="sh-caja-cabeza">
          <h2 className="sh-caja-titulo" id="fcl-impuestos">Impuestos que vienen</h2>
          <span className="sh-apoyo">los próximos dos meses</span>
          <a className="sh-enlace" href={rutaImpuestos()} onClick={(ev) => { ev.preventDefault(); ir(rutaImpuestos()) }}>Ver sus impuestos</a>
        </div>
        {!datos && <p className="sh-vacio">…</p>}
        {datos && datos.impuestos === null && <p className="sh-vacio">No he podido leer sus impuestos.</p>}
        {datos?.impuestos && datos.impuestos.length === 0 && <p className="sh-vacio">No tiene ningún plazo en los próximos dos meses.</p>}
        {datos?.impuestos && datos.impuestos.length > 0 && (
          <table className="sh-tabla">
            <thead><tr><th scope="col">Modelo</th><th scope="col">Vence</th><th scope="col">Estado</th></tr></thead>
            <tbody>
              {datos.impuestos.map((v) => (
                <tr key={v.clave}>
                  <th scope="row">{v.modelo} · {v.que}</th>
                  <td className="s-cifra">{fechaEs(v.hasta)}</td>
                  <td><span className="sh-chip" data-tono={v.chip.tono}>{v.chip.texto}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}

/** Las cuatro cifras del cliente, las mismas del Inicio de una empresa (cada una con su lectura). */
function Cifras({ accountId, companyId, hoy }: { accountId: string; companyId: string; hoy: string }) {
  const mes = `${hoy.slice(0, 7)}-01`
  const bancos = useLeer(() => leerSaldoBancos(companyId, hoy), `${companyId}:${hoy}:bancos`)
  const terceros = useLeer(() => leerSaldosTerceros(companyId, hoy), `${companyId}:${hoy}:terceros`)
  const iva = useLeer(accountId ? () => ivaDelTrimestre(accountId, companyId, mes, hoy) : null, `${accountId}:${companyId}:${mes}:${hoy}:iva`)
  const imp = useImpuestoEmpresa(accountId, companyId)
  const cb = bancos.datos ? cifraBancos(bancos.datos.filas) : null
  const ct = terceros.datos ? cifrasTerceros(terceros.datos.filas) : null
  const t = trimestreDe(mes)
  const valor = (error: string | null, x: number | null | undefined) => (error ? '—' : x === null || x === undefined ? '…' : euros(x))
  return (
    <section className="sh-cifras" aria-label="El cliente en cuatro cifras">
      <Cifra etiqueta="Bancos, en contabilidad" valor={valor(bancos.error, cb?.validado)}
        pie={bancos.error ? 'No he podido leerlo' : cb ? [frasePorValidar(cb.propuesto, euros), fraseSegunElBanco(cb.extracto, euros)].filter(Boolean).join(' · ') : ''} />
      <Cifra etiqueta="Le deben" valor={valor(terceros.error, ct?.teDeben)} pie={terceros.error ? 'No he podido leerlo' : ct ? apoyoTeDeben(ct, euros) : ''} />
      <Cifra etiqueta="Debe" valor={valor(terceros.error, ct?.debes)}
        pie={terceros.error ? 'No he podido leerlo' : ct ? apoyoDebes(ct, euros) ?? 'proveedores y acreedores, del libro' : ''} />
      <Cifra etiqueta={`${imp.nombre} del ${t.nombre}${t.hasta >= hoy ? ', hasta hoy' : ''}`} valor={valor(iva.error, iva.datos?.aPagar)}
        pie={iva.error ? 'No he podido leerlo' : iva.datos ? `ventas ${euros(iva.datos.repercutido)} · compras −${euros(iva.datos.soportado)}` : ''} />
    </section>
  )
}

function Cifra({ etiqueta, valor, pie }: { etiqueta: string; valor: string; pie: string }) {
  return (
    <div className="sh-cifra">
      <span className="sh-cifra-etiqueta">{etiqueta}</span>
      <span className="sh-cifra-valor fcl-cifra-valor s-cifra">{valor}</span>
      <span className="sh-apoyo">{pie}</span>
    </div>
  )
}

function Hecho({ n, que }: { n: number; que: string }) {
  return (
    <div className="sh-hecho-fila">
      <dt className="sh-hecho-n s-cifra">{numeroEs(n)}</dt>
      <dd>{que}</dd>
    </div>
  )
}

const escribiendo = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))

