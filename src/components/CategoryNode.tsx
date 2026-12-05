import { useState } from "react";
import type { CSSProperties } from "react";
import type { Category, Entry } from "../types";
import { convert } from "../lib/exchangeRates";
import { categoryColorVar } from "../lib/colors";
import { formatAmount } from "../lib/format";
import { flattenTree, getChildren, getSubtreeIds } from "../lib/categoryTree";
import { groupEntriesForSplit } from "../lib/autoGroup";
import { CategoryBreakdown } from "./CategoryBreakdown";

interface DayGroup {
  key: string;
  label: string;
  total: number;
  entries: Entry[];
}

interface MonthGroup {
  key: string;
  label: string;
  total: number;
  days: DayGroup[];
}

function groupEntriesByDate(
  entries: Entry[],
  displayCurrency: string,
  rates: Record<string, number> | null,
): MonthGroup[] {
  const sorted = [...entries].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name, "ru"),
  );
  const months: MonthGroup[] = [];
  for (const entry of sorted) {
    const dayKey = entry.createdAt.slice(0, 10);
    const monthKey = dayKey.slice(0, 7);
    const amount = convert(entry.amount, entry.currency, displayCurrency, rates ?? {});
    let month = months.find((item) => item.key === monthKey);
    if (!month) {
      month = { key: monthKey, label: formatMonthLabel(monthKey), total: 0, days: [] };
      months.push(month);
    }
    month.total += amount;
    let day = month.days.find((item) => item.key === dayKey);
    if (!day) {
      day = { key: dayKey, label: formatDayLabel(dayKey), total: 0, entries: [] };
      month.days.push(day);
    }
    day.total += amount;
    day.entries.push(entry);
  }
  return months;
}

function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  const formatted = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
  const cleaned = formatted.replace(/\s*г\./g, "").trim();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function formatDayLabel(dayKey: string): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

interface Props {
  category: Category;
  categories: Category[];
  entries: Entry[];
  displayCurrency: string;
  rates: Record<string, number> | null;
  orderedIds: string[];
  depth: number;
  onDeleteEntry: (id: string) => void;
  onUpdateEntry: (id: string, updates: Partial<Omit<Entry, "id">>) => void;
  onDeleteCategory: (id: string) => void;
  onAddCategory: (name: string, parentId: string | null) => Category;
  onEditCategory: (id: string, name: string) => void;
  onToggleBanned: (id: string) => void;
  onSplitIntoSubcategories: (categoryId: string) => void;
  onMoveCategory: (categoryId: string, newParentId: string | null) => void;
  onMoveEntriesToCategory: (entryIds: string[], targetCategoryId: string) => void;
}

export function CategoryNode({
  category,
  categories,
  entries,
  displayCurrency,
  rates,
  orderedIds,
  depth,
  onDeleteEntry,
  onUpdateEntry,
  onDeleteCategory,
  onAddCategory,
  onEditCategory,
  onToggleBanned,
  onSplitIntoSubcategories,
  onMoveCategory,
  onMoveEntriesToCategory,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(category.name);
  const [isAddingChild, setIsAddingChild] = useState(false);
  const [childName, setChildName] = useState("");
  const [selectedEntryIds, setSelectedEntryIds] = useState<Set<string>>(new Set());
  const [newGroupName, setNewGroupName] = useState("");
  const [moveTargetId, setMoveTargetId] = useState("");
  const [editingEntryDateId, setEditingEntryDateId] = useState<string | null>(null);
  const [entryDateDraft, setEntryDateDraft] = useState("");

  const children = getChildren(categories, category.id);
  const subtreeIds = new Set(getSubtreeIds(categories, category.id));

  const ownEntries = entries
    .filter((e) => e.categoryId === category.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const subtreeEntries = entries.filter((e) => subtreeIds.has(e.categoryId));
  const total = subtreeEntries.reduce(
    (sum, e) => sum + convert(e.amount, e.currency, displayCurrency, rates ?? {}),
    0,
  );
  const color = categoryColorVar(category.id, orderedIds);
  const splitGroups = groupEntriesForSplit(ownEntries);
  const dateGroups = groupEntriesByDate(ownEntries, displayCurrency, rates);
  const showDateGroups = ownEntries.length >= 2;

  /** Everywhere this category could move to without creating a cycle: the whole tree minus its own subtree. */
  const reparentTargets = flattenTree(categories).filter((t) => !subtreeIds.has(t.category.id));
  /** Existing subcategories the currently selected entries could be grouped into. */
  const groupTargets = flattenTree(categories).filter((t) => t.category.id !== category.id);

  function commitRename() {
    const trimmed = nameDraft.trim();
    if (trimmed && trimmed !== category.name) onEditCategory(category.id, trimmed);
    setIsEditingName(false);
    setNameDraft(trimmed || category.name);
  }

  function cancelRename() {
    setNameDraft(category.name);
    setIsEditingName(false);
  }

  function submitChild(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = childName.trim();
    if (!trimmed) return;
    onAddCategory(trimmed, category.id);
    setChildName("");
    setIsAddingChild(false);
    setIsOpen(true);
  }

  function handleDelete() {
    const descendantCount = subtreeIds.size - 1;
    const message =
      descendantCount > 0
        ? `Удалить категорию «${category.name}» вместе с ${descendantCount} подкатегориями и всеми тратами?`
        : `Удалить категорию «${category.name}» вместе со всеми тратами?`;
    if (confirm(message)) onDeleteCategory(category.id);
  }

  function handleSplit() {
    const lines = splitGroups.map((g) => `• ${g.label} (${g.entries.length})`).join("\n");
    const groupedCount = splitGroups.reduce((sum, g) => sum + g.entries.length, 0);
    const rest = ownEntries.length - groupedCount;
    const restNote = rest > 0 ? `\n\nОстальные ${rest} трат(ы) останутся в «${category.name}» без изменений.` : "";
    const message = `Будут созданы подкатегории:\n${lines}${restNote}\n\nПродолжить?`;
    if (confirm(message)) onSplitIntoSubcategories(category.id);
  }

  function toggleEntrySelected(id: string) {
    setSelectedEntryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function clearSelection() {
    setSelectedEntryIds(new Set());
    setNewGroupName("");
    setMoveTargetId("");
  }

  function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed || selectedEntryIds.size === 0) return;
    const newCategory = onAddCategory(trimmed, category.id);
    onMoveEntriesToCategory([...selectedEntryIds], newCategory.id);
    clearSelection();
    setIsOpen(true);
  }

  function handleMoveToExisting() {
    if (!moveTargetId || selectedEntryIds.size === 0) return;
    onMoveEntriesToCategory([...selectedEntryIds], moveTargetId);
    clearSelection();
  }

  function startEditingEntryDate(entry: Entry) {
    setEditingEntryDateId(entry.id);
    setEntryDateDraft(entry.createdAt.slice(0, 10));
  }

  function saveEntryDate(entryId: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDateDraft)) return;
    onUpdateEntry(entryId, { createdAt: `${entryDateDraft}T12:00:00.000Z` });
    setEditingEntryDateId(null);
  }

  function renderEntry(entry: Entry) {
    const converted = convert(entry.amount, entry.currency, displayCurrency, rates ?? {});
    const showConverted = entry.currency !== displayCurrency;
    const checked = selectedEntryIds.has(entry.id);
    return (
      <div className={`entry-row${checked ? " is-selected" : ""}`} key={entry.id}>
        <input
          type="checkbox"
          className="entry-checkbox"
          aria-label={`Выбрать «${entry.name}»`}
          checked={checked}
          onChange={() => toggleEntrySelected(entry.id)}
        />
        <span className="entry-name">{entry.name}</span>
        {editingEntryDateId === entry.id ? (
          <span className="entry-date-editor">
            <input
              className="input entry-date-input"
              type="date"
              aria-label={`Дата траты «${entry.name}»`}
              value={entryDateDraft}
              onChange={(e) => setEntryDateDraft(e.target.value)}
            />
            <button type="button" className="icon-btn-sm" aria-label="Сохранить дату" onClick={() => saveEntryDate(entry.id)}>
              ✓
            </button>
            <button type="button" className="icon-btn-sm" aria-label="Отменить изменение даты" onClick={() => setEditingEntryDateId(null)}>
              ✕
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="entry-date"
            aria-label={`Изменить дату траты «${entry.name}»`}
            title="Изменить дату"
            onClick={() => startEditingEntryDate(entry)}
          >
            {new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "short", timeZone: "UTC" }).format(new Date(entry.createdAt))}
          </button>
        )}
        <span>
          <span className="entry-amount">{formatAmount(entry.amount, entry.currency)}</span>
          {showConverted && <div className="entry-converted">≈ {formatAmount(converted, displayCurrency)}</div>}
        </span>
        <button type="button" className="delete-btn" aria-label={`Удалить «${entry.name}»`} onClick={() => onDeleteEntry(entry.id)}>
          ✕
        </button>
      </div>
    );
  }

  return (
    <div className={`category-card${category.banned ? " category-card--banned" : ""}`}>
      <div className="category-card-head">
        {isEditingName ? (
          <>
            <span className="category-dot" style={{ "--accent": color } as CSSProperties} />
            <input
              className="input category-name-input"
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitRename();
                }
                if (e.key === "Escape") cancelRename();
              }}
            />
            <button type="button" className="icon-btn-sm" aria-label="Сохранить название" onClick={commitRename}>
              ✓
            </button>
            <button type="button" className="icon-btn-sm" aria-label="Отменить" onClick={cancelRename}>
              ✕
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="category-toggle"
              aria-expanded={isOpen}
              onClick={() => setIsOpen((v) => !v)}
            >
              <span className="chevron">▶</span>
              <span className="category-dot" style={{ "--accent": color } as CSSProperties} />
              <span className="name">{category.name}</span>
              {category.banned && <span className="banned-badge">ограничено</span>}
              <span className="count">{subtreeEntries.length}</span>
              <span className="total">{formatAmount(total, displayCurrency)}</span>
            </button>
            <button
              type="button"
              className={`icon-btn-sm${category.banned ? " icon-btn-sm--active" : ""}`}
              aria-label={category.banned ? "Снять ограничение" : `Ограничить «${category.name}»`}
              title={category.banned ? "Снять ограничение" : "Ограничить траты"}
              onClick={() => onToggleBanned(category.id)}
            >
              🚫
            </button>
            <button
              type="button"
              className="icon-btn-sm"
              aria-label={`Переименовать «${category.name}»`}
              onClick={() => {
                setNameDraft(category.name);
                setIsEditingName(true);
              }}
            >
              ✎
            </button>
            <button
              type="button"
              className="icon-btn-sm category-delete-btn"
              aria-label={`Удалить «${category.name}»`}
              title="Удалить категорию"
              onClick={handleDelete}
            >
              ✕
            </button>
          </>
        )}
      </div>

      <div className={`entry-list${isOpen ? " is-open" : ""}`}>
        <div className="entry-list-inner">
          {ownEntries.length === 0 && children.length === 0 ? (
            <div className="entry-row">
              <span className="entry-name hint">Пока нет трат в этой категории</span>
            </div>
          ) : showDateGroups ? (
            dateGroups.map((month) => (
              <div key={month.key} className="entry-month-group">
                {dateGroups.length > 1 && (
                  <div className="entry-month-heading">
                    <span>{month.label}</span>
                    <span>{formatAmount(month.total, displayCurrency)}</span>
                  </div>
                )}
                {month.days.map((day) => (
                  <div key={day.key} className="entry-date-group">
                    <div className="entry-date-heading">
                      <span>{day.label}</span>
                      <span>{formatAmount(day.total, displayCurrency)}</span>
                    </div>
                    {day.entries.map((entry) => renderEntry(entry))}
                  </div>
                ))}
              </div>
            ))
          ) : (
            ownEntries.map((entry) => renderEntry(entry))
          )}

          <CategoryBreakdown entries={ownEntries} displayCurrency={displayCurrency} rates={rates} color={color} />

          {selectedEntryIds.size > 0 && (
            <div className="selection-toolbar">
              <span className="selection-count">Выбрано: {selectedEntryIds.size}</span>
              <form className="selection-action" onSubmit={handleCreateGroup}>
                <input
                  className="input"
                  placeholder="Новая подкатегория (например «Транспорт»)"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                />
                <button type="submit" className="btn btn-sm btn-primary" disabled={!newGroupName.trim()}>
                  Сгруппировать
                </button>
              </form>
              <div className="selection-action">
                <select
                  className="select"
                  value={moveTargetId}
                  onChange={(e) => setMoveTargetId(e.target.value)}
                >
                  <option value="">— выбрать подкатегорию —</option>
                  {groupTargets.map((t) => (
                    <option key={t.category.id} value={t.category.id}>
                      {"—".repeat(t.depth)} {t.category.name}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn-sm" disabled={!moveTargetId} onClick={handleMoveToExisting}>
                  Перенести
                </button>
              </div>
              <button type="button" className="link-btn" onClick={clearSelection}>
                Отменить выбор
              </button>
            </div>
          )}

          {children.length > 0 && (
            <div className="subcategories">
              {children.map((child) => (
                <CategoryNode
                  key={child.id}
                  category={child}
                  categories={categories}
                  entries={entries}
                  displayCurrency={displayCurrency}
                  rates={rates}
                  orderedIds={orderedIds}
                  depth={depth + 1}
                  onDeleteEntry={onDeleteEntry}
                  onUpdateEntry={onUpdateEntry}
                  onDeleteCategory={onDeleteCategory}
                  onAddCategory={onAddCategory}
                  onEditCategory={onEditCategory}
                  onToggleBanned={onToggleBanned}
                  onSplitIntoSubcategories={onSplitIntoSubcategories}
                  onMoveCategory={onMoveCategory}
                  onMoveEntriesToCategory={onMoveEntriesToCategory}
                />
              ))}
            </div>
          )}

          {splitGroups.length > 0 && (
            <div className="entry-row">
              <button type="button" className="link-btn" onClick={handleSplit}>
                Разложить по подкатегориям
              </button>
            </div>
          )}

          <div className="entry-row">
            {isAddingChild ? (
              <form className="add-subcategory-form" onSubmit={submitChild}>
                <input
                  className="input"
                  autoFocus
                  placeholder="Название подкатегории"
                  value={childName}
                  onChange={(e) => setChildName(e.target.value)}
                />
                <button type="submit" className="btn btn-sm">
                  Добавить
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setIsAddingChild(false);
                    setChildName("");
                  }}
                >
                  Отмена
                </button>
              </form>
            ) : (
              <button type="button" className="link-btn" onClick={() => setIsAddingChild(true)}>
                + Подкатегория
              </button>
            )}
          </div>

          <div className="entry-row move-category-row">
            <label className="hint" htmlFor={`move-cat-${category.id}`}>
              Переместить категорию в:
            </label>
            <select
              id={`move-cat-${category.id}`}
              className="select"
              value={category.parentId ?? ""}
              onChange={(e) => onMoveCategory(category.id, e.target.value || null)}
            >
              <option value="">— Корень —</option>
              {reparentTargets.map((t) => (
                <option key={t.category.id} value={t.category.id}>
                  {"—".repeat(t.depth)} {t.category.name}
                </option>
              ))}
            </select>
          </div>

        </div>
      </div>
    </div>
  );
}
