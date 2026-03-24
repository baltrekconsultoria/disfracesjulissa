import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useResetPassword } from "@/hooks/useUsers";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  userName: string;
}

export default function ResetPasswordDialog({
  open,
  onOpenChange,
  userId,
  userName,
}: Props) {
  const [password, setPassword] = useState("");
  const resetMutation = useResetPassword();

  const handleSubmit = async () => {
    if (password.length < 6) return;
    await resetMutation.mutateAsync({ user_id: userId, new_password: password });
    setPassword("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Resetear Contraseña</DialogTitle>
          <DialogDescription>
            Asignar nueva contraseña a <strong>{userName}</strong>
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label>Nueva Contraseña</Label>
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 6 caracteres"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={password.length < 6 || resetMutation.isPending}
          >
            {resetMutation.isPending ? "Guardando..." : "Resetear"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
