import { create } from 'zustand'

const STORAGE_KEY = 'mediacloud_download_jobs'

// Load persisted jobs from localStorage
const loadPersistedJobs = () => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      const data = JSON.parse(stored)
      // Filter out jobs older than 1 hour (expired)
      const oneHourAgo = Date.now() - 60 * 60 * 1000
      const validJobs = {}
      Object.entries(data.jobProgress || {}).forEach(([jobId, progress]) => {
        if (progress.startTime && progress.startTime > oneHourAgo) {
          validJobs[jobId] = progress
        }
      })
      return {
        downloadJobIds: Object.keys(validJobs),
        jobProgress: validJobs,
      }
    }
  } catch (e) {
    console.error('[Download Store] Failed to load persisted jobs:', e)
  }
  return { downloadJobIds: [], jobProgress: {} }
}

// Save jobs to localStorage
const savePersistedJobs = (jobIds, jobProgress) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      downloadJobIds: jobIds,
      jobProgress: jobProgress,
    }))
  } catch (e) {
    console.error('[Download Store] Failed to save persisted jobs:', e)
  }
}

const persisted = loadPersistedJobs()

const initialState = {
  downloading: false,
  downloadingAll: false,
  downloadJobIds: persisted.downloadJobIds || [],
  jobProgress: persisted.jobProgress || {},
  activePolling: [], // Track which jobs are currently being polled (array for easier serialization)
}

const useDownloadStore = create((set) => ({
  ...initialState,
  setDownloadState: (patch) => {
    set((state) => {
      const newState = { ...state, ...patch }
      savePersistedJobs(newState.downloadJobIds, newState.jobProgress)
      return newState
    })
  },
  addDownloadJob: (jobId, filename = null) => set((state) => {
    // Don't add if job already exists
    if (state.downloadJobIds.includes(jobId)) {
      console.log(`[Download Store] Job ${jobId} already exists, skipping add`)
      return state
    }
    
    const newJobIds = [...state.downloadJobIds, jobId]
    const existingProgress = state.jobProgress[jobId] || {}
    const newProgress = {
      ...state.jobProgress,
      [jobId]: {
        totalFiles: existingProgress.totalFiles || 0,
        processedFiles: existingProgress.processedFiles || 0,
        startTime: existingProgress.startTime || Date.now(),
        zipFileSize: existingProgress.zipFileSize || null,
        filename: filename || existingProgress.filename || null,
      }
    }
    savePersistedJobs(newJobIds, newProgress)
    return {
      downloadJobIds: newJobIds,
      jobProgress: newProgress,
    }
  }),
  updateJobProgress: (jobId, totalFiles, processedFiles, zipFileSize, parts = null) => set((state) => {
    const currentProgress = state.jobProgress[jobId] || {}
    const newProgress = {
      ...state.jobProgress,
      [jobId]: {
        ...currentProgress,
        totalFiles: totalFiles !== undefined ? totalFiles : (currentProgress.totalFiles ?? 0),
        processedFiles: processedFiles !== undefined ? processedFiles : (currentProgress.processedFiles ?? 0),
        zipFileSize: zipFileSize !== undefined ? zipFileSize : (currentProgress.zipFileSize ?? null),
        parts: parts !== null ? parts : (currentProgress.parts || null),
        downloadedParts: currentProgress.downloadedParts || [], // Track which parts have been downloaded
      }
    }
    savePersistedJobs(state.downloadJobIds, newProgress)
    return { jobProgress: newProgress }
  }),
  markPartDownloaded: (jobId, partIndex) => set((state) => {
    const currentProgress = state.jobProgress[jobId] || {}
    const downloadedParts = currentProgress.downloadedParts || []
    if (!downloadedParts.includes(partIndex)) {
      const newProgress = {
        ...state.jobProgress,
        [jobId]: {
          ...currentProgress,
          downloadedParts: [...downloadedParts, partIndex],
        }
      }
      savePersistedJobs(state.downloadJobIds, newProgress)
      return { jobProgress: newProgress }
    }
    return state
  }),
  removeDownloadJob: (jobId) => set((state) => {
    const newProgress = { ...state.jobProgress }
    delete newProgress[jobId]
    const newJobIds = state.downloadJobIds.filter(id => id !== jobId)
    savePersistedJobs(newJobIds, newProgress)
    return {
      downloadJobIds: newJobIds,
      jobProgress: newProgress,
    }
  }),
  resetDownloadState: () => {
    localStorage.removeItem(STORAGE_KEY)
    set({ ...initialState })
  },
  hasActiveDownloads: () => {
    const state = useDownloadStore.getState()
    return state.downloading || state.downloadingAll || state.downloadJobIds.length > 0
  },
  getJobProgress: (jobId) => {
    const state = useDownloadStore.getState()
    return state.jobProgress[jobId] || null
  },
  isPolling: (jobId) => {
    const state = useDownloadStore.getState()
    return (state.activePolling || []).includes(jobId)
  },
  setPolling: (jobId, isPolling) => set((state) => {
    const currentPolling = state.activePolling || []
    let newPolling
    if (isPolling) {
      newPolling = currentPolling.includes(jobId) ? currentPolling : [...currentPolling, jobId]
    } else {
      newPolling = currentPolling.filter(id => id !== jobId)
    }
    return { activePolling: newPolling }
  }),
}))

export default useDownloadStore

