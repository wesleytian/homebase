import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Todo, ToggleSection, TodoListPrefs } from './types';
import { TodoItem, DropPosition } from './TodoItem';
import { TodoSection } from './TodoSection';
import { useTouchDrag } from './useTouchDrag';
import { UndoAction } from './useUndo';

interface Props {
  todos: Todo[];
  sections: ToggleSection[];
  confettiEnabled?: boolean;
  onToggleTodo: (id: string) => void;
  onDeleteTodo: (id: string) => void;
  onEditTodo: (id: string, text: string, isBullet?: boolean) => void;
  onIndentTodo: (id: string, indent: number) => void;
  onAddTodo: (text: string, sectionId: string | null) => void;
  onAddTodoAfter: (text: string, afterTodoId: string, indent?: number) => void;
  onAddTodoBefore: (text: string, beforeTodoId: string, indent?: number) => void;
  onMoveTodo: (id: string, newSectionId: string | null) => void;
  onReorderTodos: (todos: Todo[]) => void;
  onToggleSection: (id: string) => void;
  onDeleteSection: (id: string) => void;
  onEditSection: (id: string, name: string) => void;
  onAddSection: (name: string, parentId?: string | null) => void;
  onReorderSections: (sections: ToggleSection[]) => void;
  onMoveToToday: (sectionId: string) => void;
  onConvertTodoToToggle: (todoId: string) => void;
  onToggleCollapse: (todoId: string) => void;
  pushUndo: (action: UndoAction) => void;
  // Which top-level lists are hidden / pinned. Saved to the user's account so it
  // syncs across browsers and the home-screen app. null = never saved yet,
  // undefined = still loading from the account.
  listPrefs: TodoListPrefs | null | undefined;
  onListPrefsChange: (prefs: TodoListPrefs) => void;
}

type DragType = 'todo' | 'section' | null;

interface DragState {
  type: DragType;
  draggedId: string | null;
  targetId: string | null;
  targetType: DragType;
  position: DropPosition;
  targetIndent: number;
}

// Matches a "Day, M/D" token anywhere in the name, so the section can be
// renamed freely (prefix/suffix text, *, emoji) without losing its date.
const DATE_PATTERN = /(Mon|Tues|Wed|Thurs|Fri|Sat|Sun),?\s*(\d{1,2})\/(\d{1,2})(?![\d/])/i;

function isDateSection(name: string): boolean {
  return DATE_PATTERN.test(name);
}

// Extract the 1-indexed month/day from a date-section name, or null.
function getSectionMonthDay(name: string): { month: number; day: number } | null {
  const m = name.match(DATE_PATTERN);
  if (!m) return null;
  return { month: parseInt(m[2]), day: parseInt(m[3]) };
}

export function TodoList({
  todos,
  sections,
  confettiEnabled = false,
  onToggleTodo,
  onDeleteTodo,
  onEditTodo,
  onIndentTodo,
  onAddTodo,
  onAddTodoAfter,
  onAddTodoBefore,
  onMoveTodo,
  onReorderTodos,
  onToggleSection,
  onDeleteSection,
  onEditSection,
  onAddSection,
  onReorderSections,
  onMoveToToday,
  onConvertTodoToToggle,
  onToggleCollapse,
  pushUndo,
  listPrefs,
  onListPrefsChange,
}: Props) {
  const [unsectionedHover, setUnsectionedHover] = useState(false);
  const [dragState, setDragState] = useState<DragState>({
    type: null,
    draggedId: null,
    targetId: null,
    targetType: null,
    position: null,
    targetIndent: 0,
  });
  const dragRef = useRef<{ type: DragType; id: string; selectedIds?: Set<string> } | null>(null);

  // Top-level lists in the order "Show more" reveals them: today, tomorrow,
  // non-day lists (Later + custom, in their stored order), then other day
  // lists newest first. Past day lists only count if they have to-dos.
  const rankedListIds = useMemo(() => {
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const currentYear = now.getFullYear();
    const matchesDay = (name: string, d: Date) => {
      const md = getSectionMonthDay(name);
      return !!md && md.month === d.getMonth() + 1 && md.day === d.getDate();
    };
    const parseSectionDate = (section: ToggleSection) => {
      const md = getSectionMonthDay(section.name);
      if (!md) return 0;
      const sectionDate = new Date(currentYear, md.month - 1, md.day);
      if (sectionDate.getTime() > now.getTime() + 180 * 24 * 60 * 60 * 1000) {
        sectionDate.setFullYear(currentYear - 1);
      }
      return sectionDate.getTime();
    };

    const topLevel = sections.filter((s) => !s.parentId);
    const isLater = (s: ToggleSection) => s.name.toLowerCase() === 'later';
    const today = topLevel.find((s) => matchesDay(s.name, now));
    const tmrw = topLevel.find((s) => matchesDay(s.name, tomorrow));
    const nonDay = topLevel.filter((s) => isLater(s) || !isDateSection(s.name));
    const otherDays = topLevel
      .filter((s) => !isLater(s) && isDateSection(s.name) && s !== today && s !== tmrw)
      // Empty past lists are clutter, but an empty future list was just added on purpose.
      .filter((s) => parseSectionDate(s) > now.getTime() || todos.some((t) => t.sectionId === s.id))
      .sort((a, b) => parseSectionDate(b) - parseSectionDate(a));

    return [today, tmrw, ...nonDay, ...otherDays]
      .filter((s): s is ToggleSection => !!s)
      .map((s) => s.id);
  }, [sections, todos]);

  // Until account prefs exist, fall back to what this browser showed under
  // the old count-based setting (also used to seed the account prefs below).
  const legacyHidden = useMemo(() => {
    const legacy = parseInt(localStorage.getItem('visibleListCount') ?? '', 10);
    return Number.isNaN(legacy) ? [] : rankedListIds.slice(legacy);
  }, [rankedListIds]);
  const hiddenIds = useMemo(() => new Set(listPrefs ? listPrefs.hidden : legacyHidden), [listPrefs, legacyHidden]);
  const pinnedIds = useMemo(() => new Set(listPrefs?.pinned ?? []), [listPrefs]);
  const isListShown = (id: string) => pinnedIds.has(id) || !hiddenIds.has(id);
  const shownListIds = rankedListIds.filter(isListShown);

  // Save prefs, dropping ids of lists that no longer exist
  const saveListPrefs = (hidden: Iterable<string>, pinned: Iterable<string>) => {
    const exists = new Set(sections.map((s) => s.id));
    onListPrefsChange({
      hidden: [...new Set(hidden)].filter((id) => exists.has(id)),
      pinned: [...new Set(pinned)].filter((id) => exists.has(id)),
    });
  };

  // First run (nothing saved to the account yet): seed the account prefs
  // with what this browser was showing.
  const migratedPrefsRef = useRef(false);
  useEffect(() => {
    if (listPrefs !== null || migratedPrefsRef.current || rankedListIds.length === 0) return;
    migratedPrefsRef.current = true;
    saveListPrefs(legacyHidden, []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listPrefs, rankedListIds]);

  const hideList = (id: string) => {
    saveListPrefs([...hiddenIds, id], [...pinnedIds].filter((p) => p !== id));
  };
  const togglePinList = (id: string) => {
    if (pinnedIds.has(id)) {
      saveListPrefs(hiddenIds, [...pinnedIds].filter((p) => p !== id));
    } else {
      saveListPrefs([...hiddenIds].filter((h) => h !== id), [...pinnedIds, id]);
    }
  };

  // Multi-select state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);
  const [focusedTodoId, setFocusedTodoId] = useState<string | null>(null);

  // Handle focus change from TodoItem
  const handleFocusChange = useCallback((id: string | null) => {
    setFocusedTodoId(id);
    if (id) {
      setLastSelectedId(id);
    }
  }, []);

  // Clear selection
  const handleClearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  // Clear selection when clicking outside todos
  const handleContainerClick = useCallback((e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    // Don't clear if clicking on a todo item or its children
    if (target.closest('.todo-item') || target.closest('.section-header') || target.closest('.section-add-form')) {
      return;
    }
    // Don't clear if modifier keys are held
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      return;
    }
    setSelectedIds(new Set());
  }, []);

  // Handle click on todo for selection
  const handleTodoSelect = useCallback((id: string, e: React.MouseEvent) => {
    // Use focused todo as anchor for shift+click if available
    const anchorId = focusedTodoId || lastSelectedId;

    if (e.shiftKey && anchorId) {
      // Shift+click: select range from anchor to clicked, in on-screen order
      // (the todos array isn't in display order across lists).
      const visibleIds = Array.from(document.querySelectorAll<HTMLElement>('.todo-item[data-drag-id]'))
        .map((el) => el.dataset.dragId!)
        .filter((tid, i, arr) => arr.indexOf(tid) === i);
      const anchorIndex = visibleIds.indexOf(anchorId);
      const currentIndex = visibleIds.indexOf(id);
      if (anchorIndex !== -1 && currentIndex !== -1) {
        const start = Math.min(anchorIndex, currentIndex);
        const end = Math.max(anchorIndex, currentIndex);
        setSelectedIds(new Set(visibleIds.slice(start, end + 1)));
      } else {
        setSelectedIds(new Set([id]));
        setLastSelectedId(id);
      }
    } else if (e.shiftKey) {
      // No anchor yet: start the selection here
      setSelectedIds(new Set([id]));
      setLastSelectedId(id);
    } else if (e.metaKey || e.ctrlKey) {
      // Cmd/Ctrl+click: toggle selection
      const newSelected = new Set(selectedIds);
      if (newSelected.has(id)) {
        newSelected.delete(id);
      } else {
        newSelected.add(id);
      }
      setSelectedIds(newSelected);
      setLastSelectedId(id);
    } else {
      // Regular click: select only this one
      setSelectedIds(new Set([id]));
      setLastSelectedId(id);
    }
  }, [todos, selectedIds, lastSelectedId, focusedTodoId]);

  // Plain click on a row makes it the anchor for the next shift+click
  const handleSetSelectionAnchor = useCallback((id: string) => {
    setLastSelectedId(id);
  }, []);

  // Turn a todo into a to-do or bullet. If it's part of the multi-selection,
  // apply to every selected item (skipping toggles and blank spacer lines).
  const handleSetTodoType = useCallback((id: string, isBullet: boolean) => {
    const ids = selectedIds.has(id) ? selectedIds : new Set([id]);
    for (const t of todos) {
      if (!ids.has(t.id) || t.isToggle || !t.text.trim()) continue;
      if (!!t.isBullet === isBullet) continue;
      onEditTodo(t.id, t.text, isBullet);
    }
  }, [selectedIds, todos, onEditTodo]);

  // Keyboard shortcuts for selected todos
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Copy selected todos
      if ((e.metaKey || e.ctrlKey) && e.key === 'c' && selectedIds.size > 0) {
        const selectedTodos = todos.filter((t) => selectedIds.has(t.id));
        const text = selectedTodos.map((t) => t.text).join('\n');
        navigator.clipboard.writeText(text);
      }
      // Escape clears selection
      if (e.key === 'Escape') {
        setSelectedIds(new Set());
      }
      // Tab to indent, Shift+Tab to de-indent selected todos
      if (e.key === 'Tab' && selectedIds.size > 0) {
        // Only handle if not focused on an input/textarea
        const target = e.target as HTMLElement;
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
          return;
        }

        e.preventDefault();
        const selectedTodos = todos.filter((t) => selectedIds.has(t.id));

        if (e.shiftKey) {
          // De-indent all selected todos
          for (const todo of selectedTodos) {
            const currentIndent = todo.indent ?? 0;
            if (currentIndent > 0) {
              onIndentTodo(todo.id, currentIndent - 1);
            }
          }
        } else {
          // Indent all selected todos (max indent is 3)
          for (const todo of selectedTodos) {
            const currentIndent = todo.indent ?? 0;
            if (currentIndent < 3) {
              onIndentTodo(todo.id, currentIndent + 1);
            }
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIds, todos, onIndentTodo]);

  // Document-level click handler to clear selection when clicking outside todos
  useEffect(() => {
    if (selectedIds.size === 0) return;

    const handleDocumentClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // Don't clear if clicking on a todo item or interactive elements
      if (
        target.closest('.todo-item') ||
        target.closest('.section-header') ||
        target.closest('.section-add-form') ||
        target.closest('.subsection-add-form') ||
        target.closest('.add-subsection-btn') ||
        target.closest('.delete-confirm-overlay') ||
        target.closest('.todo-action-menu')
      ) {
        return;
      }
      // Don't clear if modifier keys are held (user might be extending selection)
      if (e.shiftKey || e.metaKey || e.ctrlKey) {
        return;
      }
      setSelectedIds(new Set());
    };

    // Use capture phase to handle clicks before other handlers can stopPropagation
    document.addEventListener('click', handleDocumentClick, true);
    return () => document.removeEventListener('click', handleDocumentClick, true);
  }, [selectedIds.size]);

  // Touch drag for todos
  const touchDrag = useTouchDrag({
    items: todos,
    getItemId: (t) => t.id,
    targetSelector: '.todo-item',
    onReorder: onReorderTodos,
    getItemSectionId: (t) => t.sectionId,
    onMoveToSection: onMoveTodo,
    onDragStateChange: (draggedId, targetId, position) => {
      if (draggedId) {
        setDragState((s) => ({ ...s, type: 'todo', draggedId, targetId, targetType: 'todo', position, targetIndent: 0 }));
      } else {
        resetDragState();
      }
    },
  });

  // Compute next available day section (today through next 7 days). Check by
  // the date token so renamed day sections still count as "already exists".
  const dayNames = ['Sun', 'Mon', 'Tues', 'Wed', 'Thurs', 'Fri', 'Sat'];
  const existingDays = new Set(
    sections
      .map((s) => getSectionMonthDay(s.name))
      .filter((md): md is { month: number; day: number } => md !== null)
      .map((md) => `${md.month}/${md.day}`)
  );
  let nextDaySection: string | null = null;
  const now = new Date();
  for (let offset = 0; offset <= 6; offset++) {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    if (!existingDays.has(`${d.getMonth() + 1}/${d.getDate()}`)) {
      nextDaySection = `${dayNames[d.getDay()]}, ${d.getMonth() + 1}/${d.getDate()}`;
      break;
    }
  }

  const handleAddNextDay = () => {
    if (nextDaySection) {
      onAddSection(nextDaySection);
    }
  };

  // Create a list not tied to a day (always visible; rename via double-click on its title).
  const handleAddCustomList = () => {
    const name = window.prompt('Name this list')?.trim();
    if (name) {
      onAddSection(name);
    }
  };

  // Helper to get a todo and all its children (indented todos underneath)
  const getTodoWithChildren = (todoId: string, todoList: Todo[]): string[] => {
    const todo = todoList.find((t) => t.id === todoId);
    if (!todo) return [todoId];

    // Filter to only todos in the same section, preserving order
    const sectionTodos = todoList.filter((t) => t.sectionId === todo.sectionId);
    const todoIndex = sectionTodos.findIndex((t) => t.id === todoId);
    if (todoIndex === -1) return [todoId];

    const todoIndent = todo.indent ?? 0;
    const ids = [todoId];

    // Find all children (todos with higher indent until we hit same or lower indent)
    for (let i = todoIndex + 1; i < sectionTodos.length; i++) {
      const t = sectionTodos[i];
      const tIndent = t.indent ?? 0;
      // Stop if we hit a todo with same or lower indent (not a child)
      if (tIndent <= todoIndent) break;
      ids.push(t.id);
    }

    return ids;
  };

  // Todo drag handlers
  const handleTodoDragStart = (e: React.DragEvent, id: string) => {
    // If dragging a selected todo, include all selected todos plus their children
    // If dragging an unselected todo, drag that one plus its children
    let draggedIds: Set<string>;
    if (selectedIds.has(id)) {
      // Include children for all selected todos
      const allIds = new Set<string>();
      for (const selectedId of selectedIds) {
        for (const childId of getTodoWithChildren(selectedId, todos)) {
          allIds.add(childId);
        }
      }
      draggedIds = allIds;
    } else {
      // Drag this todo and its children
      draggedIds = new Set(getTodoWithChildren(id, todos));
      setSelectedIds(draggedIds);
    }
    dragRef.current = { type: 'todo', id, selectedIds: draggedIds };
    setDragState((s) => ({ ...s, type: 'todo', draggedId: id }));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleTodoDragOver = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    // Only handle todo-to-todo drag overs, not section drags
    if (!dragRef.current || dragRef.current.type !== 'todo') return;

    // Ignore if hovering over the dragged item or any of its children
    if (dragRef.current.selectedIds?.has(targetId)) {
      setDragState((s) => ({ ...s, targetId: null, targetType: null, position: null, targetIndent: 0 }));
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const position: DropPosition = e.clientY < midY ? 'above' : 'below';

    // Calculate target indent based on horizontal position
    // Get the container's left edge as baseline
    const container = e.currentTarget.closest('.unsectioned-area, .section-content');
    const containerLeft = container?.getBoundingClientRect().left ?? rect.left;
    const relativeX = e.clientX - containerLeft;
    // Each indent level is 24px, calculate target indent (0-3)
    let targetIndent = Math.min(3, Math.max(0, Math.floor(relativeX / 40)));

    // Limit indent to at most one level deeper than the item directly above the
    // drop point (excluding the dragged items) — can't skip indent levels.
    const draggedIds = dragRef.current.selectedIds ?? new Set([dragRef.current.id]);
    const targetIdx = todos.findIndex((t) => t.id === targetId);
    let prevIndent = -1;
    // The item above the insertion point is the target itself when dropping below,
    // otherwise the nearest non-dragged item before the target.
    const startIdx = position === 'below' ? targetIdx : targetIdx - 1;
    for (let i = startIdx; i >= 0; i--) {
      if (draggedIds.has(todos[i].id)) continue;
      prevIndent = todos[i].indent ?? 0;
      break;
    }
    targetIndent = Math.min(targetIndent, prevIndent + 1);

    setDragState((s) => ({ ...s, targetId, targetType: 'todo', position, targetIndent }));
  };

  const handleTodoDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!dragRef.current || dragRef.current.type !== 'todo') return;

    const draggedIds = dragRef.current.selectedIds || new Set([dragRef.current.id]);
    const primaryDraggedId = dragRef.current.id; // The todo user actually dragged

    // Can't drop on one of the dragged items
    if (draggedIds.has(targetId)) {
      resetDragState();
      return;
    }

    const targetTodo = todos.find((t) => t.id === targetId);
    if (!targetTodo) return;

    // Get dragged todos in their current order
    const draggedTodos = todos.filter((t) => draggedIds.has(t.id));
    if (draggedTodos.length === 0) return;

    // Find the primary dragged todo to calculate indent offset
    const primaryTodo = todos.find((t) => t.id === primaryDraggedId);
    const primaryIndent = primaryTodo?.indent ?? 0;
    const indentOffset = dragState.targetIndent - primaryIndent;

    // Save original state for undo
    const originalTodos = [...todos];
    const originalDraggedTodos = draggedTodos.map((t) => ({ ...t }));

    // Remove dragged todos from the list
    let newTodos = todos.filter((t) => !draggedIds.has(t.id));

    // Find where to insert (target index in the filtered list)
    let targetIndex = newTodos.findIndex((t) => t.id === targetId);
    if (targetIndex === -1) {
      resetDragState();
      return;
    }

    // Adjust insert position based on drop position
    if (dragState.position === 'below') {
      targetIndex += 1;
    }

    // Update section and indent for all dragged todos
    // Maintain relative indentation: apply the same offset to all todos
    const updatedDraggedTodos = draggedTodos.map((t) => {
      const originalIndent = t.indent ?? 0;
      const newIndent = Math.min(3, Math.max(0, originalIndent + indentOffset));
      return {
        ...t,
        sectionId: targetTodo.sectionId,
        indent: newIndent,
      };
    });

    // Insert all dragged todos at the target position
    newTodos.splice(targetIndex, 0, ...updatedDraggedTodos);
    onReorderTodos(newTodos);

    // Update indent in DB for all moved todos
    for (let i = 0; i < draggedTodos.length; i++) {
      const original = draggedTodos[i];
      const updated = updatedDraggedTodos[i];
      if (original.indent !== updated.indent) {
        onIndentTodo(original.id, updated.indent);
      }
      if (original.sectionId !== targetTodo.sectionId) {
        onMoveTodo(original.id, targetTodo.sectionId);
      }
    }

    // Push undo action
    const movedCount = draggedTodos.length;
    pushUndo({
      type: 'move-todos',
      description: `Move ${movedCount} todo${movedCount > 1 ? 's' : ''}`,
      undo: () => {
        // Restore original order and properties
        onReorderTodos(originalTodos);
        // Restore original section and indent for each moved todo
        for (const original of originalDraggedTodos) {
          onMoveTodo(original.id, original.sectionId);
          onIndentTodo(original.id, original.indent ?? 0);
        }
      },
    });

    // Clear selection after drop
    setSelectedIds(new Set());
    resetDragState();
  };

  // Section drag handlers
  const handleSectionDragStart = (e: React.DragEvent, id: string) => {
    dragRef.current = { type: 'section', id };
    setDragState((s) => ({ ...s, type: 'section', draggedId: id }));
    e.dataTransfer.effectAllowed = 'move';
    // Some browsers won't initiate a drag unless data is set.
    e.dataTransfer.setData('text/plain', id);
  };

  const handleSectionDragOver = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    if (!dragRef.current || dragRef.current.type !== 'section') return;
    if (dragRef.current.id === targetId) {
      setDragState((s) => ({ ...s, targetId: null, targetType: null, position: null }));
      return;
    }

    // Land on the far side of whatever list the cursor is over: above it when
    // dragging up, below it when dragging down. (Using the list's midpoint
    // meant dragging up did nothing until you were halfway up a long list.)
    const draggedIndex = sections.findIndex((s) => s.id === dragRef.current!.id);
    const targetIndex = sections.findIndex((s) => s.id === targetId);
    const position: DropPosition = draggedIndex > targetIndex ? 'above' : 'below';

    setDragState((s) => (
      s.targetId === targetId && s.targetType === 'section' && s.position === position
        ? s
        : { ...s, targetId, targetType: 'section', position }
    ));
  };

  const handleSectionDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!dragRef.current || dragRef.current.type !== 'section') return;
    if (dragRef.current.id === targetId) return;

    const newSections = [...sections];

    const draggedIndex = newSections.findIndex((s) => s.id === dragRef.current!.id);
    const targetIndex = newSections.findIndex((s) => s.id === targetId);

    if (draggedIndex === -1 || targetIndex === -1) return;

    const [dragged] = newSections.splice(draggedIndex, 1);

    let insertIndex = targetIndex;
    if (dragState.position === 'below') {
      insertIndex = draggedIndex < targetIndex ? targetIndex : targetIndex + 1;
    } else {
      insertIndex = draggedIndex < targetIndex ? targetIndex - 1 : targetIndex;
    }

    newSections.splice(insertIndex, 0, dragged);
    onReorderSections(newSections);

    resetDragState();
  };

  // Drop on section header (to move todo into section)
  const handleDropOnSection = (e: React.DragEvent, sectionId: string) => {
    e.preventDefault();
    if (!dragRef.current || dragRef.current.type !== 'todo') return;

    const draggedIds = dragRef.current.selectedIds || new Set([dragRef.current.id]);
    const draggedTodos = todos.filter((t) => draggedIds.has(t.id));

    // Save original sections for undo
    const originalSections = draggedTodos.map((t) => ({ id: t.id, sectionId: t.sectionId }));
    const todosToMove = draggedTodos.filter((t) => t.sectionId !== sectionId);

    if (todosToMove.length === 0) {
      resetDragState();
      return;
    }

    // Save original state for undo
    const originalTodos = [...todos];

    // Move todos to top of the target section
    const movedIds = new Set(todosToMove.map((t) => t.id));
    const remaining = todos.filter((t) => !movedIds.has(t.id));
    const sectionTodos = remaining.filter((t) => t.sectionId === sectionId);
    const firstSectionTodo = sectionTodos[0];
    const insertIndex = firstSectionTodo
      ? remaining.indexOf(firstSectionTodo)
      : remaining.length;

    // Preserve original indentation when moving to section
    const updatedMoved = todosToMove.map((t) => ({ ...t, sectionId: sectionId }));
    remaining.splice(insertIndex, 0, ...updatedMoved);
    onReorderTodos(remaining);

    for (const todo of todosToMove) {
      onMoveTodo(todo.id, sectionId);
    }

    // Push undo action
    pushUndo({
      type: 'move-todos-to-section',
      description: `Move ${todosToMove.length} todo${todosToMove.length > 1 ? 's' : ''} to section`,
      undo: () => {
        onReorderTodos(originalTodos);
        for (const original of originalSections) {
          onMoveTodo(original.id, original.sectionId);
        }
      },
    });

    setSelectedIds(new Set());
    resetDragState();
  };

  // Drop at end of section (from drop zone at bottom of section content)
  const handleDropAtEndOfSection = (e: React.DragEvent, sectionId: string) => {
    e.preventDefault();
    if (!dragRef.current || dragRef.current.type !== 'todo') return;

    const draggedIds = dragRef.current.selectedIds || new Set([dragRef.current.id]);
    const draggedTodos = todos.filter((t) => draggedIds.has(t.id));
    if (draggedTodos.length === 0) {
      resetDragState();
      return;
    }

    const originalTodos = [...todos];

    // Remove dragged todos
    const remaining = todos.filter((t) => !draggedIds.has(t.id));

    // Find the last todo in the target section (after removing dragged)
    const sectionTodos = remaining.filter((t) => t.sectionId === sectionId);
    const lastSectionTodo = sectionTodos[sectionTodos.length - 1];
    const insertIndex = lastSectionTodo
      ? remaining.indexOf(lastSectionTodo) + 1
      : remaining.length;

    // Update section for moved todos
    const updatedDragged = draggedTodos.map((t) => ({ ...t, sectionId }));
    remaining.splice(insertIndex, 0, ...updatedDragged);
    onReorderTodos(remaining);

    // Persist section changes
    for (const todo of draggedTodos) {
      if (todo.sectionId !== sectionId) {
        onMoveTodo(todo.id, sectionId);
      }
    }

    // Undo
    const originalSections = draggedTodos.map((t) => ({ id: t.id, sectionId: t.sectionId }));
    pushUndo({
      type: 'move-todos',
      description: `Move ${draggedTodos.length} todo${draggedTodos.length > 1 ? 's' : ''}`,
      undo: () => {
        onReorderTodos(originalTodos);
        for (const original of originalSections) {
          onMoveTodo(original.id, original.sectionId);
        }
      },
    });

    setSelectedIds(new Set());
    resetDragState();
  };

  // Drop on unsectioned area
  const handleDropOnUnsectioned = (e: React.DragEvent) => {
    e.preventDefault();
    setUnsectionedHover(false);
    if (!dragRef.current || dragRef.current.type !== 'todo') return;

    const draggedIds = dragRef.current.selectedIds || new Set([dragRef.current.id]);
    const draggedTodos = todos.filter((t) => draggedIds.has(t.id));

    // Save original sections for undo
    const originalSections = draggedTodos.map((t) => ({ id: t.id, sectionId: t.sectionId }));
    const todosToMove = draggedTodos.filter((t) => t.sectionId !== null);

    if (todosToMove.length === 0) {
      resetDragState();
      return;
    }

    // Move all selected todos to unsectioned
    for (const todo of todosToMove) {
      onMoveTodo(todo.id, null);
    }

    // Push undo action
    pushUndo({
      type: 'move-todos-to-unsectioned',
      description: `Move ${todosToMove.length} todo${todosToMove.length > 1 ? 's' : ''} to unsectioned`,
      undo: () => {
        for (const original of originalSections) {
          onMoveTodo(original.id, original.sectionId);
        }
      },
    });

    setSelectedIds(new Set());
    resetDragState();
  };

  const handleDragLeave = () => {
    // Only clear todo drag state, don't interfere with section drags
    if (dragRef.current?.type === 'todo') {
      setDragState((s) => ({ ...s, targetId: null, targetType: null, position: null, targetIndent: 0 }));
    }
  };

  const resetDragState = () => {
    setDragState({ type: null, draggedId: null, targetId: null, targetType: null, position: null, targetIndent: 0 });
    setUnsectionedHover(false);
    dragRef.current = null;
  };

  const handleDragEnd = () => {
    resetDragState();
  };

  // Check if dragging a todo from a section
  const isDraggingFromSection = dragState.type === 'todo' &&
    todos.find((t) => t.id === dragState.draggedId)?.sectionId !== null;

  const unsectionedTodos = todos.filter((t) => t.sectionId === null);

  // Filter out children of collapsed toggles in unsectioned area
  const visibleUnsectionedTodos = useMemo(() => {
    const result: typeof unsectionedTodos = [];
    let collapsedToggleIndent: number | null = null;

    for (const todo of unsectionedTodos) {
      const todoIndent = todo.indent ?? 0;

      // If we're inside a collapsed toggle and this todo is more indented, skip it
      if (collapsedToggleIndent !== null && todoIndent > collapsedToggleIndent) {
        continue;
      }

      // If we hit same or lower indent, we've exited the collapsed toggle's children
      if (collapsedToggleIndent !== null && todoIndent <= collapsedToggleIndent) {
        collapsedToggleIndent = null;
      }

      result.push(todo);

      // If this is a collapsed toggle, start skipping children
      if (todo.isToggle && todo.toggleCollapsed) {
        collapsedToggleIndent = todoIndent;
      }
    }

    return result;
  }, [unsectionedTodos]);

  return (
    <div className="todo-list" onDragEnd={handleDragEnd} onClick={handleContainerClick}>
      <div className="section-add-buttons">
        {nextDaySection && (
          <button
            className="add-section-btn add-next-day-btn"
            onClick={handleAddNextDay}
          >
            + {nextDaySection}
          </button>
        )}
        <button
          className="add-section-btn add-custom-list-btn"
          onClick={handleAddCustomList}
        >
          + List
        </button>
      </div>

      <div
        className={`unsectioned-area ${unsectionedHover && isDraggingFromSection ? 'drop-target' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (isDraggingFromSection) {
            setUnsectionedHover(true);
          }
        }}
        onDragLeave={() => setUnsectionedHover(false)}
        onDrop={handleDropOnUnsectioned}
      >
        {visibleUnsectionedTodos.map((todo, index) => (
          <TodoItem
            key={todo.id}
            todo={todo}
            onToggle={onToggleTodo}
            onDelete={onDeleteTodo}
            onEdit={onEditTodo}
            onIndent={onIndentTodo}
            onCreateBelow={(id, indent, initialText) => onAddTodoAfter(initialText || '', id, indent)}
            onCreateAbove={(id, indent) => onAddTodoBefore('', id, indent)}
            onDeleteAndFocusAbove={index > 0 ? (id) => {
              const prevTodo = visibleUnsectionedTodos[index - 1];
              onDeleteTodo(id);
              setTimeout(() => {
                const el = document.querySelector(`[data-drag-id="${prevTodo.id}"] .todo-text-input, [data-drag-id="${prevTodo.id}"] .todo-editable`) as HTMLElement;
                if (!el) return;
                el.focus();
                if (el instanceof HTMLTextAreaElement) {
                  el.setSelectionRange(el.value.length, el.value.length);
                } else {
                  const range = document.createRange();
                  range.selectNodeContents(el);
                  range.collapse(false);
                  const sel = window.getSelection();
                  sel?.removeAllRanges();
                  sel?.addRange(range);
                }
              }, 0);
            } : undefined}
            canIndent={index > 0}
            confettiEnabled={confettiEnabled}
            onDragStart={handleTodoDragStart}
            onDragOver={handleTodoDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleTodoDrop}
            dropPosition={dragState.targetId === todo.id && dragState.targetType === 'todo' ? dragState.position : null}
            dropIndent={dragState.targetId === todo.id && dragState.targetType === 'todo' ? dragState.targetIndent : null}
            isDragging={dragState.draggedId === todo.id || (dragRef.current?.selectedIds?.has(todo.id) === true && dragState.type === 'todo')}
            isSelected={selectedIds.has(todo.id)}
            onSelect={handleTodoSelect}
            onFocusChange={handleFocusChange}
            onTouchStart={touchDrag.handleTouchStart}
            onTouchMove={touchDrag.handleTouchMove}
            onTouchEnd={touchDrag.handleTouchEnd}
            dragCount={dragState.draggedId === todo.id ? (dragRef.current?.selectedIds?.size || 1) : 1}
            onConvertToToggle={onConvertTodoToToggle}
            onToggleCollapse={onToggleCollapse}
            onClearSelection={handleClearSelection}
            onSetSelectionAnchor={handleSetSelectionAnchor}
            selectionCount={selectedIds.has(todo.id) ? selectedIds.size : 0}
            onSetType={handleSetTodoType}
          />
        ))}
      </div>

      {(() => {
        // Stored order, so every list (Later included) can be dragged anywhere
        const shownIds = new Set(shownListIds);
        return sections.filter((section) => shownIds.has(section.id));
      })().map((section) => (
        <TodoSection
          key={section.id}
          section={section}
          isPinned={pinnedIds.has(section.id)}
          onHideList={() => hideList(section.id)}
          onTogglePinList={() => togglePinList(section.id)}
          todos={todos.filter((t) => t.sectionId === section.id)}
          allSections={sections}
          allTodos={todos}
          confettiEnabled={confettiEnabled}
          onToggleSection={onToggleSection}
          onDeleteSection={onDeleteSection}
          onEditSection={onEditSection}
          onAddSection={onAddSection}
          onToggleTodo={onToggleTodo}
          onDeleteTodo={onDeleteTodo}
          onEditTodo={onEditTodo}
          onIndentTodo={onIndentTodo}
          onAddTodo={onAddTodo}
          onAddTodoAfter={onAddTodoAfter}
          onAddTodoBefore={onAddTodoBefore}
          onTodoDragStart={handleTodoDragStart}
          onTodoDragOver={handleTodoDragOver}
          onTodoDragLeave={handleDragLeave}
          onTodoDrop={handleTodoDrop}
          onSectionDragStart={handleSectionDragStart}
          onSectionDragOver={handleSectionDragOver}
          onSectionDrop={handleSectionDrop}
          onDropOnSection={handleDropOnSection}
          onDropAtEndOfSection={handleDropAtEndOfSection}
          onMoveToToday={onMoveToToday}
          dragState={dragState}
          selectedIds={selectedIds}
          onTodoSelect={handleTodoSelect}
          onTodoFocusChange={handleFocusChange}
          onTodoTouchStart={touchDrag.handleTouchStart}
          onTodoTouchMove={touchDrag.handleTouchMove}
          onTodoTouchEnd={touchDrag.handleTouchEnd}
          dragSelectedCount={dragRef.current?.selectedIds?.size || 1}
          onConvertTodoToToggle={onConvertTodoToToggle}
          onSetSelectionAnchor={handleSetSelectionAnchor}
          onSetTodoType={handleSetTodoType}
          onToggleCollapse={onToggleCollapse}
          onClearSelection={handleClearSelection}
        />
      ))}

      {(() => {
        const hiddenRanked = rankedListIds.filter((id) => !isListShown(id));
        const hideable = shownListIds.filter((id) => !pinnedIds.has(id));
        if (hiddenRanked.length === 0 && hideable.length === 0) return null;

        return (
          <div className="todo-expand-buttons">
            {hiddenRanked.length > 0 && (
              <button
                className="todo-expand-btn"
                onClick={() => saveListPrefs([...hiddenIds].filter((id) => id !== hiddenRanked[0]), pinnedIds)}
              >
                {shownListIds.length === 0 ? 'Show lists' : 'Show more'} ({hiddenRanked.length} hidden)
              </button>
            )}
            {hideable.length > 0 && (
              <button
                className="todo-expand-btn"
                onClick={() => saveListPrefs([...hiddenIds, hideable[hideable.length - 1]], pinnedIds)}
              >
                Show less
              </button>
            )}
            {hideable.length > 1 && (
              <button
                className="todo-expand-btn"
                onClick={() => saveListPrefs([...hiddenIds, ...hideable], pinnedIds)}
              >
                Hide all
              </button>
            )}
          </div>
        );
      })()}
    </div>
  );
}
