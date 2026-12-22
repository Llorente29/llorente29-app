// src/modules/conta/conector/main.tsx
//
// IAN1 · La entrada de Vite de la página del permiso (conector.html, /conector/autorizar): aparte de la app, no pasa por App.tsx.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './conector.css'
import Permiso from './Permiso'

createRoot(document.getElementById('conector')!).render(<StrictMode><Permiso /></StrictMode>)
