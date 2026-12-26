// WAPL · El cuadro de escribir de la ficha del cliente, solo, con dos teléfonos inventados: el del cliente (ha escrito hoy) y el de una persona.
import { Escribir } from '@/modules/conta/crm/clientes/ficha/Escribir'
import { abrirEscritor } from '@/modules/conta/crm/clientes/ficha/escritor'
const TELEFONOS = [{ clave: 'cliente', nombre: 'Bar Inventado', dato: '600000101' }, { clave: 'p1', nombre: 'Eva Inventada', dato: '600000199' }]
export function PruebaEscribir() {
  return (
    <div className="crm-piel" style={{ padding: 24, minHeight: '100vh' }}>
      <button type="button" onClick={() => abrirEscritor('wa', '600000199')}>A Eva</button> <button type="button" onClick={() => abrirEscritor('wa', '600000101')}>Al bar</button>
      <Escribir cuenta="c" partyId="cli" nombre="Bar Inventado" yo="u1" correo={null} telefonos={TELEFONOS} alGuardar={async () => undefined} />
    </div>
  )
}
