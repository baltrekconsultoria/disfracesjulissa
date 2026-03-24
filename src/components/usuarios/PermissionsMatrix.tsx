import { Checkbox } from "@/components/ui/checkbox";
import { MODULES } from "@/lib/constants";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface PermissionEntry {
  id: string;
  module: string;
  action: string;
}

interface Props {
  allPermissions: PermissionEntry[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}

export default function PermissionsMatrix({
  allPermissions,
  selectedIds,
  onChange,
  disabled = false,
}: Props) {
  const getPermId = (module: string, action: string) =>
    allPermissions.find((p) => p.module === module && p.action === action)?.id;

  const isSelected = (id: string | undefined) => !!id && selectedIds.includes(id);

  const toggle = (id: string | undefined) => {
    if (!id) return;
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((s) => s !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const handleAccessToggle = (module: string) => {
    const readId = getPermId(module, "read");
    const writeId = getPermId(module, "write");
    const hasAny = isSelected(readId) || isSelected(writeId);

    if (hasAny) {
      // Remove both
      onChange(
        selectedIds.filter((s) => s !== readId && s !== writeId)
      );
    } else {
      // Add read by default
      if (readId) onChange([...selectedIds, readId]);
    }
  };

  const handleReadToggle = (module: string) => {
    const readId = getPermId(module, "read");
    const writeId = getPermId(module, "write");

    if (isSelected(readId)) {
      // Remove read AND write
      onChange(selectedIds.filter((s) => s !== readId && s !== writeId));
    } else {
      if (readId) onChange([...selectedIds, readId]);
    }
  };

  const handleWriteToggle = (module: string) => {
    const readId = getPermId(module, "read");
    const writeId = getPermId(module, "write");

    if (isSelected(writeId)) {
      // Remove write only
      onChange(selectedIds.filter((s) => s !== writeId));
    } else {
      // Add write AND read
      const newIds = [...selectedIds];
      if (writeId && !newIds.includes(writeId)) newIds.push(writeId);
      if (readId && !newIds.includes(readId)) newIds.push(readId);
      onChange(newIds);
    }
  };

  return (
    <div className="border rounded-lg overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-[180px]">Módulo</TableHead>
            <TableHead className="text-center w-[80px]">Acceso</TableHead>
            <TableHead className="text-center w-[80px]">👁 Ver</TableHead>
            <TableHead className="text-center w-[80px]">✏️ Editar</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {MODULES.map((mod) => {
            const readId = getPermId(mod.key, "read");
            const writeId = getPermId(mod.key, "write");
            const hasAccess = isSelected(readId) || isSelected(writeId);
            const hasRead = isSelected(readId);
            const hasWrite = isSelected(writeId);

            return (
              <TableRow key={mod.key}>
                <TableCell className="font-medium">{mod.label}</TableCell>
                <TableCell className="text-center">
                  <Checkbox
                    checked={hasAccess}
                    onCheckedChange={() => handleAccessToggle(mod.key)}
                    disabled={disabled}
                  />
                </TableCell>
                <TableCell className="text-center">
                  <Checkbox
                    checked={hasRead}
                    onCheckedChange={() => handleReadToggle(mod.key)}
                    disabled={disabled || !hasAccess}
                  />
                </TableCell>
                <TableCell className="text-center">
                  <Checkbox
                    checked={hasWrite}
                    onCheckedChange={() => handleWriteToggle(mod.key)}
                    disabled={disabled || !hasAccess}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
