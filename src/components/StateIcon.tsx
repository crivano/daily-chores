import type { TaskState } from "@/lib/domain/states";

/** Ícone do estado (28px) — círculo, check, proibido ou humor. */
export function StateIcon({ state }: { state: TaskState }) {
  const base = "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg";
  switch (state) {
    case "DONE":
      return (
        <span aria-hidden className={`${base} border-2 border-indigo-600 bg-indigo-600 text-white`}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.5} className="h-4 w-4" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 13 4 4L19 7" />
          </svg>
        </span>
      );
    case "CANCELLED":
      return (
        <span aria-hidden className={`${base} border-2 border-zinc-400 text-zinc-400 dark:border-zinc-500 dark:text-zinc-500`}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="h-4 w-4" strokeLinecap="round">
            <circle cx="12" cy="12" r="9" />
            <path d="m5.5 5.5 13 13" />
          </svg>
        </span>
      );
    case "HAPPY":
    case "INDIFFERENT":
    case "SAD": {
      const emoji = state === "HAPPY" ? "😊" : state === "INDIFFERENT" ? "😐" : "😟";
      const tint =
        state === "HAPPY"
          ? "bg-emerald-100 dark:bg-emerald-500/15"
          : state === "INDIFFERENT"
            ? "bg-amber-100 dark:bg-amber-500/15"
            : "bg-rose-100 dark:bg-rose-500/15";
      return (
        <span aria-hidden className={`${base} ${tint} text-base leading-none`}>
          {emoji}
        </span>
      );
    }
    case "BOMB":
      return (
        <span aria-hidden className={`${base} bg-orange-100 text-base leading-none dark:bg-orange-500/15`}>
          💣
        </span>
      );
    default:
      return (
        <span aria-hidden className={`${base} border-2 border-zinc-300 dark:border-zinc-600`} />
      );
  }
}
