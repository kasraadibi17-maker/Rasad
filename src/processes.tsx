import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ArrowUp,
  ArrowDown,
  Pin,
  PinOff,
  ListTree,
  List,
  Copy,
  FolderOpen,
  Ellipsis,
  OctagonX,
  AlertTriangle,
  Check,
  Layers3,
} from "lucide-react";
import { AppIcon, Button, Empty, Modal, Meter } from "./ui";
import {
  types,
  api,
  duration,
  priorityLabels,
  size,
  match,
  key,
  flatten,
  type Sample,
  type Proc,
  type Details,
  type Lang,
} from "./types";

export type Sort =
  "Name" | "PID" | "CPU" | "Memory" | "Threads" | "IO" | "Kind";
export type Filter = "all" | Proc["Kind"];
const compare = (sort: Sort, desc: boolean, pins: string[]) => {
  const val = (v: Proc) => (sort === "IO" ? v.Read + v.Write : v[sort]);
  return (a: Proc, b: Proc) => {
    const x = val(a),
      y = val(b);
    return (
      Number(pins.includes(key(b))) - Number(pins.includes(key(a))) ||
      (desc ? -1 : 1) *
        (typeof x === "number" ? x - Number(y) : x.localeCompare(String(y))) ||
      a.PID - b.PID
    );
  };
};
export const filtered = (
  s: Sample | null,
  q: string,
  filter: Filter,
  sort: Sort,
  desc: boolean,
  pins: string[],
) => {
  const session = /^session:([0-9]+)$/i.exec(q.trim());
  return (s?.Processes || [])
    .filter(
      (p) =>
        (filter === "all" || p.Kind === filter) &&
        (session
          ? p.Session === Number(session[1])
          : match(p.Name + " " + p.PID, q)),
    )
    .sort(compare(sort, desc, pins));
};
type TreeRow = { p: Proc; depth: number; has: boolean; total?: number };
function grouped(
  rows: Proc[],
  expanded: Set<string>,
  sort: Sort,
  desc: boolean,
  pins: string[],
): TreeRow[] {
  const sets = new Map<string, Proc[]>();
  const label = (p: Proc) => p.Name.toLowerCase();
  for (const p of rows) {
    const group = label(p);
    if (!sets.has(group)) sets.set(group, []);
    sets.get(group)!.push(p);
  }
  const summaries = Array.from(sets.values(), (members) => {
    // Base the summary on the first member for its icon only. Summaries cannot receive process commands.
    const p = { ...members[0] };
    for (const other of members.slice(1)) {
      for (const k of ["CPU", "Memory", "Threads", "Read", "Write"] as const)
        p[k] += other[k];
      if (other.Kind === "apps") p.Kind = other.Kind;
    }
    return p;
  });
  const result: TreeRow[] = [];
  for (const p of summaries.sort(compare(sort, desc, pins))) {
    const name = label(p);
    const items = sets.get(name)!;
    if (items.length === 1) {
      result.push({ p, depth: 0, has: false });
      continue;
    }
    result.push({ p, depth: 0, has: true, total: items.length });
    if (expanded.has(name))
      for (const child of items)
        result.push({ p: child, depth: 1, has: false });
  }
  return result;
}
interface ProcessProps {
  t: Lang;
  rows: Proc[];
  sample: Sample;
  filter: Filter;
  sort: Sort;
  desc: boolean;
  setSort: (v: Sort) => void;
  setFilter: (v: Filter) => void;
  open: (p: Proc) => void;
  pins: string[];
  pin: (p: Proc) => void;
  query: string;
}
export function Processes({
  t,
  rows,
  sample,
  filter,
  sort,
  desc,
  setSort,
  setFilter,
  open,
  pins,
  pin,
  query,
}: ProcessProps) {
  const [mode, setMode] = useState<"list" | "tree" | "group">("list");
  const tree = mode === "tree";
  const [expanded, setExpanded] = useState(new Set<string>());
  const toggleGroup = (name: string) => {
    const all = new Set(expanded);
    if (all.has(name)) all.delete(name);
    else all.add(name);
    setExpanded(all);
  };
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  }, [filter, sort, desc, query, mode]);
  const group = types(t);
  const names: Record<Sort, string> = {
    Name: t("نام پردازش", "Process name"),
    PID: "PID",
    Kind: t("نوع", "Type"),
    CPU: "CPU",
    Memory: t("حافظه", "Memory"),
    IO: t("خواندن / نوشتن", "I/O rate"),
    Threads: t("رشته‌ها", "Threads"),
  };
  const D = desc ? ArrowDown : ArrowUp;
  const idx: TreeRow[] =
    mode === "group"
      ? grouped(rows, expanded, sort, desc, pins)
      : tree
        ? flatten(rows, collapsed)
        : rows.map((p) => ({ p, has: false, depth: 0 }));
  const Fold = t("fa", "en") === "fa" ? ChevronLeft : ChevronRight;
  const filters = { all: t("همه", "All"), ...group };
  return (
    <div className="panel proc">
      <div className="toolbar">
        <div className="tabs">
          {(Object.keys(filters) as Filter[]).map((k) => (
            <button
              key={k}
              className={filter === k ? "chosen" : ""}
              onClick={() => setFilter(k)}
            >
              {filters[k]}
              {k === "all" && <small>{sample.Processes.length}</small>}
            </button>
          ))}
        </div>
        <div className="segment">
          <Button
            label={t("فهرست", "List")}
            className={mode === "list" ? "chosen" : ""}
            onClick={() => setMode("list")}
          >
            <List />
          </Button>
          <Button
            label={t("گروه‌بندی براساس نام", "Group by name")}
            className={mode === "group" ? "chosen" : ""}
            onClick={() => setMode("group")}
          >
            <Layers3 />
          </Button>
          <Button
            label={t("ساختار درختی", "Process tree")}
            className={tree ? "chosen" : ""}
            onClick={() => setMode("tree")}
          >
            <ListTree />
          </Button>
        </div>
      </div>
      <div className="scroll" ref={ref}>
        <div className="procgrid heading">
          {(Object.keys(names) as Sort[]).map((k) => (
            <button
              key={k}
              className={(k === sort ? "sorted " : "") + "c" + k}
              onClick={() => setSort(k)}
            >
              {names[k]}
              {sort === k && <D size={13} />}
            </button>
          ))}
          <span />
        </div>
        {!rows.length && (
          <Empty>{t("پردازشی پیدا نشد", "No matching processes")}</Empty>
        )}
        {idx.map(({ p, depth, has, total }) => {
          const id = total ? p.Name.toLowerCase() : key(p),
            fixed = pins.includes(id);
          const Arrow = (total ? !expanded.has(id) : collapsed.has(id))
            ? Fold
            : ChevronDown;
          const activate = () => (total ? toggleGroup(id) : open(p));
          return (
            <div
              className="procgrid row"
              key={id}
              onClick={activate}
              onContextMenu={(e) => {
                e.preventDefault();
                activate();
              }}
            >
              <div
                className="name"
                style={{ paddingInlineStart: Math.min(depth, 6) * 15 }}
              >
                {(tree || mode === "group") &&
                  (has ? (
                    <Button
                      className="fold"
                      label={t("زیرپردازش‌ها", "Child processes")}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (total) {
                          toggleGroup(id);
                          return;
                        }
                        const c = new Set(collapsed);
                        if (c.has(id)) c.delete(id);
                        else c.add(id);
                        setCollapsed(c);
                      }}
                    >
                      <Arrow />
                    </Button>
                  ) : (
                    <span className="indent" />
                  ))}
                <AppIcon p={p} />
                <bdi dir="ltr" title={p.Name}>
                  {p.Name}
                </bdi>
                {total ? (
                  <small>({total})</small>
                ) : (
                  <Button
                    className={"pin " + (fixed ? "fixed" : "")}
                    onClick={(e) => {
                      e.stopPropagation();
                      pin(p);
                    }}
                    label={
                      fixed
                        ? t("برداشتن سنجاق", "Unpin")
                        : t("سنجاق به بالا", "Pin to top")
                    }
                  >
                    {fixed ? <PinOff /> : <Pin />}
                  </Button>
                )}
              </div>
              <span className="pid">{total ? "—" : p.PID}</span>
              <span className={"kind " + p.Kind}>
                <i />
                {group[p.Kind]}
              </span>
              <div className="val" dir="ltr">
                <span>{p.CPU.toFixed(1)}%</span>
                <Meter value={p.CPU} color="cpu" />
              </div>
              <div className="val" dir="ltr">
                <span>{size(p.Memory)}</span>
                <Meter value={(100 * p.Memory) / sample.Total} color="ram" />
              </div>
              <span dir="ltr" className="io">
                {size(p.Read + p.Write, true)}
              </span>
              <span className="cThreads">{p.Threads}</span>
              {total ? (
                <span />
              ) : (
                <Button
                  label={t("جزئیات", "Details") + " · " + p.Name}
                  className="more"
                >
                  <Ellipsis />
                </Button>
              )}
            </div>
          );
        })}
      </div>
      <div className="foot">
        <span>
          <Layers3 size={15} />
          {rows.length} {t("پردازش", "processes")}
        </span>
        <span>
          {sample.Processes.reduce((v, p) => v + p.Threads, 0).toLocaleString(
            "en-US",
          )}{" "}
          {t("رشته در سیستم", "system threads")}
        </span>
        <span>
          {t("آخرین نمونه", "Sampled")}{" "}
          <bdi>{new Date(sample.At).toLocaleTimeString("en-GB")}</bdi>
        </span>
      </div>
    </div>
  );
}

export function Confirm({
  t,
  title,
  description,
  action,
  close,
  run,
  danger = true,
}: {
  t: Lang;
  title: string;
  description: ReactNode;
  action: string;
  close: () => void;
  run: () => Promise<void>;
  danger?: boolean;
}) {
  const [pending, busy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal
      close={() => {
        if (!pending) close();
      }}
      label={title}
    >
      <h2>
        <AlertTriangle className={danger ? "red" : "accent"} />
        {title}
      </h2>
      <p>{description}</p>
      {error && (
        <p className="red" dir="auto">
          {error}
        </p>
      )}
      <div className="actions">
        <button className="btn" disabled={pending} onClick={close}>
          {t("لغو", "Cancel")}
        </button>
        <button
          className={"btn " + (danger ? "danger" : "primary")}
          disabled={pending}
          onClick={() => {
            busy(true);
            setError("");
            run().catch((e) => {
              setError(String(e));
              busy(false);
            });
          }}
        >
          {pending ? "…" : action}
        </button>
      </div>
    </Modal>
  );
}

export function Inspector({
  t,
  p,
  live,
  close,
  refresh,
  notify,
}: {
  t: Lang;
  p: Proc;
  live?: Proc;
  close: () => void;
  refresh: () => void;
  notify: (s: string) => void;
}) {
  const [details, set] = useState<Details>();
  const [error, fail] = useState("");
  const [confirm, ask] = useState("");
  const [priority, select] = useState("");
  const labels = priorityLabels(t);
  const proc = live ?? p;
  useEffect(() => {
    let on = true;
    api()
      .Details(p.PID, p.Stamp)
      .then((d) => {
        if (on) {
          set(d);
          select(d.Priority);
        }
      })
      .catch((e) => {
        if (on) fail(String(e));
      });
    return () => {
      on = false;
    };
  }, [p.PID, p.Stamp]);
  const inspect: Record<string, string | number> = {
    PID: p.PID,
    [t("والد", "Parent PID")]: p.Parent,
    [t("کاربر", "User")]: details?.User || "—",
    [t("نشست", "Session")]: p.Session,
    [t("رشته‌ها", "Threads")]: proc.Threads,
    Handles: proc.Handles,
    CPU: proc.CPU.toFixed(1) + "%",
    [t("زمان پردازنده", "CPU time")]: duration(proc.CPUTime / 1000),
    [t("شروع", "Started")]: new Date(p.Created).toLocaleString("en-GB"),
    [t("حافظه", "Working set")]: size(proc.Memory),
    [t("حافظهٔ خصوصی", "Private commit")]: size(proc.Private),
    [t("اوج حافظه", "Peak working set")]: size(proc.Peak),
    [t("خواندن", "Read")]: size(proc.Read, true),
    [t("نوشتن", "Write")]: size(proc.Write, true),
  };
  const end = t("پایان پردازش", "End process");
  const change = t("تغییر اولویت", "Change priority");
  const ending = confirm === "end";
  const execute = async (action: string) => {
    await api().ChangeProcess(p.PID, p.Stamp, action);
    if (action !== "folder") {
      refresh();
      close();
      notify(t("انجام شد", "Done"));
    }
  };
  if (confirm)
    return (
      <Confirm
        t={t}
        title={ending ? end : change}
        description={
          <>
            <bdi>
              {p.Name} · PID {p.PID}
            </bdi>
            <br />
            {ending
              ? t(
                  "این پردازش بسته می‌شود و ممکن است تغییرات ذخیره‌نشده از دست بروند.",
                  "Unsaved changes may be lost when this process ends.",
                )
              : t("اولویت جدید", "New priority") + " · " + labels[priority]}
          </>
        }
        danger={ending}
        action={ending ? end : change}
        close={() => ask("")}
        run={() => execute(confirm)}
      />
    );
  return (
    <Modal close={close} label={p.Name}>
      <h2>
        <AppIcon p={p} />
        <bdi dir="ltr">{p.Name}</bdi>
      </h2>
      <div className="detailgrid">
        {Object.entries(inspect).map(([label, v]) => (
          <div key={label}>
            <small>{label}</small>
            <bdi title={String(v)} dir="ltr">
              {v}
            </bdi>
          </div>
        ))}
      </div>
      {details?.Path && (
        <div className="path">
          <bdi dir="ltr">{details.Path}</bdi>
          <Button
            label={t("کپی مسیر", "Copy path")}
            onClick={() =>
              window.runtime
                ?.ClipboardSetText(details.Path)
                .then(() => notify(t("کپی شد", "Copied")))
                .catch((e) => fail(String(e)))
            }
          >
            <Copy />
          </Button>
          <Button
            label={t("نمایش در پوشه", "Open file location")}
            onClick={() => execute("folder").catch((e) => fail(String(e)))}
          >
            <FolderOpen />
          </Button>
        </div>
      )}
      {!live ? (
        <p className="red">
          {t("پردازش دیگر در فهرست نیست.", "This process is no longer listed.")}
        </p>
      ) : error ? (
        <p className="red">
          {t("دسترسی محدود است.", "Limited access.")} <bdi>{error}</bdi>
        </p>
      ) : (
        details &&
        !details.Manageable && (
          <p>{t("این پردازش محافظت شده است.", "This process is protected.")}</p>
        )
      )}
      <div className="actions detailactions">
        <label>
          {t("اولویت", "Priority")}
          <select
            aria-label={change}
            disabled={!details?.Manageable || !live}
            value={priority}
            onChange={(e) => select(e.target.value)}
          >
            {!details?.Priority && <option value="">—</option>}
            {Object.entries(labels).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {priority && priority !== details?.Priority && (
          <Button
            label={change}
            className="accent"
            onClick={() => ask(priority)}
          >
            <Check />
          </Button>
        )}
        <button
          className="btn danger"
          disabled={!details?.Manageable || !live}
          onClick={() => ask("end")}
        >
          <OctagonX />
          {end}
        </button>
      </div>
    </Modal>
  );
}
