// Kept apart from lobby.ts so a page that only reads from the lobby (/logins/) doesn't load the game's client.

// Where the lobby is: what the lobby's own redirect told this tab, else what the room host put in
// the page (a tab that never went through the lobby), else the build-time launcher setting.
export function lobbyUrl(): string | null {
  const url =
    sessionStorage.getItem('world.lobby') ||
    pageMeta('world-lobby') ||
    (import.meta.env.VITE_LOBBY_URL as string | undefined) ||
    '';
  return url ? url.replace(/\/$/, '') : null;
}

// What the room host put in the page by `name` (server static.ts), if it served it.
export function pageMeta(name: string): string | null {
  return document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content || null;
}
