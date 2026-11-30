// Full screen on phones while a Wrapped plays. Android browsers allow the
// whole page to go full screen from a tap; iPhone browsers do not, so there
// the browser bars are only turned black, and the home-screen app (manifest)
// gives the bar-free view.

let saved: string | null = null;

/** Call from the tap that opens the Wrapped: full screen needs a user gesture. */
export function enterImmersive() {
  const el = document.documentElement;
  if (document.fullscreenElement || !el.requestFullscreen || !matchMedia('(pointer: coarse)').matches) return;
  el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

export function exitImmersive() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

/** Black browser bars while playing; the page's own colour comes back after. */
export function darkBars(on: boolean) {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (on) {
    if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); saved = null; }
    else saved = meta.content;
    meta.content = '#000000';
  } else if (meta) {
    if (saved === null) meta.remove(); else meta.content = saved;
  }
}
