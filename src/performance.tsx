import { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Graph, meta, Meter, format } from "./ui";
import {
  size,
  type Sample,
  type Point,
  type Metric,
  type Machine,
  type Lang,
} from "./types";
export function Performance({
  t,
  s,
  data,
  metric: k,
  info,
}: {
  t: Lang;
  s: Sample;
  data: Point[];
  metric: Metric;
  info?: Machine;
}) {
  const [span, setSpan] = useState(60000);
  const series = data.filter((x) => x.At >= s.At - span && x[k] >= 0);
  const avg = series.reduce((acc, v) => acc + v[k], 0) / series.length;
  const { icon: Icon, label } = meta(t)[k];
  const infoText = {
    cpu: info?.CPU,
    ram: size(s.Total),
    gpu: info?.GPU,
    disk: t("دیسک‌های فیزیکی", "Physical disks"),
    net: s.Links.map((v) => v.Name).join(" · "),
  };
  const read = t("خواندن", "Read"),
    write = t("نوشتن", "Write");
  const up = t("ارسال", "Upload"),
    down = t("دریافت", "Download");
  const stats: Record<Metric, [string, string][]> = {
    cpu: [
      [t("پردازندهٔ منطقی", "Logical CPUs"), String(s.Cores.length)],
      [t("پردازش‌ها", "Processes"), String(s.Processes.length)],
      [
        t("رشته‌ها", "Threads"),
        String(s.Processes.reduce((v, p) => v + p.Threads, 0)),
      ],
    ],
    ram: [
      [t("در حال استفاده", "In use"), size(s.Total - s.Available)],
      [t("در دسترس", "Available"), size(s.Available)],
      [t("حافظهٔ تعهدشده", "Committed"), size(s.Commit) + " / " + size(s.Limit)],
    ],
    disk: [
      [read, size(s.Read, true)],
      [write, size(s.Write, true)],
    ],
    net: [
      [down, size(s.Down, true)],
      [up, size(s.Up, true)],
    ],
    gpu: [
      [
        t("معیار مصرف", "Utilization"),
        t("پرمصرف‌ترین موتور", "Busiest engine"),
      ],
    ],
  };
  return (
    <div className={"panel scroll perf " + k}>
      <div className="perfhead">
        <h2>
          <Icon />
          {label}
        </h2>
        <bdi>{infoText[k]}</bdi>
        <div className="segment">
          {[60, 180, 300].map((v) => (
            <button
              className={v * 1000 === span ? "chosen" : ""}
              key={v}
              onClick={() => setSpan(v * 1000)}
            >
              {v / 60} {t("دقیقه", "min")}
            </button>
          ))}
        </div>
      </div>
      {series.length ? (
        <>
          <Graph large data={data} k={k} span={span} />
          <div className="axis" dir="ltr">
            <span>−{span / 1000}s</span>
            <span>{t("اکنون", "Now")}</span>
          </div>
        </>
      ) : (
        <p>
          {t(
            "داده‌ای از شمارندهٔ ویندوز دریافت نشده است.",
            "Waiting for a supported Windows performance counter.",
          )}
        </p>
      )}
      <div className="stats">
        {[
          ...stats[k],
          ...[
            [t("میانگین", "Average"), series.length ? format(avg, k) : "—"],
            [
              t("بیشینه", "Peak"),
              series.length
                ? format(Math.max(...series.map((x) => x[k])), k)
                : "—",
            ],
          ],
        ].map(([a, b]) => (
          <div key={a}>
            <small>{a}</small>
            <bdi>{b}</bdi>
          </div>
        ))}
      </div>
      {k === "cpu" && (
        <div className="cores">
          {s.Cores.map((v, i) => (
            <div key={i}>
              <div dir="ltr">
                CPU {i}
                <b>{v.toFixed(1)}%</b>
              </div>
              <Meter value={v} color="cpu" />
            </div>
          ))}
        </div>
      )}
      {k === "disk" &&
        info?.Drives.map((d) => (
          <div key={d.Name} className="device">
            <bdi>{d.Name}</bdi>
            <Meter value={(1 - d.Free / d.Size) * 100} color="disk" />
            <bdi>
              {size(d.Size - d.Free)} / {size(d.Size)}
            </bdi>
          </div>
        ))}
      {k === "net" &&
        s.Links.map((l, i) => (
          <div key={i} className="device">
            <bdi>{l.Name}</bdi>
            <span>
              <ArrowDown />
              {size(l.Down, true)}
            </span>
            <span>
              <ArrowUp />
              {size(l.Up, true)}
            </span>
          </div>
        ))}
      {k === "ram" && (
        <div className="device">
          <bdi>RAM</bdi>
          <Meter value={100 * (1 - s.Available / s.Total)} color="ram" />
          <bdi>
            {size(s.Total - s.Available)} / {size(s.Total)}
          </bdi>
        </div>
      )}
    </div>
  );
}
