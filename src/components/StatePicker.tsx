"use client";

import { useEffect, useRef } from "react";

import { STATE_META, selectableStates, type AllowedStates, type TaskState } from "@/lib/domain/states";
import { StateIcon } from "./StateIcon";

/** Tempo de pressão para abrir o seletor (ms). */
const LONG_PRESS_MS = 450;
/** Deslocamento máximo (px) antes de considerar rolagem/arrasto, não pressão. */
const MOVE_TOLERANCE_PX = 10;

/**
 * O evento nasceu num controle aninhado (caneta/campo de hora dentro da linha)?
 * Esses têm ação própria — pressioná-los não deve abrir o seletor.
 */
function fromNestedControl(e: React.SyntheticEvent): boolean {
  const hit = (e.target as Element).closest?.("button, input, a, select, textarea");
  return hit != null && hit !== e.currentTarget;
}

/**
 * Toque longo (ou clique direito / tecla de menu) num controle que também tem
 * toque simples. Devolve os handlers a espalhar no elemento e `consumeClick`:
 * o `click` que o navegador dispara ao soltar depois do toque longo deve ser
 * ignorado — senão o seletor abre E o toggle acontece.
 *
 * Usa Pointer Events (mouse/toque/caneta). Mover o dedo além da tolerância
 * cancela (rolagem da lista e arrasto horizontal de troca de dia do DayBoard).
 */
export function useLongPress(onLongPress: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  function clear() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  }

  function fire() {
    clear();
    fired.current = true;
    navigator.vibrate?.(15);
    onLongPress();
  }

  useEffect(() => clear, []);

  return {
    /** true = este click é o "soltar" do toque longo e deve ser descartado. */
    consumeClick(): boolean {
      if (!fired.current) return false;
      fired.current = false;
      return true;
    },
    handlers: {
      onPointerDown(e: React.PointerEvent) {
        if (e.button !== 0) return; // clique direito vai pelo onContextMenu
        if (fromNestedControl(e)) return;
        fired.current = false;
        origin.current = { x: e.clientX, y: e.clientY };
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(fire, LONG_PRESS_MS);
      },
      onPointerMove(e: React.PointerEvent) {
        const o = origin.current;
        if (!o) return;
        if (Math.hypot(e.clientX - o.x, e.clientY - o.y) > MOVE_TOLERANCE_PX) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onPointerLeave: clear,
      // Desktop: clique direito. Android também dispara contextmenu no toque
      // longo — se o timer já abriu, só suprime o menu nativo.
      onContextMenu(e: React.MouseEvent) {
        if (fromNestedControl(e)) return;
        e.preventDefault();
        e.stopPropagation();
        if (!fired.current) fire();
      },
    },
  };
}

interface PickerProps {
  taskName: string;
  current: TaskState;
  allowed: AllowedStates;
  onPick: (state: TaskState) => void;
  onClose: () => void;
}

/**
 * Seletor de estado (folha inferior no celular, diálogo no desktop): "Não
 * feito" + os estados permitidos da tarefa, com o atual destacado.
 */
export function StatePicker({ taskName, current, allowed, onPick, onClose }: PickerProps) {
  const options = selectableStates(allowed);
  const currentRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    currentRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div data-pull-ignore className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Fechar"
        onClick={onClose}
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Estado de ${taskName}`}
        className="relative w-full max-w-sm rounded-t-3xl bg-zinc-50 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl dark:bg-zinc-900 sm:rounded-3xl"
      >
        <h2 className="mb-3 truncate px-1 text-sm font-semibold text-zinc-500 dark:text-zinc-400">{taskName}</h2>
        <ul className="flex flex-col gap-1">
          {options.map((s) => {
            const active = s === current;
            return (
              <li key={s}>
                <button
                  ref={active ? currentRef : undefined}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onPick(s)}
                  className={`flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 text-left transition active:scale-[0.99] ${
                    active
                      ? "bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                      : "hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                  }`}
                >
                  <StateIcon state={s} />
                  <span className="flex-1">{STATE_META[s].label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
