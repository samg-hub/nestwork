// Nestwork — WebRTC mesh with nearby coworkers only (near from Blood) — v2
// Perfect negotiation (polite = smaller id), cap of 8 connections, PC closed when moving away.
// v2: spatial audio via StereoPanner+Gain, device/speaker selection, adaptive video quality and
// audio-only mode, quality badge from getStats, resilient ICE restart with PC recreation,
// pin/spotlight (bandwidth priority; does not bypass proximity/privacy rules),
// screen sharing with system/tab audio, and the user's own optional TURN from localStorage.
// Mic/camera/screen are optional; denied permission or a missing device does not break the app.
// No paid TURN service is enabled or signed up for here; only a configuration the user
// themselves placed in hamneshin-turn is read.

const DEFAULT_ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun.cloudflare.com:3478" },
];
const MAX_PEERS = 8;
const STATS_INTERVAL_MS = 2000;
const DISCONNECTED_GRACE_MS = 5000; // tolerate a brief network drop, then restart
const MAX_ICE_RESTARTS = 3;
const RECREATE_COOLDOWN_MS = 4000;

// Video quality tiers: bitrate/frame caps and resolution scale applied to the sender.
export const VIDEO_TIERS = {
  high:   { width: 1280, height: 720, frameRate: 30, maxBitrate: 1_500_000, scale: 1 },
  medium: { width: 640,  height: 480, frameRate: 24, maxBitrate: 600_000,   scale: 1 },
  low:    { width: 320,  height: 240, frameRate: 15, maxBitrate: 180_000,   scale: 2 },
};
const TIER_ORDER = ["low", "medium", "high"];

export class RtcManager {
  /**
   * @param {object} opts
   * @param {(to:any, data:object)=>void} opts.sendSignal
   * @param {(id:any, stream:MediaStream|null)=>void} [opts.onStream] remote stream for the video tile
   * @param {(id:any, state:string)=>void} [opts.onState]
   * @param {(local:object)=>void} [opts.onLocal] change in my own mic/camera/screen state
   * @param {(id:any, quality:object)=>void} [opts.onQuality] per-peer connection quality from getStats
   * @param {(devices:object)=>void} [opts.onDevices] device list change (devicechange)
   */
  constructor({ sendSignal, onStream, onState, onLocal, onQuality, onDevices } = {}) {
    this.sendSignal = sendSignal || (() => {});
    this.onStream = onStream || (() => {});
    this.onState = onState || (() => {});
    this.onLocal = onLocal || (() => {});
    this.onQuality = onQuality || (() => {});
    this.onDevices = onDevices || (() => {});
    this.myId = null;
    this.peers = new Map(); // id -> entry (pc, polite, volume, pan, quality, timers, audio graph…)
    this.nearIds = new Set();
    this.deadUntil = new Map();
    this.localStream = typeof MediaStream !== "undefined" ? new MediaStream() : null;
    this.micTrack = null;
    this.camTrack = null;
    this.screenTrack = null;
    this.screenAudioTrack = null;
    this.micDenied = false;
    this.camDenied = false;
    this.supported = typeof RTCPeerConnection !== "undefined";

    // v2 state
    this.spotlightId = null;
    this.spatialEnabled = true;
    this.masterVolume = 1;
    this.audioOnly = false;
    this.videoQuality = "auto"; // auto | high | medium | low | audio-only
    this.audioCtx = null;
    this.statsTimer = null;
    this.selectedDevices = loadJson("hamneshin-devices", {}) || {}; // {mic, camera, speaker}
    this.sinkId = this.selectedDevices.speaker || "";
    this._deviceChangeHandler = () => {
      this.listDevices().then((d) => { try { this.onDevices(d); } catch (_) {} }).catch(() => {});
    };
    try { navigator.mediaDevices?.addEventListener?.("devicechange", this._deviceChangeHandler); } catch (_) {}
  }

  setMyId(id) { this.myId = id; }
  setOnQuality(cb) { this.onQuality = cb || (() => {}); }

  get micOn() { return !!this.micTrack && this.micTrack.enabled && this.micTrack.readyState === "live"; }
  get camOn() { return !!this.camTrack && this.camTrack.enabled && this.camTrack.readyState === "live"; }
  get screenOn() { return !!this.screenTrack && this.screenTrack.readyState === "live"; }
  get screenAudioOn() { return !!this.screenAudioTrack && this.screenAudioTrack.readyState === "live"; }
  get hasTurn() { return readTurnServers().length > 0; }

  localState() {
    return {
      micOn: this.micOn, camOn: this.camOn, screenOn: this.screenOn,
      screenAudioOn: this.screenAudioOn,
      micDenied: this.micDenied, camDenied: this.camDenied,
      supported: this.supported, stream: this.previewStream(),
      // v2 (additive; older consumers ignore these)
      audioOnly: this.audioOnly, videoQuality: this.videoQuality,
      spotlightId: this.spotlightId, spatialEnabled: this.spatialEnabled,
      hasTurn: this.hasTurn,
      devices: { ...this.selectedDevices }, sinkId: this.sinkId,
      sinkSupported: sinkSupported(),
    };
  }
  emitLocal() { this.onLocal(this.localState()); }

  // My preview stream: screen video if on, otherwise camera
  previewStream() {
    const tracks = [];
    const v = this.screenOn ? this.screenTrack : (this.camOn ? this.camTrack : null);
    if (v) tracks.push(v);
    if (this.micTrack) tracks.push(this.micTrack);
    return tracks.length && typeof MediaStream !== "undefined" ? new MediaStream(tracks) : null;
  }

  // ───── User ICE / TURN configuration ─────
  // hamneshin-turn can be one of these (JSON):
  //   [{urls:"turn:host:3478",username:"…",credential:"…"}]
  //   {iceServers:[…]}  or  a single object {urls,username,credential}
  // An invalid value is silently ignored and the default STUN remains.
  iceServers() {
    return [...DEFAULT_ICE_SERVERS, ...readTurnServers()];
  }
  // For the UI, only show whether TURN exists; the credential is never exposed.
  iceInfo() { return { hasTurn: this.hasTurn, stun: DEFAULT_ICE_SERVERS.length }; }

  // ───── My media ─────
  micConstraints() {
    const audio = {
      echoCancellation: true, noiseSuppression: true, autoGainControl: true,
      channelCount: { ideal: 1 }, sampleRate: { ideal: 48000 },
    };
    if (this.selectedDevices.mic) audio.deviceId = { ideal: this.selectedDevices.mic };
    return { audio };
  }
  camConstraints() {
    const tier = VIDEO_TIERS[this.effectiveTier()] || VIDEO_TIERS.medium;
    const video = {
      width: { ideal: tier.width }, height: { ideal: tier.height },
      frameRate: { ideal: tier.frameRate }, facingMode: "user",
    };
    if (this.selectedDevices.camera) {
      video.deviceId = { ideal: this.selectedDevices.camera };
      delete video.facingMode; // deviceId an explicit deviceId conflicts with facingMode in some browsers
    }
    return { video };
  }

  async toggleMic() {
    if (!this.supported || !navigator.mediaDevices?.getUserMedia) {
      this.micDenied = true; this.emitLocal(); return false;
    }
    this.resumeAudio();
    if (this.micTrack && this.micTrack.readyState === "live") {
      this.micTrack.enabled = !this.micTrack.enabled;
      this.emitLocal();
      return this.micOn;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia(this.micConstraints());
      this.adoptMicTrack(s.getAudioTracks()[0]);
      this.emitLocal();
      return true;
    } catch (_) {
      this.micDenied = true;
      this.emitLocal();
      return false;
    }
  }

  adoptMicTrack(track) {
    if (!track) return;
    const wasEnabled = this.micTrack ? this.micTrack.enabled : true;
    if (this.micTrack && this.micTrack !== track) { try { this.micTrack.stop(); } catch (_) {} }
    this.micTrack = track;
    track.enabled = wasEnabled;
    this.micDenied = false;
    track.addEventListener?.("ended", () => {
      if (this.micTrack === track) { this.micTrack = null; this.emitLocal(); }
    });
    this.attachTrackToPeers(track, "audio");
  }

  async toggleCam() {
    if (!this.supported || !navigator.mediaDevices?.getUserMedia) {
      this.camDenied = true; this.emitLocal(); return false;
    }
    this.resumeAudio();
    if (this.camTrack && this.camTrack.readyState === "live") {
      this.camTrack.enabled = !this.camTrack.enabled;
      this.emitLocal();
      return this.camOn;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia(this.camConstraints());
      this.adoptCamTrack(s.getVideoTracks()[0]);
      this.emitLocal();
      return true;
    } catch (_) {
      this.camDenied = true;
      this.emitLocal();
      return false;
    }
  }

  adoptCamTrack(track) {
    if (!track) return;
    const wasEnabled = this.camTrack ? this.camTrack.enabled : true;
    if (this.camTrack && this.camTrack !== track) { try { this.camTrack.stop(); } catch (_) {} }
    this.camTrack = track;
    track.enabled = wasEnabled;
    this.camDenied = false;
    track.addEventListener?.("ended", () => {
      if (this.camTrack === track) { this.camTrack = null; this.emitLocal(); }
    });
    if (!this.screenOn && !this.audioOnly) this.attachTrackToPeers(track, "video");
    this.applyAllSenderParams();
  }

  setMicEnabled(on) {
    if (this.micTrack?.readyState === "live") { this.micTrack.enabled = !!on; this.emitLocal(); }
    return this.micOn;
  }
  setCamEnabled(on) {
    if (this.camTrack?.readyState === "live") { this.camTrack.enabled = !!on; this.emitLocal(); }
    return this.camOn;
  }

  // Screen sharing with audio (if the browser/source provides audio; otherwise video only).
  async toggleScreen() {
    if (this.screenOn) { this.stopScreen(); return false; }
    if (!navigator.mediaDevices?.getDisplayMedia) return false;
    this.resumeAudio();
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 30 } },
        // Screen audio must not get speech audio processing.
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        selfBrowserSurface: "exclude",
        surfaceSwitching: "include",
      });
      this.screenTrack = s.getVideoTracks()[0] || null;
      this.screenAudioTrack = s.getAudioTracks()[0] || null;
      if (!this.screenTrack) { this.screenAudioTrack = null; return false; }
      this.screenTrack.addEventListener("ended", () => this.stopScreen());
      this.screenAudioTrack?.addEventListener("ended", () => {
        this.detachScreenAudioFromPeers();
        this.screenAudioTrack = null;
        this.emitLocal();
      });
      if (!this.audioOnly) this.attachTrackToPeers(this.screenTrack, "video");
      if (this.screenAudioTrack) this.attachScreenAudioToPeers(this.screenAudioTrack);
      this.applyAllSenderParams();
      this.emitLocal();
      return true;
    } catch (_) {
      return false; // user cancelled; nothing breaks
    }
  }

  stopScreen() {
    if (this.screenTrack) { try { this.screenTrack.stop(); } catch (_) {} this.screenTrack = null; }
    if (this.screenAudioTrack) {
      this.detachScreenAudioFromPeers();
      try { this.screenAudioTrack.stop(); } catch (_) {}
      this.screenAudioTrack = null;
    }
    // Restore the camera (if present and not audio-only) in place of the screen
    if (!this.audioOnly && this.camTrack && this.camTrack.readyState === "live") {
      this.attachTrackToPeers(this.camTrack, "video");
    } else if (!this.audioOnly) this.detachKindFromPeers("video");
    this.emitLocal();
  }

  // Attach the fresh track to every PC: replace a same-kind sender if present, else addTrack (auto negotiation)
  attachTrackToPeers(track, kind) {
    for (const entry of this.peers.values()) {
      const sender = findSender(entry.pc, kind);
      if (sender) sender.replaceTrack(track).catch(() => {});
      else addTrackTagged(entry.pc, track, this.localStream, kind);
    }
  }

  detachKindFromPeers(kind) {
    for (const entry of this.peers.values()) {
      const sender = findSender(entry.pc, kind);
      if (sender) sender.replaceTrack(null).catch(() => {});
    }
  }

  // Screen audio is a second audio track (separate from the mic) so both arrive at once.
  attachScreenAudioToPeers(track) {
    for (const entry of this.peers.values()) {
      const sender = entry.pc.getSenders().find((s) => s._kind === "screen-audio");
      if (sender) sender.replaceTrack(track).catch(() => {});
      else addTrackTagged(entry.pc, track, this.localStream, "screen-audio");
    }
  }
  detachScreenAudioFromPeers() {
    for (const entry of this.peers.values()) {
      const sender = entry.pc.getSenders().find((s) => s._kind === "screen-audio");
      if (!sender) continue;
      // removeTrack triggers renegotiation and the extra m-line is cleaned up.
      try { entry.pc.removeTrack(sender); } catch (_) { sender.replaceTrack(null).catch(() => {}); }
    }
  }

  // ───── Devices ─────
  /**
   * Grouped device list. Without permission, labels may be empty;
   * in that case a fallback English label is provided and no error is thrown.
   * @returns {Promise<{audioinput:object[],videoinput:object[],audiooutput:object[],all:object[],
   *   selected:object, sinkId:string, sinkSupported:boolean}>}
   */
  async listDevices() {
    const empty = { audioinput: [], videoinput: [], audiooutput: [], all: [] };
    let devices = [];
    try { devices = await navigator.mediaDevices?.enumerateDevices?.() || []; } catch (_) {}
    const counters = {};
    for (const d of devices) {
      if (!empty[d.kind]) continue;
      counters[d.kind] = (counters[d.kind] || 0) + 1;
      const fallback = { audioinput: "Microphone", videoinput: "Camera", audiooutput: "Speaker" }[d.kind];
      const item = {
        deviceId: d.deviceId, kind: d.kind, groupId: d.groupId || "",
        label: d.label || `${fallback} ${counters[d.kind]}`,
        selected: this.isSelectedDevice(d.kind, d.deviceId),
      };
      empty[d.kind].push(item);
      empty.all.push(item);
    }
    return {
      ...empty,
      selected: { ...this.selectedDevices },
      sinkId: this.sinkId, sinkSupported: sinkSupported(),
    };
  }

  isSelectedDevice(kind, deviceId) {
    if (kind === "audioinput") return this.selectedDevices.mic === deviceId;
    if (kind === "videoinput") return this.selectedDevices.camera === deviceId;
    if (kind === "audiooutput") return this.sinkId === deviceId;
    return false;
  }

  /**
   * Select a device. kind: "mic"|"audioinput" | "camera"|"videoinput" | "speaker"|"audiooutput"
   * If mic/camera is on it switches live; if off it is saved for the next turn-on.
   * Failure to acquire the new device keeps the previous one and returns false.
   */
  async setDevice(kind, deviceId) {
    const k = normalizeDeviceKind(kind);
    if (!k) return false;
    if (k === "speaker") return this.setSink(deviceId);
    this.selectedDevices[k] = deviceId || "";
    saveJson("hamneshin-devices", this.selectedDevices);
    try {
      if (k === "mic" && this.micTrack?.readyState === "live") {
        const s = await navigator.mediaDevices.getUserMedia(this.micConstraints());
        this.adoptMicTrack(s.getAudioTracks()[0]);
      } else if (k === "camera" && this.camTrack?.readyState === "live") {
        const s = await navigator.mediaDevices.getUserMedia(this.camConstraints());
        this.adoptCamTrack(s.getVideoTracks()[0]);
      }
    } catch (_) {
      // New device unavailable; the previous one stays in place.
      if (k === "mic" && !this.micTrack) this.micDenied = true;
      if (k === "camera" && !this.camTrack) this.camDenied = true;
      this.emitLocal();
      return false;
    }
    this.emitLocal();
    return true;
  }

  /** Select speaker/audio output. In browsers without setSinkId it is only saved and false is returned. */
  async setSink(deviceId) {
    this.sinkId = deviceId || "";
    this.selectedDevices.speaker = this.sinkId;
    saveJson("hamneshin-devices", this.selectedDevices);
    let ok = false;
    // WebAudio graph output (spatial audio), if supported.
    if (this.audioCtx?.setSinkId) {
      try { await this.audioCtx.setSinkId(this.sinkId); ok = true; } catch (_) {}
    }
    // And audio elements (fallback path when the graph is inactive).
    for (const entry of this.peers.values()) {
      if (entry.audioEl?.setSinkId) {
        try { await entry.audioEl.setSinkId(this.sinkId); ok = true; } catch (_) {}
      }
    }
    this.emitLocal();
    return ok || !this.sinkId; // returning to default always counts as success
  }

  // ───── Video quality / audio-only ─────
  /** mode: "auto" | "high" | "medium" | "low" | "audio-only" */
  setVideoQuality(mode) {
    if (!["auto", "high", "medium", "low", "audio-only"].includes(mode)) return this.videoQuality;
    this.videoQuality = mode;
    this.setAudioOnly(mode === "audio-only", { keepMode: true });
    // Also bring camera resolution near the selected tier (ideal; failure is fine).
    if (!this.audioOnly && this.camTrack?.applyConstraints) {
      const tier = VIDEO_TIERS[this.effectiveTier()];
      this.camTrack.applyConstraints({
        width: { ideal: tier.width }, height: { ideal: tier.height },
        frameRate: { ideal: tier.frameRate },
      }).catch(() => {});
    }
    this.applyAllSenderParams();
    this.emitLocal();
    return this.videoQuality;
  }

  /** Audio-only mode: video sending (camera/screen) stops; local preview remains. */
  setAudioOnly(on, { keepMode = false } = {}) {
    const next = !!on;
    if (next === this.audioOnly) { if (!keepMode && next) this.videoQuality = "audio-only"; return this.audioOnly; }
    this.audioOnly = next;
    if (!keepMode) this.videoQuality = next ? "audio-only" : "auto";
    if (next) {
      this.detachKindFromPeers("video");
    } else {
      const v = this.screenOn ? this.screenTrack
        : (this.camTrack?.readyState === "live" ? this.camTrack : null);
      if (v) this.attachTrackToPeers(v, "video");
    }
    this.applyAllSenderParams();
    this.emitLocal();
    return this.audioOnly;
  }

  // Effective tier by peer count: a large mesh means lighter video for everyone.
  effectiveTier() {
    if (this.videoQuality !== "auto" && this.videoQuality !== "audio-only") return this.videoQuality;
    const n = this.peers.size;
    if (n > 6) return "low";
    if (n > 3) return "medium";
    return "high";
  }

  applyAllSenderParams() {
    for (const entry of this.peers.values()) this.applySenderParams(entry);
  }

  applySenderParams(entry) {
    const sender = findSender(entry.pc, "video");
    if (!sender?.getParameters) return;
    try {
      const params = sender.getParameters();
      if (!params.encodings?.length) params.encodings = [{}];
      const enc = params.encodings[0];
      const spotlight = this.spotlightId != null && String(entry.id) === String(this.spotlightId);
      // In auto, each peer's tier is adjusted separately by its measured quality.
      const tierName = this.videoQuality === "auto"
        ? (entry.autoTier || this.effectiveTier())
        : this.effectiveTier();
      const tier = VIDEO_TIERS[spotlight && tierName !== "high" ? bumpTier(tierName) : tierName];
      enc.maxBitrate = Math.round(tier.maxBitrate * (spotlight ? 1.5 : 1));
      enc.maxFramerate = tier.frameRate;
      enc.scaleResolutionDownBy = tier.scale;
      enc.priority = spotlight ? "high" : "medium";
      if ("networkPriority" in enc) enc.networkPriority = spotlight ? "high" : "medium";
      params.degradationPreference = this.screenOn ? "maintain-resolution" : "balanced";
      sender.setParameters(params).catch(() => {});
    } catch (_) { /* some browsers reject parameters before negotiation */ }
  }

  // ───── Spotlight / pin ─────
  /**
   * A pinned peer gets bandwidth priority and a guaranteed slot within the 8-connection
   * cap, and its volume stays at least medium. Proximity/private-room rules are not
   * bypassed: if it moves away its connection closes like the rest (office privacy).
   * setSpotlight(null) removes the pin.
   */
  setSpotlight(id) {
    this.spotlightId = id ?? null;
    for (const entry of this.peers.values()) {
      this.applySpatial(entry);
      this.applySenderParams(entry);
    }
    this.emitLocal();
    return this.spotlightId;
  }
  getSpotlight() { return this.spotlightId; }

  // ───── Spatial audio ─────
  setSpatialEnabled(on) {
    this.spatialEnabled = !!on;
    for (const entry of this.peers.values()) this.applySpatial(entry);
    this.emitLocal();
    return this.spatialEnabled;
  }
  setMasterVolume(v) {
    this.masterVolume = clamp01(v);
    for (const entry of this.peers.values()) this.applySpatial(entry);
    return this.masterVolume;
  }

  /**
   * A peer's volume and pan. vol: 0..1 (from distance/privacy), pan: -1 left to +1 right.
   * If the peer is not connected yet, the value is stored and applied on connect.
   */
  setSpatial(id, vol, pan) {
    let entry = this.peers.get(id);
    if (!entry) {
      if (!this.pendingSpatial) this.pendingSpatial = new Map();
      this.pendingSpatial.set(id, { volume: clamp01(vol ?? 1), pan: clampPan(pan ?? 0) });
      return;
    }
    entry.volume = clamp01(vol ?? entry.volume ?? 1);
    entry.pan = clampPan(pan ?? entry.pan ?? 0);
    this.applySpatial(entry);
  }

  ensureAudioCtx() {
    if (this.audioCtx) return this.audioCtx;
    const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    try {
      this.audioCtx = new AC();
      this.audioCtx.addEventListener?.("statechange", () => {
        for (const entry of this.peers.values()) this.applySpatial(entry);
      });
      if (this.sinkId && this.audioCtx.setSinkId) {
        this.audioCtx.setSinkId(this.sinkId).catch(() => {});
      }
    } catch (_) { this.audioCtx = null; }
    return this.audioCtx;
  }
  resumeAudio() {
    const ctx = this.ensureAudioCtx();
    if (ctx?.state === "suspended") ctx.resume().catch(() => {});
    for (const entry of this.peers.values()) entry.audioEl?.play?.().catch(() => {});
  }

  // Per-peer graph: MediaStreamSource -> Gain -> StereoPanner -> output.
  // The audio element also plays (muted); without it Chrome does not deliver the remote
  // stream to WebAudio. If the AudioContext is suspended, audio comes from the element
  // so there is no sudden silence.
  ensureAudioGraph(entry) {
    const ctx = this.ensureAudioCtx();
    if (!ctx || !entry.remoteStream?.getAudioTracks?.().length) return null;
    try {
      if (entry.audioGraph) {
        try { entry.audioGraph.source.disconnect(); } catch (_) {}
        try { entry.audioGraph.gain.disconnect(); } catch (_) {}
        try { entry.audioGraph.panner?.disconnect(); } catch (_) {}
      }
      const source = ctx.createMediaStreamSource(entry.remoteStream);
      const gain = ctx.createGain();
      const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      source.connect(gain);
      if (panner) { gain.connect(panner); panner.connect(ctx.destination); }
      else gain.connect(ctx.destination);
      entry.audioGraph = { source, gain, panner };
    } catch (_) { entry.audioGraph = null; }
    return entry.audioGraph;
  }

  applySpatial(entry) {
    const spotlight = this.spotlightId != null && String(entry.id) === String(this.spotlightId);
    let vol = clamp01(entry.volume ?? 1);
    if (spotlight) vol = Math.max(vol, 0.85);
    vol *= this.masterVolume;
    const pan = this.spatialEnabled ? clampPan(entry.pan ?? 0) : 0;
    const ctx = this.audioCtx;
    const graphLive = !!(entry.audioGraph && ctx && ctx.state === "running");
    if (graphLive) {
      const t = ctx.currentTime;
      try {
        entry.audioGraph.gain.gain.setTargetAtTime(vol, t, 0.08);
        entry.audioGraph.panner?.pan.setTargetAtTime(pan, t, 0.08);
      } catch (_) {
        entry.audioGraph.gain.gain.value = vol;
        if (entry.audioGraph.panner) entry.audioGraph.panner.pan.value = pan;
      }
      if (entry.audioEl) { entry.audioEl.muted = true; entry.audioEl.volume = 1; }
    } else if (entry.audioEl) {
      // Fallback path: no pan, volume only on the element.
      entry.audioEl.muted = false;
      entry.audioEl.volume = vol;
    }
  }

  // ───── Nearby peer management ─────
  /**
   * @param {Array<{id:any, volume?:number, vol?:number, pan?:number}>} list
   * Nearby peers with desired volume (and pan, if provided). Spotlight sorts first.
   */
  setNearPeers(list) {
    if (!this.supported) return;
    const wanted = [...list]
      .sort((a, b) => {
        const sa = this.spotlightId != null && String(a.id) === String(this.spotlightId) ? 1 : 0;
        const sb = this.spotlightId != null && String(b.id) === String(this.spotlightId) ? 1 : 0;
        return sb - sa || (b.volume ?? b.vol ?? 0) - (a.volume ?? a.vol ?? 0);
      })
      .slice(0, MAX_PEERS);
    const wantedIds = new Set(wanted.map((w) => w.id));
    this.nearIds = wantedIds;

    for (const id of [...this.peers.keys()]) {
      if (!wantedIds.has(id)) this.closePeer(id, true);
    }
    const now = performance.now();
    for (const w of wanted) {
      let entry = this.peers.get(w.id);
      if (!entry) {
        if (this.deadUntil.get(w.id) > now) continue;
        entry = this.createPeer(w.id);
      }
      entry.volume = clamp01(w.volume ?? w.vol ?? entry.volume ?? 1);
      if (w.pan != null) entry.pan = clampPan(w.pan);
      this.applySpatial(entry);
    }
    this.applyAllSenderParams(); // peer count changed; re-check the auto tier
    this.syncStatsTimer();
  }

  createPeer(id) {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers(), iceTransportPolicy: "all" });
    const pending = this.pendingSpatial?.get(id);
    const entry = {
      id, pc,
      polite: String(this.myId) < String(id),
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      remoteStream: typeof MediaStream !== "undefined" ? new MediaStream() : null,
      audioEl: null, audioGraph: null,
      volume: pending?.volume ?? 1,
      pan: pending?.pan ?? 0,
      iceRestarts: 0,
      restartTimer: null, graceTimer: null,
      pendingCandidates: [],
      quality: null, autoTier: null, goodCycles: 0,
      lastStats: null, createdAt: Date.now(),
    };
    this.pendingSpatial?.delete(id);
    this.peers.set(id, entry);

    if (this.micTrack?.readyState === "live") addTrackTagged(pc, this.micTrack, this.localStream, "audio");
    const vTrack = this.audioOnly ? null
      : (this.screenOn ? this.screenTrack : (this.camTrack?.readyState === "live" ? this.camTrack : null));
    if (vTrack) addTrackTagged(pc, vTrack, this.localStream, "video");
    if (this.screenAudioOn) addTrackTagged(pc, this.screenAudioTrack, this.localStream, "screen-audio");
    // recvonly transceivers so the other side can send even without a track and negotiation forms
    if (!this.micTrack) pc.addTransceiver("audio", { direction: "sendrecv" }).sender._kind = "audio";
    if (!vTrack) pc.addTransceiver("video", { direction: "sendrecv" }).sender._kind = "video";

    pc.onnegotiationneeded = async () => {
      try {
        entry.makingOffer = true;
        await pc.setLocalDescription();
        if (pc.localDescription) {
          this.sendSignal(id, { description: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } });
        }
      } catch (_) { /* offer collisions are resolved by perfect negotiation */ }
      finally { entry.makingOffer = false; }
    };

    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.sendSignal(id, { candidate: candidate.toJSON ? candidate.toJSON() : candidate });
    };

    pc.ontrack = (ev) => {
      const track = ev.track;
      if (entry.remoteStream && !entry.remoteStream.getTracks().includes(track)) {
        entry.remoteStream.addTrack(track);
      }
      track.addEventListener("ended", () => {
        entry.remoteStream?.removeTrack(track);
        if (track.kind === "audio") { this.ensureAudioGraph(entry); this.applySpatial(entry); }
        this.onStream(id, entry.remoteStream?.getTracks().length ? entry.remoteStream : null);
      });
      track.addEventListener?.("mute", () => this.onStream(id, entry.remoteStream));
      track.addEventListener?.("unmute", () => this.onStream(id, entry.remoteStream));
      if (track.kind === "audio") {
        this.ensureAudioEl(id, entry);
        this.ensureAudioGraph(entry); // track a fresh track (e.g. screen audio) must enter the graph
        this.applySpatial(entry);
      }
      this.onStream(id, entry.remoteStream);
    };

    pc.oniceconnectionstatechange = () => this.onIceState(id, entry, pc.iceConnectionState);
    pc.onconnectionstatechange = () => {
      this.onState(id, pc.connectionState);
      if (pc.connectionState === "failed") this.scheduleRestart(id, entry, 0);
      if (pc.connectionState === "connected") this.markConnected(entry);
    };

    this.applySenderParams(entry);
    this.syncStatsTimer();
    return entry;
  }

  ensureAudioEl(id, entry) {
    if (typeof document === "undefined") return;
    if (!entry.audioEl) {
      const el = document.createElement("audio");
      el.autoplay = true;
      el.playsInline = true;
      el.style.display = "none";
      el.dataset.hamneshinPeer = String(id);
      document.body.appendChild(el);
      entry.audioEl = el;
      if (this.sinkId && el.setSinkId) el.setSinkId(this.sinkId).catch(() => {});
    }
    if (entry.audioEl.srcObject !== entry.remoteStream) entry.audioEl.srcObject = entry.remoteStream;
    this.applySpatial(entry);
    entry.audioEl.play?.().catch(() => { /* autoplay is unlocked after user interaction */ });
  }

  // ───── Resilient reconnect ─────
  onIceState(id, entry, st) {
    this.onState(id, st);
    if (st === "connected" || st === "completed") { this.markConnected(entry); return; }
    if (!this.nearIds.has(id)) return;
    if (st === "disconnected") {
      // Transient drops are common; give it a grace period first, restart if it does not return.
      if (!entry.graceTimer) {
        entry.graceTimer = setTimeout(() => {
          entry.graceTimer = null;
          if (this.peers.get(id) === entry && entry.pc.iceConnectionState === "disconnected") {
            this.scheduleRestart(id, entry, 0);
          }
        }, DISCONNECTED_GRACE_MS);
      }
    } else if (st === "failed") {
      this.scheduleRestart(id, entry, 0);
    }
  }

  markConnected(entry) {
    entry.iceRestarts = 0;
    if (entry.graceTimer) { clearTimeout(entry.graceTimer); entry.graceTimer = null; }
    if (entry.restartTimer) { clearTimeout(entry.restartTimer); entry.restartTimer = null; }
    this.applySenderParams(entry);
  }

  scheduleRestart(id, entry, delay) {
    if (this.peers.get(id) !== entry || entry.restartTimer) return;
    const wait = delay ?? Math.min(1000 * 2 ** entry.iceRestarts, 8000);
    entry.restartTimer = setTimeout(() => {
      entry.restartTimer = null;
      this.restartPeer(id);
    }, wait);
  }

  /**
   * Manual/automatic ICE restart for a peer. Up to 3 attempts with backoff; after that the PC
   * is recreated (if still nearby) and finally set aside for a while so no
   * create/fail loop forms. Returns: "restart" | "recreate" | "cooldown" | null
   */
  restartPeer(id) {
    const entry = this.peers.get(id);
    if (!entry || !this.nearIds.has(id)) return null;
    if (entry.iceRestarts < MAX_ICE_RESTARTS) {
      entry.iceRestarts += 1;
      try { entry.pc.restartIce(); return "restart"; }
      catch (_) { /* falls through to recreation */ }
    }
    // Recreation: spatial/volume state is preserved; we do not send the peer a bye,
    // so our fresh offer forces them to build a fresh PC.
    const { volume, pan } = entry;
    this.closePeer(id, false, { silent: true });
    if (this.deadUntil.get(id) > performance.now()) return "cooldown";
    this.deadUntil.set(id, performance.now() + RECREATE_COOLDOWN_MS);
    const fresh = this.createPeer(id);
    fresh.volume = volume; fresh.pan = pan;
    fresh.iceRestarts = MAX_ICE_RESTARTS; // next failure = a real cooldown in setNearPeers
    this.applySpatial(fresh);
    return "recreate";
  }
  reconnectPeer(id) { return this.restartPeer(id); }

  failPeer(id) {
    this.deadUntil.set(id, performance.now() + RECREATE_COOLDOWN_MS);
    this.closePeer(id, false);
  }

  closePeer(id, notify, { silent = false } = {}) {
    const entry = this.peers.get(id);
    if (!entry) return;
    this.peers.delete(id);
    if (entry.graceTimer) clearTimeout(entry.graceTimer);
    if (entry.restartTimer) clearTimeout(entry.restartTimer);
    if (notify) { try { this.sendSignal(id, { bye: 1 }); } catch (_) {} }
    try {
      entry.pc.onnegotiationneeded = null; entry.pc.onicecandidate = null; entry.pc.ontrack = null;
      entry.pc.oniceconnectionstatechange = null; entry.pc.onconnectionstatechange = null;
    } catch (_) {}
    try { entry.pc.close(); } catch (_) {}
    if (entry.audioGraph) {
      try { entry.audioGraph.source.disconnect(); } catch (_) {}
      try { entry.audioGraph.gain.disconnect(); } catch (_) {}
      try { entry.audioGraph.panner?.disconnect(); } catch (_) {}
      entry.audioGraph = null;
    }
    if (entry.audioEl) { entry.audioEl.srcObject = null; entry.audioEl.remove(); entry.audioEl = null; }
    if (!silent) {
      this.onStream(id, null);
      this.onState(id, "closed");
      try { this.onQuality(id, null); } catch (_) {}
    }
    this.syncStatsTimer();
  }

  // ───── Incoming signaling (perfect negotiation) ─────
  async handleSignal(from, data) {
    if (!this.supported || !data || from === this.myId) return;
    if (data.bye) { this.closePeer(from, false); return; }
    let entry = this.peers.get(from);
    if (!entry) {
      if (this.peers.size >= MAX_PEERS && !(this.spotlightId != null && String(from) === String(this.spotlightId))) return;
      entry = this.createPeer(from);
      this.nearIds.add(from);
    }
    const pc = entry.pc;
    try {
      if (data.description) {
        const desc = data.description;
        const readyForOffer = !entry.makingOffer
          && (pc.signalingState === "stable" || entry.isSettingRemoteAnswerPending);
        const offerCollision = desc.type === "offer" && !readyForOffer;
        entry.ignoreOffer = !entry.polite && offerCollision;
        if (entry.ignoreOffer) return;
        entry.isSettingRemoteAnswerPending = desc.type === "answer";
        await pc.setRemoteDescription(desc);
        entry.isSettingRemoteAnswerPending = false;
        // candidates that arrived before the remote description are applied now.
        const queued = entry.pendingCandidates.splice(0);
        for (const c of queued) { try { await pc.addIceCandidate(c); } catch (_) {} }
        if (desc.type === "offer") {
          await pc.setLocalDescription();
          if (pc.localDescription) {
            this.sendSignal(from, { description: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } });
          }
        }
      } else if (data.candidate) {
        if (!pc.remoteDescription) { entry.pendingCandidates.push(data.candidate); return; }
        try { await pc.addIceCandidate(data.candidate); }
        catch (err) { if (!entry.ignoreOffer) throw err; }
      }
    } catch (_) {
      entry.isSettingRemoteAnswerPending = false;
      // A corrupt/stale signal must not break the app; ICE restart or PC recreation compensates
    }
  }

  // ───── Connection quality (getStats) ─────
  syncStatsTimer() {
    const want = this.peers.size > 0 && typeof setInterval !== "undefined";
    if (want && !this.statsTimer) {
      this.statsTimer = setInterval(() => { this.pollStats().catch(() => {}); }, STATS_INTERVAL_MS);
    } else if (!want && this.statsTimer) {
      clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
  }

  async pollStats() {
    for (const [id, entry] of [...this.peers]) {
      const q = await this.readQuality(id, entry).catch(() => null);
      if (!q || this.peers.get(id) !== entry) continue;
      entry.quality = q;
      this.adaptTier(entry, q);
      try { this.onQuality(id, q); } catch (_) {}
    }
  }

  /**
   * One peer's quality:
   * {level:"excellent"|"good"|"fair"|"poor"|"offline", score:0..100,
   *  rttMs, jitterMs, lossRatio, bitrateIn, bitrateOut, fps, width, height,
   *  candidateType:"host"|"srflx"|"relay"|null, relay:boolean, audioLevel, speaking}
   */
  async readQuality(id, entry = this.peers.get(id)) {
    if (!entry) return null;
    const pc = entry.pc;
    if (pc.connectionState === "closed") return null;
    const stats = await pc.getStats();
    let rtt = null, jitter = null, lossRatio = null, candidateType = null;
    let bytesIn = 0, bytesOut = 0, packetsLost = 0, packetsReceived = 0;
    let fps = null, width = null, height = null, audioLevel = null;
    const byId = new Map();
    stats.forEach((s) => byId.set(s.id, s));
    stats.forEach((s) => {
      if (s.type === "candidate-pair" && (s.nominated || s.selected) && s.state === "succeeded") {
        if (s.currentRoundTripTime != null) rtt = s.currentRoundTripTime * 1000;
        const local = byId.get(s.localCandidateId);
        if (local?.candidateType) candidateType = local.candidateType;
      } else if (s.type === "remote-inbound-rtp") {
        if (s.roundTripTime != null && rtt == null) rtt = s.roundTripTime * 1000;
        if (s.jitter != null) jitter = s.jitter * 1000;
        if (s.fractionLost != null) lossRatio = s.fractionLost;
      } else if (s.type === "inbound-rtp") {
        bytesIn += s.bytesReceived || 0;
        packetsLost += s.packetsLost || 0;
        packetsReceived += s.packetsReceived || 0;
        if (s.jitter != null && jitter == null) jitter = s.jitter * 1000;
        if (s.kind === "video" || s.mediaType === "video") {
          if (s.framesPerSecond != null) fps = s.framesPerSecond;
          if (s.frameWidth) width = s.frameWidth;
          if (s.frameHeight) height = s.frameHeight;
        }
        if ((s.kind === "audio" || s.mediaType === "audio") && s.audioLevel != null) audioLevel = s.audioLevel;
      } else if (s.type === "outbound-rtp") {
        bytesOut += s.bytesSent || 0;
      }
    });
    if (lossRatio == null && packetsReceived + packetsLost > 0) {
      lossRatio = packetsLost / (packetsReceived + packetsLost);
    }
    const now = performance.now();
    let bitrateIn = null, bitrateOut = null;
    if (entry.lastStats) {
      const dt = (now - entry.lastStats.at) / 1000;
      if (dt > 0.2) {
        bitrateIn = Math.max(0, ((bytesIn - entry.lastStats.bytesIn) * 8) / dt);
        bitrateOut = Math.max(0, ((bytesOut - entry.lastStats.bytesOut) * 8) / dt);
      }
    }
    entry.lastStats = { at: now, bytesIn, bytesOut };

    const connected = pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed";
    let score = 100;
    if (!connected) score = pc.iceConnectionState === "checking" || pc.iceConnectionState === "new" ? 40 : 0;
    else {
      if (rtt != null) score -= rtt > 400 ? 45 : rtt > 250 ? 30 : rtt > 150 ? 15 : rtt > 80 ? 5 : 0;
      if (lossRatio != null) score -= lossRatio > 0.1 ? 45 : lossRatio > 0.05 ? 30 : lossRatio > 0.02 ? 15 : lossRatio > 0.005 ? 5 : 0;
      if (jitter != null) score -= jitter > 50 ? 15 : jitter > 30 ? 8 : 0;
    }
    score = Math.max(0, Math.min(100, Math.round(score)));
    const level = !connected && score === 0 ? "offline"
      : score >= 85 ? "excellent" : score >= 65 ? "good" : score >= 40 ? "fair" : "poor";
    return {
      id, level, score,
      rttMs: rtt == null ? null : Math.round(rtt),
      jitterMs: jitter == null ? null : Math.round(jitter),
      lossRatio: lossRatio == null ? null : +lossRatio.toFixed(4),
      bitrateIn: bitrateIn == null ? null : Math.round(bitrateIn),
      bitrateOut: bitrateOut == null ? null : Math.round(bitrateOut),
      fps, width, height, candidateType,
      relay: candidateType === "relay",
      audioLevel, speaking: audioLevel != null && audioLevel > 0.02,
      ice: pc.iceConnectionState, connection: pc.connectionState,
      tier: this.videoQuality === "auto" ? (entry.autoTier || this.effectiveTier()) : this.effectiveTier(),
      at: Date.now(),
    };
  }

  // In auto mode each peer's video tier rises/falls separately with its measured quality.
  adaptTier(entry, q) {
    if (this.videoQuality !== "auto" || this.audioOnly) return;
    const cap = this.effectiveTier();
    let tier = entry.autoTier || cap;
    const bad = q.level === "poor" || (q.lossRatio ?? 0) > 0.05 || (q.rttMs ?? 0) > 350;
    const good = q.level === "excellent" && (q.lossRatio ?? 0) < 0.01;
    if (bad) { tier = dropTier(tier); entry.goodCycles = 0; }
    else if (good) {
      entry.goodCycles += 1;
      if (entry.goodCycles >= 3) { tier = bumpTier(tier); entry.goodCycles = 0; }
    } else entry.goodCycles = 0;
    if (TIER_ORDER.indexOf(tier) > TIER_ORDER.indexOf(cap)) tier = cap;
    if (tier !== entry.autoTier) {
      entry.autoTier = tier;
      this.applySenderParams(entry);
    }
  }

  quality(id) { return this.peers.get(id)?.quality || null; }
  qualities() {
    const out = {};
    for (const [id, e] of this.peers) out[id] = e.quality;
    return out;
  }

  states() {
    const out = {};
    for (const [id, e] of this.peers) {
      out[id] = {
        connection: e.pc.connectionState,
        ice: e.pc.iceConnectionState,
        signaling: e.pc.signalingState,
        polite: e.polite,
        volume: +(+e.volume || 0).toFixed(2),
        pan: +(+e.pan || 0).toFixed(2),
        spotlight: this.spotlightId != null && String(id) === String(this.spotlightId),
        iceRestarts: e.iceRestarts,
        quality: e.quality,
        tracks: e.remoteStream?.getTracks().map((t) => t.kind) || [],
      };
    }
    return out;
  }

  remoteStream(id) { return this.peers.get(id)?.remoteStream || null; }

  stopAll() {
    for (const id of [...this.peers.keys()]) this.closePeer(id, true);
    this.nearIds.clear();
    this.pendingSpatial?.clear();
    for (const t of [this.micTrack, this.camTrack, this.screenTrack, this.screenAudioTrack]) {
      if (t) { try { t.stop(); } catch (_) {} }
    }
    this.micTrack = this.camTrack = this.screenTrack = this.screenAudioTrack = null;
    this.syncStatsTimer();
    this.emitLocal();
  }

  destroy() {
    this.stopAll();
    try { navigator.mediaDevices?.removeEventListener?.("devicechange", this._deviceChangeHandler); } catch (_) {}
    if (this.audioCtx) { this.audioCtx.close?.().catch(() => {}); this.audioCtx = null; }
  }
}

// ───── Helpers ─────
function clamp01(v) { return Math.max(0, Math.min(1, Number(v) || 0)); }
function clampPan(v) { return Math.max(-1, Math.min(1, Number(v) || 0)); }
function bumpTier(t) { return TIER_ORDER[Math.min(TIER_ORDER.length - 1, TIER_ORDER.indexOf(t) + 1)] || "medium"; }
function dropTier(t) { return TIER_ORDER[Math.max(0, TIER_ORDER.indexOf(t) - 1)] || "low"; }

function findSender(pc, kind) {
  return pc.getSenders().find((s) => s._kind === kind)
    || pc.getSenders().find((s) => s.track?.kind === kind)
    || pc.getTransceivers().find((t) => t.receiver.track?.kind === kind)?.sender
    || null;
}
function addTrackTagged(pc, track, stream, kind) {
  const sender = stream ? pc.addTrack(track, stream) : pc.addTrack(track);
  sender._kind = kind;
  return sender;
}

function normalizeDeviceKind(kind) {
  return {
    mic: "mic", microphone: "mic", audioinput: "mic", audio: "mic",
    camera: "camera", cam: "camera", videoinput: "camera", video: "camera",
    speaker: "speaker", audiooutput: "speaker", output: "speaker", sink: "speaker",
  }[String(kind || "").toLowerCase()] || null;
}

function sinkSupported() {
  try {
    return typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
  } catch (_) { return false; }
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) { return fallback; }
}
function saveJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {}
}

// Only servers the user themselves placed in hamneshin-turn; strict shape validation
// so a corrupt/tampered value cannot break the connection. The credential is never logged.
function readTurnServers() {
  const raw = loadJson("hamneshin-turn", null);
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw
    : Array.isArray(raw.iceServers) ? raw.iceServers
    : [raw];
  const out = [];
  for (const item of list.slice(0, 4)) {
    if (!item || typeof item !== "object") continue;
    const urls = (Array.isArray(item.urls) ? item.urls : [item.urls])
      .filter((u) => typeof u === "string" && u.length <= 256 && /^(turns?|stun):[^\s]+$/i.test(u))
      .slice(0, 4);
    if (!urls.length) continue;
    const server = { urls: urls.length === 1 ? urls[0] : urls };
    if (typeof item.username === "string" && item.username.length <= 256) server.username = item.username;
    if (typeof item.credential === "string" && item.credential.length <= 512) server.credential = item.credential;
    out.push(server);
  }
  return out;
}

export default RtcManager;
