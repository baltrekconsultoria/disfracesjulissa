import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider, keepPreviousData } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { lazy, Suspense } from "react";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import Login from "./pages/Login";

const Index = lazy(() => import("./pages/Index"));
const Usabilidad = lazy(() => import("./pages/Usabilidad"));
const Ubicaciones = lazy(() => import("./pages/Ubicaciones"));
const Usuarios = lazy(() => import("./pages/Usuarios"));
const DisfrazPage = lazy(() => import("./pages/DisfrazPage"));
const Movimientos = lazy(() => import("./pages/Movimientos"));
const Recepcion = lazy(() => import("./pages/Recepcion"));
const Lavanderia = lazy(() => import("./pages/Lavanderia"));
const Taller = lazy(() => import("./pages/Taller"));
const Trazabilidad = lazy(() => import("./pages/Trazabilidad"));
const Catalogos = lazy(() => import("./pages/Catalogos"));
const Alquileres = lazy(() => import("./pages/Alquileres"));
const PrereservasKommo = lazy(() => import("./pages/PrereservasKommo"));
const Traslados = lazy(() => import("./pages/Traslados"));
const Transferencias = lazy(() => import("./pages/Transferencias"));
const KommoTest = lazy(() => import("./pages/KommoTest"));
const NotFound = lazy(() => import("./pages/NotFound"));
const ContratoPublico = lazy(() => import("./pages/ContratoPublico"));
const ClientesComercial = lazy(() => import("./pages/ClientesComercial"));
const CumpleanosPrueba = lazy(() => import("./pages/CumpleanosPrueba"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
      placeholderData: keepPreviousData,
    },
  },
});

const RouteFallback = () => (
  <div className="flex h-screen w-full items-center justify-center">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
  </div>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            {/* Pública: enlace de WhatsApp al contrato. Nunca pasa por el guard de sesión. */}
            <Route path="/contrato/:token" element={<ContratoPublico />} />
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
            <Route path="/alquileres/prereservas" element={<ProtectedRoute requiredModule="alquileres"><PrereservasKommo /></ProtectedRoute>} />
            <Route path="/traslados" element={<ProtectedRoute requiredModule="traslados"><Traslados /></ProtectedRoute>} />
            <Route path="/transferencias" element={<ProtectedRoute requiredModule="transferencias"><Transferencias /></ProtectedRoute>} />
            <Route path="/kommo-test" element={<ProtectedRoute><KommoTest /></ProtectedRoute>} />
            <Route path="/clientes-comercial" element={<ProtectedRoute requireAdmin><ClientesComercial /></ProtectedRoute>} />
            <Route path="/cumpleanos-prueba" element={<ProtectedRoute requireAdmin><CumpleanosPrueba /></ProtectedRoute>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
