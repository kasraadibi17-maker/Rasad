import { useEffect, useState, useRef, useMemo } from "react";
import { createRoot } from "react-dom/client";
import {
  Users,
  Search,
  Monitor,
  Sun,
  Moon,
  Minus,
  Square,
  X,
  Activity,
  Layers,
  Settings2,
  Rocket,
  Network,
  History,
  Blocks,
  Pause,
  Play,
  Plus,
  Download,
  RefreshCw,
  PanelRight,
  Clock3,
  ShieldCheck,
  Check,
} from "lucide-react";
import {
  api,
  key,
  point,
  duration,
  type Page,
  type Sample,
  type Machine,
  type Proc,
  type Point,
  type LogItem,
  type Metric,
  type Lang,
} from "./types";
import { Cards, Mark, Button, Empty } from "./ui";
import {
  Processes,
  Inspector,
  filtered,
  type Filter,
  type Sort,
} from "./processes";
import { Performance } from "./performance";
import { Settings, Tools, type Prefs } from "./tools";
import "./style.css";

function loadPrefs(): Prefs {
  const fallback: Prefs = {
    fa: true,
    light: false,
    compact: false,
    top: false,
    interval: 1000,
    initial: "processes",
  };
  try {
    const v = {
      ...fallback,
      ...JSON.parse(localStorage.getItem("prefs") || "{}"),
    };
    if (
      ![1000, 2000, 5000].includes(v.interval) ||
      !["processes", "performance"].includes(v.initial)
    )
      return fallback;
    return v;
  } catch {
    return fallback;
  }
}

function Rasad() {
  const [prefs, setPrefs] = useState(loadPrefs);
  const t: Lang = (fa, en) => (prefs.fa ? fa : en);
  const [page, setPage] = useState<Page>(prefs.initial);
  const [small, collapse] = useState(false);
  const [metric, select] = useState<Metric>("cpu");
  const [sample, update] = useState<Sample | null>(null);
  const [points, series] = useState<Point[]>([]);
  const [log, setLog] = useState<LogItem[]>([]);
  const [info, system] = useState<Machine>();
  const [error, setError] = useState("");
  const [query, search] = useState("");
  const [paused, pause] = useState(false);
  const [tick, increment] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, order] = useState<Sort>("CPU");
  const [desc, reverse] = useState(true);
  const [pins, setPins] = useState<string[]>([]);
  const [inspect, open] = useState<Proc>();
  const [toast, message] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const prev = useRef<Sample | null>(null);
  const exportRef = useRef<string[][]>([]);
  const timer = useRef<number>(0);
  const notify = (s: string) => {
    message(s);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => message(""), 4000);
  };
  function change(opts: Partial<Prefs>) {
    const p = { ...prefs, ...opts };
    setPrefs(p);
    try {
      localStorage.setItem("prefs", JSON.stringify(p));
    } catch {
      notify(t("تنظیمات ذخیره نشد", "Could not save preferences"));
    }
  }
  useEffect(() => {
    document.documentElement.lang = prefs.fa ? "fa" : "en";
    document.documentElement.dir = prefs.fa ? "rtl" : "ltr";
    document.documentElement.dataset.theme = prefs.light ? "light" : "dark";
  }, [prefs.fa, prefs.light]);
  useEffect(() => {
    window.runtime?.WindowSetAlwaysOnTop(prefs.top);
  }, [prefs.top]);
  function navigate(k: Page) {
    search("");
    setFilter("all");
    setPage(k);
    open(undefined);
  }
  const refresh = () => increment((v) => v + 1);
  useEffect(() => {
    let alive = true,
      timer: number;
    async function load() {
      try {
        const x = await api().Info();
        if (alive) system(x);
      } catch (e) {
        if (alive) notify(String(e));
      }
      if (alive && !paused) timer = window.setTimeout(load, 30000);
    }
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [tick, paused]);
  useEffect(() => {
    let alive = true,
      timer: number;
    async function run() {
      const start = performance.now();
      try {
        const s = await api().Sample();
        if (!alive) return;
        const old = prev.current;
        if (old) {
          const prevIds = new Set(old.Processes.map(key)),
            ids = new Set(s.Processes.map(key));
          const diff: LogItem[] = [];
          for (const p of s.Processes)
            if (!prevIds.has(key(p)))
              diff.push({
                Time: s.At,
                PID: p.PID,
                Name: p.Name,
                Start: true,
                Stamp: p.Stamp,
              });
          for (const p of old.Processes)
            if (!ids.has(key(p)))
              diff.push({
                Time: s.At,
                PID: p.PID,
                Name: p.Name,
                Start: false,
                Stamp: p.Stamp,
              });
          if (diff.length) {
            setLog((rows) => [...diff, ...rows].slice(0, 1000));
            setPins((pins) => pins.filter((k) => ids.has(k)));
          }
        }
        prev.current = s;
        series((rows) => [
          ...rows.filter((x) => x.At > s.At - 300000),
          point(s),
        ]);
        update(s);
        setError("");
      } catch (e) {
        if (alive) setError(String(e));
      }
      if (alive && !paused)
        timer = window.setTimeout(
          run,
          Math.max(200, prefs.interval - (performance.now() - start)),
        );
    }
    run();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [tick, prefs.interval, paused]);
  const rows = useMemo(
    () => filtered(sample, query, filter, sort, desc, pins),
    [sample, query, filter, sort, desc, pins],
  );
  const titles = {
    users: t("کاربران", "Users"),
    processes: t("پردازش‌ها", "Processes"),
    performance: t("عملکرد", "Performance"),
    network: t("اتصالات شبکه", "Connections"),
    services: t("سرویس‌ها", "Services"),
    startup: t("برنامه‌های آغازین", "Startup apps"),
    history: t("رویدادها", "Activity log"),
    settings: t("تنظیمات", "Settings"),
  };
  const icons = {
    users: Users,
    processes: Layers,
    performance: Activity,
    network: Network,
    services: Blocks,
    startup: Rocket,
    history: History,
    settings: Settings2,
  };
  const canSearch = page !== "settings" && page !== "performance";
  function tab(k: Page) {
    const Icon = icons[k];
    return (
      <button
        key={k}
        className={"nav " + (page === k ? "active" : "")}
        aria-label={titles[k]}
        title={titles[k]}
        onClick={() => navigate(k)}
      >
        <Icon />
        <span>{titles[k]}</span>
      </button>
    );
  }
  async function save() {
    const records =
      page === "processes"
        ? [
            [
              "Name",
              "PID",
              "Type",
              "CPU %",
              "Working set bytes",
              "Read B/s",
              "Write B/s",
              "Threads",
              "Parent PID",
              "Handles",
              "Created",
            ],
            ...rows.map((p) =>
              [
                p.Name,
                p.PID,
                p.Kind,
                p.CPU.toFixed(2),
                p.Memory,
                p.Read.toFixed(),
                p.Write.toFixed(),
                p.Threads,
                p.Parent,
                p.Handles,
                new Date(p.Created).toISOString(),
              ].map(String),
            ),
          ]
        : page === "performance"
          ? [
              ["Time", "CPU %", "Memory %", "GPU %", "Disk B/s", "Network B/s"],
              ...points.map((p) => [
                new Date(p.At).toISOString(),
                ...[p.cpu, p.ram, p.gpu, p.disk, p.net].map((v) =>
                  v < 0 ? "" : v.toFixed(2),
                ),
              ]),
            ]
          : exportRef.current;
    try {
      if (await api().SaveCSV(records))
        notify(t("فایل CSV ذخیره شد", "CSV saved"));
    } catch (e) {
      notify(String(e));
    }
  }
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (document.querySelector("dialog")) return;
      if (e.key === "F5") {
        e.preventDefault();
        refresh();
      }
      if (e.ctrlKey && ["k", "f"].includes(e.key.toLowerCase())) {
        e.preventDefault();
        if (!canSearch) navigate("processes");
        requestAnimationFrame(() => ref.current?.select());
      }
      if (e.key === "Escape") {
        search("");
        ref.current?.blur();
      }
      if (e.ctrlKey && e.key === ",") {
        e.preventDefault();
        navigate("settings");
      }
      if (e.key === " " && e.target === document.body && page !== "settings") {
        e.preventDefault();
        pause((v) => !v);
      }
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [page]);
  const Small = prefs.light ? Moon : Sun;
  const pin = (p: Proc) =>
    setPins((arr) =>
      arr.includes(key(p)) ? arr.filter((v) => v !== key(p)) : [...arr, key(p)],
    );
  const choose = (k: Metric) => {
    select(k);
    navigate("performance");
  };
  const run = () =>
    api()
      .OpenTool("run")
      .catch((e) => notify(String(e)));
  return (
    <div
      id="app"
      className={(small ? "collapsed " : "") + (prefs.compact ? "compact" : "")}
    >
      <aside>
        <div className="brand drag">
          <Mark />
          <div>
            {t("رصد", "Rasad")}
            <small>{t("مدیر وظایف", "Task Manager")}</small>
          </div>
        </div>
        <nav>
          <h4>{t("پایش سیستم", "Monitor")}</h4>
          {tab("processes")}
          {tab("performance")}
          {tab("network")}
          {tab("history")}
          <h4>{t("مدیریت", "Manage")}</h4>
          {tab("startup")}
          {tab("services")}
          {tab("users")}
        </nav>
        <div className="asidebottom">
          {tab("settings")}
          <div className="pc">
            <div>
              <Monitor size={18} />
              <bdi>{info?.Host || "Windows"}</bdi>
              {info?.Elevated && <ShieldCheck size={15} />}
            </div>
            <span dir="ltr">{info?.OS}</span>
            <div className="uptime" title={t("مدت روشن بودن", "Uptime")}>
              <Clock3 size={14} />
              <bdi>{duration(sample?.UpTime || 0)}</bdi>
            </div>
          </div>
        </div>
      </aside>
      <main>
        <div className="bar drag">
          <Button
            className="collapse"
            label={t("نوار کناری", "Sidebar")}
            onClick={() => collapse(!small)}
          >
            <PanelRight />
          </Button>
          <label className="searchbox">
            <Search size={17} />
            <input
              ref={ref}
              aria-label={t("جستجو", "Search")}
              value={query}
              onFocus={() => {
                if (!canSearch) navigate("processes");
              }}
              onChange={(e) => search(e.target.value)}
              placeholder={
                !canSearch || page === "processes"
                  ? t(
                      "جستجوی نام پردازش یا PID",
                      "Search by process name or PID",
                    )
                  : t("جستجو در فهرست", "Search this list")
              }
            />
            {query ? (
              <Button label={t("پاک کردن", "Clear")} onClick={() => search("")}>
                <X />
              </Button>
            ) : (
              <kbd dir="ltr">Ctrl K</kbd>
            )}
          </label>
          <div className="flex" />
          <Button
            label={t("تغییر پوسته", "Toggle theme")}
            onClick={() => change({ light: !prefs.light })}
          >
            <Small />
          </Button>
          <div className="windowcontrols">
            <Button
              label={t("کوچک کردن", "Minimize")}
              onClick={() => window.runtime?.WindowMinimise()}
            >
              <Minus />
            </Button>
            <Button
              label={t("بزرگ کردن", "Maximize")}
              onClick={() => window.runtime?.WindowToggleMaximise()}
            >
              <Square />
            </Button>
            <Button
              label={t("بستن", "Close")}
              onClick={() => window.runtime?.Quit()}
            >
              <X />
            </Button>
          </div>
        </div>
        <div className="body">
          <header>
            <h1>{titles[page]}</h1>
            {page !== "settings" && (
              <>
                <div className={"status " + (error || paused ? "paused" : "")}>
                  <i />
                  {error
                    ? t("خطا", "Error")
                    : paused
                      ? t("مکث", "Paused")
                      : t("زنده", "Live")}
                </div>
                <div className="flex" />
                <Button
                  label={t("خروجی CSV", "Export CSV")}
                  className="outlined"
                  disabled={!sample}
                  onClick={save}
                >
                  <Download />
                </Button>
                <Button
                  label={t("تازه‌سازی", "Refresh") + " · F5"}
                  className="outlined"
                  onClick={refresh}
                >
                  <RefreshCw />
                </Button>
                <Button
                  label={paused ? t("ادامه", "Resume") : t("مکث", "Pause")}
                  className="outlined"
                  onClick={() => pause(!paused)}
                >
                  {paused ? <Play /> : <Pause />}
                </Button>
                <button className="btn primary" onClick={run}>
                  <Plus />
                  {t("اجرای وظیفه جدید", "Run new task")}
                </button>
              </>
            )}
          </header>
          {error && page !== "settings" && (
            <div className="warning" dir="auto">
              {error}
            </div>
          )}
          {(page === "processes" || page === "performance") && (
            <Cards
              t={t}
              data={points}
              active={page === "performance" ? metric : undefined}
              choose={choose}
              span={
                points.length > 1
                  ? Math.max(
                      10000,
                      Math.min(60000, points.at(-1)!.At - points[0].At),
                    )
                  : 60000
              }
            />
          )}
          {page === "settings" ? (
            <Settings {...{ prefs, t, change, info, notify }} />
          ) : !sample ? (
            <Empty loading={!error}>
              {error
                ? t("نمونه‌ای دریافت نشد", "No sample available")
                : t(
                    "در حال دریافت اطلاعات سیستم",
                    "Reading system information",
                  )}
            </Empty>
          ) : page === "processes" ? (
            <Processes
              {...{
                t,
                rows,
                sample,
                filter,
                sort,
                desc,
                setFilter,
                pins,
                pin,
                query,
              }}
              setSort={(k) => {
                order(k);
                reverse(
                  k === sort ? !desc : !["Name", "Kind", "PID"].includes(k),
                );
              }}
              open={open}
            />
          ) : page === "performance" ? (
            <Performance
              t={t}
              s={sample}
              data={points}
              metric={metric}
              info={info}
            />
          ) : (
            <Tools
              session={(id) => {
                navigate("processes");
                search("session:" + id);
              }}
              key={page}
              {...{ t, page, log, open, notify, refresh, exportRef, paused }}
              s={sample}
              interval={prefs.interval}
              q={query}
              update={tick}
            />
          )}
        </div>
      </main>
      {inspect && (
        <Inspector
          key={key(inspect)}
          t={t}
          p={inspect}
          live={sample?.Processes.find((v) => key(v) === key(inspect))}
          close={() => open(undefined)}
          refresh={refresh}
          notify={notify}
        />
      )}
      {toast && (
        <div role="status" className="toast" onClick={() => message("")}>
          <Check size={17} />
          <bdi>{toast}</bdi>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Rasad />);
