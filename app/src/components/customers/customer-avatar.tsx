import { cn } from "@/lib/utils";
import { customerInitials } from "@/lib/customers";

/** Tonos suaves de la paleta; cada nombre cae siempre en el mismo. */
const TONES = [
  "bg-primary/12 text-primary",
  "bg-money-in-soft text-money-in-soft-foreground",
  "bg-attention-soft text-attention-soft-foreground",
  "bg-info-soft text-info-soft-foreground",
  "bg-secondary text-secondary-foreground",
] as const;

function toneFor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}

export function CustomerAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full text-body-sm font-bold uppercase",
        toneFor(name),
        className
      )}
    >
      {customerInitials(name)}
    </span>
  );
}
