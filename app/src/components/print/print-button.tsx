"use client";

import { useEffect, useRef } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const IMAGES_TIMEOUT_MS = 4000;

/** The logo must be painted before printing; a broken or slow one never blocks the note. */
function imagesReady(): Promise<unknown> {
  const loaded = [...document.querySelectorAll<HTMLImageElement>("[data-print-root] img")].map((img) =>
    img.decode().catch(() => undefined)
  );
  const timeout = new Promise((resolve) => window.setTimeout(resolve, IMAGES_TIMEOUT_MS));
  return Promise.race([Promise.all(loaded), timeout]);
}

/**
 * "Imprimir" button for any print view. With `autoPrint` it opens the print
 * dialog once, after fonts and the logo finished loading (printing earlier paginates with
 * the fallback font and the columns come out at another width).
 */
export function PrintButton({ autoPrint = false, className }: { autoPrint?: boolean; className?: string }) {
  const firedRef = useRef(false);

  useEffect(() => {
    if (!autoPrint || firedRef.current) return;
    firedRef.current = true;
    void Promise.all([document.fonts.ready, imagesReady()]).then(() => window.print());
  }, [autoPrint]);

  return (
    <Button
      type="button"
      onClick={() => window.print()}
      className={cn("clay clay-primary h-12 w-full rounded-full text-body font-semibold print:hidden", className)}
    >
      <Printer aria-hidden data-icon="inline-start" /> Imprimir
    </Button>
  );
}
