import type { TaskState } from "@/lib/domain/states";
import type { TaskKind } from "@/lib/domain/taskKind";

const SIZE_CLASSES = {
  sm: { box: "h-7 w-7 rounded-lg", icon: "h-4 w-4", emoji: "text-base" },
  md: { box: "h-8 w-8 rounded-xl", icon: "h-4 w-4", emoji: "text-lg" },
  lg: { box: "h-10 w-10 rounded-2xl", icon: "h-5 w-5", emoji: "text-xl" },
} as const;

const DONE_KIND_CLASSES: Record<TaskKind, string> = {
  SIMPLE: "border-indigo-500 border-b-[3px] border-b-indigo-700 bg-indigo-600 text-white",
  WORKOUT: "border-orange-500 border-b-[3px] border-b-orange-700 bg-orange-500 text-white",
  MEAL: "border-emerald-500 border-b-[3px] border-b-emerald-700 bg-emerald-500 text-white",
  MEDICATION: "border-sky-500 border-b-[3px] border-b-sky-700 bg-sky-500 text-white",
};

const SPARK_COLOR: Record<TaskKind, string> = {
  SIMPLE: "border-indigo-400",
  WORKOUT: "border-orange-400",
  MEAL: "border-emerald-400",
  MEDICATION: "border-sky-400",
};

/** Ícone tátil do estado — checkbox protagonista com cor por categoria. */
export function StateIcon({
  state,
  kind = "SIMPLE",
  size = "sm",
  pop = false,
}: {
  state: TaskState;
  kind?: TaskKind;
  size?: "sm" | "md" | "lg";
  pop?: boolean;
}) {
  const s = SIZE_CLASSES[size];
  const base = `relative flex shrink-0 items-center justify-center transition-transform ${s.box} ${
    pop ? "animate-check-pop" : ""
  }`;

  const spark = pop ? (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-0 rounded-2xl border-2 ${SPARK_COLOR[kind]} animate-spark-burst`}
    />
  ) : null;

  switch (state) {
    case "DONE":
      return (
        <span aria-hidden className={`${base} border-2 ${DONE_KIND_CLASSES[kind]}`}>
          {spark}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={3.5}
            className={s.icon}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m5 13 4 4L19 7" />
          </svg>
        </span>
      );
    case "CANCELLED":
      return (
        <span
          aria-hidden
          className={`${base} border-2 border-zinc-400 bg-zinc-100 text-zinc-400 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-500`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            className={s.icon}
            strokeLinecap="round"
          >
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
          ? "border-2 border-emerald-300 border-b-[3px] bg-emerald-100 dark:border-emerald-600 dark:bg-emerald-500/20"
          : state === "INDIFFERENT"
            ? "border-2 border-amber-300 border-b-[3px] bg-amber-100 dark:border-amber-600 dark:bg-amber-500/20"
            : "border-2 border-rose-300 border-b-[3px] bg-rose-100 dark:border-rose-600 dark:bg-rose-500/20";
      return (
        <span aria-hidden className={`${base} ${tint} ${s.emoji} leading-none`}>
          {spark}
          {emoji}
        </span>
      );
    }
    case "BOMB":
      return (
        <span
          aria-hidden
          className={`${base} border-2 border-orange-400 border-b-[3px] bg-orange-100 ${s.emoji} leading-none dark:border-orange-600 dark:bg-orange-500/20`}
        >
          💣
        </span>
      );
    default:
      return (
        <span
          aria-hidden
          className={`${base} border-2 border-b-[3px] border-zinc-300 bg-stone-50 dark:border-zinc-600 dark:bg-zinc-800/80`}
        />
      );
  }
}
