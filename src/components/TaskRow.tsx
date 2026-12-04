"use client";

import { useCallback, useState } from "react";

import type { DayTaskDTO } from "@/lib/domain/day";
import { mealSummary } from "@/lib/domain/meal";
import { STATE_META, toggleState, type TaskState } from "@/lib/domain/states";
import { TASK_KIND_LABELS, type TaskKind } from "@/lib/domain/taskKind";
import { MealPlanView } from "./MealPlanView";
import { StateIcon } from "./StateIcon";
import { StatePicker, useLongPress } from "./StatePicker";
import { WorkoutExercises, type ExerciseMutation } from "./WorkoutExercises";

export interface FloatingRewardBadge {
  id: number;
  text: string;
  negative?: boolean;
}

interface Props {
  task: DayTaskDTO;
  gamified?: boolean;
  showCompletionTime?: boolean;
  rewardBadge?: FloatingRewardBadge | null;
  /** Aplica o novo estado; false = falhou (rollback já feito pelo pai). */
  onSetState: (next: TaskState) => Promise<boolean>;
  /** Ajusta a hora de conclusão ("HH:mm" local do dia); false = falhou. */
  onSetTime: (hhmm: string) => Promise<boolean>;
  /** Séries: marca/ajusta um exercício; false = falhou. */
  onMutateExercise?: (exerciseId: string, m: ExerciseMutation) => Promise<boolean>;
}

const KIND_PILL_CLASSES: Record<TaskKind, string> = {
  SIMPLE: "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
  WORKOUT: "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300",
  MEAL: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  MEDICATION: "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
};

const KIND_ACCENT_BAR: Record<TaskKind, string> = {
  SIMPLE: "bg-indigo-500",
  WORKOUT: "bg-orange-500",
  MEAL: "bg-emerald-500",
  MEDICATION: "bg-sky-500",
};

/**
 * Linha da lista do dia — no modo gamificado o checkbox é o protagonista tátil,
 * com cor por categoria, animação pop, badge flutuante de XP/moedas e o
 * horário discreto como metadado secundário.
 */
export function TaskRow({
  task,
  gamified = false,
  showCompletionTime = !gamified,
  rewardBadge = null,
  onSetState,
  onSetTime,
  onMutateExercise,
}: Props) {
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [pop, setPop] = useState(false);

  const workout = task.workout;
  const mealPlan = task.mealPlan;
  const expandable = Boolean(workout || mealPlan);
  const [open, setOpen] = useState(false);

  const kind: TaskKind = task.kind ?? "SIMPLE";
  const meta = STATE_META[task.state];
  const allowed = task.allowedStates ?? null;
  const next = toggleState(task.state, allowed);
  const cycleLabel =
    next === task.state
      ? meta.label
      : `${meta.label} — toque para ${task.state === "NONE" ? "marcar" : "desmarcar"}; segure para escolher o estado`;
  const [picking, setPicking] = useState(false);
  const openPicker = useCallback(() => setPicking(true), []);
  const closePicker = useCallback(() => setPicking(false), []);
  const longPress = useLongPress(openPicker);

  const recorded = task.completedAtLabel != null;
  const timeLabel = recorded ? task.completedAtLabel : task.timeLabel;

  function flashError() {
    setError(true);
    setTimeout(() => setError(false), 3000);
  }

  async function applyState(state: TaskState) {
    if (state === task.state) return;
    setError(false);
    if (state !== "NONE") {
      setPop(true);
      setTimeout(() => setPop(false), 450);
    }
    const ok = await onSetState(state);
    if (!ok) flashError();
  }

  function cycle() {
    if (longPress.consumeClick()) return;
    void applyState(next);
  }

  function pick(state: TaskState) {
    setPicking(false);
    void applyState(state);
  }

  function isMenuKey(e: React.KeyboardEvent) {
    return e.key === "ContextMenu" || (e.shiftKey && e.key === "F10");
  }

  function openEditor() {
    setDraft(task.completedAtLabel ?? "");
    setEditing(true);
    setError(false);
  }

  async function saveTime() {
    if (!draft || busy) return;
    setBusy(true);
    const ok = await onSetTime(draft);
    setBusy(false);
    if (ok) setEditing(false);
    else flashError();
  }

  const mealSubtitle = mealPlan ? mealSummary(mealPlan) : null;
  const rowAction = expandable ? () => setOpen((o) => !o) : cycle;
  const noCallout = "select-none [-webkit-touch-callout:none]";
  const rowLabel = workout
    ? `${task.name}: ${workout.done} de ${workout.total} exercícios — toque para ${open ? "fechar" : "ver"} a lista`
    : mealPlan
      ? `${task.name}: ${mealSubtitle} — toque para ${open ? "fechar" : "ver"} o cardápio`
      : `${task.name}: ${cycleLabel}`;

  const workoutPct =
    workout && workout.total > 0 ? Math.min(100, Math.round((workout.done / workout.total) * 100)) : 0;

  const cardSurface = gamified
    ? "rounded-2xl border border-zinc-200/90 border-b-[3px] bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    : "rounded-2xl bg-white shadow-sm dark:bg-zinc-800";

  return (
    <li className={`relative ${expandable ? cardSurface : ""}`}>
      {/* Badge flutuante de recompensa (+XP / +moedas) */}
      {rewardBadge && (
        <span
          key={rewardBadge.id}
          className={`pointer-events-none absolute -top-2 left-10 z-20 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-md animate-float-up ${
            rewardBadge.negative
              ? "bg-rose-600 text-white"
              : "bg-amber-400 text-zinc-950"
          }`}
        >
          {rewardBadge.text}
        </span>
      )}

      <div
        role="button"
        tabIndex={0}
        aria-label={rowLabel}
        aria-expanded={expandable ? open : undefined}
        title={expandable ? undefined : cycleLabel}
        onClick={rowAction}
        {...(expandable ? {} : longPress.handlers)}
        onKeyDown={(e) => {
          if (!expandable && isMenuKey(e)) {
            e.preventDefault();
            openPicker();
          } else if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            rowAction();
          }
        }}
        className={`relative flex min-h-16 w-full cursor-pointer items-center gap-3.5 p-3.5 text-left transition active:scale-[0.99] ${
          expandable ? "rounded-2xl" : cardSurface
        } ${expandable ? "" : noCallout} ${task.state !== "NONE" && !open ? "opacity-65" : ""}`}
      >
        {expandable ? (
          <button
            type="button"
            aria-label={`${task.name}: ${cycleLabel}`}
            title={cycleLabel}
            onClick={(e) => {
              e.stopPropagation();
              cycle();
            }}
            {...longPress.handlers}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (isMenuKey(e)) {
                e.preventDefault();
                openPicker();
              }
            }}
            className={`-m-1 rounded-2xl p-1 transition active:scale-95 ${noCallout}`}
          >
            <StateIcon
              state={task.state}
              kind={gamified ? kind : "SIMPLE"}
              size={gamified ? "lg" : "sm"}
              pop={pop}
            />
          </button>
        ) : (
          <StateIcon
            state={task.state}
            kind={gamified ? kind : "SIMPLE"}
            size={gamified ? "lg" : "sm"}
            pop={pop}
          />
        )}

        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span
              className={`truncate font-semibold ${
                meta.conclusive || task.state === "CANCELLED" ? "line-through text-zinc-500 dark:text-zinc-400" : ""
              }`}
            >
              {task.name}
            </span>
            {gamified && kind !== "SIMPLE" && (
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${KIND_PILL_CLASSES[kind]}`}>
                {TASK_KIND_LABELS[kind]}
              </span>
            )}
          </span>

          {workout && (
            <span className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="tabular-nums font-medium">
                {workout.done}/{workout.total} exercícios
              </span>
              {gamified && workout.total > 0 && (
                <span className="h-1.5 w-16 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
                  <span
                    className={`block h-full rounded-full transition-all duration-300 ${KIND_ACCENT_BAR.WORKOUT}`}
                    style={{ width: `${workoutPct}%` }}
                  />
                </span>
              )}
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                className={`h-3.5 w-3.5 shrink-0 transition ${open ? "rotate-180" : ""}`}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </span>
          )}

          {mealSubtitle && (
            <span className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="truncate">{mealSubtitle}</span>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                className={`h-3.5 w-3.5 shrink-0 transition ${open ? "rotate-180" : ""}`}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </span>
          )}

          {gamified && timeLabel && !(showCompletionTime && editing) && (showCompletionTime || !recorded) && (
            <span className="text-[11px] font-medium tabular-nums text-zinc-400 dark:text-zinc-500">
              {recorded ? `Marcado às ${timeLabel}` : `Lembrete ${timeLabel}`}
            </span>
          )}
        </span>

        {showCompletionTime && editing ? (
          <span
            className="flex shrink-0 items-center gap-1"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <input
              type="time"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label={`Hora de conclusão de ${task.name}`}
              className="h-9 rounded-xl border border-zinc-300 bg-white px-2 text-xs tabular-nums dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
            />
            {task.timeLabel && (
              <button
                type="button"
                onClick={() => setDraft(task.timeLabel!)}
                disabled={busy}
                title={`Usar horário previsto (${task.timeLabel})`}
                aria-label={`Usar horário previsto ${task.timeLabel}`}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 transition active:scale-[0.98] disabled:opacity-50 dark:bg-indigo-500/15 dark:text-indigo-300"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="h-4 w-4" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
              </button>
            )}
            <button
              type="button"
              onClick={saveTime}
              disabled={!draft || busy}
              aria-label="Salvar hora"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white transition active:scale-[0.98] disabled:opacity-50"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} className="h-4 w-4" strokeLinecap="round" strokeLinejoin="round">
                <path d="m5 13 4 4L19 7" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              aria-label="Cancelar edição"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600 transition active:scale-[0.98] dark:bg-zinc-700 dark:text-zinc-300"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} className="h-4 w-4" strokeLinecap="round">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </span>
        ) : (
          <span className="flex shrink-0 items-center gap-1">
            {showCompletionTime && recorded && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openEditor();
                }}
                onKeyDown={(e) => e.stopPropagation()}
                title="Ajustar hora de conclusão"
                aria-label={`Hora de conclusão ${task.completedAtLabel}. Ajustar`}
                className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-100 active:scale-[0.98] dark:text-zinc-500 dark:hover:bg-zinc-800"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-3.5 w-3.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                </svg>
              </button>
            )}
            {!gamified && timeLabel && (
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                  !recorded
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                    : meta.conclusive
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "bg-zinc-100 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300"
                }`}
              >
                {timeLabel}
              </span>
            )}
          </span>
        )}
      </div>

      {workout && open && onMutateExercise && (
        <div className="px-3 pb-3">
          <WorkoutExercises
            workout={workout}
            gamified={gamified}
            showCompletionTime={showCompletionTime}
            onMutate={onMutateExercise}
          />
        </div>
      )}
      {mealPlan && open && (
        <div className="px-3 pb-3">
          <MealPlanView plan={mealPlan} />
        </div>
      )}
      {picking && (
        <StatePicker
          taskName={task.name}
          current={task.state}
          allowed={allowed}
          onPick={pick}
          onClose={closePicker}
        />
      )}
      {error && (
        <span className="pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 rounded-full bg-red-600 px-3 py-1 text-xs font-medium text-white shadow">
          Não foi possível salvar
        </span>
      )}
    </li>
  );
}
