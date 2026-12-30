/** Film check results. Each check says how it knows: read from the manifest, computed from the timeline, or measured on the render. */
export const GATES = {
  A: "Assets and licences", B: "Brief and one point", C: "Captions and reading", D: "Disclosure",
  E: "Edit and story", F: "Film file", G: "Groove (music and picture)", H: "Human sign-off",
} as const;
export type GateId = keyof typeof GATES;
export type CheckStatus = "pass" | "warn" | "fail" | "not_run" | "not_applicable";
export type Basis = "declared" | "timeline" | "measured";

export interface FilmCheck {
  id: string; gate: GateId; title: string; basis: Basis; status: CheckStatus;
  /** One line per problem; for a pass, what was looked at. */
  detail: string[]; fix?: string; measured?: Record<string, unknown>;
}
export interface GateSummary { gate: GateId; title: string; status: CheckStatus }

/** What no check in this tool can tell you. Printed with every report so a pass is not read as more than it is. */
export const NOT_CHECKED = [
  "Whether the claim is true and the film is worth watching: a person decides.",
  "Whether text inside captured footage is readable on a phone: look at the phone-size stills.",
  "Whether licences and rights are really held: the manifest records what you declared.",
  "Photosensitive safety: the flash check averages the whole frame and is not a certified test.",
] as const;

const ORDER: CheckStatus[] = ["not_applicable", "pass", "warn", "not_run", "fail"];
export const worst = (all: CheckStatus[]): CheckStatus => all.reduce<CheckStatus>((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), "not_applicable");

export function check(id: string, title: string, basis: Basis, problems: string[], okay: string, opts: { severity?: "fail" | "warn"; fix?: string; measured?: Record<string, unknown> } = {}): FilmCheck {
  const bad = problems.length > 0;
  return { id, gate: id[0] as GateId, title, basis, status: bad ? opts.severity ?? "fail" : "pass", detail: bad ? problems : [okay],
    ...(bad && opts.fix ? { fix: opts.fix } : {}), ...(opts.measured ? { measured: opts.measured } : {}) };
}
export const skipped = (id: string, title: string, basis: Basis, status: "not_run" | "not_applicable", why: string, fix?: string): FilmCheck =>
  ({ id, gate: id[0] as GateId, title, basis, status, detail: [why], ...(fix ? { fix } : {}) });

export function gateSummary(checks: FilmCheck[]): GateSummary[] {
  return (Object.keys(GATES) as GateId[]).filter((gate) => checks.some((c) => c.gate === gate))
    .map((gate) => ({ gate, title: GATES[gate], status: worst(checks.filter((c) => c.gate === gate).map((c) => c.status)) }));
}

const MARK: Record<CheckStatus, string> = { pass: "ok  ", warn: "warn", fail: "FAIL", not_run: "NOT RUN", not_applicable: "n/a " };
export function renderChecks(checks: FilmCheck[]): string {
  return gateSummary(checks).map(({ gate, title }) => [`${gate}  ${title}`, ...checks.filter((c) => c.gate === gate).flatMap((c) => [
    `   ${MARK[c.status]} ${c.id} ${c.title} [${c.basis}]`, ...(c.status === "pass" || c.status === "not_applicable" ? [] : [...c.detail.map((d) => `        ${d}`), ...(c.fix ? [`        Fix: ${c.fix}`] : [])]),
  ])].join("\n")).join("\n");
}
