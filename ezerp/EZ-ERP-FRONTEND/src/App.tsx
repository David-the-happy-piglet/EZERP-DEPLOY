import './App.css'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Provider } from 'react-redux'
import store from './EZ-ERP/store'
import EZ_ERP from './EZ-ERP'
import Login from './EZ-ERP/Login'
import ProtectedRoute from './EZ-ERP/Login/ProtectedRoute'
function App() {
  return (
    <HashRouter>
      <Provider store={store}>
        <div>
          <Routes>
            <Route path="/" element={<Navigate to="/EZERP/Overview" replace />} />
            <Route path="/LandingPage" element={<Navigate to="/EZERP/Overview" replace />} />
            <Route path="/Login" element={<Login />} />
            <Route path="/EZERP/*" element={<ProtectedRoute><EZ_ERP /></ProtectedRoute>} />
            <Route path="*" element={<Navigate to="/EZERP/Overview" replace />} />
          </Routes>
        </div>
      </Provider>
    </HashRouter>
  )
}

export default App
