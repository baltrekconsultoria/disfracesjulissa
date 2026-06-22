import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Usabilidad from "./pages/Usabilidad";
import Ubicaciones from "./pages/Ubicaciones";
import Usuarios from "./pages/Usuarios";
import Login from "./pages/Login";
import DisfrazPage from "./pages/DisfrazPage";
import Movimientos from "./pages/Movimientos";
import Recepcion from "./pages/Recepcion";
import Lavanderia from "./pages/Lavanderia";
import Taller from "./pages/Taller";
import Trazabilidad from "./pages/Trazabilidad";
import Catalogos from "./pages/Catalogos";
import Alquileres from "./pages/Alquileres";
import Traslados from "./pages/Traslados";
import Transferencias from "./pages/Transferencias";
import NotFound from "./pages/NotFound";
import ProtectedRoute from "./components/auth/ProtectedRoute";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000,
      retry: 1,
    },
  },
});

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<ProtectedRoute requiredModule="inventario"><Index /></ProtectedRoute>} />
          <Route path="/usabilidad" element={<ProtectedRoute requiredModule="dashboard"><Usabilidad /></ProtectedRoute>} />
          <Route path="/ubicaciones" element={<ProtectedRoute requiredModule="ubicaciones"><Ubicaciones /></ProtectedRoute>} />
          <Route path="/usuarios" element={<ProtectedRoute requiredModule="usuarios"><Usuarios /></ProtectedRoute>} />
          <Route path="/disfraz/:id" element={<ProtectedRoute requiredModule="inventario"><DisfrazPage /></ProtectedRoute>} />
          <Route path="/movimientos" element={<ProtectedRoute requiredModule="movimientos"><Movimientos /></ProtectedRoute>} />
          <Route path="/recepcion" element={<ProtectedRoute requiredModule="recepcion"><Recepcion /></ProtectedRoute>} />
          <Route path="/lavanderia" element={<ProtectedRoute requiredModule="lavanderia"><Lavanderia /></ProtectedRoute>} />
          <Route path="/taller" element={<ProtectedRoute requiredModule="taller"><Taller /></ProtectedRoute>} />
          <Route path="/trazabilidad" element={<ProtectedRoute><Trazabilidad /></ProtectedRoute>} />
          <Route path="/catalogos" element={<ProtectedRoute><Catalogos /></ProtectedRoute>} />
          <Route path="/alquileres" element={<ProtectedRoute requiredModule="alquileres"><Alquileres /></ProtectedRoute>} />
          <Route path="/traslados" element={<ProtectedRoute requiredModule="traslados"><Traslados /></ProtectedRoute>} />
          <Route path="/transferencias" element={<ProtectedRoute requiredModule="transferencias"><Transferencias /></ProtectedRoute>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
