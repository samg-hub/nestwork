// Nestwork entry screen: intentionally simple.
// Logo, name, job title, Enter — nothing else. Character/avatar choice
// was removed from entry at Amir's request ("remove these characters
// from here; it changes inside the game"): customization lives inside
// the office (Tools -> Customize), the saved look/avatar is reused on
// entry, and new users start with the default look.
// This module stays as a no-op so the module loader contract is stable
// and no entry clutter (picker, shuffle, nameplate preview, readiness
// checklist, quick-start cards, tour) can creep back in.
export function init() {
  return { refresh() {} };
}
