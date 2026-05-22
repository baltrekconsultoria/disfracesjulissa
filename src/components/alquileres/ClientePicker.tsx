import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useClientes, useCreateCliente, type Cliente } from "@/hooks/useClientes";
import { Search, UserPlus, User } from "lucide-react";

interface Props {
  onSelect: (cliente: Cliente) => void;
}

export default function ClientePicker({ onSelect }: Props) {
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const { data: clientes = [] } = useClientes(search);
  const createCliente = useCreateCliente();

  const [nuevo, setNuevo] = useState({
    nombre: "",
    dni: "",
    telefono: "",
    direccion: "",
  });

  const submitNuevo = async () => {
    if (!nuevo.nombre.trim()) return;
    const created = await createCliente.mutateAsync({
      nombre: nuevo.nombre.toUpperCase().trim(),
      dni: nuevo.dni.trim() || null,
      telefono: nuevo.telefono.trim() || null,
      direccion: nuevo.direccion.toUpperCase().trim() || null,
    });
    onSelect(created as Cliente);
  };

  if (creating) {
    return (
      <div className="space-y-3">
        <h3 className="text-sm font-medium">Nuevo cliente</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label>Nombre completo *</Label>
            <Input value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value.toUpperCase() })} />
          </div>
          <div>
            <Label>DNI / Documento</Label>
            <Input value={nuevo.dni} onChange={(e) => setNuevo({ ...nuevo, dni: e.target.value })} />
          </div>
          <div>
            <Label>Teléfono</Label>
            <Input value={nuevo.telefono} onChange={(e) => setNuevo({ ...nuevo, telefono: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <Label>Dirección</Label>
            <Input value={nuevo.direccion} onChange={(e) => setNuevo({ ...nuevo, direccion: e.target.value.toUpperCase() })} />
          </div>
        </div>
        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={() => setCreating(false)}>Cancelar</Button>
          <Button onClick={submitNuevo} disabled={!nuevo.nombre.trim() || createCliente.isPending}>
            Crear y seleccionar
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            placeholder="Buscar por nombre, DNI o teléfono…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button variant="outline" onClick={() => setCreating(true)} className="gap-2">
          <UserPlus className="h-4 w-4" /> Nuevo
        </Button>
      </div>

      <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
        {clientes.length === 0 && (
          <p className="text-sm text-muted-foreground py-4 text-center">
            {search ? "Sin resultados" : "Escribe para buscar clientes"}
          </p>
        )}
        {clientes.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelect(c)}
            className="w-full rounded-lg border border-border bg-card p-3 text-left hover:border-primary hover:bg-accent/30 transition-colors flex items-start gap-3"
          >
            <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center shrink-0">
              <User className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium truncate">{c.nombre}</p>
              <p className="text-xs text-muted-foreground">
                {c.dni ?? "Sin DNI"} · {c.telefono ?? "Sin teléfono"}
              </p>
              {c.direccion && <p className="text-xs text-muted-foreground truncate">{c.direccion}</p>}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
