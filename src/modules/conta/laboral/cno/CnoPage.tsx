// src/modules/conta/laboral/cno/CnoPage.tsx
//
// CNO1 · Laboral › «CNO de la plantilla»: quién no tiene código, qué se propone por su puesto y la confirmación por una
// persona. No depende de la empresa abierta. La lista se imprime por empresa y cuenta de cotización, para comunicarla a
// mano en RED. No genera ficheros ni envía nada.

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { rutaFichaPersona } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeerConservando } from '@/modules/conta/libros/contexto'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { Boton, Chip, Dialogo, Tarjeta } from '@/modules/conta/diseno'
import { FiltroSelector, FiltrosLista, PestanasEstado, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { useIsMobile } from '@/shell/useIsMobile'
import { confirmarCno, leerCno } from './cnoService'
import {
  buscarOcupaciones, cuentas, filtrar, frase, paraImprimir, proponer, siguiente, sinCodigo,
  type FilaCno, type Filtros,
} from './cno'
import './cno.css'

export default function CnoPage() {
  const { accountId } = useCuentaConta()
  const { empresas, elegir } = useEmpresas()
  const movil = useIsMobile()
  const navegar = useNavigate()
  const [vista, setVista] = useState<Filtros['vista'] | null>(null)
  const [empresa, setEmpresa] = useState('')
  const [abierta, setAbierta] = useState<string | null>(null)
  const [elegido, setElegido] = useState('')
  const [busca, setBusca] = useState('')
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const lista = useLeerConservando(accountId ? async () => ({ l: await leerCno() }) : null, `${accountId}:cno1`, `${accountId}:cno1`)
  const l = lista.datos?.l ?? null
  const nombres = useMemo(() => new Map(l?.ocupaciones ?? []), [l])
  const marco = (texto: string, dentro: React.ReactNode, acciones?: React.ReactNode) => (
    <div className="s-pagina lab-cno" data-prueba="laboral-cno">
      <EncabezadoPagina titulo="CNO de la plantilla" frase={texto} secundarios={acciones} />
      {dentro}
    </div>
  )
  if (lista.error) {
    return marco('No se ha podido leer la lista.', <Tarjeta><p role="alert">{lista.error}</p><div><Boton onClick={lista.recargar}>Volver a intentar</Boton></div></Tarjeta>)
  }
  if (!lista.datos) return marco('Cargando…', <p role="status">Cargando…</p>)
  if (!l) return marco('Esta lista es para quien administra la cuenta o lleva Laboral.', null)
  const sinContrato = l.sin_contrato ?? 0
  const avisoSinContrato = sinContrato > 0 && <p className="lab-cno-gris" data-prueba="cno-sin-contrato">{sinContrato === 1 ? '1 persona de alta no tiene contrato en Sumied y no sale aquí.' : `${sinContrato} personas de alta no tienen contrato en Sumied y no salen aquí.`}</p>
  if (l.filas.length === 0) return marco('No hay ningún contrato en alta en Sumied.', avisoSinContrato || null)

  const todas = cuentas(l.filas, empresa)
  const actual: Filtros['vista'] = vista ?? (todas.sin > 0 ? 'sin' : 'todos')
  const vistas = filtrar(l.filas, { vista: actual, empresa })
  const listaEmpresas = [...new Map(l.filas.filter((f) => f.company_id).map((f) => [f.company_id as string, f.empresa ?? 'Sin nombre'])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'es'))
  const elegida = abierta ? l.filas.find((f) => f.employee_id === abierta) ?? null : null
  const conNombre = (codigo: string) => `${codigo} · ${nombres.get(codigo) ?? 'no está en la tabla oficial'}`

  const abrir = (f: FilaCno) => {
    const p = proponer(f, l.filas)
    setAbierta(f.employee_id)
    setElegido(!sinCodigo(f) ? f.cno! : p.clase === 'clara' ? p.codigos[0] : '')
    setBusca(''); setAviso(null)
  }

  async function confirmar(f: FilaCno) {
    const cno = elegido
    setOcupado(true); setAviso(null)
    try {
      await confirmarCno(f.employee_id, cno, f.cno)
      const sigue = sinCodigo(f) ? siguiente(vistas, f.employee_id) : null
      const prox = sigue ? l!.filas.find((x) => x.employee_id === sigue) : undefined
      if (prox) abrir(prox); else setAbierta(null)
      setAviso({ texto: `Guardado: ${f.persona}, ${conNombre(cno)}.` })
      lista.recargar()
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : String(e), mal: true })
    } finally { setOcupado(false) }
  }

  const abrirFicha = (f: FilaCno) => {
    if (f.company_id && empresas.some((e) => e.id === f.company_id)) elegir(f.company_id)
    navegar(rutaFichaPersona(f.employee_id))
  }

  const codigo = (f: FilaCno) => {
    if (!sinCodigo(f)) {
      return <span className="lab-cno-dos"><strong>{conNombre(f.cno!)}</strong>{f.confirmado && <span><Chip tono="neutro">Confirmado</Chip></span>}</span>
    }
    const p = proponer(f, l.filas)
    return (
      <span className="lab-cno-dos">
        {f.cno && <span data-mal="">{f.cno} no está en la tabla oficial</span>}
        {p.clase === 'clara' ? <span>Propuesta: {conNombre(p.codigos[0])}</span> : p.clase === 'varias' ? <span>{p.codigos.length === 1 ? `Posible: ${conNombre(p.codigos[0])}` : `Elegir entre ${p.codigos.join(', ')}`}</span> : <span>Sin propuesta</span>}
        <small>{p.porque}</small>
      </span>
    )
  }
  const columnas: ColumnaLista<FilaCno>[] = [
    { id: 'persona', titulo: 'Trabajador', prioridad: 1, minimo: 180, celda: (f) => (
      <span data-prueba="cno-fila" data-sin={sinCodigo(f) ? '' : undefined}><strong>{f.persona}</strong></span>
    ) },
    { id: 'empresa', titulo: 'Empresa', prioridad: 3, minimo: 170, celda: (f) => [f.empresa, f.centro].filter(Boolean).join(' · ') },
    { id: 'puesto', titulo: 'Puesto', prioridad: 2, minimo: 140, celda: (f) => f.puesto ?? f.categoria ?? <span className="lab-cno-gris">Sin puesto</span> },
    { id: 'cno', titulo: 'Código CNO', prioridad: 1, minimo: 260, celda: codigo },
  ]

  const propuesta = elegida ? proponer(elegida, l.filas) : null
  const opciones = elegida && propuesta ? [...new Set([...(elegida.cno && elegida.cno_valido ? [elegida.cno] : []), ...propuesta.codigos, ...(elegido ? [elegido] : [])])] : []
  const halladas = buscarOcupaciones(l.ocupaciones, busca)
  const opcion = (c: string, grupo: string) => (
    <label key={`${grupo}-${c}`} className="lab-cno-opcion">
      <input type="radio" name="cno" value={c} checked={elegido === c} disabled={!l.puede_cambiar} onChange={() => setElegido(c)} />
      <span>{conNombre(c)}</span>
    </label>
  )

  return marco(frase(todas), (
    <>
      <PestanasEstado etiqueta="Código CNO" actual={actual} alCambiar={(id) => setVista(id as Filtros['vista'])}
        pestanas={[{ id: 'sin', etiqueta: 'Sin código', n: todas.sin }, { id: 'con', etiqueta: 'Con código', n: todas.con }, { id: 'todos', etiqueta: 'Todos', n: todas.todos }]} />
      {listaEmpresas.length > 1 && (
        <FiltrosLista>
          <span data-prueba="cno-empresa">
            <FiltroSelector etiqueta="Empresa" valor={empresa} alCambiar={setEmpresa}
              opciones={[{ valor: '', texto: 'Todas' }, ...listaEmpresas.map(([valor, texto]) => ({ valor, texto }))]} />
          </span>
        </FiltrosLista>
      )}
      {aviso && !elegida && <p className="s-aviso-lista" data-tono={aviso.mal ? 'falta' : 'seguro'} role={aviso.mal ? 'alert' : 'status'} data-prueba="cno-aviso">{aviso.texto}</p>}
      {l.autonomos > 0 && <p className="lab-cno-gris">No incluye {l.autonomos === 1 ? '1 autónomo' : `${l.autonomos} autónomos`}.</p>}
      {avisoSinContrato}
      {vistas.length === 0
        ? <Tarjeta><p className="lab-cno-gris">{actual === 'sin' ? 'Nadie sin código.' : 'Nada con esos filtros.'}</p></Tarjeta>
        : (
          <TablaLista etiqueta="CNO de la plantilla" columnas={columnas} filas={vistas} clave={(f) => f.employee_id} nombre={(f) => f.persona}
            alAbrir={abrir} movil={movil} vacio={null}
            tarjeta={(f) => (
              <span className="lab-cno-dos" data-prueba="cno-fila" data-sin={sinCodigo(f) ? '' : undefined}>
                <strong>{f.persona}</strong>
                <small>{[f.empresa, f.puesto ?? f.categoria].filter(Boolean).join(' · ')}</small>
                {codigo(f)}
              </span>
            )} />
        )}

      {elegida && propuesta && (
        <Dialogo lateral titulo={elegida.persona} alCerrar={() => setAbierta(null)}
          acciones={(
            <>
              <Boton data-prueba="cno-ficha" onClick={() => abrirFicha(elegida)}>Ver su ficha</Boton>
              {l.puede_cambiar && (
                <Boton variante="principal" data-prueba="cno-confirmar" disabled={ocupado || !elegido} onClick={() => void confirmar(elegida)}>
                  {sinCodigo(elegida) ? 'Confirmar código' : 'Guardar código'}
                </Boton>
              )}
            </>
          )}>
          <dl className="lab-cno-datos">
            <div><dt>Empresa y centro</dt><dd>{[elegida.empresa, elegida.centro].filter(Boolean).join(' · ') || '—'}</dd></div>
            <div><dt>Puesto</dt><dd>{[elegida.puesto, elegida.categoria].filter(Boolean).join(' · ') || 'Sin puesto en Sumied'}</dd></div>
            <div><dt>Alta</dt><dd>{elegida.alta ? fechaLarga(elegida.alta) : '—'}</dd></div>
            {elegida.confirmado && <div><dt>Confirmado</dt><dd>{elegida.confirmado.por ? `Por ${elegida.confirmado.por} ` : ''}el {fechaLarga(elegida.confirmado.en)}</dd></div>}
          </dl>
          <fieldset className="lab-cno-opciones" data-prueba="cno-opciones">
            <legend>{sinCodigo(elegida) ? propuesta.porque : 'Código CNO'}</legend>
            {opciones.map((c) => opcion(c, 'suya'))}
          </fieldset>
          {l.puede_cambiar && (
            <>
              <label className="s-campo"><span className="s-campo-etiqueta">Buscar otro código (nombre o número)</span>
                <input className="s-control" data-prueba="cno-buscar" value={busca} onChange={(e) => setBusca(e.target.value)} />
              </label>
              {halladas.length > 0 && (
                <div className="lab-cno-opciones">{halladas.filter(([c]) => !opciones.includes(c)).map(([c]) => opcion(c, 'hallada'))}</div>
              )}
              {busca && halladas.length === 0 && <p className="lab-cno-gris">Ningún código con ese texto.</p>}
            </>
          )}
          {aviso && <p className="s-aviso-lista" data-tono={aviso.mal ? 'falta' : 'seguro'} role={aviso.mal ? 'alert' : 'status'} data-prueba="cno-aviso">{aviso.texto}</p>}
        </Dialogo>
      )}

      <div className="lab-cno-impreso">
        <h1>CNO de la plantilla</h1>
        <p>
          Listado del {fechaLarga(l.hoy)}: {vistas.length.toLocaleString('es-ES')} {vistas.length === 1 ? 'trabajador' : 'trabajadores'}
          {actual === 'sin' ? ' sin código' : actual === 'con' ? ' con código' : ''}. Cambio de CNO en el Sistema RED: fecha del cambio 2/01/2023, plazo 1/02/2027.
          Antes de comunicar, mirar en el informe de trabajadores en alta (ITA) cuáles constan ya.
        </p>
        {paraImprimir(vistas).map((g) => (
          <section key={g.clave}>
            <h2>{g.empresa}{g.cuenta ? ` · Cuenta de cotización ${g.cuenta}` : ''}</h2>
            <table>
              <thead><tr><th>Trabajador</th><th>NIF</th><th>N.º de afiliación</th><th>Puesto</th><th>Código CNO</th><th>Hecho en RED</th></tr></thead>
              <tbody>
                {g.filas.map((f) => (
                  <tr key={f.employee_id}><td>{f.persona}</td><td>{f.documento ?? ''}</td><td>{f.naf ?? ''}</td><td>{f.puesto ?? f.categoria ?? ''}</td>
                    <td>{sinCodigo(f) ? '' : conNombre(f.cno!)}</td><td>☐</td></tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </>
  ), <Boton data-prueba="cno-imprimir" onClick={() => window.print()}>Imprimir o PDF</Boton>)
}
