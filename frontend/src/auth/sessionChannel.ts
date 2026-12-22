// Tells the other open tabs that this person signed out, so none stays on a screen
// whose session the server already ended. Browsers without BroadcastChannel simply
// find out on their next call (401 → sign-in screen).

const CHANNEL_NAME = 'merchly-session';
type SessionMessage = { type: 'signed-out' };

function openChannel(): BroadcastChannel | null {
  return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME);
}

export function announceSignOut() {
  const channel = openChannel();
  channel?.postMessage({ type: 'signed-out' } satisfies SessionMessage);
  channel?.close();
}

/** Returns the cleanup that stops listening. */
export function onSignOutElsewhere(handler: () => void): () => void {
  const channel = openChannel();
  if (!channel) return () => {};
  channel.onmessage = (event: MessageEvent<SessionMessage>) => {
    if (event.data?.type === 'signed-out') handler();
  };
  return () => channel.close();
}
