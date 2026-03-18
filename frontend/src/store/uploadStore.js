import { create } from 'zustand'

const STORAGE_KEY = 'mediacloud_upload_sessions'

// Load persisted upload sessions from localStorage
const loadPersistedSessions = () => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      const data = JSON.parse(stored)
      // Filter out sessions older than 1 hour (expired)
      const oneHourAgo = Date.now() - 60 * 60 * 1000
      const validSessions = (data.activeSessions || []).filter(session => {
        return session.startTime && session.startTime > oneHourAgo
      })
      return {
        activeSessions: validSessions,
        uploading: validSessions.length > 0,
      }
    }
  } catch (e) {
    console.error('[Upload Store] Failed to load persisted sessions:', e)
  }
  return { activeSessions: [], uploading: false }
}

// Save upload sessions to localStorage
const savePersistedSessions = (sessions) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      activeSessions: sessions,
    }))
  } catch (e) {
    console.error('[Upload Store] Failed to save persisted sessions:', e)
  }
}

const persisted = loadPersistedSessions()

const initialState = {
  uploading: persisted.uploading || false,
  currentProgress: 0,
  overallProgress: 0,
  uploadingFile: null,
  totalFiles: 0,
  completedFiles: 0,
  activeSessions: persisted.activeSessions || [], // [{ sessionId, filename, fileSize, totalChunks, currentChunk, startTime }]
}

const useUploadStore = create((set) => ({
  ...initialState,
  setUploadState: (patch) => {
    set((state) => {
      const newState = { ...state, ...patch }
      // Save active sessions if uploading
      if (newState.uploading && newState.activeSessions) {
        savePersistedSessions(newState.activeSessions)
      } else if (!newState.uploading) {
        // Clear sessions when not uploading
        localStorage.removeItem(STORAGE_KEY)
      }
      return newState
    })
  },
  addUploadSession: (sessionId, filename, fileSize, totalChunks, currentChunk = 0) => set((state) => {
    const newSessions = [...(state.activeSessions || []), {
      sessionId,
      filename,
      fileSize,
      totalChunks,
      currentChunk,
      startTime: Date.now(),
    }]
    savePersistedSessions(newSessions)
    return {
      activeSessions: newSessions,
      uploading: true,
    }
  }),
  updateUploadSession: (sessionId, currentChunk) => set((state) => {
    const newSessions = (state.activeSessions || []).map(session => {
      if (session.sessionId === sessionId) {
        return { ...session, currentChunk }
      }
      return session
    })
    savePersistedSessions(newSessions)
    return { activeSessions: newSessions }
  }),
  removeUploadSession: (sessionId) => set((state) => {
    const newSessions = (state.activeSessions || []).filter(s => s.sessionId !== sessionId)
    const stillUploading = newSessions.length > 0
    if (stillUploading) {
      savePersistedSessions(newSessions)
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
    return {
      activeSessions: newSessions,
      uploading: stillUploading,
    }
  }),
  resetUploadState: () => {
    localStorage.removeItem(STORAGE_KEY)
    set({ ...initialState })
  },
}))

export default useUploadStore
