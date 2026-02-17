import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Form, FormControl, FormField, FormItem, FormLabel, FormMessage,
} from "@/components/ui/form";
import { CATEGORIAS, GENEROS, CONDICIONES, useCreateDisfraz, useUpdateDisfraz } from "@/hooks/useDisfraces";
import type { Disfraz } from "@/hooks/useDisfraces";
import { useUbicaciones } from "@/hooks/useUbicaciones";

const schema = z.object({
  sku: z.string().trim().max(50).optional().default(""),
  nombre: z.string().trim().min(1, "Nombre requerido").max(200),
  categoria: z.enum(["infantil", "adulto", "unisex", "accesorios", "otros"]),
  subcategoria: z.string().max(100).optional(),
  genero: z.enum(["masculino", "femenino", "unisex"]),
  talla: z.string().max(20).optional(),
  temporada: z.string().max(50).optional(),
  condicion_general: z.enum(["nuevo", "bueno", "desgastado", "dañado"]),
  ubicacion_id: z.string().optional(),
  descripcion: z.string().max(1000).optional(),
  notas: z.string().max(2000).optional(),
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
  const { data: ubicaciones } = useUbicaciones();
  const cuartos = ubicaciones?.filter((u) => u.tipo === "cuarto") ?? [];

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      sku: "", nombre: "", categoria: "otros", subcategoria: "",
      genero: "unisex", talla: "", temporada: "",
      condicion_general: "nuevo", ubicacion_id: "", descripcion: "", notas: "",
    },
  });

  useEffect(() => {
    if (disfraz) {
      form.reset({
        sku: disfraz.sku, nombre: disfraz.nombre, categoria: disfraz.categoria,
        subcategoria: disfraz.subcategoria ?? "", genero: disfraz.genero,
        talla: disfraz.talla ?? "", temporada: disfraz.temporada ?? "",
        condicion_general: disfraz.condicion_general,
        ubicacion_id: disfraz.ubicacion_id ?? "", descripcion: disfraz.descripcion ?? "",
        notas: disfraz.notas ?? "",
      });
    } else {
      form.reset({
        sku: "", nombre: "", categoria: "otros", subcategoria: "",
        genero: "unisex", talla: "", temporada: "",
        condicion_general: "nuevo", ubicacion_id: "", descripcion: "", notas: "",
      });
    }
  }, [disfraz, open]);

  const onSubmit = async (values: FormValues) => {
    const payload = {
      sku: values.sku || "",
      nombre: values.nombre,
      categoria: values.categoria,
      genero: values.genero,
      condicion_general: values.condicion_general,
      subcategoria: values.subcategoria || null,
      talla: values.talla || null,
      temporada: values.temporada || null,
      ubicacion_id: values.ubicacion_id || null,
      descripcion: values.descripcion || null,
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
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {isEditing ? "Editar Disfraz" : "Registrar Nuevo Disfraz"}
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField control={form.control} name="sku" render={({ field }) => (
                <FormItem>
                  <FormLabel>SKU *</FormLabel>
                   <FormControl><Input placeholder="Auto: DJ-000001" {...field} disabled={isEditing} /></FormControl>
                   {!isEditing && <p className="text-xs text-muted-foreground">Déjalo vacío para generar automáticamente</p>}
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="nombre" render={({ field }) => (
                <FormItem>
                  <FormLabel>Nombre *</FormLabel>
                  <FormControl><Input placeholder="Princesa Elsa Talla M" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <div className="grid grid-cols-3 gap-4">
              <FormField control={form.control} name="categoria" render={({ field }) => (
                <FormItem>
                  <FormLabel>Categoría *</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      {CATEGORIAS.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="subcategoria" render={({ field }) => (
                <FormItem>
                  <FormLabel>Subcategoría</FormLabel>
                  <FormControl><Input placeholder="Superhéroe, Princesa..." {...field} value={field.value ?? ""} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="genero" render={({ field }) => (
                <FormItem>
                  <FormLabel>Género *</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      {GENEROS.map((g) => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <div className="grid grid-cols-3 gap-4">
              <FormField control={form.control} name="talla" render={({ field }) => (
                <FormItem>
                  <FormLabel>Talla</FormLabel>
                  <FormControl><Input placeholder="M, L, 4-6 años..." {...field} value={field.value ?? ""} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="temporada" render={({ field }) => (
                <FormItem>
                  <FormLabel>Temporada</FormLabel>
                  <FormControl><Input placeholder="Halloween, Navidad..." {...field} value={field.value ?? ""} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="condicion_general" render={({ field }) => (
                <FormItem>
                  <FormLabel>Condición *</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      {CONDICIONES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
            </div>

            <FormField control={form.control} name="ubicacion_id" render={({ field }) => (
              <FormItem>
                <FormLabel>Ubicación</FormLabel>
                <Select onValueChange={field.onChange} value={field.value || "__none__"}>
                  <FormControl><SelectTrigger><SelectValue placeholder="Sin asignar" /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="__none__">Sin asignar</SelectItem>
                    {cuartos.map((u) => <SelectItem key={u.id} value={u.id}>{u.path}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />

            <FormField control={form.control} name="descripcion" render={({ field }) => (
              <FormItem>
                <FormLabel>Descripción</FormLabel>
                <FormControl><Textarea placeholder="Descripción detallada..." rows={3} {...field} value={field.value ?? ""} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />

            <FormField control={form.control} name="notas" render={({ field }) => (
              <FormItem>
                <FormLabel>Notas internas</FormLabel>
                <FormControl><Textarea placeholder="Observaciones..." rows={2} {...field} value={field.value ?? ""} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>Cancelar</Button>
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
