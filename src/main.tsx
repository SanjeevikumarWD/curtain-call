import { createRoot } from 'react-dom/client'
import '@fontsource/bagel-fat-one/latin-400.css'
import '@fontsource-variable/figtree/index.css'
import '@fontsource-variable/pixelify-sans/index.css'
import '@fontsource/reenie-beanie/latin-400.css'
import './ui/style.css'
import { App } from './App'

createRoot(document.getElementById('root')!).render(<App />)
