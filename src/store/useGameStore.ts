import { create } from 'zustand';
import {
  createInitialSession,
  replaySessionExport,
  sessionReducer,
  type GameAction,
  type SessionExport,
  type SessionState,
} from '../engine';

const STORAGE_KEY = 'beat-the-market:session:v2';
const LEGACY_STORAGE_KEYS = ['beat-the-market:session:v1'] as const;
const CHANNEL_NAME = 'beat-the-market-sync';

export type RealMarketStage = 'idle' | 'predictions' | 'move' | 'losses' | 'weights';
export type RealMarketViewMode = 'chart' | 'summary';

export interface SyncedUiState {
  scoreboardOverlayOpen: boolean;
  aiThinking: boolean;
  realMarketView: RealMarketViewMode;
  realMarketStage: RealMarketStage;
}

interface SyncMessage {
  type: 'SYNC_STATE' | 'REQUEST_SYNC';
  senderId: string;
  session?: SessionState;
  syncedUi?: SyncedUiState;
}

const DEFAULT_SYNCED_UI: SyncedUiState = {
  scoreboardOverlayOpen: false,
  aiThinking: false,
  realMarketView: 'chart',
  realMarketStage: 'idle',
};

const TAB_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function loadPersistedSession(): SessionState {
  if (typeof window === 'undefined') {
    return createInitialSession();
  }
  try {
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      window.localStorage.removeItem(legacyKey);
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialSession();
    }
    const parsed = JSON.parse(raw) as SessionState;
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.config &&
      Array.isArray(parsed.config.teams) &&
      Array.isArray(parsed.instruments) &&
      Array.isArray(parsed.actionLog)
    ) {
      return parsed;
    }
  } catch {
    // Ignore corrupted storage and start fresh
  }
  return createInitialSession();
}

function persistSession(session: SessionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage quota or private browsing
  }
}

let channel: BroadcastChannel | null = null;
function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
  }
  return channel;
}

function broadcastState(session: SessionState, syncedUi: SyncedUiState): void {
  const ch = getChannel();
  if (!ch) return;
  const msg: SyncMessage = {
    type: 'SYNC_STATE',
    senderId: TAB_ID,
    session,
    syncedUi,
  };
  ch.postMessage(msg);
}

export interface GameStore {
  session: SessionState;
  syncedUi: SyncedUiState;
  presentationMode: boolean;
  notesOpen: boolean;
  shortcutHelpOpen: boolean;
  demoMode: boolean;
  demoPaused: boolean;

  dispatch: (action: GameAction) => void;
  importSession: (exported: SessionExport) => void;
  setScoreboardOverlayOpen: (open: boolean) => void;
  toggleScoreboardOverlay: () => void;
  setAiThinking: (thinking: boolean) => void;
  setRealMarketView: (view: RealMarketViewMode) => void;
  setRealMarketStage: (stage: RealMarketStage) => void;
  setPresentationMode: (enabled: boolean) => void;
  togglePresentationMode: () => void;
  setNotesOpen: (open: boolean) => void;
  toggleNotesOpen: () => void;
  setShortcutHelpOpen: (open: boolean) => void;
  toggleShortcutHelp: () => void;
  setDemoMode: (active: boolean) => void;
  toggleDemoPaused: () => void;
  initSync: (role: 'console' | 'projector') => () => void;
}

export const useGameStore = create<GameStore>((set, get) => ({
  session: loadPersistedSession(),
  syncedUi: { ...DEFAULT_SYNCED_UI },
  presentationMode: false,
  notesOpen: false,
  shortcutHelpOpen: false,
  demoMode: false,
  demoPaused: false,

  dispatch: (action) => {
    const prev = get().session;
    const next = sessionReducer(prev, action);
    if (next === prev) {
      return;
    }
    const nextUi = action.type === 'RESET_SESSION' ? { ...DEFAULT_SYNCED_UI } : get().syncedUi;
    set({ session: next, syncedUi: nextUi });
    persistSession(next);
    broadcastState(next, nextUi);
  },

  importSession: (exported) => {
    const next = replaySessionExport(exported);
    const nextUi = { ...DEFAULT_SYNCED_UI };
    set({ session: next, syncedUi: nextUi });
    persistSession(next);
    broadcastState(next, nextUi);
  },

  setScoreboardOverlayOpen: (open) => {
    const nextUi = { ...get().syncedUi, scoreboardOverlayOpen: open };
    set({ syncedUi: nextUi });
    broadcastState(get().session, nextUi);
  },

  toggleScoreboardOverlay: () => {
    const nextUi = {
      ...get().syncedUi,
      scoreboardOverlayOpen: !get().syncedUi.scoreboardOverlayOpen,
    };
    set({ syncedUi: nextUi });
    broadcastState(get().session, nextUi);
  },

  setAiThinking: (thinking) => {
    const nextUi = { ...get().syncedUi, aiThinking: thinking };
    set({ syncedUi: nextUi });
    broadcastState(get().session, nextUi);
  },

  setRealMarketView: (view) => {
    const nextUi = { ...get().syncedUi, realMarketView: view };
    set({ syncedUi: nextUi });
    broadcastState(get().session, nextUi);
  },

  setRealMarketStage: (stage) => {
    const nextUi = { ...get().syncedUi, realMarketStage: stage };
    set({ syncedUi: nextUi });
    broadcastState(get().session, nextUi);
  },

  setPresentationMode: (enabled) => set({ presentationMode: enabled }),
  togglePresentationMode: () => set((s) => ({ presentationMode: !s.presentationMode })),
  setNotesOpen: (open) => set({ notesOpen: open }),
  toggleNotesOpen: () => set((s) => ({ notesOpen: !s.notesOpen })),
  setShortcutHelpOpen: (open) => set({ shortcutHelpOpen: open }),
  toggleShortcutHelp: () => set((s) => ({ shortcutHelpOpen: !s.shortcutHelpOpen })),
  setDemoMode: (active) => set({ demoMode: active, demoPaused: false }),
  toggleDemoPaused: () => set((s) => ({ demoPaused: !s.demoPaused })),

  initSync: (role) => {
    const ch = getChannel();

    const onMessage = (event: MessageEvent<SyncMessage>) => {
      const msg = event.data;
      if (!msg || msg.senderId === TAB_ID) return;
      if (msg.type === 'REQUEST_SYNC' && role === 'console') {
        broadcastState(get().session, get().syncedUi);
      } else if (msg.type === 'SYNC_STATE' && msg.session) {
        set({
          session: msg.session,
          syncedUi: msg.syncedUi ?? get().syncedUi,
        });
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue) as SessionState;
          set({ session: parsed });
        } catch {
          // ignore
        }
      }
    };

    if (ch) {
      ch.addEventListener('message', onMessage);
      if (role === 'projector') {
        ch.postMessage({ type: 'REQUEST_SYNC', senderId: TAB_ID } satisfies SyncMessage);
      }
    }
    window.addEventListener('storage', onStorage);

    return () => {
      if (ch) {
        ch.removeEventListener('message', onMessage);
      }
      window.removeEventListener('storage', onStorage);
    };
  },
}));
