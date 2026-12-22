// Unsaved forms survive a reload, but only in this tab: sessionStorage, never localStorage,
// because drafts hold people's names and phones. Signing out clears them all.

const PREFIX = 'merchly-draft:';

export function readDraft<T>(name: string): T | null {
  try {
    const text = sessionStorage.getItem(PREFIX + name);
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

export function writeDraft(name: string, value: unknown) {
  try {
    sessionStorage.setItem(PREFIX + name, JSON.stringify(value));
  } catch {
    // Storage full or blocked (private mode): the form still works, it just won't survive a reload.
  }
}

export function clearDraft(name: string) {
  sessionStorage.removeItem(PREFIX + name);
}

export function clearAllDrafts() {
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
  }
}
