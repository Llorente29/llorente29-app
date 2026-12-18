// src/modules/conta/crm/cobranza/CobranzaTarea.tsx
//
// CBV1 · Cobranza viva · Dentro de una tarea de cobranza de fin de mes (conta_crm_cobranza_mes), la lista VIVA de los
// clientes de la cartera que deben: se lee al abrir la tarea y con «Actualizar», nunca se pega. Arriba, el resumen en una
// línea y de dónde sale la deuda; debajo, un cliente por fila con lo que debe, desde cuándo, el último aviso enviado, el
// estado y la última nota o llamada de su ficha. Lo cobrado desde que se abrió la tarea queda tachado al final.
// Entrega 1: solo lectura. Si la tarea no es de cobranza, no pinta nada.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Info, RefreshCw, Wallet } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { cobranzaDeTarea, listaCobranza } from '@/modules/conta/crm/cobranza/api'
import {
  antiguedad, cuentaPorEstado, ESTADO_EN_PALABRAS, euros, filasDeLista, ordenar, ORIGEN_DEUDA, resumenDe,
  type EstadoCobranza, type Orden,
} from '@/modules/conta/crm/cobranza/modelo'
import '@/modules/conta/crm/cobranza/cobranza.css'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const mesEnPalabras = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1] ?? mes} de ${mes.slice(0, 4)}`
const ESTADOS: EstadoCobranza[] = ['por_reclamar', 'baja_moroso', 'cobrado']

export default function CobranzaTarea({ tareaId }: { tareaId: string }) {
  const mesQ = useQuery({ queryKey: ['crm', 'cobranza', 'mes', tareaId], queryFn: () => cobranzaDeTarea(tareaId) })
  if (!mesQ.data) return null
  return <ListaViva tareaId={tareaId} mes={mesQ.data.mes} />
}

function ListaViva({ tareaId, mes }: { tareaId: string; mes: string }) {
  const [orden, setOrden] = useState<Orden>('importe')
  const [aviso, setAviso] = useState<string | null>(null)
  const listaQ = useQuery({ queryKey: ['crm', 'cobranza', 'lista', tareaId], queryFn: () => listaCobranza(tareaId) })
  const l = listaQ.data
  const filas = l ? ordenar(filasDeLista(l), orden) : []
  const resumen = l ? resumenDe(filas, l.abierta_el) : null
  const cuenta = cuentaPorEstado(filas)

  const actualizar = async () => {
    setAviso(null)
    const r = await listaQ.refetch()
    if (r.error) setAviso(`No se ha podido actualizar: ${r.error.message}`)
    else if (r.data) {
      const f = filasDeLista(r.data)
      setAviso(`Lista al día: ${resumenDe(f, r.data.abierta_el).frase}.`)
    }
  }

  return (
    <section className="cbz" aria-label="Cobranza">
      <header className="cbz-cabecera">
        <span className="cbz-icono"><Wallet size={16} /></span>
        <div>
          <h3>Cobranza de {mesEnPalabras(mes)}</h3>
          {l && <p className="cbz-gris">Cartera de {l.responsable ?? 'sin nombre'} · {l.cartera} {l.cartera === 1 ? 'cliente' : 'clientes'} en cartera</p>}
        </div>
        <button className="cbz-boton" onClick={() => void actualizar()} disabled={listaQ.isFetching} aria-label="Actualizar la lista">
          <RefreshCw size={14} className={listaQ.isFetching ? 'cbz-gira' : undefined} />Actualizar
        </button>
      </header>

      {listaQ.isLoading && (
        <div className="cbz-cargando" aria-busy="true">
          <span className="cbz-hueso cbz-hueso-ancho" /><span className="cbz-hueso" /><span className="cbz-hueso" />
        </div>
      )}
      {listaQ.isError && !l && <p className="cbz-error" role="alert">No se ha podido leer la lista: {(listaQ.error as Error).message}</p>}

      {l && resumen && (
        <>
          <p className="cbz-resumen" data-testid="cobranza-resumen">{resumen.frase}</p>
          <p className="cbz-origen"><Info size={13} />{ORIGEN_DEUDA}</p>
          {aviso && <p className="cbz-aviso" role="status">{aviso}</p>}

          {filas.length === 0 ? (
            <p className="cbz-vacio">Ningún cliente de esta cartera debe nada ahora mismo.</p>
          ) : (
            <>
              <div className="cbz-barra">
                <div className="cbz-formas" role="group" aria-label="Ordenar">
                  <button aria-pressed={orden === 'importe'} onClick={() => setOrden('importe')}>Por importe</button>
                  <button aria-pressed={orden === 'antiguedad'} onClick={() => setOrden('antiguedad')}>Por antigüedad</button>
                </div>
                <div className="cbz-cuentas">
                  {ESTADOS.filter((e) => cuenta[e] > 0).map((e) => (
                    <span key={e} className="cbz-estado" data-estado={e}>{ESTADO_EN_PALABRAS[e]} <b>{cuenta[e]}</b></span>
                  ))}
                </div>
              </div>
              <ul className="cbz-lista" data-testid="cobranza-lista">
                {filas.map((f) => (
                  <li key={f.partyId} className="cbz-fila" data-estado={f.estado}>
                    <div className="cbz-linea">
                      <Link className="cbz-cliente" to={rutaConta(`crm/clientes/${f.partyId}`)}>{f.nombre}</Link>
                      <span className="cbz-importe">
                        {f.estado === 'cobrado' ? euros(f.cobradoCent) : euros(f.debeCent)}
                      </span>
                    </div>
                    <div className="cbz-datos">
                      <span className="cbz-estado" data-estado={f.estado}>{ESTADO_EN_PALABRAS[f.estado]}</span>
                      {f.estado === 'cobrado'
                        ? <span>Cobrado el {f.cobradoEl?.slice(8, 10)}/{f.cobradoEl?.slice(5, 7)}</span>
                        : <span>{antiguedad(f.dias)} · {f.cuotas} {f.cuotas === 1 ? 'cuota' : 'cuotas'}</span>}
                      <span>{f.carta}</span>
                    </div>
                    <p className="cbz-gestion">{f.gestion ?? 'Sin notas ni llamadas en su ficha.'}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
