"use client";

import type { LucideIcon } from "lucide-react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StepIndicator, type StepItem } from "@/components/shared/step-indicator";
import { posPressable, toneSolid, type PosTone } from "@/components/shared/pos-tone";
import { cn } from "@/lib/utils";

/**
 * Marco de los flujos por pasos (compra, arranque, conteo): pasos arriba, un
 * solo tema a la vez en el medio y abajo Atrás + el botón principal. Si falta
 * algo, el botón no avanza y `missing` dice qué.
 */
export function WizardDialog({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-[min(48rem,94dvh)] sm:max-w-3xl sm:rounded-card"
        // Un toque fuera no puede borrar una compra a medio escribir.
        onInteractOutside={(e) => e.preventDefault()}
      >
        {open && children}
      </DialogContent>
    </Dialog>
  );
}

export function WizardDialogHeader({
  icon: Icon,
  title,
  description,
  ...steps
}: {
  icon: LucideIcon;
  title: string;
  description: string;
} & WizardSteps) {
  return (
    <DialogHeader className="border-b border-border px-4 pt-4 pb-2 text-left md:px-6">
      <DialogTitle className="flex items-center gap-2 text-title-sm">
        <Icon className="size-5" aria-hidden /> {title}
      </DialogTitle>
      <DialogDescription className="text-body-sm">{description}</DialogDescription>
      <StepIndicator className="mt-1" {...steps} />
    </DialogHeader>
  );
}

type WizardSteps = { steps: StepItem[]; current: string; onStepClick?: (id: string) => void };

export function WizardStep({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div key={id} className="flex flex-col gap-4 animate-pos-step motion-reduce:animate-none">
      <div>
        <h2 className="text-title-sm font-semibold text-foreground">{title}</h2>
        {hint && <p className="mt-1 max-w-prose text-body-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

export function WizardFooter({
  onBack,
  backLabel = "Atrás",
  label,
  onNext,
  pending,
  missing,
  error,
  tone = "neutral",
  icon: Icon,
  className,
}: {
  onBack?: () => void;
  backLabel?: string;
  label: React.ReactNode;
  onNext: () => void;
  pending?: boolean;
  /** Qué falta para seguir; con texto, el botón queda apagado. */
  missing?: string | null;
  /** Lo que respondió el servidor al intentar guardar; se queda hasta reintentar. */
  error?: string | null;
  tone?: PosTone;
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <div className={cn("border-t border-border bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6", className)}>
      <p role="status" className={cn("text-center text-body-sm font-medium text-attention-soft-foreground", missing && "pb-2.5")}>
        {missing}
      </p>
      {error && !missing && (
        <p role="alert" className="pb-2.5 text-center text-body-sm font-medium text-money-out-soft-foreground">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            disabled={pending}
            className={cn(posPressable, "min-h-14 rounded-button border border-border bg-card px-5 text-body font-semibold hover:bg-muted")}
          >
            {backLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onNext}
          disabled={!!missing || pending}
          className={cn(
            posPressable,
            "flex min-h-14 flex-1 items-center justify-center gap-2 rounded-button px-5 text-lead font-semibold shadow-md",
            toneSolid[tone]
          )}
        >
          {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : Icon && <Icon className="size-5" aria-hidden />}
          {label}
        </button>
      </div>
    </div>
  );
}
