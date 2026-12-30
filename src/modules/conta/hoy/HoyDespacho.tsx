// src/modules/conta/hoy/HoyDespacho.tsx
//
// Paso 2 de Sumied (20/12) · «Hoy», del despacho entero (lienzo «El despacho que se hace solo», tablero 2): el Inicio
// en el ordenador (en el móvil, HoyMovil).
//
// De arriba abajo, como el lienzo:
//   · el día y los clientes; el titular («Desde ayer he hecho N cosas; te quedan M por aprobar») y «Añadir»;
//   · cuatro cifras: lo hecho desde ayer, lo que espera tu sí, los clientes en orden y lo que vence en dos semanas;
//   · «Solo necesito que me digas esto» (una fila por trabajo, de todos los clientes) y «Lo que he hecho yo desde ayer»;
//   · «Vence en las próximas dos semanas» y «Clientes que necesitan algo de ti».
// Lo que el lienzo enseña y Sumied aún no sabe (horas ahorradas, recargos, notificaciones) no sale con una cifra
// inventada; las notificaciones, con su «llega con el paso 5», como en el lienzo.
//
// Las cuentas, puras: hoyDespacho.ts. Las lecturas: services/hoyDespachoService.ts. El aspecto: hoy.css (solo --s-*).
// Las pantallas a las que lleva son de UNA empresa: cada botón elige antes la empresa con más de eso.

import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { rutaAltaEmpresa, rutaCompras, rutaFichaCliente, rutaImpuestos, rutaNuevoAsiento, rutaTerceros } from '@/config/navegacion'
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
  type ClaveTrabajo, type EmpresaHoy,
} from './hoyDespacho'
import { RUTA } from './rutasHoy'
import { useNexoPorEmpresa } from './useNexoPorEmpresa'
import './hoy.css'

const CLIENTES_A_LA_VISTA = 8

const CARGANDO = { estado: 'cargando' } as const

type Carga = { estado: 'cargando' } | { estado: 'listo'; empresas: EmpresaHoy[] } | { estado: 'error'; texto: string }

export default function HoyDespacho() {
  const { userName, accountId, userId } = useCuentaConta()
  const { empresas, activa, elegir, cargando } = useEmpresas()
  const navegar = useNavigate()
  const hoy = hoyEnMadrid()
  const [vuelta, setVuelta] = useState(0)
  // 30/12 · Si lo que se enseña es lo guardado de hace un rato: su hora, y si aún se está leyendo de nuevo.
  const [guardada, setGuardada] = useState<{ clave: string; at: number; leyendo: boolean } | null>(null)
  const clave = `${empresas.map((e) => e.id).join(',')}|${hoy}|${vuelta}`
  // Lo leído, con la clave de lo que se pidió: otra clave es «cargando» (sin setState dentro del efecto).
  const [leido, setLeido] = useState<{ clave: string; carga: Carga } | null>(null)
  const carga: Carga = leido && leido.clave === clave ? leido.carga : CARGANDO
  // 26/12 · Cuántos clientes lleva leídos mientras lee (no son cifras: hasta leer todos no se dice ni «nada pendiente»).
  const [avance, setAvance] = useState<{ clave: string; leidas: number } | null>(null)
  const leidas = avance && avance.clave === clave ? avance.leidas : 0

  useEffect(() => {
    if (cargando) return
    let vivo = true
    leerHoyConGuardada(userId, accountId, empresas.map((e) => ({ id: e.id, nombre: e.nombre })), hoy, {
      alAvanzar: (n) => { if (vivo) setAvance({ clave, leidas: n }) }, desdeCero: vuelta > 0,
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

  /** Elige la empresa (si hace falta) y abre la pantalla. */
  const ir = (empresaId: string | null, ruta: string) => {
    if (empresaId && empresaId !== activa?.id) elegir(empresaId)
    navegar(ruta)
  }

  // Sin empresa todavía, como el Inicio de siempre: al alta conversada.
  if (!cargando && empresas.length === 0) return <Navigate to={rutaAltaEmpresa()} replace />

  const deHora = guardada && guardada.clave === clave ? guardada : null
  const anio = hoy.slice(0, 4)
  const t = datos ? titular(saludo(horaEnMadrid()), primerNombre(userName), datos.hecho.total, datos.porAprobar) : null

  return (
    <div className="sh" data-prueba="hoy-despacho">
      <section className="sh-cabeza">
        <div className="sh-titulos">
          <p className="sh-dia">{lineaDelDia(diaDeHoy(hoy), anio, empresas.length)}</p>
          <h1 className="sh-titular">
            {t
              ? <>{t.saludo} Desde ayer he hecho <span className="sh-verde">{t.hecho}</span> {datos?.hecho.total === 1 ? 'cosa' : 'cosas'}; te {datos?.porAprobar === 1 ? 'queda' : 'quedan'} <span className="s-cifra">{t.quedan}</span> por aprobar.</>
              : <>{saludo(horaEnMadrid())}{primerNombre(userName) ? `, ${primerNombre(userName)}` : ''}. Estoy mirando todo el despacho{leidas > 0 ? `: ${numeroEs(Math.min(leidas, empresas.length))} de ${numeroEs(empresas.length)} clientes` : ''}…</>}
          </h1>
        </div>
        <div className="sh-acciones">
          <Anadir />
        </div>
      </section>

      {deHora && <p className="sh-apoyo" data-prueba="hoy-hora-guardada">Cifras de las {horaDe(deHora.at)}{deHora.leyendo ? ' · actualizando…' : ''}</p>}

      {carga.estado === 'error' && (
        <div className="sh-aviso" role="alert">
          No he podido leer el despacho: {carga.texto}
          <Boton variante="secundario" onClick={() => setVuelta((v) => v + 1)}>Volver a intentarlo</Boton>
        </div>
      )}

      <section className="sh-cifras" aria-label="El despacho en cuatro cifras">
        <Cifra etiqueta="Hecho por Sumied desde ayer" tono="ok" valor={datos ? numeroEs(datos.hecho.total) : '…'}
          pie={datos ? (datos.hecho.sinContar > 0 ? `sin contar en ${pluralEs(datos.hecho.sinContar, 'cliente', 'clientes')}` : 'sin que nadie lo tocara') : ''} />
        <Cifra etiqueta="Para aprobar" valor={datos ? numeroEs(datos.porAprobar) : '…'}
          pie={datos ? (datos.filas.length === 0 ? 'nada espera tu sí' : `de ${pluralEs(datos.filas.length, 'tipo', 'tipos')}`) : ''} />
        <Cifra etiqueta="Clientes en orden" valor={datos ? numeroEs(datos.clientes.enOrden) : '…'}
          pie={datos ? `de ${numeroEs(empresas.length)}${datos.clientes.sinContar > 0 ? ` · sin contar ${numeroEs(datos.clientes.sinContar)}` : ''}` : ''} />
        <Cifra etiqueta="Vence en dos semanas" valor={datos ? numeroEs(datos.vence.obligaciones) : '…'}
          pie={datos ? (datos.vence.filas.length === 0 ? 'ninguna obligación' : `${pluralEs(datos.vence.filas.length, 'plazo', 'plazos')} distintos`) : ''} />
      </section>

      <section className="sh-dos">
        <div className="sh-caja sh-trabajo">
          <div className="sh-caja-cabeza">
            <h2 className="sh-caja-titulo">Solo necesito que me digas esto</h2>
            <span className="sh-apoyo">de todos tus clientes, de más a menos urgente</span>
          </div>
          {!datos && <p className="sh-vacio">Leyendo lo de cada cliente{leidas > 0 ? `: ${numeroEs(Math.min(leidas, empresas.length))} de ${numeroEs(empresas.length)}` : ''}. Hasta acabar no digo cuánto queda pendiente.</p>}
          {datos && datos.filas.length === 0 && <p className="sh-vacio">Nada espera tu sí en ningún cliente.</p>}
          {datos?.filas.map((f) => (
            <div key={f.clave} className="sh-fila" data-tono={f.tono} data-prueba={`hoy-trabajo-${f.clave}`}>
              <span className="sh-fila-numero s-cifra" aria-hidden="true">{numeroEs(f.numero)}</span>
              <span className="sh-fila-que">
                <span className="sh-fila-titulo">{f.titulo}</span>
                <span className="sh-apoyo">{f.apoyo}</span>
              </span>
              <Boton variante={f.tono === 'accion' && f.clave === datos.filas[0].clave ? 'principal' : 'secundario'}
                aria-label={f.primera ? `${f.accion}: ${f.titulo}, empezando por ${f.primera.nombre}` : `${f.accion}: ${f.titulo}`}
                onClick={() => ir(f.primera?.id ?? null, RUTA[f.clave]())}>{f.accion}</Boton>
            </div>
          ))}
        </div>

        <div className="sh-columna">
          <div className="sh-caja">
            <div className="sh-caja-cabeza"><h2 className="sh-caja-titulo">Lo que he hecho yo desde ayer</h2></div>
            {!datos && <p className="sh-vacio">…</p>}
            {datos && (
              <dl className="sh-hecho">
                <Hecho n={datos.hecho.asientosSolos} que="asientos validados solos" />
                <Hecho n={datos.hecho.asientosParaRevisar} que="asientos propuestos para revisar" />
                <Hecho n={datos.hecho.datosDeLaEmpresa} que="datos de tus clientes puestos por mí" />
                {datos.hecho.pasadasSolas !== null && <Hecho n={datos.hecho.pasadasSolas} que="facturas pasadas solas a su sociedad" />}
              </dl>
            )}
          </div>
          <div className="sh-caja sh-proximo">
            <span className="sh-chip" data-tono="accion">Llega con el paso 5</span>
            <strong>Notificaciones de Hacienda y Seguridad Social</strong>
            <span className="sh-apoyo">Cuando lleguen, saldrán aquí y en la bandeja, con su respuesta redactada.</span>
          </div>
        </div>
      </section>

      <section className="sh-caja sh-tabla-caja" aria-labelledby="sh-vence">
        <div className="sh-caja-cabeza">
          <h2 className="sh-caja-titulo" id="sh-vence">Vence en las próximas dos semanas</h2>
          <span className="sh-apoyo">cada modelo, para todos tus clientes que lo presentan</span>
          <Link className="sh-enlace" to={rutaImpuestos()}>Ir a impuestos</Link>
        </div>
        {!datos && <p className="sh-vacio">…</p>}
        {datos && datos.vence.filas.length === 0 && <p className="sh-vacio">Ningún cliente tiene un plazo en las próximas dos semanas.</p>}
        {datos && datos.vence.filas.length > 0 && (
          <table className="sh-tabla">
            <thead><tr><th scope="col">Modelo</th><th scope="col">Vence</th><th scope="col" className="sh-der">Clientes</th><th scope="col">Estado</th></tr></thead>
            <tbody>
              {datos.vence.filas.map((v) => {
                const e = estadoVencimiento(v.dias)
                return (
                  <tr key={`${v.hasta}|${v.modelo}|${v.que}`}>
                    <th scope="row">{v.modelo} · {v.que}</th>
                    <td className="s-cifra">{v.hasta.slice(8, 10)}/{v.hasta.slice(5, 7)}/{v.hasta.slice(0, 4)}</td>
                    <td className="s-cifra sh-der">{numeroEs(v.clientes)}</td>
                    <td><span className="sh-chip" data-tono={e.tono}>{e.texto}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        {datos && datos.vence.sinContar > 0 && <p className="sh-pie">Sin contar {pluralEs(datos.vence.sinContar, 'cliente', 'clientes')}: no he podido leer sus impuestos.</p>}
      </section>

      <section className="sh-caja sh-tabla-caja" aria-labelledby="sh-clientes">
        <div className="sh-caja-cabeza">
          <h2 className="sh-caja-titulo" id="sh-clientes">Clientes que necesitan algo de ti</h2>
          {datos && <span className="sh-apoyo">{numeroEs(datos.clientes.enOrden)} de {numeroEs(empresas.length)} están en orden</span>}
        </div>
        {nexo.fallo && <p className="sh-vacio" role="alert">No se ha podido leer lo de {MARCA_CRM.nombre}: aquí falta quién espera respuesta y las tareas vencidas.</p>}
        {!datos && <p className="sh-vacio">…</p>}
        {datos && datos.clientes.clientes.length === 0 && <p className="sh-vacio">Todos tus clientes están en orden.</p>}
        {datos && datos.clientes.clientes.length > 0 && (
          <ClientesConAlgo conNexo={nexo.conNexo} clientes={datos.clientes.clientes} abrir={(id, clave) => navegar(rutaFichaCliente(id), clave ? { state: { siNo: clave } } : undefined)} />
        )}
      </section>
    </div>
  )
}

function Cifra({ etiqueta, valor, pie, tono }: { etiqueta: string; valor: string; pie: string; tono?: 'ok' }) {
  return (
    <div className="sh-cifra" data-tono={tono}>
      <span className="sh-cifra-etiqueta">{etiqueta}</span>
      <span className="sh-cifra-valor s-cifra">{valor}</span>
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

/** Regla 7: la pantalla no esconde filas; enseña las primeras y «Ver los N» abre el resto aquí mismo. */
function ClientesConAlgo({ conNexo, clientes, abrir }: { conNexo: boolean; clientes: ReturnType<typeof clientesConAlgo>['clientes']; abrir: (id: string, clave: ClaveTrabajo | null) => void }) {
  const [todos, setTodos] = useState(false)
  const vista = todos ? clientes : clientes.slice(0, CLIENTES_A_LA_VISTA)
  return (
    <>
      <table className="sh-tabla">
        <thead><tr><th scope="col">Cliente</th>{conNexo && <th scope="col">En {MARCA_CRM.nombre}</th>}<th scope="col">Qué necesita</th><th scope="col" className="sh-der">Cosas</th></tr></thead>
        <tbody>
          {vista.map((c) => (
            <tr key={c.id}>
              <th scope="row"><button type="button" className="sh-cliente" onClick={() => abrir(c.id, c.clave)}>{c.nombre}</button></th>
              {conNexo && <td>{c.nexo && <Link className="sh-nexo" data-urgente={c.nexo.urgente || undefined} to={c.nexo.ruta}>{c.nexo.texto}</Link>}</td>}
              <td>{c.que}</td>
              <td className="s-cifra sh-der">{numeroEs(c.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {clientes.length > CLIENTES_A_LA_VISTA && (
        <div className="sh-pie">
          <Boton variante="enlace" onClick={() => setTodos((v) => !v)}>{todos ? 'Ver menos' : `Ver los ${numeroEs(clientes.length)}`}</Boton>
        </div>
      )}
    </>
  )
}

/** «Añadir»: lo mismo que el Inicio de siempre (en la empresa activa). */
function Anadir() {
  const [abierto, setAbierto] = useState(false)
  return (
    <div className="sh-anadir">
      <Boton variante="principal" aria-expanded={abierto} aria-haspopup="menu" onClick={() => setAbierto((v) => !v)}>Añadir</Boton>
      {abierto && (
        <div className="sh-menu" role="menu" aria-label="Añadir" onClick={() => setAbierto(false)}>
          <Link role="menuitem" to={`${rutaCompras()}?subir=1`}>Subir una factura</Link>
          <Link role="menuitem" to={rutaNuevoAsiento()}>Un asiento a mano</Link>
          <Link role="menuitem" to={rutaTerceros()}>Un cliente o un proveedor</Link>
        </div>
      )}
    </div>
  )
}
