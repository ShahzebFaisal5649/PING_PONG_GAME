// Loads three.js only when a 3D view is actually shown.
export function hasWebGL() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

export async function mount3d(host, name, ...args) {
  if (hasWebGL()) {
    try {
      const scenes = await import('../three/scenes.js');
      if (!host.isConnected) return null;
      return scenes[name](host, ...args);
    } catch (e) {
      console.warn('3D view unavailable:', e.message);
    }
  }
  host.classList.add('no3d');
  host.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 320 200" aria-hidden="true"><path d="M62 62h196l40 92H22z" fill="#101010" stroke="#e0218a" stroke-width="3"/><path d="M160 62v92M42 108h236" stroke="#ffffff" stroke-width="2"/><path d="M40 154v30M280 154v30" stroke="#55565c" stroke-width="8"/><circle cx="204" cy="88" r="8" fill="#e0218a"/></svg>`);
  return null;
}
export const pointMap = (host, ...args) => mount3d(host, 'pointMap', ...args);
