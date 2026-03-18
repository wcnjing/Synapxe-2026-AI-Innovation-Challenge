import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import './index.css'
import KioskPage from './pages/KioskPage'
import NursePage from './pages/NursePage'
import PatientSummaryPage from './pages/PatientSummaryPage'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<KioskPage />} />
        <Route path="/nurse" element={<NursePage />} />
        <Route path="/summary/:sessionId" element={<PatientSummaryPage />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
)
