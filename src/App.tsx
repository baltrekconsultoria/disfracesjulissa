import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Ubicaciones from "./pages/Ubicaciones";
import Usuarios from "./pages/Usuarios";
import Login from "./pages/Login";
import DisfrazPage from "./pages/DisfrazPage";
import Movimientos from "./pages/Movimientos";
import Alquileres from "./pages/Alquileres";
import Lavanderia from "./pages/Lavanderia";
import Taller from "./pages/Taller";
import Trazabilidad from "./pages/Trazabilidad";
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
          <Route path="/" element={<ProtectedRoute><Index /></ProtectedRoute>} />
          <Route path="/ubicaciones" element={<ProtectedRoute><Ubicaciones /></ProtectedRoute>} />
          <Route path="/usuarios" element={<ProtectedRoute requireAdmin><Usuarios /></ProtectedRoute>} />
          <Route path="/disfraz/:id" element={<ProtectedRoute><DisfrazPage /></ProtectedRoute>} />
          <Route path="/movimientos" element={<ProtectedRoute><Movimientos /></ProtectedRoute>} />
          <Route path="/alquileres" element={<ProtectedRoute><Alquileres /></ProtectedRoute>} />
          <Route path="/lavanderia" element={<ProtectedRoute><Lavanderia /></ProtectedRoute>} />
          <Route path="/taller" element={<ProtectedRoute><Taller /></ProtectedRoute>} />
          <Route path="/trazabilidad" element={<ProtectedRoute><Trazabilidad /></ProtectedRoute>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
