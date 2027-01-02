import { useState } from "react";
import { Download } from "lucide-react";
import { encodeBackup } from "@/features/data/backup";
import type { AccountViews } from "../shared/features/sync/account";
import type { Data } from "@/features/workspace/model";
import { changedSince, counts } from "../changed-since";
import { exportFile } from "../export";
import { IconButton } from "../parts/icon-button";
import { numerals } from "../text";
import { Sheet } from "./sheet";
import type { ComponentProps } from "react";

const most = 5;

// Neither side is offered as the better one, and there is no way past the choice.
export function Conflict({ t, base, local, remote, resolve }: ComponentProps<AccountViews["Conflict"]>) {
  const [told, tell] = useState("");
  const locale = local.language ?? "en";
  const side = (choice: "local" | "server", title: string, data: Data, other: Data) => {
    const changes = changedSince(data, base ?? other, !!base, locale);
    return (
      <section className="version" aria-label={title}>
        <b>{title}</b>
        <div className="cap num">{numerals(counts(data, t), locale)}</div>
        <ul>
          {changes.slice(0, most).map(({ name, note }, index) => {
            const text = name ? `${name}${t(",", "،")} ${note}` : note;
            return <li key={index} title={text}>{name ? <><bdi>{name}</bdi><span>{t(",", "،")} {note}</span></> : <span>{note}</span>}</li>;
          })}
          {changes.length > most ? <li className="sub">{numerals(t(`and ${changes.length - most} more`, `و${changes.length - most} كمان`), locale)}</li> : null}
          {changes.length ? null : <li className="sub">{t("No changes you would see", "مفيش تغييرات ظاهرة")}</li>}
        </ul>
        <div className="row">
          <button type="button" className="btn" onClick={() => resolve(choice)}>{t("Use this version", "استخدم النسخة دي")}</button>
          <IconButton label={`${t("Download", "نزّل")} · ${title}`} onClick={() => void exportFile(`olivepace-${choice}.json`, encodeBackup(data), t, tell)}>
            <Download className="i" />
          </IconButton>
          <span className="sp" />
        </div>
      </section>
    );
  };
  return (
    <Sheet title={t("Another device changed your workspace", "جهاز تاني عدّل بياناتك")} width={580} dismissible={false} calm close={() => undefined}>
      <div className="versions">
        <p className="sub">{t("Both versions are kept until you choose. You can download either one first.", "النسختين موجودين لحد ما تختار. نزّل اللي محتاجه قبل الاستبدال.")}</p>
        <div>
          {side("local", t("This device", "الجهاز ده"), local, remote)}
          {side("server", t("Your other device", "جهازك التاني"), remote, local)}
        </div>
        <p role="status" className={told ? "cap" : "spoken"}>{told}</p>
      </div>
    </Sheet>
  );
}
