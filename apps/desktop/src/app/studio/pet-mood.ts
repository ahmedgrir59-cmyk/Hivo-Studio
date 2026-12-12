export function petMood(status: string | undefined, busy: boolean, stage?: string): "ready" | "thinking" | "working" | "success" | "error" | "waiting" {
  if (status === "needs_approval") return "waiting";
  if (["failed", "failed_provider", "blocked", "expired"].includes(status ?? "")) return "error";
  if (busy || status === "running") {
    if (["INTAKE", "THINK", "PLAN", "CONTEXT_GATHER", "SELF_REVIEW", "CROSS_REVIEW", "planning", "inspecting", "reviewing"].includes(stage ?? "")) return "thinking";
    return status === "running" ? "working" : "thinking";
  }
  if (status === "completed") return "success";
  return "ready";
}

export const HERO_PET_TIMING = { wake: 800, attention: 2200, bored: 20000, sleep: 45000, blink: 6500, blinkDuration: 150 } as const;
export type HeroPetMood = "ready" | "attention" | "bored" | "sleep";
export function heroPetMood(elapsed: number, interaction: "typing" | "hover" | "none"): HeroPetMood {
  if (elapsed >= HERO_PET_TIMING.sleep) return "sleep";
  if (elapsed >= HERO_PET_TIMING.bored) return "bored";
  if (interaction !== "none" && elapsed < HERO_PET_TIMING.attention) return "attention";
  return "ready";
}
