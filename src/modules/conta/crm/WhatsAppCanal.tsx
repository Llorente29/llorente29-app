// src/modules/conta/crm/WhatsAppCanal.tsx
//
// CW7 · El WhatsApp del despacho, en los ajustes de la bandeja: qué número está conectado y cómo, y el botón
// «Conectar WhatsApp» (la ventana de Meta: el despacho elige SU negocio y SU número; si es el de la app WhatsApp
// Business del móvil, sigue funcionando en el móvil). Lo conecta un administrador del CRM. Cada botón dice en pantalla
// lo que ha pasado (regla 8).
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { diaYHora } from '@/lib/fechas'
import * as canal from '@/modules/conta/crm/canal'
import { abrirAltaWa } from '@/modules/conta/crm/whatsappAlta'
import PlantillasWa from '@/modules/conta/crm/whatsapp/PlantillasWa'

type Hacer = (f: () => Promise<string | void>) => Promise<boolean>
const caja = { background: 'var(--s-superficie)', border: '1px solid var(--s-borde-decorativo)', borderRadius: 'var(--s-radio-bloque)', padding: 'var(--s-4)', display: 'grid', gap: 'var(--s-2)' } as const
const gris = { fontSize: 'var(--s-t-s)', color: 'var(--s-apoyo)' } as const

const DIA = 24 * 3600_000

function estadoDe(n: canal.NumeroWa): string {
  if (n.estado === 'prueba') return 'número de pruebas de Meta'
  if (n.estado === 'apagado') return 'desconectado'
  const partes = [n.coexistencia ? 'conectado y también en el móvil (WhatsApp Business)' : 'conectado']
  if (n.conectado_at) partes.push(`desde ${diaYHora(n.conectado_at)}`)
  return partes.join(' · ')
}

function caducaPronto(n: canal.NumeroWa): string | null {
  if (n.estado !== 'conectado' || !n.permiso_caduca_at) return null
  const quedan = Math.ceil((Date.parse(n.permiso_caduca_at) - Date.now()) / DIA)
  if (quedan > 10) return null
  return quedan <= 0 ? 'El permiso de Meta ha caducado: pulsa «Conectar WhatsApp» con el mismo número para renovarlo.'
    : `El permiso de Meta caduca en ${quedan} día${quedan === 1 ? '' : 's'}: pulsa «Conectar WhatsApp» con el mismo número para renovarlo.`
}

export default function WhatsAppCanal({ cuenta, hacer, ocupado }: { cuenta: string; hacer: Hacer; ocupado: boolean }) {
  const qc = useQueryClient()
  const clave = ['crm', cuenta, 'canal', 'wa'] as const
  const numerosQ = useQuery({ queryKey: clave, queryFn: () => canal.numerosWa(cuenta) })
  const numeros = numerosQ.data ?? []
  const reales = numeros.filter((n) => n.estado !== 'prueba')

  const conectar = () => void hacer(async () => {
    const datos = await canal.datosAltaWa()
    const r = await abrirAltaWa(datos)
    const texto = await canal.conectarWa(cuenta, r)
    await qc.invalidateQueries({ queryKey: clave })
    return texto
  })

  return (
    <div style={caja}>
      <strong>WhatsApp del despacho</strong>
      <span style={gris}>
        Conecta el número con el que habláis con los clientes. Si ya lo usáis en la app <b>WhatsApp Business</b> del móvil,
        sigue funcionando en el móvil y además entra aquí, con los chats de los últimos 6 meses. Se abre una ventana de Meta:
        entra con el Facebook de quien gestiona el negocio, elige el negocio y el número, y escribe el código que llega a ese número.
      </span>
      {numerosQ.isPending && <span style={gris}>Mirando el WhatsApp del despacho…</span>}
      {numerosQ.isError && <span style={gris}>{(numerosQ.error as Error).message}</span>}
      {numeros.map((n) => (
        <div key={n.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span><b>{n.numero_visible ?? n.phone_number_id}</b> <span style={gris}>· {estadoDe(n)}</span></span>
          {n.aviso && <span style={{ ...gris, color: 'var(--s-duda)' }}>{n.aviso}</span>}
          {caducaPronto(n) && <span style={{ ...gris, color: 'var(--s-duda)' }}>{caducaPronto(n)}</span>}
          {n.estado === 'conectado' && (
            <button className="bdj-boton" disabled={ocupado} onClick={() => void hacer(async () => {
              const t = await canal.apagarWa(cuenta, n.id)
              await qc.invalidateQueries({ queryKey: clave })
              return t
            })}>Desconectar</button>
          )}
        </div>
      ))}
      <div>
        <button className="bdj-boton principal" disabled={ocupado} onClick={conectar}>
          {reales.some((n) => n.estado === 'conectado') ? 'Conectar otro número o renovar' : 'Conectar WhatsApp'}
        </button>
      </div>
      <PlantillasWa cuenta={cuenta} hacer={hacer} ocupado={ocupado} />
    </div>
  )
}
