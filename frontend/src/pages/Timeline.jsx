import { useState, useCallback, useMemo, useEffect, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import api from '../api'
import UploadButton from '../components/UploadButton'
import AuthenticatedImage from '../components/AuthenticatedImage'
import DuplicateGroupCard from '../components/DuplicateGroupCard'
import DuplicateGroupModal from '../components/DuplicateGroupModal'
import MediaViewerModal from '../components/MediaViewerModal'
import ProjectSelector from '../components/ProjectSelector'
import useThemeStore from '../store/themeStore'
import useUploadStore from '../store/uploadStore'
import useDownloadStore from '../store/downloadStore'
import useProjectStore from '../store/projectStore'
import { useAuthStore } from '../store/authStore'
import usePopup from '../hooks/usePopup.jsx'
import { format, isSameDay, startOfDay, parseISO } from 'date-fns'
import { HiChevronDown, HiChevronRight, HiX, HiDownload } from 'react-icons/hi'
import { groupMediaByDuplicate } from '../utils/duplicateGrouping'
import { downloadMediaSeparated, downloadAllMediaSeparated, waitForJobAndDownload } from '../utils/downloadUtils'

export default function Timeline() {
  const [selectedMedia, setSelectedMedia] = useState(new Set())
  const [hoveredMedia, setHoveredMedia] = useState(null)
  const [collapsedDates, setCollapsedDates] = useState(new Set())
  const [duplicateModal, setDuplicateModal] = useState(null)
  const [viewerState, setViewerState] = useState(null)
  const [isDownloading, setIsDownloading] = useState(false)
  const [isDownloadingAll, setIsDownloadingAll] = useState(false)
  const [downloadProgress, setDownloadProgress] = useState(null) // { elapsedTime, progress }
  const isDarkMode = useThemeStore((state) => state.isDarkMode)
  const uploading = useUploadStore((state) => state.uploading)
  const downloading = useDownloadStore((state) => state.downloading)
  const downloadingAll = useDownloadStore((state) => state.downloadingAll)
  const downloadJobIds = useDownloadStore((state) => state.downloadJobIds)
  const jobProgress = useDownloadStore((state) => state.jobProgress)
  const hasActiveDownloads = useDownloadStore((state) => state.hasActiveDownloads())
  const selectedProjectId = useProjectStore((state) => state.selectedProjectId)
  const { user } = useAuthStore()
  const { showAlert, showConfirm, popupDialog } = usePopup(isDarkMode)
  const queryClient = useQueryClient()
  const showSelectionControls = selectedMedia.size > 0

  // Format elapsed time (milliseconds) to human-readable string
  const formatElapsedTime = (ms) => {
    const seconds = Math.floor(ms / 1000)
    const minutes = Math.floor(seconds / 60)
    const hours = Math.floor(minutes / 60)
    
    if (hours > 0) {
      return `${hours}h ${minutes % 60}m ${seconds % 60}s`
    } else if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`
    } else {
      return `${seconds}s`
    }
  }

  // Format file size (bytes) to human-readable string
  const formatBytes = (bytes) => {
    if (!bytes || bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`
  }

  // Update download progress display
  useEffect(() => {
    // Clear progress when no active downloads
    if (!downloadingAll && downloadJobIds.length === 0 && !downloading) {
      setDownloadProgress(null)
      return
    }
    
    // If there are no active jobs but downloading flag is still true, wait a bit
    // This handles the case where jobs complete but state hasn't updated yet
    if (downloadingAll && downloadJobIds.length === 0) {
      // Give it a moment for state to sync, then clear
      const timeout = setTimeout(() => {
        setDownloadProgress(null)
      }, 500)
      return () => clearTimeout(timeout)
    }

    const updateProgress = () => {
      // Sum progress across all active jobs (for "Download All", there may be multiple jobs)
      let totalFiles = 0
      let processedFiles = 0
      let totalZipSize = 0
      let oldestStartTime = Date.now()
      let hasAnyProgress = false
      let partsInfo = null

      downloadJobIds.forEach(jobId => {
        const progress = jobProgress[jobId]
        if (progress) {
          // Check if job has multiple parts
          if (progress.parts && progress.parts.length > 0) {
            // Multi-part download
            partsInfo = {
              totalParts: progress.parts.length,
              downloadedParts: progress.downloadedParts || [],
              parts: progress.parts.map(part => ({
                partIndex: part.part_index,
                totalFiles: part.total_files,
                processedFiles: part.processed_files,
                zipFileSize: part.zip_file_size,
                isDownloaded: (progress.downloadedParts || []).includes(part.part_index),
              })),
            }
            
            // Sum across all parts
            progress.parts.forEach(part => {
              totalFiles += part.total_files || 0
              processedFiles += part.processed_files || 0
              if (part.zip_file_size) {
                totalZipSize += part.zip_file_size
              }
            })
          } else {
            // Single ZIP file
            const jobTotal = progress.totalFiles || 0
            const jobProcessed = progress.processedFiles || 0
            totalFiles += jobTotal
            processedFiles += jobProcessed
            if (progress.zipFileSize) {
              totalZipSize += progress.zipFileSize
            }
          }
          
          oldestStartTime = Math.min(oldestStartTime, progress.startTime)
          hasAnyProgress = true
          
          // Debug logging
          if (progress.parts) {
            console.log(`[Download Progress] Job ${jobId}: ${progress.parts.length} parts, ${processedFiles}/${totalFiles} files`)
          } else {
            const jobTotal = progress.totalFiles || 0
            const jobProcessed = progress.processedFiles || 0
            if (jobTotal > 0 || jobProcessed > 0) {
              console.log(`[Download Progress] Job ${jobId}: ${jobProcessed}/${jobTotal} files`)
            }
          }
        }
      })

      if (hasAnyProgress || downloadJobIds.length > 0) {
        const elapsedTime = Date.now() - oldestStartTime
        const progressData = {
          totalFiles,
          processedFiles,
          elapsedTime,
          zipFileSize: totalZipSize > 0 ? totalZipSize : null,
          percentage: totalFiles > 0 ? Math.round((processedFiles / totalFiles) * 100) : 0,
          parts: partsInfo,
        }
        console.log(`[Download Progress] Total: ${processedFiles}/${totalFiles} files, elapsed: ${formatElapsedTime(elapsedTime)}`)
        setDownloadProgress(progressData)
      }
    }

    updateProgress()
    const interval = setInterval(updateProgress, 1000) // Update every second
    return () => clearInterval(interval)
  }, [downloadingAll, downloadJobIds, jobProgress])

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    refetch,
  } = useInfiniteQuery({
    queryKey: ['timeline', selectedProjectId],
    queryFn: async ({ pageParam }) => {
      const params = pageParam ? { cursor: pageParam } : {}
      if (selectedProjectId) {
        params.project_id = selectedProjectId
      }
      const response = await api.get('/media/files/timeline/', { params })
      return response.data
    },
    getNextPageParam: (lastPage) => lastPage.next_cursor,
    initialPageParam: null,
    staleTime: 2 * 60 * 1000, // Consider timeline data fresh for 2 minutes
    refetchInterval: (query) => {
      // Don't refetch if screen is off (document.hidden) or during active upload/download
      if (document.hidden) {
        return false
      }
      
      // Get current upload/download state
      const uploadState = useUploadStore.getState()
      const downloadState = useDownloadStore.getState()
      const hasActiveSession = uploadState.uploading || downloadState.downloading || 
                               downloadState.downloadingAll || downloadState.downloadJobIds.length > 0
      
      // Don't refetch during active upload/download sessions
      if (hasActiveSession) {
        return false
      }
      
      // Check if there are any unprocessed media files
      const allMedia = query.state.data?.pages.flatMap((page) => page.results) || []
      const hasUnprocessed = allMedia.some(media => !media.is_processed)
      
      // Poll every 5 seconds if there are unprocessed files (reduced from 3s for better performance)
      // Only poll if window is visible and no active sessions
      if (hasUnprocessed) {
        return 5000
      }
      return false
    },
  })

  // Check for unprocessed media and show indicator
  const hasUnprocessedMedia = useMemo(() => {
    const allMedia = data?.pages.flatMap((page) => page.results) || []
    return allMedia.some(media => !media.is_processed)
  }, [data])

  // Recover active downloads from localStorage on page load
  useEffect(() => {
    const downloadStore = useDownloadStore.getState()
    const persistedJobIds = downloadStore.downloadJobIds || []
    
    if (persistedJobIds.length > 0) {
      console.log(`[Download Recovery] Found ${persistedJobIds.length} persisted download job(s), resuming...`)
      // Set downloading state to show UI
      downloadStore.setDownloadState({ downloadingAll: true })
      
      // Resume polling for each persisted job
      persistedJobIds.forEach(jobId => {
        const progress = downloadStore.jobProgress[jobId]
        if (progress && progress.filename) {
          console.log(`[Download Recovery] Resuming job ${jobId} for ${progress.filename}`)
          // Resume the download process (showAlert will be available from usePopup hook)
          waitForJobAndDownload(jobId, progress.filename, showAlert).catch(error => {
            console.error(`[Download Recovery] Failed to resume job ${jobId}:`, error)
            downloadStore.removeDownloadJob(jobId)
          })
        } else {
          // If no progress info, remove the job (it's likely stale)
          console.log(`[Download Recovery] Removing stale job ${jobId} (no progress info)`)
          downloadStore.removeDownloadJob(jobId)
        }
      })
    }
  }, [showAlert]) // Run when showAlert is available

  // Prevent refetch when screen comes back on during active upload/download
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        // Screen came back on - check if there's an active session
        const uploadState = useUploadStore.getState()
        const downloadState = useDownloadStore.getState()
        const hasActiveSession = uploadState.uploading || downloadState.downloading || 
                                 downloadState.downloadingAll || downloadState.downloadJobIds.length > 0
        
        // If there's an active session, don't trigger immediate refetch
        // The refetchInterval will handle it when the session ends
        if (hasActiveSession) {
          // Optionally, you could cancel any pending refetches here
          // But React Query's refetchInterval already handles this
        }
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  const mediaFiles = data?.pages.flatMap((page) => page.results) || []
  
  // Get all dates with counts from first page (all dates in database)
  const allDatesCounts = useMemo(() => {
    const firstPage = data?.pages[0]
    return firstPage?.all_dates_counts || {}
  }, [data])
  
  // Collect date counts from all pages (from database, for dates in current page)
  const dateCountsMap = useMemo(() => {
    const counts = {}
    data?.pages.forEach((page) => {
      if (page.date_counts) {
        Object.assign(counts, page.date_counts)
      }
    })
    // Merge with all dates counts (prioritize page-specific counts if available)
    Object.assign(counts, allDatesCounts)
    return counts
  }, [data, allDatesCounts])

  // Group media by date
  const groupedMedia = useMemo(() => {
    // First, create groups for all dates (from allDatesCounts)
    const groupsMap = new Map()
    
    // Add all dates from database (even if no items loaded yet)
    Object.keys(allDatesCounts).forEach(dateStr => {
      const date = parseISO(dateStr)
      const dateKey = startOfDay(date)
      groupsMap.set(format(dateKey, 'yyyy-MM-dd'), {
        date: dateKey,
        media: [],
        hasItems: false
      })
    })
    
    // Now add loaded media to their respective date groups
    mediaFiles.forEach((media) => {
      // Parse date string and extract date part in UTC to avoid timezone issues
      // Backend returns dates in ISO format (UTC), we need to extract the date part
      // without timezone conversion to match backend's date grouping
      let dateStr
      if (media.capture_date && typeof media.capture_date === 'string') {
        // Extract date part from ISO string (YYYY-MM-DD) before timezone conversion
        dateStr = media.capture_date.split('T')[0]
      } else if (media.uploaded_at && typeof media.uploaded_at === 'string') {
        dateStr = media.uploaded_at.split('T')[0]
      } else {
        return // Skip if no date
      }
      
      // Parse as UTC date to avoid timezone shifts
      const dateKey = parseISO(dateStr + 'T00:00:00Z')
      const dateKeyStr = format(dateKey, 'yyyy-MM-dd')
      
      if (!groupsMap.has(dateKeyStr)) {
        groupsMap.set(dateKeyStr, {
          date: dateKey,
          media: [],
          hasItems: true
        })
      }
      groupsMap.get(dateKeyStr).media.push(media)
      groupsMap.get(dateKeyStr).hasItems = true
    })
    
    // Convert to array and sort by date (newest first)
    return Array.from(groupsMap.values())
      .sort((a, b) => b.date.getTime() - a.date.getTime())
  }, [mediaFiles, allDatesCounts])

  const handleScroll = useCallback(
    (e) => {
      const { scrollTop, scrollHeight, clientHeight } = e.target
      if (scrollHeight - scrollTop <= clientHeight * 2 && hasNextPage && !isFetchingNextPage) {
        fetchNextPage()
      }
    },
    [hasNextPage, isFetchingNextPage, fetchNextPage]
  )

  // Auto-load items for visible date sections that don't have items yet
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage) return

    // Find date sections that are visible but don't have items loaded
    const emptyDateSections = document.querySelectorAll('[data-date-section][data-has-items="false"]')
    
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && hasNextPage && !isFetchingNextPage) {
            // Load more items when an empty date section becomes visible
            fetchNextPage()
          }
        })
      },
      {
        rootMargin: '200px', // Start loading when section is 200px away from viewport
        threshold: 0.1
      }
    )

    emptyDateSections.forEach((section) => {
      observer.observe(section)
    })

    return () => {
      emptyDateSections.forEach((section) => {
        observer.unobserve(section)
      })
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, groupedMedia])

  const toggleSelection = (mediaId) => {
    setSelectedMedia((prev) => {
      const next = new Set(prev)
      if (next.has(mediaId)) {
        next.delete(mediaId)
      } else {
        next.add(mediaId)
      }
      return next
    })
  }

  const openViewer = (items, mediaId) => {
    if (!items || items.length === 0) return
    const index = items.findIndex((m) => m.id === mediaId)
    setViewerState({
      items,
      index: index >= 0 ? index : 0,
    })
  }

  const clearSelectionForIds = (ids) => {
    if (!ids || ids.length === 0) return
    setSelectedMedia((prev) => {
      const next = new Set(prev)
      ids.forEach((id) => next.delete(id))
      return next
    })
  }

  const handleDownload = async () => {
    if (selectedMedia.size === 0 || isDownloading) return

    setIsDownloading(true)
    try {
      // Get media file objects from selected IDs
      const selectedMediaFiles = mediaFiles.filter(m => selectedMedia.has(m.id))
      await downloadMediaSeparated(selectedMediaFiles, 'selected_media', showAlert)
    } finally {
      setIsDownloading(false)
    }
  }

  const handleDownloadAll = async () => {
    if (isDownloadingAll) return

    setIsDownloadingAll(true)
    try {
      // Get project name if a project is selected
      const projects = useProjectStore.getState().projects
      const selectedProject = projects.find(p => p.id === selectedProjectId)
      const projectName = selectedProject ? selectedProject.name : null
      
      await downloadAllMediaSeparated(showAlert, selectedProjectId, projectName)
    } finally {
      setIsDownloadingAll(false)
    }
  }

  const handleDelete = async (ids) => {
    const idsToDelete = Array.isArray(ids) && ids.length > 0
      ? ids
      : Array.from(selectedMedia)
    if (idsToDelete.length === 0) return
    const confirmed = await showConfirm(
      `Delete ${idsToDelete.length} file(s)?`,
      { confirmLabel: 'Delete', cancelLabel: 'Cancel' }
    )
    if (!confirmed) return

    try {
      await api.post('/media/files/delete_selected/', {
        media_ids: idsToDelete,
      })
      setSelectedMedia((prev) => {
        const next = new Set(prev)
        idsToDelete.forEach((id) => next.delete(id))
        return next
      })
      // Invalidate queries to refresh the timeline without page reload
      queryClient.invalidateQueries(['timeline'])
      queryClient.invalidateQueries(['collections'])
      queryClient.invalidateQueries(['people'])
    } catch (error) {
      console.error('Delete failed:', error)
      await showAlert('Failed to delete files: ' + (error.response?.data?.error || error.message))
    }
  }

  const clearSelection = () => {
    setSelectedMedia(new Set())
  }

  if (isLoading) {
    return (
      <div className={`flex items-center justify-center h-screen ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <div className="text-center">
          <div className={`inline-block animate-spin rounded-full h-12 w-12 border-b-2 ${isDarkMode ? 'border-gray-400' : 'border-gray-600'} mb-4`}></div>
          <div className={isDarkMode ? 'text-gray-400' : 'text-gray-500'}>Loading your photos...</div>
        </div>
      </div>
    )
  }

  return (
    <div className={`h-full flex flex-col ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
      {/* Render header content into Layout header using portal */}
      {typeof document !== 'undefined' && (
        <>
          {/* Left side: Page title */}
          {document.getElementById('page-header-content') && createPortal(
            selectedMedia.size > 0 ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={clearSelection}
                  className={`text-sm font-medium transition-colors flex items-center gap-2 px-3 py-1.5 rounded-md ${
                    isDarkMode ? 'text-gray-300 hover:text-white hover:bg-gray-700' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                  }`}
                  title="Cancel selection"
                >
                  <HiX className="w-4 h-4" />
                  <span>{selectedMedia.size} selected</span>
                </button>
                <button
                  onClick={handleDownload}
                  disabled={isDownloading}
                  className="px-4 py-1.5 bg-blue-600 text-white text-sm font-medium rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
                >
                  {isDownloading ? (
                    <>
                      <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                      <span>Downloading...</span>
                    </>
                  ) : (
                    'Download'
                  )}
                </button>
                <button
                  onClick={handleDelete}
                  className="px-4 py-1.5 bg-red-600 text-white text-sm font-medium rounded-md hover:bg-red-700 transition-colors"
                >
                  Delete
                </button>
              </div>
            ) : (
              <h2 className={`text-base font-normal ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>Photos</h2>
            ),
            document.getElementById('page-header-content')
          )}
          
          {/* Right side: Action buttons */}
          {document.getElementById('page-header-actions') && createPortal(
            selectedMedia.size > 0 ? null : (
              <div className="flex items-center gap-3">
                {hasUnprocessedMedia && (
                  <div className={`flex items-center gap-2 text-xs px-2 py-1 rounded-full border ${
                    isDarkMode ? 'text-blue-400 border-blue-500/40 bg-blue-500/10' : 'text-blue-600 border-blue-200 bg-blue-50'
                  }`}>
                    <div className="inline-block animate-spin rounded-full h-3 w-3 border-b-2 border-current"></div>
                    <span>Processing</span>
                  </div>
                )}
                <button
                  onClick={handleDownloadAll}
                  disabled={isDownloadingAll}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                    isDarkMode
                      ? 'bg-gray-700 text-gray-200 hover:bg-gray-600'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {(isDownloadingAll || downloadingAll || downloadProgress || downloadJobIds.length > 0) ? (
                    <>
                      <div className={`inline-block animate-spin rounded-full h-4 w-4 border-b-2 ${isDarkMode ? 'border-gray-200' : 'border-gray-700'}`}></div>
                      <div className="flex flex-col items-start">
                        <span>Compiling ZIP...</span>
                        {downloadProgress && (
                          <span className="text-xs opacity-75">
                            {downloadProgress.parts ? (
                              // Multi-part download
                              [
                                `Part ${downloadProgress.parts.downloadedParts.length + 1}/${downloadProgress.parts.totalParts}`,
                                downloadProgress.totalFiles > 0 
                                  ? `${downloadProgress.processedFiles}/${downloadProgress.totalFiles} files`
                                  : downloadProgress.processedFiles > 0 
                                    ? `${downloadProgress.processedFiles} files`
                                    : null,
                                downloadProgress.zipFileSize && formatBytes(downloadProgress.zipFileSize),
                                formatElapsedTime(downloadProgress.elapsedTime)
                              ].filter(Boolean).join(' • ')
                            ) : (
                              // Single ZIP
                              [
                                downloadProgress.totalFiles > 0 
                                  ? `${downloadProgress.processedFiles}/${downloadProgress.totalFiles} files`
                                  : downloadProgress.processedFiles > 0 
                                    ? `${downloadProgress.processedFiles} files`
                                    : null,
                                downloadProgress.zipFileSize && formatBytes(downloadProgress.zipFileSize),
                                formatElapsedTime(downloadProgress.elapsedTime)
                              ].filter(Boolean).join(' • ')
                            )}
                          </span>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <HiDownload className="w-4 h-4" />
                      <span>Download All</span>
                    </>
                  )}
                </button>
                <UploadButton />
              </div>
            ),
            document.getElementById('page-header-actions')
          )}
        </>
      )}

      {/* Mobile Header with Upload Buttons (shown on mobile, hidden on lg+) */}
      <div className={`lg:hidden flex-shrink-0 border-b px-3 sm:px-4 py-2.5 ${
        isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
      }`}>
        {showSelectionControls ? (
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={clearSelection}
              className={`px-3 py-2 text-sm font-medium transition-colors min-h-[44px] flex items-center gap-2 rounded-md ${
                isDarkMode ? 'text-gray-300 hover:text-white hover:bg-gray-700' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
              }`}
              title="Cancel selection"
            >
              <HiX className="w-4 h-4" />
              <span>{selectedMedia.size} selected</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                onClick={handleDownload}
                disabled={isDownloading}
                className="px-4 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors min-h-[44px] flex items-center justify-center gap-2"
              >
                {isDownloading ? (
                  <>
                    <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                    <span>Downloading...</span>
                  </>
                ) : (
                  'Download'
                )}
              </button>
              <button
                onClick={() => handleDelete()}
                className="px-4 py-2.5 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700 active:bg-red-800 transition-colors min-h-[44px] flex items-center justify-center"
              >
                Delete
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col gap-1">
              {user?.is_admin && (
                <div className="flex items-center">
                  <ProjectSelector />
                </div>
              )}
              <h1 className={`text-lg sm:text-xl font-normal flex-shrink-0 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>Photos</h1>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                onClick={handleDownloadAll}
                disabled={isDownloadingAll}
                className={`px-3 py-2 text-sm font-medium rounded-lg transition-colors min-h-[44px] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                  isDarkMode
                    ? 'bg-gray-700 text-gray-200 hover:bg-gray-600 active:bg-gray-500'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200 active:bg-gray-300'
                }`}
              >
                {(isDownloadingAll || downloadingAll || downloadProgress || downloadJobIds.length > 0) ? (
                  <>
                    <div className={`inline-block animate-spin rounded-full h-4 w-4 border-b-2 ${isDarkMode ? 'border-gray-200' : 'border-gray-700'}`}></div>
                    <div className="flex flex-col items-start">
                      <span className="hidden sm:inline">Compiling ZIP...</span>
                      <span className="sm:hidden">Compiling...</span>
                      {downloadProgress && (
                        <span className={`text-xs opacity-75 ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
                          {downloadProgress.parts ? (
                            // Multi-part download
                            [
                              `Part ${downloadProgress.parts.downloadedParts.length + 1}/${downloadProgress.parts.totalParts}`,
                              downloadProgress.totalFiles > 0 
                                ? `${downloadProgress.processedFiles}/${downloadProgress.totalFiles} files`
                                : downloadProgress.processedFiles > 0 
                                  ? `${downloadProgress.processedFiles} files`
                                  : null,
                              downloadProgress.zipFileSize && formatBytes(downloadProgress.zipFileSize),
                              formatElapsedTime(downloadProgress.elapsedTime)
                            ].filter(Boolean).join(' • ')
                          ) : (
                            // Single ZIP
                            [
                              downloadProgress.totalFiles > 0 
                                ? `${downloadProgress.processedFiles}/${downloadProgress.totalFiles}`
                                : downloadProgress.processedFiles > 0 
                                  ? `${downloadProgress.processedFiles}`
                                  : null,
                              downloadProgress.zipFileSize && formatBytes(downloadProgress.zipFileSize),
                              formatElapsedTime(downloadProgress.elapsedTime)
                            ].filter(Boolean).join(' • ')
                          )}
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <HiDownload className="w-4 h-4 flex-shrink-0" />
                    <span className="hidden sm:inline">Download All</span>
                    <span className="sm:hidden">All</span>
                  </>
                )}
              </button>
              <UploadButton />
            </div>
          </div>
        )}
      </div>

      {/* Main Content - Scrollable */}
      <div
        className="px-2 sm:px-4 lg:px-8 py-4 sm:py-6 pb-24 flex-1 min-h-0 overflow-y-auto"
        onScroll={handleScroll}
      >
        {groupedMedia.length === 0 ? (
          <div className="text-center py-20">
            <div className={`${isDarkMode ? 'text-gray-400' : 'text-gray-400'} text-lg mb-2`}>No photos yet</div>
            <div className={`${isDarkMode ? 'text-gray-500' : 'text-gray-500'} text-sm`}>Upload your first photo to get started</div>
          </div>
        ) : (
          <>
          {groupedMedia.map((group, groupIndex) => {
            const dateKey = format(group.date, 'yyyy-MM-dd')
            const isCollapsed = collapsedDates.has(dateKey)
            const hasLoadedItems = group.media.length > 0
            const allSelected = hasLoadedItems && group.media.every(media => selectedMedia.has(media.id))
            
            
            // Get counts from database (if available) or fallback to loaded items
            // dateKey is in format 'yyyy-MM-dd', match with backend date string
            const dbCounts = dateCountsMap[dateKey]
            let imageCount, videoCount
            
            if (dbCounts) {
              // Use database totals (from DB, includes all items for that date)
              imageCount = dbCounts.images || 0
              videoCount = dbCounts.videos || 0
            } else {
              // Fallback: count from loaded items (only what's been loaded so far)
              imageCount = group.media.filter(m => m.media_type === 'image').length
              videoCount = group.media.filter(m => m.media_type === 'video').length
            }
            
            // Format count display: "X images, Y videos"
            const countParts = []
            if (imageCount > 0) {
              countParts.push(`${imageCount} ${imageCount === 1 ? 'image' : 'images'}`)
            }
            if (videoCount > 0) {
              countParts.push(`${videoCount} ${videoCount === 1 ? 'video' : 'videos'}`)
            }
            const countText = countParts.length > 0 ? countParts.join(', ') : '0 items'
            
            return (
              <div 
                key={groupIndex} 
                className="mb-8 sm:mb-12"
                data-date-section={dateKey}
                data-has-items={hasLoadedItems}
              >
              {/* Date Header - Collapsible */}
              <div className={`relative z-10 -mx-2 sm:-mx-4 lg:-mx-8 px-2 sm:px-4 lg:px-8 py-2 sm:py-3 mb-3 sm:mb-4 border-b ${
                isDarkMode ? 'bg-gray-900 border-gray-800' : 'bg-white border-gray-200'
              }`} style={{ boxShadow: isDarkMode ? '0 2px 4px rgba(0,0,0,0.3)' : '0 2px 4px rgba(0,0,0,0.1)' }}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => {
                        setCollapsedDates(prev => {
                          const next = new Set(prev)
                          if (next.has(dateKey)) {
                            next.delete(dateKey)
                          } else {
                            next.add(dateKey)
                          }
                          return next
                        })
                      }}
                      className={`p-1 rounded-md transition-colors ${
                        isDarkMode ? 'text-gray-400 hover:bg-gray-800' : 'text-gray-600 hover:bg-gray-100'
                      }`}
                      aria-label={isCollapsed ? "Expand date group" : "Collapse date group"}
                    >
                      {isCollapsed ? (
                        <HiChevronRight className="w-5 h-5" />
                      ) : (
                        <HiChevronDown className="w-5 h-5" />
                      )}
                    </button>
                    <h2 className={`text-sm sm:text-base font-medium ${
                      isDarkMode ? 'text-gray-300' : 'text-gray-700'
                    }`}>
                      {format(group.date, 'MMMM d, yyyy')}
                    </h2>
                    <span className={`text-xs ${
                      isDarkMode ? 'text-gray-500' : 'text-gray-400'
                    }`}>
                      ({countText})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Select All for this date - show if there are items in DB or loaded */}
                    {(hasLoadedItems || (imageCount + videoCount > 0)) && (
                      <button
                        onClick={async (e) => {
                          e.stopPropagation()
                          e.preventDefault()
                          
                          try {
                            // Get current total count from database
                            const totalCount = (imageCount || 0) + (videoCount || 0)
                            
                            // Get all currently loaded media for this date
                            // Use the same date extraction logic as grouping to avoid timezone issues
                            const currentData = queryClient.getQueryData(['timeline'])
                            const currentMediaFiles = currentData?.pages?.flatMap((page) => page.results) || []
                            let allMediaForDate = currentMediaFiles.filter((media) => {
                              // Extract date part from ISO string (same logic as grouping)
                              let mediaDateStr
                              if (media.capture_date && typeof media.capture_date === 'string') {
                                mediaDateStr = media.capture_date.split('T')[0]
                              } else if (media.uploaded_at && typeof media.uploaded_at === 'string') {
                                mediaDateStr = media.uploaded_at.split('T')[0]
                              } else {
                                return false
                              }
                              return mediaDateStr === dateKey
                            })
                            
                            // Get fresh query state
                            const queryState = queryClient.getQueryState(['timeline'])
                            const currentHasNextPage = currentData?.pages?.[currentData.pages.length - 1]?.next_cursor != null
                            const currentIsFetching = queryState?.isFetching || false
                            
                            // If not all items are loaded, try to fetch more
                            const needsMoreItems = allMediaForDate.length < totalCount
                            const canFetchMore = currentHasNextPage && !currentIsFetching
                            
                            if (needsMoreItems && canFetchMore) {
                              // Fetch pages until we have all items for this date
                              let fetchedPages = 0
                              const maxPagesToFetch = 50 // Increased limit
                              let lastCursor = currentData?.pages?.[currentData.pages.length - 1]?.next_cursor
                              
                              while (allMediaForDate.length < totalCount && lastCursor && fetchedPages < maxPagesToFetch) {
                                await fetchNextPage()
                                fetchedPages++
                                
                                // Wait for data to update
                                await new Promise(resolve => setTimeout(resolve, 400))
                                
                                // Re-get data from query cache
                                const updatedData = queryClient.getQueryData(['timeline'])
                                if (updatedData?.pages) {
                                  const updatedMediaFiles = updatedData.pages.flatMap((page) => page.results) || []
                                  allMediaForDate = updatedMediaFiles.filter((media) => {
                                    // Extract date part from ISO string (same logic as grouping)
                                    let mediaDateStr
                                    if (media.capture_date && typeof media.capture_date === 'string') {
                                      mediaDateStr = media.capture_date.split('T')[0]
                                    } else if (media.uploaded_at && typeof media.uploaded_at === 'string') {
                                      mediaDateStr = media.uploaded_at.split('T')[0]
                                    } else {
                                      return false
                                    }
                                    return mediaDateStr === dateKey
                                  })
                                  
                                  // Check if we have all items
                                  if (allMediaForDate.length >= totalCount) {
                                    break
                                  }
                                  
                                  // Update cursor for next iteration
                                  const newLastPage = updatedData.pages[updatedData.pages.length - 1]
                                  lastCursor = newLastPage?.next_cursor
                                  if (!lastCursor) {
                                    break
                                  }
                                } else {
                                  break
                                }
                              }
                            }
                            
                            // Select/deselect all items for this date (whatever is loaded)
                            // We select what's available - the DB count might not match loaded items
                            setSelectedMedia(prev => {
                              const next = new Set(prev)
                              const shouldSelect = !allSelected
                              
                              allMediaForDate.forEach(media => {
                                if (shouldSelect) {
                                  next.add(media.id)
                                } else {
                                  next.delete(media.id)
                                }
                              })
                              
                              return next
                            })
                          } catch (error) {
                            console.error('Error in Select All:', error)
                            // Fallback: just select currently loaded items
                            setSelectedMedia(prev => {
                              const next = new Set(prev)
                              if (allSelected) {
                                group.media.forEach(media => next.delete(media.id))
                              } else {
                                group.media.forEach(media => next.add(media.id))
                              }
                              return next
                            })
                          }
                        }}
                        className={`text-xs px-2 py-1 rounded transition-colors ${
                          allSelected
                            ? 'bg-blue-600 text-white hover:bg-blue-700'
                            : isDarkMode
                            ? 'text-gray-400 hover:bg-gray-800 hover:text-gray-300'
                            : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                        }`}
                      >
                        {allSelected ? 'Deselect All' : 'Select All'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Masonry Grid - Collapsible */}
              {!isCollapsed && (
              <div className="columns-2 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 2xl:columns-7 gap-2 sm:gap-3">
                {group.media.length === 0 ? (
                  <div className={`col-span-full text-center py-8 ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
                    <div className="text-sm">Loading items for this date...</div>
                  </div>
                ) : (
                  groupMediaByDuplicate(group.media).map((item) => {
                  if (item.type === 'single') {
                    const media = item.media
                    const isSelected = selectedMedia.has(media.id)
                    const isHovered = hoveredMedia === media.id

                    return (
                      <div
                        key={media.id}
                        className="relative mb-2 sm:mb-3 break-inside-avoid group cursor-pointer z-10"
                        onClick={() => openViewer(group.media, media.id)}
                        onMouseEnter={() => setHoveredMedia(media.id)}
                        onMouseLeave={() => setHoveredMedia(null)}
                      >
                        {/* Image Container */}
                        <div
                          className={`relative rounded-lg overflow-hidden transition-all duration-200 ${
                            isDarkMode ? 'bg-gray-800' : 'bg-gray-100'
                          } ${
                            isSelected
                              ? `ring-4 ring-offset-2 ${isDarkMode ? 'ring-gray-400' : 'ring-gray-500'}`
                              : isHovered
                              ? `ring-2 shadow-lg scale-[1.02] ${isDarkMode ? 'ring-gray-600' : 'ring-gray-300'}`
                              : 'shadow-sm hover:shadow-md'
                          }`}
                        >
                          {media.thumbnail_url ? (
                            <AuthenticatedImage
                              src={media.thumbnail_url}
                              alt={media.original_filename}
                              className="w-full h-auto object-cover"
                              loading="lazy"
                              width={media.width}
                              height={media.height}
                            />
                          ) : (
                            <div className={`w-full aspect-square flex items-center justify-center ${
                              isDarkMode ? 'bg-gray-800' : 'bg-gray-200'
                            }`}>
                              <div className="text-center">
                                <div className={`inline-block animate-spin rounded-full h-6 w-6 border-b-2 mb-2 ${
                                  isDarkMode ? 'border-gray-500' : 'border-gray-400'
                                }`}></div>
                              </div>
                            </div>
                          )}

                          {/* Video Indicator */}
                          {media.media_type === 'video' && (
                            <div className="absolute bottom-2 right-2 bg-black bg-opacity-70 text-white text-xs px-2 py-1 rounded flex items-center gap-1">
                              <span>{'>'}</span>
                              <span>{media.duration ? formatDuration(media.duration) : ''}</span>
                            </div>
                          )}

                          {/* Selection Overlay */}
                          {isSelected && (
                            <div className={`absolute inset-0 flex items-center justify-center ${
                              isDarkMode ? 'bg-gray-400 bg-opacity-20' : 'bg-gray-500 bg-opacity-20'
                            }`}>
                              <div className={`text-white rounded-full w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center shadow-lg ${
                                isDarkMode ? 'bg-gray-500' : 'bg-gray-600'
                              }`}>
                                <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                </svg>
                              </div>
                            </div>
                          )}

                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelection(media.id)}
                            onClick={(e) => e.stopPropagation()}
                            className={`absolute top-2 right-2 w-5 h-5 text-blue-600 bg-gray-100 border-gray-300 rounded
                              focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2
                              dark:bg-gray-700 dark:border-gray-600
                              ${showSelectionControls || isSelected ? 'opacity-100' : 'opacity-100 md:opacity-0 md:group-hover:opacity-100'} transition-opacity`}
                          />
                        </div>
                      </div>
                    )
                  }

                  const selectedCount = item.items.filter((m) => selectedMedia.has(m.id)).length
                  return (
                    <DuplicateGroupCard
                      key={`dup-${item.groupId}`}
                      items={item.items}
                      isDarkMode={isDarkMode}
                      onToggle={(e) => {
                        e.stopPropagation()
                        setDuplicateModal({ groupId: item.groupId, items: item.items })
                      }}
                      className="mb-2 sm:mb-3 break-inside-avoid"
                      selectedCount={selectedCount}
                    />
                  )
                }))}
              </div>
              )}
            </div>
            )
          })}
          </>
        )}

        {/* Loading More Indicator */}
        {isFetchingNextPage && (
          <div className="text-center py-8">
            <div className={`inline-block animate-spin rounded-full h-8 w-8 border-b-2 ${
              isDarkMode ? 'border-gray-400' : 'border-gray-600'
            }`}></div>
          </div>
        )}
      </div>

      <DuplicateGroupModal
        isOpen={!!duplicateModal}
        items={duplicateModal?.items}
        isDarkMode={isDarkMode}
        onClose={() => setDuplicateModal(null)}
        selectedMedia={selectedMedia}
        onToggleSelection={toggleSelection}
        onClearSelection={clearSelectionForIds}
        onDeleteSelected={(ids) => {
          setDuplicateModal(null)
          handleDelete(ids)
        }}
      />

      <MediaViewerModal
        isOpen={!!viewerState}
        items={viewerState?.items}
        startIndex={viewerState?.index || 0}
        isDarkMode={isDarkMode}
        onClose={() => setViewerState(null)}
      />
      {popupDialog}
    </div>
  )
}

// Helper function to format duration
function formatDuration(seconds) {
  if (!seconds) return ''
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = Math.floor(seconds % 60)

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }
  return `${minutes}:${secs.toString().padStart(2, '0')}`
}
