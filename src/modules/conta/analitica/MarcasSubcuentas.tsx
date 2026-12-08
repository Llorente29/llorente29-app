// src/modules/conta/analitica/MarcasSubcuentas.tsx
//
// MFC · Definiciones › Analítica › «Marcas y sus subcuentas de ventas» (decisión de Julio, 07–08/12: un nombre comercial
// ES una marca, y sus ventas cuentan dentro de ella en el informe, la analítica y el análisis). Hasta hoy la subcuenta de
// cada marca no se veía en ninguna pantalla (la escribía una tanda). Aquí se ve y se completa.
//
// Con la piel nueva y la forma de la maqueta E6 («Locales», aprobada): a la izquierda la lista de marcas (código, marca,
// cuántas subcuentas); a la derecha la marca elegida, con sus subcuentas en una tabla (la principal arriba, con su
// pastilla «La de cada día») y, debajo, «Añadir una subcuenta»: la subcuenta (solo las del grupo 70 que no son de nadie)
// y el nombre comercial. Quitar está en cada fila adicional (la principal no se quita aquí). Cada cambio dice lo que ha
// quedado, o por qué no (regla 8). Quien no es administrador ni encargado lo ve, sin botones.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Boton, Campo, Casilla, Desplegable, Pastilla } from '@/modules/conta/piel/piezas'
import { euros } from '@/modules/conta/lib/formato'
import { nombresComerciales, porQueNoSeAnade, totalMarca, type MarcaConSubcuentas, type MarcasSubcuentas as Datos } from '@/modules/conta/lib/marcaDeApunte'
import { leerMarcasSubcuentas, ponerSubcuenta, quitarSubcuenta } from '@/modules/conta/services/marcasSubcuentasService'
import { leerCodigosCortos, type CodigoCorto } from '@/modules/conta/nucleo/recibida/servicio'
import './marcasSubcuentas.css'

type Aviso = { tono: 'bien' | 'mal'; texto: string } | null

export function MarcasSubcuentas({ accountId, companyId, quien }: { accountId: string; companyId: string; quien: string | null }) {
  const [datos, setDatos] = useState<Datos | null | undefined>(undefined)
  const [codigos, setCodigos] = useState<CodigoCorto[]>([])
  const [error, setError] = useState<string | null>(null)
  const [elegida, setElegida] = useState<string | null>(null)
  const [aviso, setAviso] = useState<Aviso>(null)
  const [vuelta, setVuelta] = useState(0)
  const recargar = useCallback(() => setVuelta((v) => v + 1), [])

  useEffect(() => {
    let vivo = true
    Promise.all([leerMarcasSubcuentas(companyId), leerCodigosCortos(accountId).catch(() => [] as CodigoCorto[])])
      .then(([d, c]) => { if (vivo) { setDatos(d); setCodigos(c); setError(null) } },
        (e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [accountId, companyId, vuelta])

  const marca = useMemo(() => datos?.marcas.find((m) => m.id === elegida) ?? datos?.marcas[0] ?? null, [datos, elegida])
  const codigo = (id: string, nombre: string) => codigos.find((c) => c.tabla === 'brand' && c.id === id)?.codigo ?? nombre.slice(0, 3).toUpperCase()

  return (
    <section className="ms" aria-label="Marcas y sus subcuentas de ventas" data-prueba="marcas-subcuentas">
      <header className="ms-cabeza">
        <h3>Marcas y sus subcuentas de ventas</h3>
        <p>
          Lo que entra por cualquiera de estas subcuentas cuenta como venta de su marca en el informe, la analítica y el análisis,
          aunque el apunte no lleve la marca. La <b>de cada día</b> es la que usa Sumied al contabilizar las ventas; las demás son
          las de otros nombres comerciales de la misma marca.
        </p>
      </header>
      {error && <p className="ms-fallo" role="alert">No se han podido leer las marcas: {error} <button type="button" onClick={recargar}>Reintentar</button></p>}
      {!error && datos === undefined && <p className="ms-apoyo" aria-busy="true">Leyendo las marcas…</p>}
      {!error && datos === null && <p className="ms-apoyo">Esta base aún no tiene las subcuentas de cada marca (la tanda de la MFC).</p>}
      {!error && datos && !datos.marcas.length && (
        <p className="ms-apoyo">Esta empresa aún no tiene ninguna marca con su subcuenta de ventas.</p>
      )}
      {!error && datos && datos.marcas.length > 0 && marca && (
        <div className="ms-cuerpo">
          <table className="ms-lista" aria-label="Marcas">
            <thead><tr><th>Código</th><th>Marca</th><th className="ms-num">Subcuentas</th></tr></thead>
            <tbody>
              {datos.marcas.map((m) => (
                <tr key={m.id} aria-selected={m.id === marca.id} data-elegida={m.id === marca.id ? 'si' : undefined}
                  onClick={() => { setElegida(m.id); setAviso(null) }}>
                  <td className="ms-codigo">{codigo(m.id, m.nombre)}</td>
                  <td>
                    <button type="button" className="ms-enlace" onClick={() => { setElegida(m.id); setAviso(null) }}>{m.nombre}</button>
                    {nombresComerciales(m).length > 0 && <small>también {nombresComerciales(m).join(', ')}</small>}
                  </td>
                  <td className="ms-num">{m.subcuentas.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <FichaMarca key={marca.id} marca={marca} datos={datos} companyId={companyId} quien={quien} aviso={aviso}
            alCambiar={(a) => { setAviso(a); if (a?.tono === 'bien') recargar() }} />
        </div>
      )}
    </section>
  )
}

export function FichaMarca({ marca, datos, companyId, quien, aviso, alCambiar }: {
  marca: MarcaConSubcuentas; datos: Datos; companyId: string; quien: string | null; aviso: Aviso; alCambiar: (a: Aviso) => void
}) {
  const [cuentaId, setCuentaId] = useState<string>('')
  const [nombre, setNombre] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const motivo = porQueNoSeAnade(cuentaId || null, nombre)
  const anio = datos.desde.slice(0, 4)

  const anadir = async () => {
    if (motivo) { alCambiar({ tono: 'mal', texto: motivo }); return }
    setOcupado(true)
    try {
      alCambiar({ tono: 'bien', texto: await ponerSubcuenta(companyId, marca.id, cuentaId, nombre, quien) })
      setCuentaId(''); setNombre('')
    } catch (e) {
      alCambiar({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido añadir.' })
    } finally { setOcupado(false) }
  }
  const quitar = async (id: string) => {
    setOcupado(true)
    try { alCambiar({ tono: 'bien', texto: await quitarSubcuenta(companyId, id) }) }
    catch (e) { alCambiar({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido quitar.' }) }
    finally { setOcupado(false) }
  }

  return (
    <div className="ms-ficha" aria-label={`Subcuentas de ${marca.nombre}`}>
      <div className="ms-ficha-cabeza">
        <h4>{marca.nombre}</h4>
        <span className="ms-total">En {anio}: <b className="ms-cifra">{euros(totalMarca(marca))}</b> por todas sus subcuentas</span>
      </div>
      <div className="ms-tabla-caja">
      <table className="ms-tabla" aria-label={`Subcuentas de ${marca.nombre}`}>
        <thead>
          <tr><th>Subcuenta</th><th className="ms-col-nombre">Nombre</th><th>Se vende como</th><th>Para</th><th className="ms-num">En {anio}</th>{datos.puede && <th aria-label="Quitar" />}</tr>
        </thead>
        <tbody>
          {marca.subcuentas.map((s) => (
            <tr key={s.cuentaId} data-principal={s.principal ? 'si' : undefined}>
              <td className="ms-codigo">{s.cuenta}</td>
              <td className="ms-col-nombre">{s.nombre}</td>
              <td>{s.principal ? <span className="ms-como">{marca.nombre} <Pastilla tono="azul">La de cada día</Pastilla></span> : s.nombreComercial}</td>
              <td><Pastilla tono={s.papel === 'ventas' ? 'turquesa' : 'ambar'}>{s.papel === 'ventas' ? 'Ventas' : 'Devoluciones'}</Pastilla></td>
              <td className="ms-num ms-cifra">{euros(s.importe)}</td>
              {datos.puede && (
                <td className="ms-quitar">
                  {!s.principal && (
                    <button type="button" className="ms-x" disabled={ocupado} aria-label={`Quitar la ${s.cuenta} de ${marca.nombre}`}
                      title={`Quitar la ${s.cuenta} de ${marca.nombre}`} onClick={() => { void quitar(s.cuentaId) }}>
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      </div>

      {datos.puede && !datos.libres.length && (
        <p className="ms-apoyo ms-sin-libres">No queda ninguna subcuenta del grupo 70 sin marca. Para otro nombre comercial, crea antes su subcuenta en el plan contable.</p>
      )}
      {datos.puede && datos.libres.length > 0 ? (
        <div className="ms-anadir" role="group" aria-label={`Añadir una subcuenta a ${marca.nombre}`}>
          <h5>Añadir una subcuenta a {marca.nombre}</h5>
          <div className="ms-anadir-fila">
            <Campo rotulo="Subcuenta" className="ms-campo-cuenta">
              <Desplegable value={cuentaId} onChange={(e) => { setCuentaId(e.target.value); alCambiar(null) }} aria-label="Subcuenta" disabled={ocupado}>
                <option value="">Elige una del grupo 70…</option>
                {datos.libres.map((l) => <option key={l.cuentaId} value={l.cuentaId}>{l.cuenta} · {l.nombre}{l.papel === 'devoluciones' ? ' (devoluciones)' : ''}</option>)}
              </Desplegable>
            </Campo>
            <Campo rotulo="Nombre comercial" className="ms-campo-nombre">
              <Casilla value={nombre} maxLength={120} placeholder="Con el que se vende por esa subcuenta" aria-label="Nombre comercial" disabled={ocupado}
                onChange={(e) => { setNombre(e.target.value); alCambiar(null) }} onKeyDown={(e) => { if (e.key === 'Enter') void anadir() }} />
            </Campo>
            <Boton tipo="primario" icono={<Plus size={14} aria-hidden="true" />} disabled={ocupado || !!motivo} onClick={() => { void anadir() }}
              title={motivo ?? undefined}>Añadir</Boton>
          </div>
          <p className="ms-apoyo">La 708 cuenta como devoluciones de la marca; el resto del grupo 70, como ventas. Lo ya contabilizado sin marca en esa subcuenta pasa a la marca en el informe y la analítica, sin tocar los asientos.</p>
        </div>
      ) : !datos.puede && (
        <p className="ms-apoyo">Solo un administrador o un encargado de la cuenta añade o quita subcuentas.</p>
      )}
      <div role="status" aria-live="polite">{aviso && <p className="ms-aviso" data-tono={aviso.tono}>{aviso.texto}</p>}</div>
    </div>
  )
}
