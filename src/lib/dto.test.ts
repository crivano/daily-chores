import { describe, expect, it } from "vitest";
import { buildScopedTaskDTOs, compareTaskDTOs, compareTasksByTimeName, type TaskDTO, type TaskWithExercises } from "./dto";

const t = (name: string, time: string | null): TaskDTO => ({
  id: name,
  name,
  active: true,
  scheduleType: "WEEKLY",
  weekdays: [1, 2, 3, 4, 5],
  monthDay: null,
  time,
  allowedStates: null,
  kind: "SIMPLE",
  exercises: [],
  mealPlan: null,
});

const names = (tasks: TaskDTO[]) => tasks.map((x) => x.name);

describe("compareTaskDTOs", () => {
  it("tarefas sem hora vêm primeiro, em ordem alfabética", () => {
    const sorted = [t("Banho", null), t("Café", "07:00"), t("Água", null)].sort(compareTaskDTOs);
    expect(names(sorted)).toEqual(["Água", "Banho", "Café"]);
  });

  it("tarefas com hora ficam em ordem cronológica", () => {
    const sorted = [t("Jantar", "20:00"), t("Café", "07:00"), t("Almoço", "12:30")].sort(compareTaskDTOs);
    expect(names(sorted)).toEqual(["Café", "Almoço", "Jantar"]);
  });

  it("empate de horário desempata alfabeticamente", () => {
    const sorted = [t("Escova", "07:00"), t("Café", "07:00")].sort(compareTaskDTOs);
    expect(names(sorted)).toEqual(["Café", "Escova"]);
  });

  it("sem hora vem antes mesmo de 00:00", () => {
    const sorted = [t("Madrugada", "00:00"), t("Livre", null)].sort(compareTaskDTOs);
    expect(names(sorted)).toEqual(["Livre", "Madrugada"]);
  });
});

describe("compareTasksByTimeName", () => {
  // Contrato usado por getDayPayload (tela "Hoje"): a ordem do dia é função só
  // de {time, name} — completions não entram na assinatura.

  it("seção com hora: ordem cronológica da hora fixa, empate desempata por nome", () => {
    const rows = [
      { name: "Escova", time: "07:00" },
      { name: "Jantar", time: "20:00" },
      { name: "Café", time: "07:00" },
    ].sort(compareTasksByTimeName);
    expect(rows.map((r) => r.name)).toEqual(["Café", "Escova", "Jantar"]);
  });

  it("seção sem hora: entre si fica em A→Z", () => {
    const rows = [
      { name: "Vitamina C", time: null },
      { name: "Água", time: null },
    ].sort(compareTasksByTimeName);
    expect(rows.map((r) => r.name)).toEqual(["Água", "Vitamina C"]);
  });
});

describe("buildScopedTaskDTOs", () => {
  it("filtra apenas as tarefas dos tipos permitidos", () => {
    const base = {
      userId: "u1",
      active: true,
      createdAt: new Date(),
      scheduleType: "WEEKLY",
      weekdays: [1, 2, 3, 4, 5],
      monthDay: null,
      allowedStates: [],
      mealPlan: null,
      exercises: [],
    };
    const tasks: TaskWithExercises[] = [
      { ...base, id: "wake", name: "Acordar", time: "07:00", kind: "SIMPLE" },
      { ...base, id: "breakfast", name: "Café", time: "07:30", kind: "MEAL" },
      { ...base, id: "med", name: "Vitamina", time: "08:00", kind: "MEDICATION" },
      { ...base, id: "lunch", name: "Almoço", time: "12:00", kind: "MEAL" },
    ];
    const scoped = buildScopedTaskDTOs(tasks, ["MEAL"]);
    expect(scoped.map((x) => x.id)).toEqual(["breakfast", "lunch"]);
  });
});
