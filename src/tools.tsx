import { useEffect, useState } from "react";
import {
  ExternalLink,
  ArrowUpRight,
  ShieldCheck,
  Check,
  Search,
} from "lucide-react";
import {
  api,
  key,
  match,
  type Lang,
  type Sample,
  type Proc,
  type Service,
  type Connection,
  type StartupItem,
  type LogItem,
  type Machine,
  type Session,
  size,
} from "./types";
import { Empty, Button } from "./ui";
import { StartupRow, StartupDialog, startupLabel } from "./startup";
import { Confirm } from "./processes";

type ToolsPage = "users" | "services" | "startup" | "network" | "history";
type Records = {
  users: Session[];
  services: Service[];
  startup: StartupItem[];
  network: Connection[];
  history: LogItem[];
};
export function Tools({
  page,
  session,
  t,
  q,
  s,
  open,
  refresh,
  notify,
  update,
  log,
  exportRef,
  paused,
  interval,
}: {
  page: ToolsPage;
  session: (id: number) => void;
  t: Lang;
  q: string;
  s: Sample;
  open: (p: Proc) => void;
  refresh: () => void;
  notify: (v: string) => void;
  update: number;
  log: LogItem[];
  exportRef: { current: string[][] };
  paused: boolean;
  interval: number;
}) {
  const [items, set] = useState<Partial<Records>>({});
  const [selectedStartup, selectStartup] = useState<StartupItem>();
  const openWindows = () =>
    api()
      .OpenTool(page)
      .catch((e) => notify(String(e)));
  const [confirm, ask] = useState<Service>();
  const [error, setError] = useState("");
  const [collectedAt, time] = useState(0);
  const [filter, choose] = useState("");
  useEffect(() => {
    let alive = true,
      timer: number;
    async function run() {
      try {
        if (page === "history") return;
        const started = Date.now();
        const rows = await (page === "users"
          ? api().Sessions()
          : page === "services"
            ? api().Services()
            : page === "startup"
              ? api().StartupItems()
              : api().Connections());
        if (alive) {
          time(started);
          set({ [page]: rows || [] });
          setError("");
        }
      } catch (e) {
        if (alive) setError(String(e));
      } finally {
        if (alive && !paused && page !== "history")
          timer = window.setTimeout(
            run,
            Math.max(page === "network" ? 2000 : 5000, interval),
          );
      }
    }
    run();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [page, update, paused, interval]);
  const tState = [
    "—",
    t("متوقف", "Stopped"),
    t("در حال شروع", "Starting"),
    t("در حال توقف", "Stopping"),
    t("فعال", "Running"),
    t("ادامه", "Continuing"),
    t("در حال مکث", "Pausing"),
    t("معلق", "Paused"),
  ];
  const name = t("نام", "Name"),
    status = t("وضعیت", "State"),
    start = t("شروع", "Start"),
    stop = t("توقف", "Stop");
  const source = t("منبع", "Source"),
    when = t("زمان", "Time");
  const names = {
    users: [
      t("کاربر", "User"),
      t("نشست", "Session"),
      status,
      t("پردازش‌ها", "Processes"),
      "CPU",
      t("حافظه", "Memory"),
    ],
    services: [name, t("نام سرویس", "Service name"), "PID", status],
    network: [
      name,
      "PID",
      t("پروتکل", "Protocol"),
      t("نشانی محلی", "Local address"),
      t("نشانی مقصد", "Remote address"),
      status,
    ],
    startup: [
      name,
      source,
      t("محدوده", "Scope"),
      status,
      t("فرمان یا مسیر", "Command or path"),
    ],
    history: [name, "PID", t("رویداد", "Event"), when],
  };
  const help = {
    users: t("مصرف منابع به تفکیک نشست کاربری", "Resource use by user session"),
    services: t(
      "تغییر وضعیت تابع مجوزهای ویندوز است.",
      "Windows permissions apply to service controls.",
    ),
    network: t("اتصال‌ها و درگاه‌های محلی", "Connections and local ports"),
    startup: t(
      "تغییرات از ورود بعدی اعمال می‌شوند.",
      "Changes take effect at next sign-in.",
    ),
    history: t(
      "تا ۱۰۰۰ تغییر آخر بین نمونه‌های این نشست",
      "Up to 1,000 changes observed between samples in this session",
    ),
  };
  const pids = new Map(
    s.Processes.filter(
      (p) => page === "history" || p.Created <= collectedAt,
    ).map((p) => [p.PID, p]),
  );
  type Row = {
    line: string[];
    group: string;
    sessionID?: number;
    p?: Proc;
    service?: Service;
    startup?: StartupItem;
  };
  let rows: Row[] = [];
  let options: string[] = [];
  if (page === "users") {
    const active = t("فعال", "Active"),
      disconnected = t("قطع شده", "Disconnected");
    options = [active, disconnected];
    rows = (items.users || []).map((u) => {
      const group =
        u.State === 0
          ? active
          : u.State === 4
            ? disconnected
            : t("سایر", "Other");
      const procs = s.Processes.filter((p) => p.Session === u.ID);
      return {
        line: [
          u.User || "—",
          u.ID + " · " + u.Station,
          group,
          String(procs.length),
          procs.reduce((acc, p) => acc + p.CPU, 0).toFixed(1) + "%",
          size(procs.reduce((acc, p) => acc + p.Memory, 0)),
        ],
        group,
        sessionID: u.ID,
      };
    });
  } else if (page === "network") {
    options = ["TCP", "UDP"];
    rows = (items.network || []).map((r) => ({
      line: [
        pids.get(r.PID)?.Name || "—",
        String(r.PID),
        r.Protocol,
        r.Local,
        r.Remote,
        r.State,
      ],
      p: pids.get(r.PID),
      group: r.Protocol.slice(0, 3),
    }));
  } else if (page === "startup") {
    options = ["enabled", "disabled", "unknown"].map((v) => startupLabel(t, v));
    rows = (items.startup || []).map((r) => ({
      line: [
        r.Name,
        r.Source,
        r.Scope === "user"
          ? t("حساب من", "My account")
          : t("همهٔ کاربران", "All users"),
        startupLabel(t, r.State),
        r.Command,
      ],
      group: startupLabel(t, r.State),
      startup: r,
    }));
  } else if (page === "services") {
    options = [tState[4], tState[1]];
    rows = (items.services || []).map((r) => ({
      line: [r.Display, r.Name, r.PID ? String(r.PID) : "—", tState[r.State]],
      service: r,
      p: pids.get(r.PID),
      group: tState[r.State],
    }));
  } else {
    options = [t("اجرا شد", "Started"), t("بسته شد", "Exited")];
    rows = log.map((r) => {
      const p = pids.get(r.PID);
      return {
        line: [
          r.Name,
          String(r.PID),
          options[r.Start ? 0 : 1],
          new Date(r.Time).toLocaleTimeString("en-GB"),
        ],
        p: p && key(p) === key(r) ? p : undefined,
        group: options[r.Start ? 0 : 1],
      };
    });
  }
  const filtered = rows.filter(
    (r) => (!filter || r.group === filter) && match(r.line.join(" "), q),
  );
  exportRef.current = [names[page], ...filtered.map((v) => v.line)];
  const loading = page !== "history" && !items[page];
  const isStart = confirm?.State === 1;
  const action = isStart ? start : stop;
  return (
    <div className="panel proc tools">
      <div className="toolbar">
        <span>{help[page]}</span>
        <select
          aria-label={status}
          value={filter}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">{t("همه", "All")}</option>
          {options.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        {(page === "startup" || page === "services") && (
          <button className="btn trimmed" onClick={openWindows}>
            {t("مدیریت در ویندوز", "Manage in Windows")}
            <ExternalLink />
          </button>
        )}
      </div>
      <div className="scroll">
        {error ? (
          <Empty>{error}</Empty>
        ) : loading ? (
          <Empty loading>{t("در حال خواندن", "Loading")}</Empty>
        ) : !filtered.length ? (
          <Empty>
            {q || filter
              ? t("نتیجه‌ای پیدا نشد", "No matches")
              : page === "history"
                ? t(
                    "هنوز تغییری در پردازش‌ها ثبت نشده است.",
                    "No process changes recorded yet.",
                  )
                : t("فهرست خالی است", "No entries")}
          </Empty>
        ) : (
          <table className={page}>
            <thead>
              <tr>
                {(page === "startup"
                  ? names.startup.slice(0, 4)
                  : names[page]
                ).map((n) => (
                  <th key={n}>{n}</th>
                ))}
                <th>{page === "startup" ? t("عملیات", "Action") : null}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(({ line, service, p, sessionID, startup }, idx) =>
                startup ? (
                  <StartupRow
                    key={startup.Revision || idx}
                    item={startup}
                    onSelect={selectStartup}
                    t={t}
                    openWindows={openWindows}
                  />
                ) : (
                  <tr key={idx}>
                    {line.map((v, i) => (
                      <td key={i} title={v}>
                        <bdi>{v}</bdi>
                      </td>
                    ))}
                    <td>
                      <div className="tableactions">
                        {sessionID !== undefined && (
                          <Button
                            label={t(
                              "پردازش‌های این نشست",
                              "View session processes",
                            )}
                            onClick={() => session(sessionID)}
                          >
                            <ArrowUpRight />
                          </Button>
                        )}
                        {service &&
                          (service.State === 1 ||
                            (service.State === 4 && service.CanStop)) && (
                            <button
                              className={
                                "textbtn " + (service.State === 4 ? "red" : "")
                              }
                              onClick={() => ask(service)}
                            >
                              {service.State === 1 ? start : stop}
                            </button>
                          )}
                        {p && (
                          <Button
                            label={t("جزئیات پردازش", "Inspect process")}
                            onClick={() => open(p)}
                          >
                            <ArrowUpRight />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        )}
      </div>
      <div className="foot">
        <span>
          <Search size={14} />
          {filtered.length} {t("مورد", "entries")}
        </span>
      </div>
      {selectedStartup && (
        <StartupDialog
          t={t}
          item={selectedStartup}
          close={() => selectStartup(undefined)}
          {...{ notify, refresh, openWindows }}
        />
      )}
      {confirm && (
        <Confirm
          t={t}
          title={t("تغییر وضعیت سرویس", "Change service state")}
          description={
            <>
              {action} · <bdi>{confirm.Display}</bdi>
              <br />
              {t(
                "این کار می‌تواند روی برنامه‌های وابسته اثر بگذارد.",
                "Dependent apps may be affected.",
              )}
            </>
          }
          close={() => ask(undefined)}
          action={action}
          danger={!isStart}
          run={async () => {
            await api().ChangeService(confirm.Name, isStart);
            ask(undefined);
            refresh();
            notify(
              t("درخواست برای ویندوز ارسال شد", "Request sent to Windows"),
            );
          }}
        />
      )}
    </div>
  );
}

export interface Prefs {
  fa: boolean;
  light: boolean;
  compact: boolean;
  top: boolean;
  interval: number;
  initial: "processes" | "performance";
}
export function Settings({
  t,
  prefs,
  change,
  info,
  notify,
}: {
  t: Lang;
  prefs: Prefs;
  change: (v: Partial<Prefs>) => void;
  info?: Machine;
  notify: (v: string) => void;
}) {
  const [state, set] = useState("");
  const [confirm, ask] = useState(false);
  const [error, fail] = useState("");
  useEffect(() => {
    let alive = true;
    const check = () =>
      api()
        .DefaultState()
        .then((s) => {
          if (alive) {
            set(s);
            fail("");
          }
        })
        .catch((e) => {
          if (alive) fail(String(e));
        });
    check();
    const timer = setInterval(check, 1600);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  const own = state === "rasad";
  const action = own
    ? t("بازگردانی مدیر وظایف ویندوز", "Restore Windows Task Manager")
    : t("انتخاب رصد به‌عنوان پیش‌فرض", "Set Rasad as default");
  const hint = own
    ? t(
        "ابتدا پیش‌فرض ویندوز را بازگردانید، سپس در صورت نیاز پوشهٔ نصب را حذف کنید.",
        "Restore the Windows default before removing the installation folder.",
      )
    : t(
        "این تنظیم برای همهٔ کاربران است. با تأیید مدیر سیستم، یک نسخه در Program Files نصب می‌شود و فراخوانی Task Manager از جمله با Ctrl+Shift+Esc به رصد می‌رسد.",
        "For all users. With administrator approval, a copy is installed in Program Files and Task Manager launches, including Ctrl+Shift+Esc, open Rasad.",
      );
  const toggle = (k: "light" | "top" | "compact", label: string) => (
    <div className="setting">
      <span>{label}</span>
      <button
        aria-label={label}
        role="switch"
        aria-checked={prefs[k]}
        className={"switch " + (prefs[k] ? "on" : "")}
        onClick={() => change({ [k]: !prefs[k] })}
      >
        <i />
      </button>
    </div>
  );
  return (
    <div className="scroll settings">
      <section className="panel">
        <h2>
          <ShieldCheck className="accent" />
          {t("مدیر وظایف پیش‌فرض", "Default Task Manager")}
        </h2>
        <p>
          {state === "other"
            ? t(
                "برنامهٔ دیگری جایگزین شده است. رصد این تنظیم را تغییر نمی‌دهد.",
                "Another replacement is active. Rasad leaves this setting unchanged.",
              )
            : error || hint}
        </p>
        <div className="defaultrow">
          <button
            disabled={!!error || !state || state === "other"}
            className={"btn " + (own ? "" : "primary")}
            onClick={() => ask(true)}
          >
            <ShieldCheck />
            {action}
          </button>
          {state && state !== "other" && (
            <span>
              <Check size={17} />
              {t("فعلی", "Current")} · {own ? "Rasad" : "Windows"}
            </span>
          )}
        </div>
      </section>
      <section className="panel">
        <h2>{t("نمایش و رفتار", "Display and behavior")}</h2>
        <div className="setting">
          <span>{t("زبان", "Language")}</span>
          <div className="segment">
            <button
              className={prefs.fa ? "chosen" : ""}
              onClick={() => change({ fa: true })}
            >
              فارسی
            </button>
            <button
              className={!prefs.fa ? "chosen" : ""}
              onClick={() => change({ fa: false })}
            >
              English
            </button>
          </div>
        </div>
        <label className="setting">
          {t("فاصلهٔ نمونه‌برداری", "Refresh interval")}
          <select
            value={prefs.interval}
            onChange={(e) => change({ interval: Number(e.target.value) })}
          >
            {[1000, 2000, 5000].map((v) => (
              <option key={v} value={v}>
                {v / 1000} {t("ثانیه", "s")}
              </option>
            ))}
          </select>
        </label>
        <label className="setting">
          {t("صفحهٔ شروع", "Start page")}
          <select
            value={prefs.initial}
            onChange={(e) =>
              change({ initial: e.target.value as Prefs["initial"] })
            }
          >
            <option value="processes">{t("پردازش‌ها", "Processes")}</option>
            <option value="performance">{t("عملکرد", "Performance")}</option>
          </select>
        </label>
        {toggle("light", t("حالت روشن", "Light theme"))}
        {toggle("top", t("همیشه روی پنجره‌ها", "Always on top"))}
        {toggle("compact", t("ردیف‌های فشرده", "Compact rows"))}
      </section>
      <section className="panel">
        <h2>Rasad 1.1</h2>
        <p dir="ltr">
          {info?.OS} · {info?.CPU}
        </p>
        <p>
          {t(
            "داده‌های پایش فقط در حافظهٔ این نشست می‌مانند.",
            "Monitoring history stays in memory for this session.",
          )}{" "}
          {info?.Elevated
            ? t("دسترسی مدیر فعال است.", "Administrator access active.")
            : t("سطح دسترسی عادی است.", "Standard user access.")}
        </p>
        <button
          className="btn"
          onClick={() =>
            api()
              .OpenTool("resources")
              .catch((e) => notify(String(e)))
          }
        >
          Resource Monitor <ExternalLink />
        </button>
      </section>
      {confirm && (
        <Confirm
          t={t}
          title={action}
          description={
            <>
              {hint}
              <br />
              {t(
                "بازیابی مستقل از رابط با فایل Restore-Windows.exe ممکن است.",
                "Use Restore-Windows.exe to recover without the app interface.",
              )}
            </>
          }
          danger={false}
          close={() => ask(false)}
          action={t("ادامه", "Continue")}
          run={async () => {
            await api().RequestDefault(!own);
            ask(false);
          }}
        />
      )}
    </div>
  );
}
