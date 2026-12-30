// Nestwork — strings (English only, LTR)
// Single English string table for the whole office UI. There is no language
// switch: every lookup returns English and the document is forced to en/LTR.
// API: t(key, vars?), applyI18n(root?), setLang(), getLang(), toggleLang()
// Legacy call shapes t(key, lang, vars) / applyI18n(lang, root) are tolerated
// and the lang argument is ignored, so older callers keep working.
// HTML: <span data-i18n="chat.title"></span>
//       <input data-i18n-ph="chat.placeholder">
//       <button data-i18n-title="controls.mic" data-i18n-aria="controls.mic"></button>
// Interpolation: t('toast.welcome', { name: 'Sara' }) -> "Hi Sara! ..."

export const LANGS = ['en'];
export const LANG_STORAGE_KEY = 'hamneshin-lang';
const DEFAULT_LANG = 'en';

export const STRINGS = {
  // ── Common ──
  'common.appName': 'Nestwork',
  'common.appTagline': 'Our virtual office; we work, meet, and chat side by side.',
  'common.close': 'Close',
  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'common.delete': 'Delete',
  'common.edit': 'Edit',
  'common.add': 'Add',
  'common.search': 'Search',
  'common.send': 'Send',
  'common.back': 'Back',
  'common.next': 'Next',
  'common.done': 'Done',
  'common.yes': 'Yes',
  'common.no': 'No',
  'common.ok': 'OK',
  'common.loading': 'Loading…',
  'common.error': 'Something went wrong.',
  'common.retry': 'Try again',
  'common.copy': 'Copy',
  'common.copied': 'Copied ✅',
  'common.share': 'Share',
  'common.invite': 'Invite',
  'common.leave': 'Leave',
  'common.join': 'Join',
  'common.you': 'You',
  'common.online': 'Online',
  'common.offline': 'Offline',
  'common.connecting': 'Connecting…',
  'common.connected': 'Connected',
  'common.disconnected': 'Disconnected',
  'common.reconnecting': 'Reconnecting…',
  'common.settings': 'Settings',
  'common.help': 'Help',
  'common.people': 'People',
  'common.chat': 'Chat',
  'common.unknown': 'Unknown',
  'common.today': 'Today',
  'common.now': 'Now',
  'common.minutes': '{count} min',
  'common.seconds': '{count} sec',

  // ── Login ──
  'login.title': 'Nestwork',
  'login.subtitle': 'Our virtual office; we work, meet, and chat side by side.',
  'login.nameLabel': "What's your name?",
  'login.namePlaceholder': 'e.g. Sara',
  'login.avatarLabel': 'Pick your avatar',
  'login.joinBtn': 'Enter the office →',
  'login.hint': 'Mic and camera only turn on when you enable them.',
  'login.nameRequired': 'Please enter a name.',
  'login.nameTooLong': 'That name is too long; make it shorter.',
  'login.connecting': 'Entering the office…',
  'login.roomLabel': 'Room code (optional)',
  'login.roomPlaceholder': 'e.g. team-alpha',
  'login.titleLabel': 'Your title (optional)',
  'login.titlePlaceholder': 'e.g. Product designer',
  'login.customizeAvatar': 'Customize avatar',
  'login.randomAvatar': 'Random avatar',
  'login.inviteHint': 'Send the invite link so teammates land in this room.',

  // ── Controls ──
  'controls.mic': 'Microphone',
  'controls.micShort': 'Mic',
  'controls.micOn': 'Mic is on; people nearby can hear you.',
  'controls.micOff': 'Mic is off.',
  'controls.camera': 'Camera',
  'controls.cameraOn': 'Camera is on.',
  'controls.cameraOff': 'Camera is off.',
  'controls.screen': 'Share screen',
  'controls.screenShort': 'Screen',
  'controls.screenOn': 'Your screen is shared with people nearby.',
  'controls.screenOff': 'Screen sharing ended.',
  'controls.status': 'Status',
  'controls.react': 'React',
  'controls.chat': 'Chat',
  'controls.people': 'People',
  'controls.help': 'Help',
  'controls.exit': 'Leave the office',
  'controls.interact': 'Interact',
  'controls.sit': 'Sit',
  'controls.stand': 'Stand up',
  'controls.dance': 'Dance',
  'controls.wave': 'Wave',
  'controls.emote': 'Emote',
  'controls.zoomIn': 'Zoom in',
  'controls.zoomOut': 'Zoom out',
  'controls.follow': 'Follow',
  'controls.unfollow': 'Stop following',
  'controls.spotlight': 'Spotlight',
  'controls.pin': 'Pin',
  'controls.unpin': 'Unpin',
  'controls.mute': 'Mute',
  'controls.unmute': 'Unmute',
  'controls.voiceMessage': 'Voice message',
  'controls.record': 'Record',
  'controls.stopRecording': 'Stop recording',
  'controls.settings': 'Settings',

  // ── Chat ──
  'chat.title': 'Chat',
  'chat.tabAll': 'Everyone',
  'chat.tabNear': 'Nearby',
  'chat.tabDm': 'Direct',
  'chat.placeholder': 'Write a message… (Enter)',
  'chat.send': 'Send',
  'chat.searchPlaceholder': 'Search messages or people…',
  'chat.reply': 'Reply',
  'chat.replyingTo': 'Replying to {name}',
  'chat.react': 'React',
  'chat.mention': 'Mention',
  'chat.dmWith': 'Direct message with {name}',
  'chat.dmHint': 'Tap a name to send a private message.',
  'chat.empty': 'No messages yet; be the first!',
  'chat.noNear': 'Nobody is near you; only you got that 🙈',
  'chat.voice': 'Voice message',
  'chat.history': 'This session',
  'chat.unread': '{count} unread messages',
  'chat.messageFrom': '{name}: {text}',
  'chat.privateFrom': 'Private message from {name} 💌',
  'chat.mentionedYou': '{name} mentioned you',
  'chat.closeChat': 'Close chat',

  // ── People ──
  'people.title': 'People',
  'people.hint': 'Tap a name to send a private message.',
  'people.count': '{count} people in the office',
  'people.empty': 'Nobody else is here yet.',
  'people.nearYou': 'Near you',
  'people.far': 'Far away',
  'people.inZone': 'In {zone}',
  'people.knock': 'Knock',
  'people.goTo': 'Go to them',
  'people.follow': 'Follow',
  'people.message': 'Private message',
  'people.speaking': 'Speaking',
  'people.muted': 'Mic off',

  // ── Statuses ──
  'status.free': 'Available',
  'status.focus': 'Focusing',
  'status.busy': 'Busy',
  'status.dnd': 'Do not disturb',
  'status.custom': 'Custom status',
  'status.customPlaceholder': 'e.g. In a meeting until 12',
  'status.0': 'Available',
  'status.1': 'Focusing',
  'status.2': 'Busy',
  'status.3': 'Do not disturb',
  'status.freeToast': "🟢 You're available again.",
  'status.focusToast': '🎯 Focus mode: only people inside your private room can connect.',
  'status.busyToast': '🔴 Your status is now “Busy”.',
  'status.dndToast': '🔕 Do not disturb is on; notifications are muted.',

  // ── Zones (ids per contract v2) ──
  'zone.lobby': 'Lobby',
  'zone.meeting': 'Meeting room',
  'zone.cafe': 'Café',
  'zone.focusA': 'Focus A',
  'zone.focusB': 'Focus B',
  'zone.openSpace': 'Open workspace',
  'zone.cafeCorner': 'Café private corner',
  'zone.hallway': 'Hallway',
  'zone.library': 'Library',
  'zone.gameRoom': 'Game room',
  'zone.terrace': 'Terrace & yard',
  'zone.studio': 'Collaboration studio',
  'zone.focusC': 'Focus C',
  'zone.lounge': 'Lounge',
  'zone.0': 'Lobby',
  'zone.1': 'Meeting room',
  'zone.2': 'Café',
  'zone.3': 'Focus A',
  'zone.4': 'Focus B',
  'zone.5': 'Open workspace',
  'zone.6': 'Café private corner',
  'zone.7': 'Hallway',
  'zone.8': 'Library',
  'zone.9': 'Game room',
  'zone.10': 'Terrace & yard',
  'zone.11': 'Collaboration studio',
  'zone.12': 'Focus C',
  'zone.13': 'Lounge',
  'zone.private': 'Private',
  'zone.public': 'Public',
  'zone.current': 'Current zone',
  'zone.entered': 'You entered {zone}',

  // ── Help ──
  'help.title': 'Nestwork guide',
  'help.move': 'or arrow keys — walk',
  'help.run': 'Run',
  'help.interact': 'Interact with the whiteboard, notice board, coffee, and meeting table',
  'help.chatKey': 'Jump to the chat box',
  'help.clickMove': 'Click the map — walk there automatically',
  'help.sit': 'Sit on a nearby chair or sofa',
  'help.mobile': '📱 On mobile, move with the joystick and interact with ✋.',
  'help.proximity': '🎙️ Audio and video only connect with nearby teammates (within 5 steps); closer means louder.',
  'help.privateRooms': '🔒 The meeting and focus rooms are private: sound does not cross their walls.',
  'help.focusStatus': '🎯 “Focusing” status means nobody outside your private room can connect to you.',
  'help.chatScopes': '💬 “Nearby” chat only reaches people next to you; tap a name in People for a private message.',
  'help.searchShortcut': 'Search people, rooms, or objects',
  'help.shortcuts': 'Keyboard shortcuts',
  'help.tour': 'Welcome tour',
  'help.tourNext': 'Got it, next',
  'help.tourSkip': 'Skip tour',

  // ── Settings ──
  'settings.title': 'Settings',
  'settings.open': 'Open settings',
  'settings.theme': 'Theme',
  'settings.themeDark': 'Dark',
  'settings.themeLight': 'Light',
  'settings.dayCycle': 'Office light',
  'settings.day': 'Day',
  'settings.dusk': 'Dusk',
  'settings.night': 'Night',
  'settings.auto': 'Auto',
  'settings.dayCycleHint': 'Auto follows your device clock.',
  'settings.quality': 'Graphics quality',
  'settings.qualityLow': 'Low',
  'settings.qualityMedium': 'Medium',
  'settings.qualityHigh': 'High',
  'settings.spatialAudio': 'Spatial audio',
  'settings.spatialAudioHint': 'Each voice is heard by distance and direction.',
  'settings.notifications': 'Notifications',
  'settings.notificationsHint': "We'll let you know about mentions and private messages.",
  'settings.reducedMotion': 'Reduce motion',
  'settings.reducedMotionHint': 'Fewer animations and ambient particles.',
  'settings.audioOnly': 'Audio only',
  'settings.audioOnlyHint': 'Keeps video off to save bandwidth.',
  'settings.reset': 'Reset settings',
  'settings.resetDone': 'Settings are back to defaults.',
  'settings.saved': 'Saved',

  // ── Games & music ──
  'game.title': 'Game room',
  'game.ticTacToe': 'Tic-tac-toe',
  'game.connectFour': 'Connect Four',
  'game.yourTurn': 'Your turn',
  'game.opponentTurn': "{name}'s turn",
  'game.youWin': 'You win! 🎉',
  'game.youLose': '{name} wins',
  'game.draw': "It's a draw",
  'game.rematch': 'Rematch',
  'game.waitingOpponent': 'Waiting for an opponent…',
  'game.joinGame': 'Join game',
  'game.leaveGame': 'Leave game',
  'game.music': 'Music corner',
  'game.piano': 'Piano',
  'game.play': 'Play',
  'game.stop': 'Stop',
  'game.fountain': 'Wishing fountain',
  'game.makeWish': 'Make a wish',
  'game.wishPlaceholder': 'Write your wish…',
  'game.wishSent': 'Your wish landed in the pond ✨',
  'game.score': 'Score: {score}',

  // ── Collaboration ──
  'collab.whiteboard': '🖍️ Shared whiteboard',
  'collab.boardClear': '🧹 Clear all',
  'collab.boardHint': 'Draw with mouse or finger; it syncs for everyone.',
  'collab.pen': 'Pen',
  'collab.eraser': 'Eraser',
  'collab.color': 'Color',
  'collab.stickyNote': 'Sticky note',
  'collab.tasks': 'Task board',
  'collab.addTask': 'Add task',
  'collab.taskPlaceholder': 'Write a task…',
  'collab.taskDone': 'Done',
  'collab.poll': 'Poll',
  'collab.addPoll': 'Create poll',
  'collab.pollQuestion': "What's your question?",
  'collab.vote': 'Vote',
  'collab.votes': '{count} votes',
  'collab.timer': 'Focus timer',
  'collab.pomodoro': 'Shared Pomodoro',
  'collab.start': 'Start',
  'collab.pause': 'Pause',
  'collab.resetTimer': 'Reset',
  'collab.focusTime': 'Focus time',
  'collab.breakTime': 'Break time',
  'collab.notes': 'Meeting notes',
  'collab.meetingNotes': 'Meeting notes',
  'collab.notePlaceholder': 'Write your note…',
  'collab.noticeBoard': '📌 Notice board',
  'collab.noticePlaceholder': 'Write a note for everyone…',
  'collab.noticeSave': 'Post to board',
  'collab.calendar': 'Office day calendar',
  'collab.todayEvents': "Today's events",
  'collab.addEvent': 'Add event',
  'collab.sharedLink': 'Shared link',
  'collab.copyLink': 'Copy link',

  // ── Object interactions ──
  'interact.whiteboard': 'Whiteboard',
  'interact.notice': 'Notice board',
  'interact.coffee': 'Coffee',
  'interact.meetingTable': 'Meeting table',
  'interact.tv': 'TV',
  'interact.games': 'Games',
  'interact.music': 'Music & piano',
  'interact.taskBoard': 'Task board',
  'interact.poll': 'Poll',
  'interact.timer': 'Focus timer',
  'interact.book': 'Book & meeting notes',
  'interact.fountain': 'Fountain & wishes',
  'interact.calendar': 'Day calendar',
  'interact.sitHere': 'Sit here',
  'interact.pressE': 'Press E for {action}',

  // ── Toasts ──
  'toast.welcome': 'Hi {name}! Welcome to Nestwork 👋',
  'toast.reconnected': 'Reconnected ✅',
  'toast.dmFrom': 'Private message from {name} 💌',
  'toast.noteUpdated': '📌 The notice board was updated',
  'toast.noteSaved': '📌 Your note is on the board.',
  'toast.boardCleared': '🧹 Whiteboard cleared.',
  'toast.coffeeReady': '☕ Your coffee is ready; enjoy!',
  'toast.meetingTable': '💬 You are at the meeting table; nearby people can hear you.',
  'toast.tv': '📺 The lobby TV is on; only office news for now 🙂',
  'toast.micDenied': '🎙️ Mic permission was denied; enable it in browser settings. The rest of the office still works.',
  'toast.camDenied': '📷 Camera permission was denied; enable it in browser settings. The rest of the office still works.',
  'toast.pickPerson': 'Pick someone from People first.',
  'toast.knockSent': 'You knocked; wait for an answer 🚪',
  'toast.knockFrom': '{name} is knocking 🚪',
  'toast.mentionFrom': '{name} mentioned you',
  'toast.copiedLink': 'Invite link copied ✅',
  'toast.joined': '{name} joined the office',
  'toast.left': '{name} left the office',

  // ── Avatar ──
  'avatar.customize': 'Customize avatar',
  'avatar.skin': 'Skin tone',
  'avatar.hairStyle': 'Hair style',
  'avatar.hairColor': 'Hair color',
  'avatar.body': 'Outfit',
  'avatar.accessory': 'Accessory',
  'avatar.none': 'None',
  'avatar.glasses': 'Glasses',
  'avatar.hat': 'Hat',
  'avatar.headphones': 'Headphones',
  'avatar.bowtie': 'Bow tie',
  'avatar.random': 'Random',
  'avatar.preview': 'Preview',

  // ── Rooms & invites ──
  'room.inviteTitle': 'Invite to the office',
  'room.inviteHint': 'Send this link; whoever opens it lands in this room.',
  'room.code': 'Room code',
  'room.copyInvite': 'Copy invite link',
  'room.create': 'Create a new room',
  'room.join': 'Join room',
  'room.main': 'Main room',

  // ── Connection ──
  'conn.qualityGood': 'Good connection',
  'conn.qualityFair': 'Fair connection',
  'conn.qualityPoor': 'Poor connection',
  'conn.ping': 'Ping {ms} ms',
  'conn.reconnect': 'Reconnect',
  'conn.lost': 'Connection lost; reconnecting…',
  'conn.status': 'Connection status',

  // ── Accessibility ──
  'a11y.searchPlaceholder': 'Search people, rooms, or objects…',
  'a11y.searchTitle': 'Quick search',
  'a11y.noResults': 'Nothing found.',
  'a11y.mapLabel': 'Virtual office map',
  'a11y.videoBar': 'Video of nearby teammates',
  'a11y.controls': 'Controls',
};

// Back-compat shape for older importers: a single English table.
export const DICT = { en: STRINGS };

function storageGet() {
  try { return globalThis.localStorage?.getItem(LANG_STORAGE_KEY) || null; } catch { return null; }
}
function storageSet(lang) {
  try { globalThis.localStorage?.setItem(LANG_STORAGE_KEY, lang); } catch { /* private mode */ }
}

export function isLang(lang) { return lang === DEFAULT_LANG; }
export function dirFor() { return 'ltr'; }
export function getLang() { return DEFAULT_LANG; }

/** Plain number formatting (English digits). */
export function fmtNum(value) {
  return String(value);
}

/**
 * Look up a string. Accepted shapes:
 *   t(key) · t(key, vars) · t(key, lang, vars) [legacy, lang ignored]
 * Unknown key -> the key itself, so it shows up in QA.
 */
export function t(key, vars, legacyVars) {
  if (typeof vars === 'string') vars = legacyVars; // legacy t(key, lang, vars)
  let str = STRINGS[key] ?? key;
  if (vars && typeof vars === 'object') {
    str = str.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
  }
  return str;
}

/**
 * Apply English strings to the DOM: text [data-i18n], placeholder
 * [data-i18n-ph], title [data-i18n-title], aria-label [data-i18n-aria].
 * Also forces document lang="en" dir="ltr" and the Nestwork title.
 * Legacy applyI18n(lang, root) is tolerated; the lang argument is ignored.
 */
export function applyI18n(root, legacyRoot) {
  if (typeof root === 'string') root = legacyRoot; // legacy applyI18n(lang, root)
  const doc = globalThis.document;
  if (!doc) return DEFAULT_LANG;
  const scope = root || doc;
  const apply = (selector, attr, set) => {
    scope.querySelectorAll?.(selector).forEach((el) => {
      const key = el.getAttribute(attr);
      if (key) set(el, t(key));
    });
  };
  apply('[data-i18n]', 'data-i18n', (el, v) => { el.textContent = v; });
  apply('[data-i18n-ph]', 'data-i18n-ph', (el, v) => { el.setAttribute('placeholder', v); });
  apply('[data-i18n-title]', 'data-i18n-title', (el, v) => { el.setAttribute('title', v); });
  apply('[data-i18n-aria]', 'data-i18n-aria', (el, v) => { el.setAttribute('aria-label', v); });
  if (!root || root === doc) {
    doc.documentElement.lang = DEFAULT_LANG;
    doc.documentElement.dir = 'ltr';
    doc.title = `${t('common.appName')} — Virtual office`;
  }
  return DEFAULT_LANG;
}

/**
 * Force English/LTR. Any argument is ignored; the stored value is rewritten
 * to 'en' so a previously saved non-English choice cannot come back.
 */
export function setLang() {
  const changed = storageGet() !== DEFAULT_LANG;
  storageSet(DEFAULT_LANG);
  applyI18n();
  if (changed && globalThis.dispatchEvent && globalThis.CustomEvent) {
    globalThis.dispatchEvent(new CustomEvent('hamneshin-lang-change', { detail: DEFAULT_LANG }));
  }
  return DEFAULT_LANG;
}

/** No language switch exists anymore; kept as a safe no-op for old callers. */
export function toggleLang() {
  return setLang();
}

/** Module init: force en/LTR and wire ctx.t / ctx.lang for other modules. */
export function init(ctx) {
  setLang();
  if (ctx && typeof ctx === 'object') {
    ctx.t = (key, vars) => t(key, vars);
    ctx.lang = () => DEFAULT_LANG;
  }
  return DEFAULT_LANG;
}

export default { DICT, STRINGS, LANGS, t, applyI18n, setLang, getLang, toggleLang, fmtNum, dirFor, init };
