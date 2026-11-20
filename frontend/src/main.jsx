import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/reset.css'
import './styles/variables.css'
import './styles/themes.css'
import './styles/global.css'
import App from './App.jsx'
import ConfirmDialog from './components/ConfirmDialog/ConfirmDialog.jsx'
import UnsavedGuard from './components/ConfirmDialog/UnsavedGuard.jsx'
import Toast from './components/Toast/Toast.jsx'
import { AuthProvider } from './contexts/AuthProvider.jsx'
import ThemeProvider from './contexts/ThemeProvider.jsx'
import './styles/tablet.css'
import './styles/skin-tray.css'
import './styles/skin-tray-mobile.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <ThemeProvider>
        <UnsavedGuard />
        <App />
        <ConfirmDialog />
        <Toast />
      </ThemeProvider>
    </AuthProvider>
  </StrictMode>,
)
