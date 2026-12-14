// src/modules/conta/crm/clientes/ficha/BandaSuspendido.tsx
//
// CRM23 · El hueco de la banda roja de «Cliente suspendido» en la cabecera de la ficha 360. La construye el hilo
// «Marcar al cliente suspendido» en src/modules/conta/crm/suspension/BandaSuspendido.tsx, con estas mismas props.
// Acordado entre los dos hilos (14/12): ningún PR depende del otro para compilar; quien fusione segundo cambia este
// cuerpo por `export { BandaSuspendido } from '../../suspension/BandaSuspendido'`.
export function BandaSuspendido(props: { cuenta: string; partyId: string }): null {
  void props
  return null
}
