import { useState } from "react";
import {
  ExternalLink,
  ShieldCheck,
  Power,
  Folder,
  AppWindow,
  Users,
  User,
  LoaderCircle,
} from "lucide-react";
import { api, type Lang, type StartupItem } from "./types";
import { Modal } from "./ui";

export function startupLabel(t: Lang, state: string) {
  switch (state) {
    case "enabled":
      return t("فعال", "Enabled");
    case "disabled":
      return t("غیرفعال", "Disabled");
    default:
      return t("نامشخص", "Unknown");
  }
}
const actionLabel = (t: Lang, enable: boolean) =>
  enable ? t("فعال کردن", "Enable") : t("غیرفعال کردن", "Disable");

function failure(t: Lang, err: unknown) {
  const msg = String(err);
  if (msg.includes("startup-changed"))
    return t(
      "این مورد از زمان انتخاب تغییر کرده است. فهرست را دوباره بررسی کنید.",
      "The entry changed. Check the refreshed list and try again.",
    );
  if (msg.includes("startup-denied"))
    return t(
      "ویندوز اجازهٔ تغییر این مورد را نداد. مجوزهای حساب یا سیاست سیستم را بررسی کنید.",
      "Windows denied access. Check account permissions or system policy.",
    );
  if (msg.includes("startup-verify"))
    return t(
      "وضعیت جدید تأیید نشد. مقدار فعلی را در تنظیمات ویندوز بررسی کنید.",
      "The new state could not be verified. Check Windows settings.",
    );
  if (msg.includes("startup-helper") || msg.includes("startup-unsupported"))
    return t(
      "رصد نمی‌تواند این مورد را تغییر دهد. از تنظیمات ویندوز استفاده کنید.",
      "Rasad could not update this entry. Try Windows settings.",
    );
  return (
    t("تغییر وضعیت انجام نشد. ", "Could not change startup status. ") + msg
  );
}

export function StartupRow({
  t,
  item,
  onSelect,
  openWindows,
}: {
  t: Lang;
  item: StartupItem;
  onSelect: (item: StartupItem) => void;
  openWindows: () => void;
}) {
  const enable = item.State === "disabled";
  const supported = item.Revision && (enable || item.State === "enabled");
  const shared = item.Scope === "all";
  const Symbol = item.Source === "Startup" ? Folder : AppWindow;
  const Scope = shared ? Users : User;
  const scopeLabel = shared
    ? t("همهٔ کاربران", "All users")
    : t("حساب من", "My account");
  const label = actionLabel(t, enable);
  return (
    <tr>
      <td>
        <div className="autorun-app">
          <span className={item.Source === "Startup" ? "folder" : ""}>
            <Symbol size={18} />
          </span>
          <div>
            <bdi title={item.Name}>{item.Name}</bdi>
            <small dir="ltr" title={item.Command}>
              {item.Command}
            </small>
          </div>
        </div>
      </td>
      <td>
        <bdi dir="ltr">{item.Source}</bdi>
      </td>
      <td>
        <span className="autorun-scope" title={scopeLabel}>
          <Scope size={15} />
          {scopeLabel}
        </span>
      </td>
      <td>
        <span className={"autorun-state " + item.State}>
          <i />
          {startupLabel(t, item.State)}
        </span>
      </td>
      <td>
        {supported ? (
          <button
            className={"btn autorun-change" + (enable ? " activate" : "")}
            onClick={() => onSelect(item)}
            aria-label={label + " · " + item.Name}
            title={
              item.NeedsAdmin
                ? t(
                    "نیاز به تأیید مدیر سیستم",
                    "Requires administrator approval",
                  )
                : label
            }
          >
            {item.NeedsAdmin ? <ShieldCheck /> : <Power />}
            {label}
          </button>
        ) : (
          <button
            className="btn autorun-change"
            onClick={openWindows}
            title={t(
              "وضعیت این مورد قابل تشخیص نیست. در ویندوز بررسی کنید.",
              "Unknown entry format. Review it in Windows.",
            )}
          >
            {t("ویندوز", "Windows")}
            <ExternalLink />
          </button>
        )}
      </td>
    </tr>
  );
}

export function StartupDialog({
  t,
  item,
  close,
  refresh,
  notify,
  openWindows,
}: {
  t: Lang;
  item: StartupItem;
  close: () => void;
  refresh: () => void;
  notify: (msg: string) => void;
  openWindows: () => void;
}) {
  const enable = item.State === "disabled";
  const title = enable
    ? t("فعال کردن اجرای خودکار", "Enable at sign-in")
    : t("غیرفعال کردن اجرای خودکار", "Disable at sign-in");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function apply() {
    if (pending) return;
    setPending(true);
    try {
      await api().ChangeStartup(item.Revision, enable);
      close();
      notify(
        item.Name + " · " + startupLabel(t, enable ? "enabled" : "disabled"),
      );
    } catch (e) {
      if (String(e).includes("startup-cancel")) {
        close();
        return;
      }
      setError(failure(t, e));
    } finally {
      refresh();
      setPending(false);
    }
  }
  return (
    <Modal
      label={title}
      close={() => {
        if (!pending) close();
      }}
    >
      <h2>
        <Power className="accent" />
        {title}
      </h2>
      <div className="autorun-details">
        <strong>
          <bdi>{item.Name}</bdi>
        </strong>
        <small>
          {item.Scope === "all"
            ? t("همهٔ کاربران", "All users")
            : t("حساب من", "My account")}{" "}
          · <bdi>{item.Source}</bdi>
        </small>
        <bdi dir="ltr">{item.Command}</bdi>
      </div>
      {!error ? (
        <>
          <p>
            {enable
              ? t(
                  "از ورود بعدی، این مورد به‌طور خودکار اجرا می‌شود.",
                  "This entry will run automatically at the next sign-in.",
                )
              : t(
                  "از ورود بعدی، این مورد خودکار اجرا نمی‌شود. برنامه‌ای که اکنون باز است به کار خود ادامه می‌دهد.",
                  "This entry will no longer start automatically at sign-in. Any running instance will stay open.",
                )}
          </p>
          {item.NeedsAdmin && (
            <p className="autorun-admin">
              <ShieldCheck size={18} />
              {t(
                "این تغییر برای همهٔ کاربران است و تأیید مدیر سیستم را لازم دارد.",
                "This change affects all users and requires administrator approval.",
              )}
            </p>
          )}
        </>
      ) : (
        <p className="red" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button className="btn" disabled={pending} onClick={close}>
          {error ? t("بستن", "Close") : t("لغو", "Cancel")}
        </button>
        {error ? (
          <button
            className="btn"
            onClick={() => {
              close();
              openWindows();
            }}
          >
            {t("مدیریت در ویندوز", "Manage in Windows")}
            <ExternalLink />
          </button>
        ) : (
          <button className="btn primary" disabled={pending} onClick={apply}>
            {pending ? (
              <LoaderCircle className="spin" />
            ) : item.NeedsAdmin ? (
              <ShieldCheck />
            ) : (
              <Power />
            )}
            {actionLabel(t, enable)}
          </button>
        )}
      </div>
    </Modal>
  );
}
