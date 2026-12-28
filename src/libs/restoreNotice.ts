/**
 * Non-blocking store for user-facing notices when persisted local data fails to parse during restore.
 * Invalid data is excluded from app state while raw stored data remains untouched.
 */
export interface RestoreIssue {
  readonly id: number;
  readonly source: "prefs" | "themes" | "history" | "session";
}

let issues: RestoreIssue[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function reportRestoreIssue(source: RestoreIssue["source"]): void {
  if (issues.some((issue) => issue.source === source)) return;
  issues = [...issues, { id: nextId++, source }];
  if (listeners.size > 0) {
    queueMicrotask(() => notify());
  }
}

export function dismissRestoreIssues(): void {
  if (issues.length === 0) return;
  issues = [];
  notify();
}

export function getRestoreIssues(): readonly RestoreIssue[] {
  return issues;
}

export function subscribeRestoreIssues(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetRestoreIssuesForTests(): void {
  issues = [];
  nextId = 1;
  notify();
}
