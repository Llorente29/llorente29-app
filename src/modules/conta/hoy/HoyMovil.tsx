// src/modules/conta/hoy/HoyMovil.tsx
//
// Sumied (21/12) · «Hoy» del despacho en el móvil (menos de 768 px), con la cinta encendida en la cuenta
// (movil/interruptor.ts, SegunMovil en module.tsx). Es Hoy del ordenador (HoyDespacho.tsx) en una columna, para revisar
// y aprobar desde el teléfono: las mismas cuentas (hoyDespacho.ts), la misma lectura (services/hoyDespachoService.ts) y
// los mismos destinos (rutasHoy.ts).
//
// De arriba abajo: el día y el titular; dos cifras (lo hecho desde ayer y lo que espera tu sí) y el botón grande a la
// Bandeja; «Solo necesito que me digas esto», con un botón por fila a lo ancho; lo hecho; lo que vence y los clientes, en
// lista (sin tablas, que no caben). Lo que el ordenador enseña y aquí no cabe (clientes en orden como cifra) va en el
// apoyo de su caja: nada se pierde. Regla 7: los clientes, los primeros y «Ver los N».

import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { rutaAltaEmpresa, rutaBandeja, rutaCompras, rutaFichaCliente, rutaImpuestos } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { diaDeHoy, horaEnMadrid, primerNombre, saludo } from '@/modules/conta/lib/inicio'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { leerHoyConGuardada } from '@/modules/conta/services/hoyDespachoService'
import { horaDe } from './lecturaGuardada'
import { MARCA_CRM } from '@/modules/conta/crm/menu'
import { Boton } from '@/modules/conta/diseno'
import {
  clientesConAlgo, estadoVencimiento, filasDeTrabajo, hechoDelDespacho, lineaDelDia, numeroEs, pluralEs, titular, vencimientos,
  type EmpresaHoy,
} from './hoyDespacho'
import { RUTA } from './rutasHoy'
import { useNexoPorEmpresa } from './useNexoPorEmpresa'
import './hoyMovil.css'

const CLIENTES_A_LA_VISTA = 5

const CARGANDO = { estado: 'cargando' } as const

type Carga = { estado: 'cargando' } | { estado: 'listo'; empresas: EmpresaHoy[] } | { estado: 'error'; texto: string }

export default function HoyMovil() {
  const { userName, accountId, userId } = useCuentaConta()
  const { empresas, activa, elegir, cargando } = useEmpresas()
  const navegar = useNavigate()
  const hoy = hoyEnMadrid()
  const [vuelta, setVuelta] = useState(0)
  // 30/12 · Si lo que se enseña es lo guardado de hace un rato: su hora, y si aún se está leyendo de nuevo.
  const [guardada, setGuardada] = useState<{ clave: string; at: number; leyendo: boolean } | null>(null)
  const clave = `${empresas.map((e) => e.id).join(',')}|${hoy}|${vuelta}`
  const [leido, setLeido] = useState<{ clave: string; carga: Carga } | null>(null)
  const carga: Carga = leido && leido.clave === clave ? leido.carga : CARGANDO
  const [todos, setTodos] = useState(false)

  useEffect(() => {
    if (cargando) return
    let vivo = true
    leerHoyConGuardada(userId, accountId, empresas.map((e) => ({ id: e.id, nombre: e.nombre })), hoy, {
      desdeCero: vuelta > 0,
      alTenerGuardada: (r, at) => { if (vivo) { setLeido({ clave, carga: { estado: 'listo', empresas: r } }); setGuardada({ clave, at, leyendo: true }) } },
    })
      .then((r) => { if (vivo) { setLeido({ clave, carga: { estado: 'listo', empresas: r.empresas } }); setGuardada(r.deHora === null ? null : { clave, at: r.deHora, leyendo: false }) } })
      .catch((e: unknown) => { if (vivo) { setGuardada(null); setLeido((antes) => (antes && antes.clave === clave && antes.carga.estado === 'listo' ? antes : { clave, carga: { estado: 'error', texto: e instanceof Error ? e.message : String(e) } })) } })
    return () => { vivo = false }
    // Las empresas van en la clave (por sus ids), con el día y el «Volver a intentarlo».
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, cargando])

  const nexo = useNexoPorEmpresa(accountId)
  const datos = useMemo(() => {
    if (carga.estado !== 'listo') return null
    const filas = filasDeTrabajo(carga.empresas)
    return {
      filas,
      porAprobar: filas.reduce((s, f) => s + f.numero, 0),
      hecho: hechoDelDespacho(carga.empresas),
      clientes: clientesConAlgo(carga.empresas, nexo.por),
      vence: vencimientos(carga.empresas, hoy),
    }
  }, [carga, hoy, nexo.por])

  const ir = (empresaId: string | null, ruta: string) => {
    if (empresaId && empresaId !== activa?.id) elegir(empresaId)
    navegar(ruta)
  }

  if (!cargando && empresas.length === 0) return <Navigate to={rutaAltaEmpresa()} replace />

  const deHora = guardada && guardada.clave === clave ? guardada : null
  const anio = hoy.slice(0, 4)
  const t = datos ? titular(saludo(horaEnMadrid()), primerNombre(userName), datos.hecho.total, datos.porAprobar) : null
  const clientes = datos ? (todos ? datos.clientes.clientes : datos.clientes.clientes.slice(0, CLIENTES_A_LA_VISTA)) : []

  return (
    <div className="shm" data-prueba="hoy-movil">
      <section className="shm-cabeza">
        <p className="shm-dia">{lineaDelDia(diaDeHoy(hoy), anio, empresas.length)}</p>
        <h1 className="shm-titular">
          {t
            ? <>{t.saludo} Desde ayer he hecho <span className="shm-verde">{t.hecho}</span> {datos?.hecho.total === 1 ? 'cosa' : 'cosas'}; te {datos?.porAprobar === 1 ? 'queda' : 'quedan'} <span className="s-cifra">{t.quedan}</span> por aprobar.</>
            : <>{saludo(horaEnMadrid())}{primerNombre(userName) ? `, ${primerNombre(userName)}` : ''}. Estoy mirando todo el despacho…</>}
        </h1>
      </section>

      {deHora && <p className="shm-dia" data-prueba="hoy-hora-guardada">Cifras de las {horaDe(deHora.at)}{deHora.leyendo ? ' · actualizando…' : ''}</p>}

      {carga.estado === 'error' && (
        <div className="shm-aviso" role="alert">
          <span>No he podido leer el despacho: {carga.texto}</span>
          <Boton variante="secundario" onClick={() => setVuelta((v) => v + 1)}>Volver a intentarlo</Boton>
        </div>
      )}

      <section className="shm-cifras" aria-label="El despacho en dos cifras">
        <div className="shm-cifra" data-tono="ok">
          <span className="shm-cifra-etiqueta">Hecho desde ayer</span>
          <span className="shm-cifra-valor s-cifra">{datos ? numeroEs(datos.hecho.total) : '…'}</span>
        </div>
        <div className="shm-cifra">
          <span className="shm-cifra-etiqueta">Para aprobar</span>
          <span className="shm-cifra-valor s-cifra">{datos ? numeroEs(datos.porAprobar) : '…'}</span>
        </div>
      </section>

      <Link className="shm-bandeja" to={rutaBandeja()} data-prueba="hoy-movil-bandeja">
        <span>Abrir Conversaciones</span>
        <span className="shm-bandeja-apoyo">aprobar en bloque, una a una o corregir</span>
      </Link>

      <section className="shm-caja" aria-labelledby="shm-trabajo">
        <h2 className="shm-caja-titulo" id="shm-trabajo">Solo necesito que me digas esto</h2>
        {!datos && <p className="shm-vacio">Contando lo de cada cliente…</p>}
        {datos && datos.filas.length === 0 && <p className="shm-vacio">Nada espera tu sí en ningún cliente.</p>}
        {datos?.filas.map((f) => (
          <div key={f.clave} className="shm-fila" data-tono={f.tono} data-prueba={`hoy-movil-trabajo-${f.clave}`}>
            <span className="shm-fila-numero s-cifra" aria-hidden="true">{numeroEs(f.numero)}</span>
            <span className="shm-fila-que">
              <span className="shm-fila-titulo">{f.titulo}</span>
              <span className="shm-apoyo">{f.apoyo}</span>
            </span>
            <Boton variante={f.clave === datos.filas[0].clave ? 'principal' : 'secundario'}
              aria-label={f.primera ? `${f.accion}: ${f.titulo}, empezando por ${f.primera.nombre}` : `${f.accion}: ${f.titulo}`}
              onClick={() => ir(f.primera?.id ?? null, RUTA[f.clave]())}>{f.accion}</Boton>
          </div>
        ))}
      </section>

      <section className="shm-caja" aria-labelledby="shm-hecho">
        <h2 className="shm-caja-titulo" id="shm-hecho">Lo que he hecho yo desde ayer</h2>
        {!datos && <p className="shm-vacio">…</p>}
        {datos && (
          <dl className="shm-hecho">
            <Hecho n={datos.hecho.asientosSolos} que="asientos validados solos" />
            <Hecho n={datos.hecho.asientosParaRevisar} que="asientos propuestos para revisar" />
            <Hecho n={datos.hecho.datosDeLaEmpresa} que="datos de tus clientes puestos por mí" />
            {datos.hecho.pasadasSolas !== null && <Hecho n={datos.hecho.pasadasSolas} que="facturas pasadas solas a su sociedad" />}
          </dl>
        )}
        {datos && datos.hecho.sinContar > 0 && <p className="shm-pie">Sin contar {pluralEs(datos.hecho.sinContar, 'cliente', 'clientes')}.</p>}
      </section>

      <section className="shm-caja" aria-labelledby="shm-vence">
        <div className="shm-caja-cabeza">
          <h2 className="shm-caja-titulo" id="shm-vence">Vence en dos semanas</h2>
          <Link className="shm-enlace" to={rutaImpuestos()}>Impuestos</Link>
        </div>
        {!datos && <p className="shm-vacio">…</p>}
        {datos && datos.vence.filas.length === 0 && <p className="shm-vacio">Ningún cliente tiene un plazo en las próximas dos semanas.</p>}
        {datos && datos.vence.filas.length > 0 && (
          <ul className="shm-lista">
            {datos.vence.filas.map((v) => {
              const e = estadoVencimiento(v.dias)
              return (
                <li key={`${v.hasta}|${v.modelo}|${v.que}`} className="shm-lista-fila">
                  <span className="shm-fila-que">
                    <span className="shm-fila-titulo">{v.modelo} · {v.que}</span>
                    <span className="shm-apoyo s-cifra">{v.hasta.slice(8, 10)}/{v.hasta.slice(5, 7)} · {pluralEs(v.clientes, 'cliente', 'clientes')}</span>
                  </span>
                  <span className="shm-chip" data-tono={e.tono}>{e.texto}</span>
                </li>
              )
            })}
          </ul>
        )}
        {datos && datos.vence.sinContar > 0 && <p className="shm-pie">Sin contar {pluralEs(datos.vence.sinContar, 'cliente', 'clientes')}: no he podido leer sus impuestos.</p>}
      </section>

      <section className="shm-caja" aria-labelledby="shm-clientes">
        <div className="shm-caja-cabeza">
          <h2 className="shm-caja-titulo" id="shm-clientes">Clientes que necesitan algo de ti</h2>
          {datos && <span className="shm-apoyo">{numeroEs(datos.clientes.enOrden)} de {numeroEs(empresas.length)} en orden</span>}
        </div>
        {nexo.fallo && <p className="shm-vacio" role="alert">No se ha podido leer lo de {MARCA_CRM.nombre}.</p>}
        {!datos && <p className="shm-vacio">…</p>}
        {datos && datos.clientes.clientes.length === 0 && <p className="shm-vacio">Todos tus clientes están en orden.</p>}
        {clientes.length > 0 && (
          <ul className="shm-lista">
            {clientes.map((c) => (
              <li key={c.id}>
                <button type="button" className="shm-lista-fila shm-cliente" onClick={() => navegar(rutaFichaCliente(c.id), c.clave ? { state: { siNo: c.clave } } : undefined)}>
                  <span className="shm-fila-que">
                    <span className="shm-fila-titulo">{c.nombre}</span>
                    <span className="shm-apoyo">{c.que}</span>
                  </span>
                  <span className="shm-cliente-n s-cifra">{numeroEs(c.total)}</span>
                </button>
                {c.nexo && <Link className="shm-nexo" data-urgente={c.nexo.urgente || undefined} to={c.nexo.ruta}>{MARCA_CRM.nombre}: {c.nexo.texto}</Link>}
              </li>
            ))}
          </ul>
        )}
        {datos && datos.clientes.clientes.length > CLIENTES_A_LA_VISTA && (
          <div className="shm-pie">
            <Boton variante="enlace" onClick={() => setTodos((v) => !v)}>{todos ? 'Ver menos' : `Ver los ${numeroEs(datos.clientes.clientes.length)}`}</Boton>
          </div>
        )}
      </section>

      <section className="shm-caja shm-proximo">
        <span className="shm-chip" data-tono="accion">Llega con el paso 5</span>
        <strong>Notificaciones de Hacienda y Seguridad Social</strong>
        <span className="shm-apoyo">Cuando lleguen, saldrán aquí y en la bandeja, con su respuesta redactada.</span>
      </section>

      <div className="shm-final">
        <Link className="shm-enlace" to={`${rutaCompras()}?subir=1`}>Subir una factura</Link>
      </div>
    </div>
  )
}

function Hecho({ n, que }: { n: number; que: string }) {
  return (
    <div className="shm-hecho-fila">
      <dt className="shm-hecho-n s-cifra">{numeroEs(n)}</dt>
      <dd>{que}</dd>
    </div>
  )
}
