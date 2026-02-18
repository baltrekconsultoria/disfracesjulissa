import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useDisfraz, useSoftDeleteDisfraz, useReactivateDisfraz } from "@/hooks/useDisfraces";
import DisfrazDetail from "@/components/inventory/DisfrazDetail";
import type { Disfraz } from "@/hooks/useDisfraces";

export default function DisfrazPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: disfraz, isLoading, error } = useDisfraz(id ?? null);
  const softDelete = useSoftDeleteDisfraz();
  const reactivate = useReactivateDisfraz();
  const [open, setOpen] = useState(true);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (error || !disfraz) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center space-y-2">
          <p className="text-lg font-semibold text-foreground">Disfraz no encontrado</p>
          <p className="text-sm text-muted-foreground">El código escaneado no corresponde a ningún disfraz registrado.</p>
          <button onClick={() => navigate("/")} className="text-sm text-primary underline mt-4">
            Ir al inventario
          </button>
        </div>
      </div>
    );
  }

  return (
    <DisfrazDetail
      open={open}
      onClose={() => { setOpen(false); navigate("/"); }}
      disfraz={disfraz as Disfraz}
      onEdit={() => navigate("/")}
      onDelete={(id, reason) => { softDelete.mutate({ id, reason }); navigate("/"); }}
      onReactivate={(id) => { reactivate.mutate(id); navigate("/"); }}
    />
  );
}
