// src/modules/conta/cinta360/InicioCinta.tsx
//
// Sumied (26/12) · El Inicio de la empresa, como la maqueta aprobada: cómo va (IVA, banco, resultado, te deben, debes), lo
// que queda por hacer, lo que Nexo tiene de ella y, debajo, lo que vence y lo que Sumied ha hecho solo. Cada cifra se abre en la pantalla que la forma.
// Las cuentas están en inicioCinta.ts; aquí solo se lee y se pinta. Lo que no se ha podido leer lo dice, con «Reintentar»:
// nunca un 0 que no es.

import { Link } from 'react-router-dom'
import { CONTA, rutaBancos, rutaCompras, rutaConta, rutaDocumentos, rutaImpuestos, rutaTerceros } from '@/config/navegacion'
import { AvisosDeLaEmpresa } from '@/modules/conta/inicio/AvisosDeLaEmpresa'
import { useCrmEnElMenu } from '@/modules/conta/crm/useCrmEnElMenu'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { esEstimacion } from '@/modules/conta/estimacion/regimen'
import { cuentaResultados, libroIva } from '@/modules/conta/estimacion/listados'
import { hoyTrimestre, useEstimacion } from '@/modules/conta/estimacion/useEstimacion'
import { useLibrosDelPeriodo } from '@/modules/conta/estimacion/useLibrosDelPeriodo'
import { useImpuestoEmpresa } from '@/modules/conta/hooks/useImpuestoEmpresa'
import { apoyoDebes, apoyoTeDeben, cifraBancos, cifrasTerceros, frasePorValidar, fraseSegunElBanco } from '@/modules/conta/lib/cifrasLibro'
import { euros, hoyEnMadrid } from '@/modules/conta/lib/formato'
import { trimestreDe } from '@/modules/conta/lib/inicio'
import { avisosDeImpuestos, frasePlazo } from '@/modules/conta/lib/plazosImpuestos'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { fechaVista } from '@/modules/conta/nucleo/ficha/teclas'
import { leerSaldoBancos, leerSaldosTerceros } from '@/modules/conta/services/cifrasService'
import { leerEjercicios } from '@/modules/conta/services/diarioService'
import { leerRegimen } from '@/modules/conta/services/estimacionService'
import { ayerEnMadrid, hechoDesdeAyer, ivaDelTrimestre, perfilFiscal } from '@/modules/conta/services/inicioService'
import { aSaldoCuenta, saldosCuentas } from '@/modules/conta/services/librosService'
import { NexoDelCliente } from './NexoDelCliente'
import { cifra, cifraIva, lineasDeHecho, porHacer, resultadoDelLibro, type CifraInicio } from './inicioCinta'

/** A dónde lleva cada cosa por hacer. */
const RUTA_POR_HACER: Record<string, string> = {
  libros: `${rutaConta(CONTA.rutas.bandeja)}?ver=libros&cliente=esta`,
  recibidas: rutaDocumentos('por-revisar'), aclarar: rutaDocumentos('por-aclarar'), compras: rutaCompras(), bancos: rutaBancos(), terceros: rutaTerceros(),
}

export function InicioCinta() {
  const { accountId, userName } = useCuentaConta()
  const { activa, cargando } = useEmpresas()
  const conNexo = useCrmEnElMenu()
  const id = activa?.id ?? null
  const regimen = useLeer(accountId && id ? () => leerRegimen(accountId, id) : null, `${id}:c360-regimen`)

  if (cargando) return <div className="c360-pantalla"><p className="c360-nota">Leyendo las empresas…</p></div>
  if (!activa || !accountId) {
    return (
      <div className="c360-pantalla">
        <p>Aún no hay ninguna empresa. <Link className="c360-enlace" to={rutaConta(CONTA.rutas.alta)}>Dar de alta la primera</Link></p>
      </div>
    )
  }
  return (
    <div className="c360-pantalla" data-prueba="inicio-cinta">
      <header className="c360-inicio-cabeza"><h1>Inicio de la empresa</h1><p>{activa.nombre}</p></header>
      <AvisosDeLaEmpresa key={`avisos-${activa.id}`} accountId={accountId} empresa={activa} hoy={hoyEnMadrid()} quien={userName ?? null} />
      <div className="c360-cifras c360-cifras-empresa">
        {regimen.error ? <Tarjeta de={{ fallo: 'No se ha podido leer cómo lleva sus cuentas esta empresa.', reintentar: regimen.recargar }} />
          : !regimen.datos ? <Tarjeta de={null} />
          : esEstimacion(regimen.datos) ? <CifrasEstimacion key={activa.id} companyId={activa.id} accountId={accountId} />
          : <CifrasDelLibro key={activa.id} companyId={activa.id} accountId={accountId} />}
      </div>
      <PorHacer />
      {conNexo && <NexoDelCliente key={`nexo-${activa.id}`} cuenta={accountId} companyId={activa.id} />}
      <Plazos companyId={activa.id} nombre={activa.nombre} />
    </div>
  )
}

type Fallo = { fallo: string; reintentar: () => void }

function Tarjeta({ de }: { de: CifraInicio | Fallo | null }) {
  if (de === null) return <div className="c360-cifra" aria-busy="true"><span className="c360-cifra-titulo">Leyendo…</span></div>
  if ('fallo' in de) return <div className="c360-cifra c360-fallo" role="alert">{de.fallo}<button type="button" onClick={de.reintentar}>Reintentar</button></div>
  return (
    <Link to={de.ruta} className="c360-cifra" data-tono={de.tono} data-prueba={`inicio-cifra-${de.id}`}>
      <span className="c360-cifra-titulo">{de.titulo}</span>
      <span className="c360-cifra-valor">{de.valor}</span>
      <span className="c360-cifra-pie">{de.pie}</span>
    </Link>
  )
}

/** Con contabilidad: del libro, con las mismas lecturas que Bancos, Clientes y proveedores, e Impuestos. */
function CifrasDelLibro({ accountId, companyId }: { accountId: string; companyId: string }) {
  const hoy = hoyEnMadrid()
  const imp = useImpuestoEmpresa(accountId, companyId)
  const iva = useLeer(() => ivaDelTrimestre(accountId, companyId, hoy, hoy), `${companyId}:${hoy}:iva`)
  const bancos = useLeer(() => leerSaldoBancos(companyId, hoy), `${companyId}:${hoy}:bancos`)
  const terceros = useLeer(() => leerSaldosTerceros(companyId, hoy), `${companyId}:${hoy}:terceros`)
  const resultado = useLeer(async () => {
    const e = (await leerEjercicios(accountId, companyId)).find((x) => x.inicio <= hoy && x.fin >= hoy)
    return { de: e ? resultadoDelLibro((await saldosCuentas(companyId, e.inicio, hoy)).map((x) => aSaldoCuenta(x, 'pyg'))) : null }
  }, `${companyId}:${hoy}:resultado`)

  const b = bancos.datos ? cifraBancos(bancos.datos.filas) : null
  const t = terceros.datos ? cifrasTerceros(terceros.datos.filas) : null
  const juntar = (...xs: (string | null)[]) => xs.filter(Boolean).join(' · ')
  return (
    <>
      <Tarjeta de={iva.error ? { fallo: `No se ha podido leer el ${imp.nombre}.`, reintentar: iva.recargar }
        : iva.datos && cifraIva(imp.nombre, iva.datos.aPagar, iva.datos.trimestre, rutaImpuestos())} />
      <Tarjeta de={bancos.error ? { fallo: 'No se ha podido leer el banco.', reintentar: bancos.recargar }
        : b && cifra('banco', 'En el banco', b.validado, juntar('Saldo en contabilidad', frasePorValidar(b.propuesto, euros)), rutaBancos())} />
      <Tarjeta de={resultado.error ? { fallo: 'No se ha podido leer el resultado.', reintentar: resultado.recargar }
        : resultado.datos && (resultado.datos.de === null
          ? { id: 'resultado', titulo: 'Resultado', valor: '—', pie: 'Sin ejercicio abierto este año', ruta: rutaConta('libros/cierre/ejercicios'), tono: 'normal' }
          : cifra('resultado', 'Resultado', resultado.datos.de, 'Ingresos menos gastos, este ejercicio', rutaConta('libros/balances/pyg')))} />
      <Tarjeta de={terceros.error ? { fallo: 'No se ha podido leer lo que te deben.', reintentar: terceros.recargar }
        : t && cifra('te-deben', 'Te deben', t.teDeben, juntar('Pendiente de cobrar', t.anticiposClientes > 0 ? apoyoTeDeben(t, euros) : null), rutaTerceros('clientes'))} />
      <Tarjeta de={terceros.error ? { fallo: 'No se ha podido leer lo que debes.', reintentar: terceros.recargar }
        : t && cifra('debes', 'Debes', t.debes, juntar('Pendiente de pagar', apoyoDebes(t, euros)), rutaTerceros('proveedores'))} />
    </>
  )
}

/** Un autónomo en estimación no lleva libro diario: el IVA y el resultado salen de sus libros de ingresos y de gastos. */
function CifrasEstimacion({ accountId, companyId }: { accountId: string; companyId: string }) {
  const hoy = hoyEnMadrid()
  const q = hoyTrimestre(hoy)
  const imp = useImpuestoEmpresa(accountId, companyId)
  const e = useEstimacion('ingresos')
  const { datos, libros } = useLibrosDelPeriodo(e, q.anio, q.trimestre, 'acumulado', q.anio)
  const bancos = useLeer(() => leerSaldoBancos(companyId, hoy), `${companyId}:${hoy}:bancos`)
  const fallo: Fallo | null = e.error || datos.error ? { fallo: 'No se han podido leer sus libros.', reintentar: () => { e.recargar(); datos.recargar() } } : null
  const iva = libros && libroIva(libros.ing, libros.gas).filas.filter((f) => f.trimestre === q.trimestre)
    .reduce((s, f) => s + (f.clase === 'expedida' ? f.iva : -f.iva), 0) / 100
  const extracto = bancos.datos && cifraBancos(bancos.datos.filas).extracto
  if (fallo) return <Tarjeta de={fallo} />
  return (
    <>
      <Tarjeta de={iva === null ? null : cifraIva(imp.nombre, iva, trimestreDe(hoy).nombre, rutaImpuestos())} />
      {(bancos.error || !bancos.datos || extracto) && (
        <Tarjeta de={bancos.error ? { fallo: 'No se ha podido leer el banco.', reintentar: bancos.recargar }
          : extracto && cifra('banco', 'En el banco', extracto.saldo, fraseSegunElBanco(extracto, euros).split(':')[0], rutaBancos())} />
      )}
      <Tarjeta de={libros && cifra('resultado', 'Resultado', cuentaResultados(libros.ing, libros.gas).total.rendimiento / 100, 'Ingresos menos gastos, este año', rutaConta(CONTA.rutas.estCuentaResultados))} />
    </>
  )
}

/** Con el número del menú: los mismos, y contados una vez (useCuentasMenu los recuerda). */
function PorHacer() {
  const cuentas = useCuentasMenu()
  const { filas, sinContar } = porHacer(cuentas)
  const leido = Object.keys(cuentas).length > 0
  return (
    <section aria-labelledby="c360-por-hacer" className="c360-por-hacer" data-prueba="inicio-por-hacer">
      <h2 id="c360-por-hacer">Lo que queda por hacer</h2>
      <div className="c360-caja">
        {!leido ? <p className="c360-caja-vacia">Leyendo…</p>
          : filas.map((f) => <Link key={f.id} to={RUTA_POR_HACER[f.id]} className="c360-por-hacer-fila"><span>{f.que}</span><strong>{f.n.toLocaleString('es-ES')}</strong></Link>)}
        {leido && filas.length === 0 && sinContar.length === 0 && <p className="c360-caja-vacia">Está todo al día.</p>}
        {sinContar.length > 0 && <p className="c360-caja-vacia c360-fallo">No se ha podido contar: {sinContar.join(', ').toLowerCase()}.</p>}
      </div>
    </section>
  )
}

function Plazos({ companyId, nombre }: { companyId: string; nombre: string }) {
  const hoy = hoyEnMadrid()
  // Envuelto: `datos` null es «leyendo»; `p: null`, que la empresa no tiene sus impuestos dados de alta.
  const perfil = useLeer(() => perfilFiscal(companyId).then((p) => ({ p })), `${companyId}:c360-perfil`)
  const hecho = useLeer(() => hechoDesdeAyer(companyId, ayerEnMadrid(hoy)), `${companyId}:${hoy}:c360-hecho`)
  const avisos = perfil.datos?.p ? avisosDeImpuestos(perfil.datos.p, hoy) : []
  const lineas = hecho.datos ? lineasDeHecho(hecho.datos) : []
  return (
    <div className="c360-fila">
      <section className="c360-caja" aria-labelledby="c360-vence">
        <div className="c360-caja-cabeza">
          <h2 id="c360-vence">Vence en dos semanas</h2>
          <Link to={rutaImpuestos()}>Ver los impuestos</Link>
        </div>
        {perfil.error ? <p className="c360-caja-vacia c360-fallo">No se han podido leer los plazos.<button type="button" onClick={perfil.recargar}>Reintentar</button></p>
          : !perfil.datos ? <p className="c360-caja-vacia">Leyendo…</p>
          : !perfil.datos.p ? <p className="c360-caja-vacia">{nombre} aún no tiene sus impuestos dados de alta.</p>
          : avisos.length === 0 ? <p className="c360-caja-vacia">Nada vence en las próximas dos semanas.</p>
          : (
            <div style={{ overflowX: 'auto' }}>
              <table className="c360-tabla">
                <thead><tr><th scope="col">Qué</th><th scope="col">Vence</th><th scope="col">Plazos</th></tr></thead>
                <tbody>
                  {avisos.map((a) => (
                    <tr key={`${a.modelo}-${a.hasta}`}>
                      <th scope="row">Modelo {a.modelo} · {a.que}</th>
                      <td>{fechaVista(a.hasta)}</td>
                      <td>{frasePlazo(a, hoy)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>

      <section className="c360-caja c360-caja-lado" aria-labelledby="c360-hecho">
        <div className="c360-caja-cabeza"><h2 id="c360-hecho">Hecho solo desde ayer</h2></div>
        {hecho.error ? <p className="c360-caja-vacia c360-fallo">No se ha podido leer lo que he hecho.<button type="button" onClick={hecho.recargar}>Reintentar</button></p>
          : !hecho.datos ? <p className="c360-caja-vacia">Leyendo…</p>
          : lineas.length === 0 ? <p className="c360-caja-vacia">Desde ayer no he hecho nada solo en esta empresa.</p>
          : <ul className="c360-hecho">{lineas.map((l) => <li key={l.texto}>{l.a ? <Link to={l.a} className="c360-enlace" data-prueba="hecho-pasadas-solas">{l.texto}</Link> : l.texto}</li>)}</ul>}
      </section>
    </div>
  )
}
