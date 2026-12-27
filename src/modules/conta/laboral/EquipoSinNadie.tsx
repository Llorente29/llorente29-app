// src/modules/conta/laboral/EquipoSinNadie.tsx
//
// LAB3a · Equipo de una empresa sin nadie (solo en Sumied): quién consta en su cuota de gestión laboral y los tres
// caminos para tener sus fichas. Un nombre de la cuota NO es una ficha: aquí no se crea ninguna (faltan NIF, fecha real
// y contrato).

import { useNavigate } from 'react-router-dom'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useProductoLaboral } from '@/modules/personal/laboral/productoLaboral'
import { leerConexionLaboral } from '@/modules/conta/services/erp10LaboralService'
import { Boton, Tarjeta } from '@/modules/conta/diseno'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { leerPersonasDelDespacho } from './despachoPersonasService'
import { mesDe, mesYAno, resumir, type ClientePersonas, type Persona } from './despachoPersonas'

const cuando = (p: Persona, hoy: string): string => (
  p.situacion === 'empieza' ? `empieza en ${mesDe(p.desde)}`
    : p.situacion === 'acaba' ? `en la cuota solo hasta ${mesDe(hoy)}` : `en la cuota desde ${mesYAno(p.desde)}`
)

export default function EquipoSinNadie({ bajas, verBajas, hayCentro, darDeAlta }: {
  /** Fichas de baja de esta empresa (0 = no hay ninguna ficha). */
  bajas: number
  verBajas: () => void
  hayCentro: boolean
  /** null: quien mira no puede dar de alta. */
  darDeAlta: (() => void) | null
}) {
  const { empresaId } = useProductoLaboral()
  const { accountId } = useCuentaConta()
  const navegar = useNavigate()
  const hoy = hoyEnMadrid()
  const lista = useLeer(accountId && bajas === 0 ? () => leerPersonasDelDespacho() : null, `${accountId}:${empresaId}:lab3a`)
  const conexion = useLeer(accountId && lista.datos?.filas ? () => leerConexionLaboral(accountId) : null, `${accountId}:lab3a-conexion:${lista.datos?.filas ? 1 : 0}`)

  // ALT1b · El alta entera: con la empresa (y el nombre, si viene de la cuota) ya puestos. El NIF lo escribe quien da el alta.
  const irAlAlta = (nombre?: string) => {
    const q = new URLSearchParams()
    if (empresaId) q.set('empresa', empresaId)
    if (nombre) q.set('nombre', nombre)
    navegar(`${rutaConta(CONTA.rutas.laboralPagina, { pagina: 'alta' })}${q.size ? `?${q}` : ''}`)
  }

  if (bajas > 0) {
    return (
      <div data-prueba="equipo-todos-de-baja">
        <Tarjeta titulo="No hay nadie de alta" apoyo={bajas === 1 ? '1 dado de baja.' : `${bajas} dados de baja.`}
          accion={<Boton onClick={verBajas}>Ver las bajas</Boton>} />
      </div>
    )
  }

  if (lista.error) {
    return <Tarjeta tono="falta" titulo="No se han podido leer las cuotas" accion={<Boton onClick={lista.recargar}>Volver a intentar</Boton>}><p className="s-apoyo" role="alert">{lista.error}</p></Tarjeta>
  }
  if (accountId && lista.datos === null) return <p className="s-apoyo" role="status">Cargando…</p>

  const filas = lista.datos?.filas ?? null
  const despacho = filas !== null
  const clientes: ClientePersonas[] = resumir((filas ?? []).filter((f) => empresaId !== null && f.company_id === empresaId), hoy).clientes
  const personas = clientes.flatMap((c) => c.personas)
  const siguen = personas.filter((p) => p.situacion === 'sigue').length
  const titulo = personas.length === 0 ? 'Esta empresa aún no tiene trabajadores'
    : siguen === 0 ? 'Nadie continúa en su cuota de gestión laboral'
    : siguen === 1 ? '1 trabajador consta en su cuota de gestión laboral' : `${siguen} trabajadores constan en su cuota de gestión laboral`
  const aparte = [
    personas.filter((p) => p.situacion === 'acaba').length ? `${personas.filter((p) => p.situacion === 'acaba').length} más solo hasta ${mesDe(hoy)}` : '',
    personas.filter((p) => p.situacion === 'empieza').length ? `${personas.filter((p) => p.situacion === 'empieza').length} que empiezan más adelante` : '',
  ].filter(Boolean).join(' y ')
  const apoyo = personas.length > 0 ? `Aún no tienen ficha.${aparte ? ` Aparte: ${aparte}.` : ''}`
    : despacho ? 'No consta nadie en Sumied ni en su cuota de gestión laboral.' : 'No hay ninguna ficha.'

  return (
    <div data-prueba="equipo-sin-nadie" style={{ display: 'grid', gap: 'var(--s-4)' }}>
      <Tarjeta titulo={titulo} apoyo={apoyo}>
        {personas.length > 0 && (
          <div className="l-revisar">
            {personas.map((p) => (
              <div key={p.nombre} className="l-revisar-fila" data-prueba="equipo-cuota-persona">
                <div className="l-revisar-texto"><b>{p.nombre}</b><span>{cuando(p, hoy)}</span></div>
                {darDeAlta && <Boton variante="secundario" onClick={() => irAlAlta(p.nombre)} data-prueba="equipo-completar-ficha">Completar su ficha</Boton>}
              </div>
            ))}
          </div>
        )}
      </Tarjeta>
      <Tarjeta titulo="Cómo tener sus fichas">
        <div className="l-revisar">
          {despacho && (
            <div className="l-revisar-fila">
              <div className="l-revisar-texto"><b>Traer de Cegid con un fichero</b><span>Sube el «Listado de trabajadores» de Cegid y revisa qué se crea.</span></div>
              <Boton onClick={() => navegar(rutaConta(CONTA.rutas.laboralPagina, { pagina: 'importar-historial' }))} data-prueba="equipo-traer-fichero">Subir fichero</Boton>
            </div>
          )}
          {despacho && (
            <div className="l-revisar-fila">
              <div className="l-revisar-texto">
                <b>Traer por la conexión con Cegid</b>
                <span>{conexion.datos?.conClaves ? 'Claves puestas. Traer los trabajadores está en preparación.' : conexion.datos ? 'Sin conectar.' : 'En preparación.'}</span>
              </div>
              <Boton onClick={() => navegar(rutaConta(CONTA.rutas.despachoConexionCegid))}>Conexión con Cegid</Boton>
            </div>
          )}
          <div className="l-revisar-fila">
            <div className="l-revisar-texto">
              <b>Dar de alta a mano</b>
              <span>{!darDeAlta ? 'No tienes permiso para dar de alta.' : hayCentro ? 'Una persona cada vez, con su contrato y su salario.' : 'Una persona cada vez. Si la empresa no tiene centro, se crea «Sede» con su dirección.'}</span>
            </div>
            {darDeAlta && <Boton onClick={() => irAlAlta()} data-prueba="equipo-dar-de-alta">Dar de alta</Boton>}
          </div>
        </div>
      </Tarjeta>
    </div>
  )
}
