/** A saved title (including a manual rename) is authoritative over inferred titles. */
export function titleForActiveSession(inferredTitle: string, savedTitle?: string): string {
  const preferred = savedTitle?.trim();
  return preferred && preferred.length > 2 && /[\p{L}\p{N}]/u.test(preferred) && !/^[{\[}`]+$/.test(preferred) ? preferred : inferredTitle;
}

/** Soft-delete and archive only affect UI visibility, never project files or runtime records. */
export function visibleChats<T extends {id: string; workspacePath: string}>(
  chats: readonly T[], archivedIds: readonly string[], deletedIds: readonly string[], archivedProjects: readonly string[]
): T[] {
  const hiddenIds = new Set([...archivedIds, ...deletedIds]);
  const hiddenProjects = new Set(archivedProjects);
  return chats.filter(chat => !hiddenIds.has(chat.id) && !hiddenProjects.has(chat.workspacePath));
}

export function restoreFromTrash(deletedIds: readonly string[], id: string): string[] {
  return deletedIds.filter(item => item !== id);
}

export function sortProjectsForSidebar<T extends {path: string}>(projects: readonly T[], pinnedPaths: readonly string[]): T[] {
  const pinned = new Set(pinnedPaths);
  return [...projects].sort((a, b) => Number(pinned.has(b.path)) - Number(pinned.has(a.path)));
}

/** Limits ordinary history, never silently evicting pinned/archived/trashed entries. */
export function retainRecentSessions<T extends {id: string}>(
  sessions: readonly T[], maxOrdinary: number, protectedIds: readonly string[]
): T[] {
  const protectedSet = new Set(protectedIds);
  let ordinaryCount = 0;
  return sessions.filter((session) => {
    if (protectedSet.has(session.id)) return true;
    ordinaryCount += 1;
    return ordinaryCount <= maxOrdinary;
  });
}

/** Merge a background title suggestion only if this title is STILL replaceable. */
export function mergeTitleBackfill<T extends {id: string; title: string}>(
  current: readonly T[], candidates: readonly {id: string; title: string}[],
  isReplaceable: (title: string) => boolean
): T[] {
  const suggestedTitles = new Map(candidates.map((entry) => [entry.id, entry.title]));
  return current.map((entry) => {
    const suggested = suggestedTitles.get(entry.id);
    return isReplaceable(entry.title) && suggested && suggested.trim().length > 2
      ? {...entry, title: suggested} : entry;
  });
}
