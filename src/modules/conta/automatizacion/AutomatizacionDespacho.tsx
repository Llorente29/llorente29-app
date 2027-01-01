// src/modules/conta/automatizacion/AutomatizacionDespacho.tsx
//
// AUT1 · Administración › Configuración › Automatización: las conexiones del despacho y, de un vistazo, qué empresas
// contabilizan solas y cuáles solo preparan. Cada una se cambia en la suya (Ajustes › Automatización). Aún no hay un valor
// para todas: eso es el paso 2, y aquí no se promete.
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CONTA, rutaAjustes, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { MARCA } from '@/modules/conta/cuenta/marca'
import { useEmpresas, type EmpresaResumen } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { leerEmpresasQueApuntanSolas } from '@/modules/conta/services/apuntaSoloService'
import { GuardarEnDrive } from '@/modules/conta/puerta/GuardarEnDrive'
import { repartirSolas } from './entradas'
import { Bloque, FilaEntrada } from './piezas'

export function AutomatizacionDespacho({ cuenta }: { cuenta: string }) {
  const { userName } = useCuentaConta()
  const { empresas, elegir } = useEmpresas()
  const navegar = useNavigate()
  const solas = useLeer(() => leerEmpresasQueApuntanSolas(cuenta), `${cuenta}:aut-solas`)
  const reparto = useMemo(() => (solas.datos ? repartirSolas(empresas, new Set(solas.datos)) : null), [empresas, solas.datos])
  const abrir = (id: string) => { elegir(id); navegar(rutaAjustes('automatizacion')) }

  return (
    <div className="aut" data-prueba="automatizacion-despacho">
      <p className="aut-nota">Las conexiones del despacho y cómo está cada empresa. Lo de una empresa se cambia en la suya, en Ajustes › Automatización.</p>
      <Bloque titulo="1. Por dónde entran los documentos">
        <GuardarEnDrive cuenta={cuenta} quien={userName ?? null} />
        <ul className="aut-filas">
          <FilaEntrada nombre="Cegid (ERP10)" prueba="aut-cegid" accion={<Link to={rutaConta(CONTA.rutas.despachoConexionCegid)}>Ver la conexión</Link>} />
        </ul>
      </Bloque>
      <Bloque titulo={`2. Qué hace ${MARCA.nombre} solo`}>
        {solas.error && <p className="cx-error" role="alert">No se ha podido leer: {solas.error}</p>}
        {!reparto && !solas.error && <p className="aut-nota">Leyendo…</p>}
        {reparto && (
          <>
            <Lista titulo="Contabilizan lo seguro" empresas={reparto.solas} abrir={abrir} />
            <Lista titulo="Solo preparan" empresas={reparto.preparan} abrir={abrir} />
          </>
        )}
      </Bloque>
    </div>
  )
}

function Lista({ titulo, empresas, abrir }: { titulo: string; empresas: readonly EmpresaResumen[]; abrir: (id: string) => void }) {
  return (
    <details data-prueba={`aut-lista-${titulo === 'Solo preparan' ? 'preparan' : 'solas'}`}>
      <summary><strong>{titulo}</strong>: {empresas.length} {empresas.length === 1 ? 'empresa' : 'empresas'}</summary>
      <ul className="aut-empresas">
        {empresas.map((e) => <li key={e.id}><button type="button" className="cxdo-enlace" onClick={() => abrir(e.id)}>{e.nombre}</button></li>)}
      </ul>
    </details>
  )
}
