"use client";

import { useCallback, useState } from "react";

import type { DayTaskDTO } from "@/lib/domain/day";
import { mealSummary } from "@/lib/domain/meal";
import { STATE_META, toggleState, type TaskState } from "@/lib/domain/states";
import { StateIcon } from "./StateIcon";
import { StatePicker, useLongPress } from "./StatePicker";
import { MealPlanView } from "./MealPlanView";
import { WorkoutExercises, type ExerciseMutation } from "./WorkoutExercises";

interface Props {
  task: DayTaskDTO;
  /** Aplica o novo estado; false = falhou (rollback já feito pelo pai). */
  onSetState: (next: TaskState) => Promise<boolean>;
  /** Ajusta a hora de conclusão ("HH:mm" local do dia); false = falhou. */
  onSetTime: (hhmm: string) => Promise<boolean>;
  /** Séries: marca/ajusta um exercício; false = falhou. */
  onMutateExercise?: (exerciseId: string, m: ExerciseMutation) => Promise<boolean>;
}

/**
 * Linha da lista do dia — checkbox de estado + nome + UM horário no
 * fim da linha: o previsto (pendente, índigo) ou o executado (com registro,
 * verde/cinza). A caneta à esquerda do horário abre o editor; nele, o botão de
 * relógio aplica o horário previsto como hora de conclusão. Como a caneta tem
 * largura fixa e fica sempre à esquerda, os horários ficam alinhados no fim
 * das linhas.
 *
 * Estado: toque simples alterna marcado/desmarcado (toggleState — "Feito" ou o
 * estado padrão permitido); toque longo / clique direito / tecla de menu abre o
 * StatePicker com todos os estados permitidos (humores, Cancelado, Bomba…).
 */
export function TaskRow({ task, onSetState, onSetTime, onMutateExercise }: Props) {
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  // Série de exercícios ou refeição com cardápio: tocar na linha abre/fecha o
  // conteúdo; o ícone de estado vira um botão próprio (toggle em 1 toque,
  // seletor no toque longo).
  const workout = task.workout;
  const mealPlan = task.mealPlan;
  const expandable = Boolean(workout || mealPlan);
  const [open, setOpen] = useState(false);

  const meta = STATE_META[task.state];
  // Estados permitidos para ESTA tarefa (null = todos, inclusive caches antigos
  // do dia sem o campo).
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

  // Com registro = qualquer Completion do dia (conclusiva ou CANCELADA): o
  // clique já gravou um timestamp real, então o horário exibido é o executado.
  const recorded = task.completedAtLabel != null;
  const timeLabel = recorded ? task.completedAtLabel : task.timeLabel;

  function flashError() {
    setError(true);
    setTimeout(() => setError(false), 3000);
  }

  async function applyState(state: TaskState) {
    if (state === task.state) return;
    setError(false);
    const ok = await onSetState(state);
    if (!ok) flashError();
  }

  function cycle() {
    if (longPress.consumeClick()) return; // soltar do toque longo
    void applyState(next);
  }

  function pick(state: TaskState) {
    setPicking(false);
    void applyState(state);
  }

  /** Tecla de menu / Shift+F10 abrem o seletor (equivalente ao toque longo). */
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
  // Classes que impedem seleção de texto / callout do iOS durante a pressão.
  const noCallout = "select-none [-webkit-touch-callout:none]";
  const rowLabel = workout
    ? `${task.name}: ${workout.done} de ${workout.total} exercícios — toque para ${open ? "fechar" : "ver"} a lista`
    : mealPlan
      ? `${task.name}: ${mealSubtitle} — toque para ${open ? "fechar" : "ver"} o cardápio`
      : `${task.name}: ${cycleLabel}`;

  return (
    <li className={`relative ${expandable ? "rounded-2xl bg-white shadow-sm dark:bg-zinc-800" : ""}`}>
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
        className={`flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-sm transition active:scale-[0.99] dark:bg-zinc-800 ${expandable ? "" : noCallout} ${
          task.state !== "NONE" && !open ? "opacity-50" : ""
        } ${expandable ? "shadow-none" : ""}`}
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
            className={`-m-1 rounded-xl p-1 transition active:scale-95 ${noCallout}`}
          >
            <StateIcon state={task.state} />
          </button>
        ) : (
          <StateIcon state={task.state} />
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`truncate font-medium ${meta.conclusive || task.state === "CANCELLED" ? "line-through" : ""}`}>
            {task.name}
          </span>
          {task.note && (
            <span className="truncate text-xs text-zinc-500 dark:text-zinc-400">{task.note}</span>
          )}
          {workout && (
            <span className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="tabular-nums">
                {workout.done}/{workout.total} exercícios
              </span>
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
        </span>

        {editing ? (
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
            {recorded && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openEditor();
                }}
                onKeyDown={(e) => e.stopPropagation()}
                title="Ajustar hora de conclusão"
                aria-label={`Hora de conclusão ${task.completedAtLabel}. Ajustar`}
                className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-100 active:scale-[0.98] dark:text-zinc-500 dark:hover:bg-zinc-700"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-3.5 w-3.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                </svg>
              </button>
            )}
            {timeLabel && (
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
          <WorkoutExercises workout={workout} onMutate={onMutateExercise} />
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
