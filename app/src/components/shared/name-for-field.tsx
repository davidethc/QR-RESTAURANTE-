"use client";

import { MessageSquareWarning, UserRound } from "lucide-react";
import { InlineField } from "@/components/shared/inline-field";

interface FieldProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

/** "A nombre de" de una mesa: sale en la comanda, en Mesas y en Caja. */
export function NameForField(props: FieldProps) {
  return <InlineField icon={UserRound} label="A nombre de" maxLength={40} autoCapitalize="words" {...props} />;
}

/** Nota de toda la comanda: sale arriba, en cocina y en los dos papeles. */
export function ComandaNoteField(props: FieldProps) {
  return (
    <InlineField icon={MessageSquareWarning} label="Nota general" maxLength={200} placeholder="Ej.: todo sin lechuga" {...props} />
  );
}
