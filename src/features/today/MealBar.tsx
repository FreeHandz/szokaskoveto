import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { useDate } from "../../app/DateContext";
import { getDb } from "../../db/db";
import {
  MEAL_LABELS,
  MEAL_RATING_LABELS,
  MEAL_TAGS,
  rateMeal,
  removeMeal,
  updateMeal,
} from "../../db/journal";
import {
  MEAL_CUSTOM_TAGS_KEY,
  customTagId,
  mealTagLabel,
} from "../../db/meals";
import { setSetting } from "../../db/repo";
import type { MealKind, MealLog, MealRating } from "../../db/types";
import { useSetting } from "../../ui/hooks";
import { formatHHmm, maskClock, parseClockInput } from "../../lib/day";
import { Modal } from "../../ui/Modal";
import { useToast } from "../../ui/Toast";

const MAIN: MealKind[] = ["breakfast", "lunch", "dinner"];
const RATINGS: MealRating[] = ["good", "ok", "poor", "skipped"];

function nowHHmm(): string {
  const d = new Date();
  return formatHHmm(d.getHours() * 60 + d.getMinutes());
}

function describe(m: MealLog): string {
  return [MEAL_RATING_LABELS[m.rating].toLowerCase(), m.time]
    .filter(Boolean)
    .join(" · ");
}

/** Étkezések egy-két koppintással: értékelés a célokhoz képest, időpont automatikusan, opcionális címkék. */
export function MealBar() {
  const { selectedDate, isToday } = useDate();
  const toast = useToast();
  const meals =
    useLiveQuery(
      async () =>
        (
          await getDb()
            .journalEntries.where("[date+kind]")
            .equals([selectedDate, "evening"])
            .first()
        )?.meals ?? [],
      [selectedDate],
    ) ?? [];
  /** A nyitott étkezés: fajta és (meglévőnél / már értékelt nasinál) azonosító. */
  const [open, setOpen] = useState<{ kind: MealKind; id?: string } | null>(
    null,
  );
  const [timeText, setTimeText] = useState("");
  const customTags = useSetting<string[]>(MEAL_CUSTOM_TAGS_KEY, []);
  const [newTag, setNewTag] = useState("");
  const [editTags, setEditTags] = useState(false);

  const current = open
    ? open.id
      ? meals.find((m) => m.id === open.id)
      : open.kind !== "snack"
        ? meals.find((m) => m.kind === open.kind)
        : undefined
    : undefined;
  useEffect(
    () => setTimeText(current?.time ?? ""),
    [current?.id, current?.time],
  );

  const snacks = meals.filter((m) => m.kind === "snack");

  const rate = async (rating: MealRating) => {
    if (!open) return;
    const id = await rateMeal(
      selectedDate,
      open.kind,
      rating,
      isToday ? nowHHmm() : null,
      current?.id,
    );
    setOpen({ kind: open.kind, id });
    if (rating === "skipped") {
      setOpen(null);
      toast.show(`${MEAL_LABELS[open.kind]}: kimaradt`);
    }
  };

  const saveTime = async () => {
    if (!current) return;
    if (!timeText.trim())
      return updateMeal(selectedDate, current.id, { time: null });
    const m = parseClockInput(timeText);
    if (m === null)
      return toast.show("Az időpontot ÓÓ:PP formában add meg.", {
        tone: "error",
      });
    await updateMeal(selectedDate, current.id, { time: formatHHmm(m) });
  };

  const toggleTag = (tag: string) => {
    if (!current) return;
    const tags = current.tags.includes(tag)
      ? current.tags.filter((t) => t !== tag)
      : [...current.tags, tag];
    void updateMeal(selectedDate, current.id, { tags });
  };

  const addCustomTag = async () => {
    const name = newTag.trim().replace(/\s+/g, " ");
    if (!name || !current) return;
    const builtin = MEAL_TAGS.find(
      ([, l]) => l.toLowerCase() === name.toLowerCase(),
    );
    const existing = customTags.find(
      (l) => l.toLowerCase() === name.toLowerCase(),
    );
    if (!builtin && !existing)
      await setSetting(MEAL_CUSTOM_TAGS_KEY, [...customTags, name]);
    const id = builtin ? builtin[0] : customTagId(existing ?? name);
    if (!current.tags.includes(id))
      await updateMeal(selectedDate, current.id, { tags: [...current.tags, id] });
    setNewTag("");
  };

  const removeCustomTag = async (label: string) => {
    await setSetting(
      MEAL_CUSTOM_TAGS_KEY,
      customTags.filter((l) => l !== label),
    );
    toast.show(
      `„${label}” címke eltávolítva; a korábbi bejegyzésekben megmarad.`,
    );
  };

  const close = () => {
    setOpen(null);
    setEditTags(false);
    setNewTag("");
  };

  return (
    <section className="meal-bar" aria-label="Étkezések">
      <div className="meal-buttons">
        {MAIN.map((k) => {
          const m = meals.find((x) => x.kind === k);
          return (
            <button
              key={k}
              type="button"
              className={`meal-btn ${m ? `rated rating-${m.rating}` : ""}`}
              aria-label={`${MEAL_LABELS[k]}: ${m ? describe(m) : "nincs megadva"}`}
              onClick={() => setOpen({ kind: k })}
            >
              <span className="meal-name">{MEAL_LABELS[k]}</span>
              <span className="meal-sub">{m ? describe(m) : "–"}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`meal-btn ${snacks.length ? "rated" : ""}`}
          aria-label={`Nasi: ${snacks.length ? `${snacks.length} alkalom` : "nincs"}; új hozzáadása`}
          onClick={() => setOpen({ kind: "snack" })}
        >
          <span className="meal-name">Nasi</span>
          <span className="meal-sub">
            {snacks.length ? `${snacks.length}× · +` : "+"}
          </span>
        </button>
      </div>
      {snacks.length > 0 && (
        <div className="chips meal-snacks">
          {snacks.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`chip rating-${s.rating}`}
              onClick={() => setOpen({ kind: "snack", id: s.id })}
            >
              Nasi {describe(s)}
              {s.tags.length
                ? ` · ${s.tags.map((t) => mealTagLabel(t)).join(", ")}`
                : ""}
            </button>
          ))}
        </div>
      )}

      <Modal
        title={
          open
            ? open.kind === "snack" && !current
              ? "Új nasi"
              : MEAL_LABELS[open.kind]
            : ""
        }
        open={!!open}
        onClose={close}
        actions={
          <>
            {current && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={async () => {
                  await removeMeal(selectedDate, current.id);
                  close();
                }}
              >
                Törlés
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={close}
            >
              Kész
            </button>
          </>
        }
      >
        {open && (
          <>
            <p className="muted small">Mennyire illett a céljaidhoz?</p>
            <div
              className="segmented meal-ratings"
              role="radiogroup"
              aria-label="Értékelés"
            >
              {RATINGS.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={current?.rating === r}
                  className={current?.rating === r ? "active" : ""}
                  onClick={() => void rate(r)}
                >
                  {MEAL_RATING_LABELS[r]}
                </button>
              ))}
            </div>
            {current && current.rating !== "skipped" && (
              <>
                <fieldset className="chip-field">
                  <legend>Milyen volt? (nem kötelező)</legend>
                  <div className="chips">
                    {MEAL_TAGS.map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className={`chip ${current.tags.includes(id) ? "on" : ""}`}
                        aria-pressed={current.tags.includes(id)}
                        onClick={() => toggleTag(id)}
                      >
                        {label}
                      </button>
                    ))}
                    {customTags.map((label) => {
                      const id = customTagId(label);
                      return editTags ? (
                        <button
                          key={id}
                          type="button"
                          className="chip chip-remove"
                          aria-label={`${label} címke eltávolítása`}
                          onClick={() => void removeCustomTag(label)}
                        >
                          {label} ×
                        </button>
                      ) : (
                        <button
                          key={id}
                          type="button"
                          className={`chip ${current.tags.includes(id) ? "on" : ""}`}
                          aria-pressed={current.tags.includes(id)}
                          onClick={() => toggleTag(id)}
                        >
                          {label}
                        </button>
                      );
                    })}
                    {!editTags && (
                      <input
                        className="chip-input"
                        type="text"
                        value={newTag}
                        placeholder="+ saját"
                        aria-label="Saját címke hozzáadása"
                        maxLength={30}
                        enterKeyHint="done"
                        onChange={(e) => setNewTag(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void addCustomTag();
                          }
                        }}
                      />
                    )}
                    {!editTags && newTag.trim() && (
                      <button
                        type="button"
                        className="chip on"
                        onClick={() => void addCustomTag()}
                      >
                        Hozzáad
                      </button>
                    )}
                  </div>
                  {customTags.length > 0 && (
                    <button
                      type="button"
                      className="link-btn small"
                      onClick={() => setEditTags((v) => !v)}
                    >
                      {editTags ? "Kész a szerkesztéssel" : "Saját címkék szerkesztése"}
                    </button>
                  )}
                </fieldset>
                <label className="field-col narrow-field">
                  <span>Időpont</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="ÓÓ:PP"
                    value={timeText}
                    onChange={(e) => setTimeText(maskClock(e.target.value))}
                    onBlur={() => void saveTime()}
                  />
                </label>
              </>
            )}
            {!current && !isToday && (
              <p className="muted small">
                Pótlásnál az időpontot az értékelés után kézzel adhatod meg.
              </p>
            )}
          </>
        )}
      </Modal>
    </section>
  );
}
