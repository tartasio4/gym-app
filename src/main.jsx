import { createRoot } from 'react-dom/client'
import { StoreProvider } from './store'
import App from './App'
import './styles.css'
import { installSelectOnFocus } from './selectOnFocus'

installSelectOnFocus()

createRoot(document.getElementById('root')).render(
  <StoreProvider>
    <App />
  </StoreProvider>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js'))
}
