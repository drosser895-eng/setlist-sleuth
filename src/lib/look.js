/** Which Arena look the player picked. Only a preference, so it lives on the device. */
const KEY = 'btv-look';
export function chosenLook(owned = ['default']) {
  let id = null;
  try { id = localStorage.getItem(KEY); } catch { /* private mode */ }
  return owned.includes(id) ? id : 'default';
}
export function chooseLook(id) {
  try { localStorage.setItem(KEY, id); } catch { /* private mode */ }
}
