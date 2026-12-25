import type { ComponentChildren } from "preact";

export type PillTone = "neutral" | "blue" | "amber" | "emerald" | "rose" | "violet" | "indigo";

const TONES: Record<PillTone, string> = {
  neutral:
    "bg-zinc-100 text-zinc-700 border-zinc-200/80 dark:bg-zinc-800/80 dark:text-zinc-300 dark:border-zinc-700/70",
  blue:
    "bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60",
  amber:
    "bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60",
  emerald:
    "bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60",
  rose:
    "bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60",
  violet:
    "bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800/60",
  indigo:
    "bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60",
};

export function Pill({
  tone = "neutral",
  children,
  title,
  className = "",
}: {
  tone?: PillTone;
  children: ComponentChildren;
  title?: string;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-tight whitespace-nowrap ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function StatusPill({ status }: { status?: string }) {
  const s = (status || "completed").toLowerCase();
  const tone: PillTone =
    s === "completed"
      ? "emerald"
      : s === "failed" || s === "error" || s === "timeout"
        ? "rose"
        : s === "in_progress" || s === "running"
          ? "blue"
          : s === "cancelled" || s === "abandoned"
            ? "amber"
            : "neutral";
  return <Pill tone={tone}>{status || "completed"}</Pill>;
}

const TAG_PALETTE: PillTone[] = ["blue", "violet", "amber", "emerald", "indigo", "rose"];

export function tagTone(key: string): PillTone {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return TAG_PALETTE[Math.abs(h) % TAG_PALETTE.length];
}
