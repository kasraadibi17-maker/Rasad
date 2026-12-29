import {
  useEffect,
  useRef,
  useState,
  useId,
  type ReactNode,
  type CSSProperties,
  type ComponentProps,
} from "react";
import {
  Cpu,
  MemoryStick,
  Microchip,
  HardDrive,
  Wifi,
  X,
  SearchX,
  MonitorCog,
  AppWindow,
  Boxes,
  LoaderCircle,
} from "lucide-react";
import {
  api,
  key,
  size,
  type Proc,
  type Point,
  type Lang,
  type Metric,
} from "./types";
export function Button({
  label,
  children,
  className = "",
  ...rest
}: ComponentProps<"button"> & { label: string }) {
  return (
    <button
      title={label}
      aria-label={label}
      className={"icon " + className}
      {...rest}
    >
      {children}
    </button>
  );
}
export function Mark() {
  return (
    <svg
      className="mark"
      width="38"
      height="38"
      viewBox="0 0 40 40"
      fill="none"
    >
      <rect x="1" y="1" width="38" height="38" rx="12" fill="currentColor" />
      <g stroke="#0a2222" strokeWidth="2.65" strokeLinecap="round">
        <path d="M31.8 17.4A12.2 12.2 0 1 1 22.6 8.2" />
        <path d="M26.9 20a6.9 6.9 0 1 1-6.9-6.9" />
        <path d="m20 20 9.8-9.8" />
      </g>
      <circle cx="20" cy="20" r="2.35" fill="#0a2222" />
    </svg>
  );
}
const cached = new Map<string, Promise<string>>();
export function AppIcon({ p }: { p: Proc }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [src, set] = useState("");
  useEffect(() => {
    let alive = true;
    const el = ref.current!;
    const obs = new IntersectionObserver(([x]) => {
      if (!x.isIntersecting) return;
      obs.disconnect();
      const id = key(p);
      if (!cached.has(id)) {
        if (cached.size >= 900) cached.delete(cached.keys().next().value!);
        cached.set(
          id,
          api()
            .Icon(p.PID, p.Stamp)
            .catch(() => ""),
        );
      }
      cached.get(id)!.then((v) => {
        if (alive) set(v);
      });
    });
    obs.observe(el);
    return () => {
      alive = false;
      obs.disconnect();
    };
  }, [p.PID, p.Stamp]);
  const Fallback =
    p.Kind === "system" ? MonitorCog : p.Kind === "apps" ? AppWindow : Boxes;
  return (
    <span ref={ref} className={"appicon " + p.Kind}>
      {src ? <img src={src} alt="" /> : <Fallback size={17} />}
    </span>
  );
}

export function Empty({
  children,
  loading = false,
}: {
  children: ReactNode;
  loading?: boolean;
}) {
  return (
    <div className="empty">
      {loading ? <LoaderCircle className="spin" /> : <SearchX />}
      {children}
    </div>
  );
}
export function Modal({
  close,
  children,
  label,
}: {
  close: () => void;
  children: ReactNode;
  label: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal">
        <Button label="×" onClick={close} className="close">
          <X />
        </Button>
        {children}
      </div>
    </dialog>
  );
}

export const metrics: Metric[] = ["cpu", "ram", "gpu", "disk", "net"];
export const meta = (t: Lang) => ({
  cpu: { label: t("پردازنده", "CPU"), icon: Cpu },
  ram: { label: t("حافظه", "Memory"), icon: MemoryStick },
  gpu: { label: t("گرافیک", "GPU"), icon: Microchip },
  disk: { label: t("دیسک", "Disk"), icon: HardDrive },
  net: { label: t("شبکه", "Network"), icon: Wifi },
});
export function format(v: number, k: Metric) {
  if (v < 0) return "—";
  return k === "disk" || k === "net" ? size(v, true) : v.toFixed(1) + " %";
}
export function Graph({
  data,
  k,
  large = false,
  span,
}: {
  data: Point[];
  k: Metric;
  large?: boolean;
  span: number;
}) {
  const id = "g" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const [cursor, set] = useState<number>();
  const maxT = data.at(-1)?.At || 0;
  const list = data.filter((d) => d.At >= maxT - span && d[k] >= 0);
  const peak = Math.max(1, ...list.map((d) => d[k]));
  const h = large ? 200 : 65;
  const max =
    k === "disk" || k === "net"
      ? peak * 1.12
      : large
        ? 100
        : Math.min(100, Math.max(peak * 1.24, 10));
  const xy = list.map((d) => [
    1000 * (1 - (maxT - d.At) / span),
    h - 2 - ((h - 5) * d[k]) / max,
  ]);
  const line = xy
    .map(([x, y], i) => (i ? "L" : "M") + x.toFixed(2) + " " + y.toFixed(2))
    .join("");
  const i =
    cursor === undefined || !xy.length
      ? -1
      : xy.reduce(
          (best, [x], i) =>
            Math.abs(cursor - x) < Math.abs(cursor - xy[best][0]) ? i : best,
          0,
        );
  return (
    <div
      dir="ltr"
      className={"graph" + (large ? " large" : "")}
      onMouseMove={
        large
          ? (e) => {
              const box = e.currentTarget.getBoundingClientRect();
              set(((e.clientX - box.left) * 1000) / box.width);
            }
          : undefined
      }
      onMouseLeave={() => set(undefined)}
    >
      <svg
        width="100%"
        height="100%"
        preserveAspectRatio="none"
        viewBox={"0 0 1000 " + h}
      >
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".33" />
            <stop offset="100%" stopColor="currentColor" stopOpacity=".02" />
          </linearGradient>
        </defs>
        {large &&
          [0, 1, 2, 3, 4].map((y) => (
            <path
              key={y}
              d={"M0 " + (y * 48 + 3) + "H1000"}
              stroke="var(--line2)"
              strokeDasharray="4 5"
            />
          ))}
        {xy.length > 0 && (
          <>
            <path
              d={line + "V" + h + "H" + xy[0][0] + "Z"}
              fill={"url(#" + id + ")"}
            />
            <path
              d={line}
              fill="none"
              stroke="currentColor"
              vectorEffect="non-scaling-stroke"
              strokeWidth={large ? 2.3 : 1.75}
              strokeLinejoin="round"
            />
          </>
        )}
      </svg>
      {i >= 0 && (
        <div className="cursor" style={{ left: xy[i][0] / 10 + "%" }}>
          <span style={{ top: (xy[i][1] / h) * 100 + "%" }} />
          <b style={xy[i][0] > 600 ? { right: 7 } : { left: 7 }}>
            {new Date(list[i].At).toLocaleTimeString("en-GB")} ·{" "}
            {format(list[i][k], k)}
          </b>
        </div>
      )}
    </div>
  );
}
export function Cards({
  t,
  data,
  active,
  choose,
  span,
}: {
  t: Lang;
  data: Point[];
  active?: Metric;
  choose: (k: Metric) => void;
  span: number;
}) {
  const now = data.at(-1);
  return (
    <div className="cards">
      {metrics.map((k) => {
        const { icon: Icon, label } = meta(t)[k];
        const [value, unit] = format(now?.[k] ?? -1, k).split(" ");
        return (
          <button
            key={k}
            className={"card " + k + (k === active ? " active" : "")}
            onClick={() => choose(k)}
          >
            <div>
              <Icon size={17} />
              {label}
            </div>
            <strong dir="ltr">
              {value}
              <small>{unit}</small>
            </strong>
            <Graph data={data} k={k} span={span} />
          </button>
        );
      })}
    </div>
  );
}
export function Meter({ value, color }: { value: number; color: string }) {
  return (
    <span className={"meter " + color}>
      <i
        style={
          { width: Math.min(100, Math.max(value, 0)) + "%" } as CSSProperties
        }
      />
    </span>
  );
}
