// src/modules/conta/administracion/ConexionIa.tsx
//
// IAN1 · Administración › Configuración › Mi usuario › «Conexión con tu IA»: la dirección que cada persona pega en su Claude
// o su ChatGPT, las conexiones que ha dado (y cómo cortarlas) y, para el administrador, el interruptor del despacho y las
// conexiones de todos. Nace apagado. Lo que hace cada botón se confirma con contenido (regla 8).
import { useEffect, useState } from 'react'
import { Copy } from 'lucide-react'
import { PETICIONES } from '../conector/peticiones'
import { cortar, direccionDelConector, encender, leerEstado, textoAlCambiar, type Conexion, type EstadoConexion } from '../conector/api'

const dia = (f: string) => new Date(f).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' })

export default function ConexionIa({ cuenta }: { cuenta: string }) {
  const [estado, setEstado] = useState<EstadoConexion | null>(null)
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const direccion = direccionDelConector(window.location.host)

  useEffect(() => {
    let vivo = true
    leerEstado(cuenta).then((e) => { if (vivo) setEstado(e) }, (e: Error) => { if (vivo) setAviso({ tono: 'mal', texto: e.message }) })
    return () => { vivo = false }
  }, [cuenta])

  async function hacer(que: () => Promise<string>) {
    if (ocupado) return
    setOcupado(true); setAviso(null)
    try {
      const texto = await que()
      setEstado(await leerEstado(cuenta))
      setAviso({ tono: 'bien', texto })
    } catch (e) {
      setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : 'No se ha podido hacer.' })
    } finally { setOcupado(false) }
  }

  const copiar = (texto: string) => navigator.clipboard.writeText(texto).then(
    () => setAviso({ tono: 'bien', texto: `Copiado: ${texto}` }),
    () => setAviso({ tono: 'mal', texto: 'El navegador no deja copiar. Selecciona el texto y cópialo a mano.' }))

  const cortarla = (c: Conexion) => hacer(async () => {
    await cortar(cuenta, c.id)
    return `Cortada la conexión de ${c.ia}${c.mia ? '' : ` de ${c.persona}`}.`
  })

  return (
    <>
      <h2 className="acg-titulo">Conexión con tu IA<small>Pregunta a tu Claude o a tu ChatGPT, por escrito o hablando, por los clientes del despacho. La IA es la tuya, con tu suscripción.</small></h2>
      {aviso && <p className={`acg-aviso-festivos acg-${aviso.tono}`} role={aviso.tono === 'bien' ? 'status' : 'alert'}>{aviso.texto}</p>}

      <section className="acg-tarjeta" aria-label="El despacho">
        <h3>El despacho<small>{estado ? (estado.activo ? 'conexión encendida' : 'conexión apagada') : 'leyendo…'}</small></h3>
        <div className="acg-dentro">
          <p className="acg-nota-dentro">Con la conexión encendida, cada persona puede dar permiso a su IA para <b>buscar clientes, ver su ficha, ver lo que deben, uno a uno o en lista, preparar el correo de cobro pendiente y ver las facturas de compra y de venta de su contabilidad</b>. Solo lee: no cambia ni envía nada.
            Cada una ve lo mismo que ve en Sumied, y los DNI, NIF, IBAN y números de la Seguridad Social de los clientes salen tapados. En las facturas se tapan también los particulares, los autónomos y lo que pueda ser un nombre en el concepto. En el correo de cobro sí sale la cuenta del despacho, para que puedan pagar. Lo que se pregunta llega a la IA de esa persona.</p>
          {estado?.es_admin
            ? <div className="acg-festivos-fila">
                <button type="button" className="acg-boton" disabled={ocupado} onClick={() => { void hacer(async () => textoAlCambiar(!estado.activo, await encender(cuenta, !estado.activo))) }}>
                  {estado.activo ? 'Apagar y cortar todas las conexiones' : 'Encender para el despacho'}</button>
              </div>
            : estado && <p className="acg-nota-dentro">La enciende y la apaga un administrador del despacho.</p>}
        </div>
      </section>

      {estado?.activo && (
        <section className="acg-tarjeta" aria-label="Conectar mi IA">
          <h3>Conectar mi IA</h3>
          <div className="acg-dentro">
            <div className="acg-festivos-fila">
              <label className="acg-festivos-campo acg-direccion-ia"><span>Dirección del conector</span><input readOnly value={direccion} onFocus={(e) => e.target.select()} /></label>
              <button type="button" className="acg-boton" onClick={() => { void copiar(direccion) }}><Copy size={13} aria-hidden /> Copiar</button>
            </div>
            <p className="acg-nota-dentro"><b>En Claude:</b> Ajustes › Conectores › Añadir conector personalizado. Ponle «Sumied», pega la dirección y pulsa Conectar. Se abre Sumied para que des tu permiso.</p>
            <p className="acg-nota-dentro"><b>En ChatGPT:</b> hace falta un plan de pago, y el sitio donde se añade cambia según el plan.</p>
          </div>
        </section>
      )}

      {estado?.activo && (
        <section className="acg-tarjeta" aria-label="Qué puedo pedir">
          <h3>Qué puedo pedir<small>hasta {estado.tope} consultas por persona y día</small></h3>
          <ul className="acg-dentro acg-peticiones-ia">
            {PETICIONES.map((p) => (
              <li key={p.id}>
                <span><b>{p.titulo}</b>{p.que}<q>{p.ejemplo}</q></span>
                <button type="button" className="acg-boton" onClick={() => { void copiar(p.ejemplo) }} aria-label={`Copiar el ejemplo de ${p.titulo}`}><Copy size={13} aria-hidden /> Copiar</button>
              </li>
            ))}
          </ul>
          <p className="acg-nota-dentro acg-peticiones-pie">Escríbelo o dilo en tu IA con el nombre de tu cliente. Lo que un cliente ha adelantado se apunta en su ficha, en Cobros y facturas › Entregas a cuenta, y el correo lo resta.</p>
        </section>
      )}

      {estado && estado.conexiones.length > 0 && (
        <section className="acg-tarjeta" aria-label="Conexiones">
          <h3>Conexiones<small>{estado.es_admin ? 'las de todo el despacho' : 'las tuyas'}</small></h3>
          <ul className="acg-dentro acg-conexiones-ia">
            {estado.conexiones.map((c) => (
              <li key={c.id}>
                <span><b>{c.ia}</b> · {c.mia ? 'tuya' : c.persona} · desde el {dia(c.creado_at)} · {c.ultimo_uso_at ? `usada por última vez el ${dia(c.ultimo_uso_at)}` : 'aún sin usar'}</span>
                <button type="button" className="acg-boton" disabled={ocupado} onClick={() => { void cortarla(c) }} aria-label={`Cortar la conexión de ${c.ia} de ${c.mia ? 'mi usuario' : c.persona}`}>Cortar</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
