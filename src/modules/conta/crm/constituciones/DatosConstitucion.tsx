// src/modules/conta/crm/constituciones/DatosConstitucion.tsx
//
// CIR1 · Lo propio de una constitución en el panel de «Embudos»: contacto, gastos previstos, estatutos, capital y su ficha de
// cliente en Sumied. Va plegado: lo de todos los días (el paso y lo que falta) está arriba.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { leerClientes } from '@/modules/conta/crm/clientes/api'
import { buscarClientes } from '@/modules/conta/crm/clientes/modelo'
import type { Hacer } from '@/modules/conta/crm/embudos/PanelEmbudo'
import { guardar } from './api'
import { euros, gastosPrevistos, leerCapital, nombreDe, type Constitucion, type Estatutos } from './modelo'

export default function DatosConstitucion({ cuenta, c, ocupado, hacer }: { cuenta: string; c: Constitucion; ocupado: boolean; hacer: Hacer }) {
  const [capital, setCapital] = useState(c.datos.capital != null ? c.datos.capital.toLocaleString('es-ES', { useGrouping: 'always' }) : '')
  const [busca, setBusca] = useState('')
  const buscando = busca.trim().length >= 2
  const clientes = useQuery({ queryKey: ['crm', cuenta, 'clientes'], staleTime: 60_000, enabled: buscando || !!c.party_id, queryFn: () => leerClientes(cuenta) })
  const gastos = gastosPrevistos(c.datos)
  const nombre = nombreDe(c.titulo)
  const cap = leerCapital(capital)
  const cambiaCapital = cap !== (c.datos.capital ?? null)
  const hallados = buscando ? buscarClientes(clientes.data ?? [], busca).filter((x) => !x.archivado) : []
  const cliente = clientes.data?.find((x) => x.id === c.party_id)
  const poner = (cambios: Parameters<typeof guardar>[1], frase: string) => void hacer(async () => { await guardar(c, cambios); return frase })

  return (
    <details className="emb-datos">
      <summary>Datos de la sociedad<span className="tar-gris">{gastos ? `gastos de unos ${euros(gastos.cent)}` : c.datos.capital == null ? 'falta el capital' : 'pide presupuesto a la notaría'}</span></summary>
      <dl className="tp-hechos">
        <dt>Contacto</dt><dd>{[c.datos.contacto, c.telefono, c.correo].filter(Boolean).join(' · ') || 'Sin datos'}</dd>
        {gastos && <><dt>Provisión</dt><dd>{euros(gastos.provisionCent)}, más honorarios</dd></>}
      </dl>
      <div className="emb-dos">
        <label className="tn-campo"><span>Estatutos</span>
          <select className="tar-select" value={c.datos.estatutos ?? ''} disabled={ocupado} onChange={(e) => poner({ datos: { ...c.datos, estatutos: e.target.value as Estatutos } }, 'Estatutos guardados.')}>
            {!c.datos.estatutos && <option value="">Sin elegir</option>}<option value="tipo">Tipo</option><option value="medida">A medida</option>
          </select>
        </label>
        <form onSubmit={(e) => {
          e.preventDefault()
          if (cambiaCapital) void hacer(async () => {
            if (Number.isNaN(cap)) throw new Error('El capital tiene que ser un número mayor que cero.')
            await guardar(c, { datos: { ...c.datos, capital: cap } }); return 'Capital guardado.'
          })
        }}>
          <label className="tn-campo"><span>Capital, en euros</span><input className="tar-input" inputMode="decimal" value={capital} onChange={(e) => setCapital(e.target.value)} /></label>
          {cambiaCapital && <button type="submit" className="tar-boton" disabled={ocupado}>Guardar capital</button>}
        </form>
      </div>
      <label className="tar-check"><input type="checkbox" checked={!!c.datos.socio_empresa} disabled={ocupado} onChange={(e) => poner({ datos: { ...c.datos, socio_empresa: e.target.checked } }, 'Guardado: gastos previstos al día.')} />Algún socio es una empresa</label>
      {c.party_id ? (
        <p className="emb-cliente">Cliente en Sumied: <Link className="tar-enlace" to={rutaConta(`crm/clientes/${c.party_id}`)}>{cliente?.nombre ?? 'abrir su ficha'}</Link>
          <button type="button" className="tar-boton" disabled={ocupado} onClick={() => poner({ party_id: null }, `${nombre} ya no está unida a esa ficha.`)}>Quitar la unión</button></p>
      ) : (
        <div>
          <label className="tn-campo"><span>Unir con su ficha de cliente, cuando esté dada de alta</span><input className="tar-input" value={busca} placeholder="Nombre o NIF" onChange={(e) => setBusca(e.target.value)} /></label>
          {clientes.isError && <p role="alert" className="tar-error">{(clientes.error as Error).message}</p>}
          {buscando && clientes.data && (
            <div className="tar-resultados">
              {hallados.slice(0, 6).map((x) => (
                <button key={x.id} type="button" disabled={ocupado} onClick={() => poner({ party_id: x.id }, `${nombre} unida a la ficha de ${x.nombre}: el trámite sale también allí.`)}>{x.nombre}{x.nif ? ` · ${x.nif}` : ''}</button>
              ))}
              {!hallados.length && <span className="tar-gris">Ningún cliente con ese nombre o NIF.</span>}
              {hallados.length > 6 && <span className="tar-gris">Y {hallados.length - 6} más: escribe algo más del nombre.</span>}
            </div>
          )}
        </div>
      )}
    </details>
  )
}
