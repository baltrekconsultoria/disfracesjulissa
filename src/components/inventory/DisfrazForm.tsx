import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { CATEGORIAS, ESTADOS, useCreateDisfraz, useUpdateDisfraz } from "@/hooks/useDisfraces";
import type { Disfraz } from "@/hooks/useDisfraces";

const schema = z.object({
  codigo: z.string().trim().min(1, "Código requerido").max(50, "Máx. 50 caracteres"),
  nombre: z.string().trim().min(1, "Nombre requerido").max(200, "Máx. 200 caracteres"),
  categoria: z.enum(["infantil", "adulto", "unisex", "accesorios", "otros"]),
  talla: z.string().max(20).nullable().optional(),
  color_principal: z.string().max(50).nullable().optional(),
  descripcion: z.string().max(1000).nullable().optional(),
  estado: z.enum(["disponible", "alquilado", "en_lavanderia", "en_taller", "dañado"]),
  imagen_url: z.string().url("URL inválida").max(500).nullable().optional().or(z.literal("")),
  notas: z.string().max(2000).nullable().optional(),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  disfraz?: Disfraz | null;
}

export default function DisfrazForm({ open, onClose, disfraz }: Props) {
  const isEditing = !!disfraz;
  const createMutation = useCreateDisfraz();
  const updateMutation = useUpdateDisfraz();

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      codigo: "",
      nombre: "",
      categoria: "otros",
      talla: "",
      color_principal: "",
      descripcion: "",
      estado: "disponible",
      imagen_url: "",
      notas: "",
    },
  });

  useEffect(() => {
    if (disfraz) {
      form.reset({
        codigo: disfraz.codigo,
        nombre: disfraz.nombre,
        categoria: disfraz.categoria,
        talla: disfraz.talla ?? "",
        color_principal: disfraz.color_principal ?? "",
        descripcion: disfraz.descripcion ?? "",
        estado: disfraz.estado,
        imagen_url: disfraz.imagen_url ?? "",
        notas: disfraz.notas ?? "",
      });
    } else {
      form.reset({
        codigo: "",
        nombre: "",
        categoria: "otros",
        talla: "",
        color_principal: "",
        descripcion: "",
        estado: "disponible",
        imagen_url: "",
        notas: "",
      });
    }
  }, [disfraz, open]);

  const onSubmit = async (values: FormValues) => {
    const payload = {
      codigo: values.codigo,
      nombre: values.nombre,
      categoria: values.categoria,
      estado: values.estado,
      talla: values.talla || null,
      color_principal: values.color_principal || null,
      descripcion: values.descripcion || null,
      imagen_url: values.imagen_url || null,
      notas: values.notas || null,
    };

    if (isEditing) {
      await updateMutation.mutateAsync({ id: disfraz!.id, ...payload });
    } else {
      await createMutation.mutateAsync(payload);
    }
    onClose();
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {isEditing ? "Editar Disfraz" : "Registrar Nuevo Disfraz"}
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="codigo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Código *</FormLabel>
                    <FormControl>
                      <Input placeholder="DJ-0001" {...field} disabled={isEditing} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="nombre"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nombre *</FormLabel>
                    <FormControl>
                      <Input placeholder="Princesa Elsa Talla M" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-3 gap-4">
              <FormField
                control={form.control}
                name="categoria"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Categoría *</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {CATEGORIAS.map((c) => (
                          <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="talla"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Talla</FormLabel>
                    <FormControl>
                      <Input placeholder="M, L, 4-6 años..." {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="color_principal"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Color principal</FormLabel>
                    <FormControl>
                      <Input placeholder="Azul, Rojo..." {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="estado"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Estado *</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {ESTADOS.map((e) => (
                        <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="descripcion"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Descripción</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Descripción detallada del disfraz..." rows={3} {...field} value={field.value ?? ""} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="notas"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notas internas</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Notas internas, observaciones..." rows={2} {...field} value={field.value ?? ""} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Guardando..." : isEditing ? "Guardar Cambios" : "Registrar Disfraz"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
