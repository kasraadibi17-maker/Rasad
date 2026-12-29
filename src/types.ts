export type Page =
  | "processes"
  | "performance"
  | "network"
  | "services"
  | "startup"
  | "history"
  | "settings"
  | "users";
export type Metric = "cpu" | "ram" | "gpu" | "disk" | "net";
export type Lang = (fa: string, en: string) => string;
export interface Proc {
  PID: number;
  Parent: number;
  Threads: number;
  Handles: number;
  Session: number;
  Name: string;
  Stamp: string;
  Kind: "background" | "system" | "apps";
  Created: number;
  Memory: number;
  Private: number;
  Peak: number;
  CPUTime: number;
  CPU: number;
  Read: number;
  Write: number;
}
export interface Sample {
  At: number;
  UpTime: number;
  CPU: number;
  GPU: number;
  Read: number;
  Write: number;
  Down: number;
  Up: number;
  Total: number;
  Available: number;
  Commit: number;
  Limit: number;
  Cores: number[];
  Links: { Name: string; In: number; Out: number; Down: number; Up: number }[];
  Processes: Proc[];
}
export interface Machine {
  Host: string;
  OS: string;
  CPU: string;
  GPU: string;
  Elevated: boolean;
  PID: number;
  Drives: { Name: string; Size: number; Free: number }[];
}
export interface Details {
  Path: string;
  Priority: string;
  User: string;
  Manageable: boolean;
}
export interface Connection {
  Protocol: string;
  Local: string;
  Remote: string;
  PID: number;
  State: string;
}
export interface Session {
  ID: number;
  Station: string;
  State: number;
  User: string;
}
export interface Service {
  Name: string;
  Display: string;
  State: number;
  PID: number;
  CanStop: boolean;
}
export interface StartupItem {
  Revision: string;
  NeedsAdmin: boolean;
  Name: string;
  Command: string;
  Source: string;
  Scope: string;
  State: string;
}
export interface LogItem {
  Time: number;
  Name: string;
  PID: number;
  Start: boolean;
  Stamp: string;
}
export interface Point {
  At: number;
  cpu: number;
  ram: number;
  gpu: number;
  disk: number;
  net: number;
}
export const point = (s: Sample): Point => ({
  At: s.At,
  cpu: s.CPU,
  ram: s.Total ? 100 * (1 - s.Available / s.Total) : 0,
  gpu: s.GPU,
  disk: s.Read + s.Write,
  net: s.Down + s.Up,
});
interface API {
  Sample(): Promise<Sample>;
  Info(): Promise<Machine>;
  Sessions(): Promise<Session[]>;
  Services(): Promise<Service[]>;
  Connections(): Promise<Connection[]>;
  ChangeStartup(revision: string, enable: boolean): Promise<void>;
  StartupItems(): Promise<StartupItem[]>;
  Icon(pid: number, stamp: string): Promise<string>;
  Details(pid: number, stamp: string): Promise<Details>;
  ChangeProcess(pid: number, stamp: string, action: string): Promise<void>;
  ChangeService(name: string, start: boolean): Promise<void>;
  OpenTool(tool: string): Promise<void>;
  SaveCSV(rows: string[][]): Promise<boolean>;
  DefaultState(): Promise<string>;
  RequestDefault(enable: boolean): Promise<void>;
}
declare global {
  interface Window {
    go?: { main: { App: API } };
    runtime?: {
      WindowMinimise(): void;
      WindowToggleMaximise(): void;
      Quit(): void;
      WindowSetAlwaysOnTop(v: boolean): void;
      ClipboardSetText(v: string): Promise<boolean>;
    };
  }
}
export function api() {
  const b = window.go?.main.App;
  if (!b) throw Error("Windows bridge unavailable · Rasad.exe");
  return b;
}
export const key = (p: { PID: number; Stamp: string }) => p.PID + "-" + p.Stamp;
export const size = (n: number, speed = false) => {
  if (n < 0 || !Number.isFinite(n)) return "—";
  const i = Math.min(
    4,
    Math.max(0, Math.floor(Math.log(Math.max(1, n)) / Math.log(1024))),
  );
  const v = n / 1024 ** i;
  return (
    (i === 0 || v >= 100 ? v.toFixed() : v.toFixed(1)) +
    " " +
    ["B", "KB", "MB", "GB", "TB"][i] +
    (speed ? "/s" : "")
  );
};
export const duration = (s: number) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, Math.floor(s) % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
export const priorityLabels = (t: Lang): Record<string, string> => ({
  idle: t("پایین", "Low"),
  below: t("کمتر از عادی", "Below normal"),
  normal: t("عادی", "Normal"),
  above: t("بیشتر از عادی", "Above normal"),
  high: t("بالا", "High"),
});
export const types = (t: Lang) => ({
  apps: t("برنامه‌ها", "Apps"),
  background: t("پس‌زمینه", "Background"),
  system: t("سیستمی", "System"),
});
export const match = (s: string, q: string) =>
  s.toLowerCase().includes(
    q
      .trim()
      .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
      .toLowerCase(),
  );
export function flatten(rows: Proc[], collapsed: Set<string>) {
  const byPID = new Map(rows.map((p) => [p.PID, p]));
  const children = new Map<number, Proc[]>();
  const roots: Proc[] = [];
  for (const p of rows) {
    const parent = byPID.get(p.Parent);
    if (!parent || parent.Created > p.Created || p.Parent === p.PID) {
      roots.push(p);
      continue;
    }
    if (!children.has(p.Parent)) children.set(p.Parent, []);
    children.get(p.Parent)!.push(p);
  }
  const out: { p: Proc; depth: number; has: boolean }[] = [];
  const seen = new Set<number>();
  function visit(p: Proc, depth: number, hidden = false) {
    if (seen.has(p.PID)) return;
    seen.add(p.PID);
    const c = children.get(p.PID) || [];
    if (!hidden) out.push({ p, depth, has: c.length > 0 });
    for (const child of c)
      visit(child, depth + 1, hidden || collapsed.has(key(p)));
  }
  roots.forEach((p) => visit(p, 0));
  rows.forEach((p) => visit(p, 0));
  return out;
}
