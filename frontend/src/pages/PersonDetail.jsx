import { useParams, Link, useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../api'
import AuthenticatedImage from '../components/AuthenticatedImage'
import DuplicateGroupCard from '../components/DuplicateGroupCard'
import DuplicateGroupModal from '../components/DuplicateGroupModal'
import MediaViewerModal from '../components/MediaViewerModal'
import useThemeStore from '../store/themeStore'
import { useAuthStore } from '../store/authStore'
import useProjectStore from '../store/projectStore'
import usePopup from '../hooks/usePopup.jsx'
import { HiArrowLeft, HiTrash, HiDownload, HiUser, HiX } from 'react-icons/hi'
import { useState, useMemo } from 'react'
import { groupMediaByDuplicate } from '../utils/duplicateGrouping'
import { downloadMediaSeparated } from '../utils/downloadUtils'

export default function PersonDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const isDarkMode = useThemeStore((state) => state.isDarkMode)
  const { showAlert, showConfirm, popupDialog } = usePopup(isDarkMode)
  const [selectedMedia, setSelectedMedia] = useState(new Set())
  const [duplicateModal, setDuplicateModal] = useState(null)
  const [viewerState, setViewerState] = useState(null)
  const [isDownloading, setIsDownloading] = useState(false)
  const [isDownloadingAll, setIsDownloadingAll] = useState(false)
  const showSelectionControls = selectedMedia.size > 0

  const { data: person, isLoading: personLoading, error: personError } = useQuery({
    queryKey: ['person', id],
    queryFn: async () => {
      const response = await api.get(`/people/${id}/`)
      return response.data
    },
    retry: 1,
    staleTime: 2 * 60 * 1000, // Person data cached for 2 minutes
  })

  const selectedProjectId = useProjectStore((state) => state.selectedProjectId)
  
  const { data: mediaFiles = [], isLoading: mediaLoading } = useQuery({
    queryKey: ['person', id, 'media', selectedProjectId],
    queryFn: async () => {
      const params = {}
      if (selectedProjectId) {
        params.project_id = selectedProjectId
      }
      const response = await api.get(`/people/${id}/media/`, { params })
      return Array.isArray(response.data) ? response.data : []
    },
    retry: 1,
    enabled: !!person, // Only fetch when person is loaded
    staleTime: 2 * 60 * 1000, // Media files cached for 2 minutes
  })

  const deleteMediaMutation = useMutation({
    mutationFn: async (mediaIds) => {
      const response = await api.post('/media/files/delete_selected/', { media_ids: mediaIds })
      return response.data
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries(['person', id, 'media'])
      queryClient.invalidateQueries(['people'])
      setSelectedMedia(new Set())
      const { forbidden = [] } = data || {}
      if (forbidden.length > 0) {
        void showAlert(`${(data.deleted || []).length} file(s) deleted. ${forbidden.length} file(s) were not deleted because they were uploaded by another user.`)
      }
    },
  })

  const handleDeleteSelected = async () => {
    if (selectedMedia.size === 0) return
    const confirmed = await showConfirm(
      `Delete ${selectedMedia.size} item(s)?`,
      { confirmLabel: 'Delete', cancelLabel: 'Cancel' }
    )
    if (confirmed) deleteMediaMutation.mutate(Array.from(selectedMedia))
  }

  const handleDeleteSelectedIds = async (ids) => {
    if (!ids || ids.length === 0) return
    const confirmed = await showConfirm(
      `Delete ${ids.length} item(s)?`,
      { confirmLabel: 'Delete', cancelLabel: 'Cancel' }
    )
    if (confirmed) deleteMediaMutation.mutate(ids)
  }

  const clearSelectionForIds = (ids) => {
    if (!ids || ids.length === 0) return
    setSelectedMedia((prev) => {
      const next = new Set(prev)
      ids.forEach((id) => next.delete(id))
      return next
    })
  }

  const handleDownloadSelected = async () => {
    if (selectedMedia.size === 0 || isDownloading) return

    setIsDownloading(true)
    try {
      // Get media file objects from selected IDs
      const selectedMediaFiles = mediaFiles.filter(m => selectedMedia.has(m.id))
      const safeName = `${person?.name || 'Unknown Person'}_selected`.replace(/[^a-z0-9]/gi, '_')
      await downloadMediaSeparated(selectedMediaFiles, safeName, showAlert)
    } finally {
      setIsDownloading(false)
    }
  }

  const handleDownloadAll = async () => {
    if (isDownloadingAll) return

    setIsDownloadingAll(true)
    try {
      const safeName = (person?.name || 'Unknown Person').replace(/[^a-z0-9]/gi, '_')
      await downloadMediaSeparated(mediaFiles, safeName, showAlert)
    } finally {
      setIsDownloadingAll(false)
    }
  }

  const toggleSelection = (mediaId) => {
    setSelectedMedia((prev) => {
      const newSet = new Set(prev)
      if (newSet.has(mediaId)) {
        newSet.delete(mediaId)
      } else {
        newSet.add(mediaId)
      }
      return newSet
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

  // Move useMemo BEFORE early returns to maintain hook order
  const groupedMedia = useMemo(() => groupMediaByDuplicate(mediaFiles), [mediaFiles])
  const canDeleteSelection = user?.is_admin || (selectedMedia.size > 0 && mediaFiles.some(
    m => selectedMedia.has(m.id) && m.uploaded_by === user?.id
  ))

  if (personLoading) {
    return (
      <div className={`flex items-center justify-center h-screen ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <div className="text-center">
          <div className={`inline-block animate-spin rounded-full h-12 w-12 border-b-2 ${isDarkMode ? 'border-gray-400' : 'border-gray-600'} mb-4`}></div>
          <div className={isDarkMode ? 'text-gray-400' : 'text-gray-500'}>Loading person...</div>
        </div>
      </div>
    )
  }

  if (personError) {
    return (
      <div className={`h-full flex flex-col ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <div className={`sticky top-0 z-30 ${isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'} border-b px-4 sm:px-6 lg:px-8 py-4`}>
          <Link
            to="/people"
            className={`inline-flex items-center gap-2 text-sm ${isDarkMode ? 'text-gray-300 hover:text-white' : 'text-gray-600 hover:text-gray-900'}`}
          >
            <HiArrowLeft className="w-5 h-5" />
            <span className="hidden sm:inline">Back to People</span>
          </Link>
        </div>
        <div className="flex items-center justify-center h-screen px-4">
          <div className="text-center">
            <div className={`text-lg mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>Error loading person</div>
            <div className={`text-sm mb-6 ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
              {personError.response?.data?.detail || personError.message || 'Person not found'}
            </div>
            <Link
              to="/people"
              className="px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors inline-block"
            >
              Back to People
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const isLoading = personLoading || mediaLoading

  return (
    <div className={`h-full flex flex-col ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
      {/* Render header content into Layout header using portal */}
      {typeof document !== 'undefined' && (
        <>
          {document.getElementById('page-header-content') && createPortal(
            <div className="flex items-center gap-3">
              <Link
                to="/people"
                className={`inline-flex items-center gap-2 text-sm ${isDarkMode ? 'text-gray-300 hover:text-white' : 'text-gray-600 hover:text-gray-900'}`}
              >
                <HiArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Back</span>
              </Link>
              {person?.face_image_url ? (
                <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0">
                  <AuthenticatedImage
                    src={person.face_image_url}
                    alt="Face"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                  isDarkMode ? 'bg-gray-700' : 'bg-gray-200'
                }`}>
                  <HiUser className={`w-4 h-4 ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`} />
                </div>
              )}
              <h2 className={`text-base font-normal ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                {person?.name || 'Unknown Person'}
              </h2>
            </div>,
            document.getElementById('page-header-content')
          )}
          {document.getElementById('page-header-actions') && createPortal(
            selectedMedia.size > 0 ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDownloadSelected}
                  disabled={isDownloading}
                  className="text-xs px-3 py-1.5 bg-blue-600 text-white font-medium rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5"
                  title="Download selected"
                >
                  {isDownloading ? (
                    <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                  ) : (
                    <HiDownload className="w-4 h-4" />
                  )}
                  <span>Download</span>
                </button>
                {canDeleteSelection && (
                <button
                  onClick={handleDeleteSelected}
                  className="text-xs px-3 py-1.5 bg-red-600 text-white font-medium rounded-md hover:bg-red-700 transition-colors flex items-center gap-1.5"
                  title="Delete selected"
                >
                  <HiTrash className="w-4 h-4" />
                  <span>Delete</span>
                </button>
                )}
                <button
                  onClick={() => setSelectedMedia(new Set())}
                  className={`text-sm font-medium transition-colors flex items-center gap-2 px-3 py-1.5 rounded-md ${
                    isDarkMode ? 'text-gray-300 hover:text-white hover:bg-gray-700' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                  }`}
                  title="Cancel selection"
                >
                  <HiX className="w-4 h-4" />
                  <span>{selectedMedia.size} selected</span>
                </button>
              </div>
            ) : (
              <button
                onClick={handleDownloadAll}
                disabled={mediaFiles.length === 0 || isDownloadingAll}
                className={`text-xs px-3 py-1.5 font-medium rounded-md transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed ${
                  mediaFiles.length === 0
                    ? isDarkMode
                      ? 'text-gray-600 bg-gray-800 cursor-not-allowed'
                      : 'text-gray-400 bg-gray-100 cursor-not-allowed'
                    : isDarkMode
                    ? 'bg-gray-700 text-gray-200 hover:bg-gray-600'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
                title="Download all photos and videos"
              >
                {isDownloadingAll ? (
                  <>
                    <div className={`inline-block animate-spin rounded-full h-4 w-4 border-b-2 ${isDarkMode ? 'border-gray-200' : 'border-gray-700'}`}></div>
                    <span>Downloading...</span>
                  </>
                ) : (
                  <>
                    <HiDownload className="w-4 h-4" />
                    <span>Download All</span>
                  </>
                )}
              </button>
            ),
            document.getElementById('page-header-actions')
          )}
        </>
      )}

      {/* Mobile selection bar */}
      {selectedMedia.size > 0 && (
        <div className={`md:hidden flex-shrink-0 border-b px-3 py-2.5 ${
          isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
        }`}>
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={() => setSelectedMedia(new Set())}
              className={`text-xs px-3 py-1.5 font-medium transition-colors min-h-[36px] flex items-center gap-1.5 rounded-md ${
                isDarkMode ? 'text-gray-300 hover:text-white hover:bg-gray-700' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
              }`}
            >
              <HiX className="w-4 h-4" />
              <span>{selectedMedia.size} selected</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                onClick={handleDownloadSelected}
                disabled={isDownloading}
                className="text-xs px-3 py-1.5 bg-blue-600 text-white font-medium rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors min-h-[36px] flex items-center gap-1.5"
              >
                {isDownloading ? (
                  <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                ) : (
                  <HiDownload className="w-4 h-4" />
                )}
                <span>Download</span>
              </button>
              {canDeleteSelection && (
                <button
                  onClick={handleDeleteSelected}
                  className="text-xs px-3 py-1.5 bg-red-600 text-white font-medium rounded-md hover:bg-red-700 transition-colors min-h-[36px]"
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Media Grid */}
      <div className="px-3 sm:px-6 lg:px-8 py-4 sm:py-8 pb-20 flex-1 min-h-0 overflow-y-auto">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <div className={`inline-block animate-spin rounded-full h-12 w-12 border-b-2 ${isDarkMode ? 'border-gray-400' : 'border-gray-600'}`}></div>
          </div>
        ) : mediaFiles.length === 0 ? (
          <div className="text-center py-20">
            <div className={`flex justify-center mb-4 ${isDarkMode ? 'text-gray-600' : 'text-gray-400'}`}>
              <HiUser className="w-24 h-24" />
            </div>
            <div className={`${isDarkMode ? 'text-gray-300' : 'text-gray-500'} text-lg mb-2`}>No media found for this person</div>
            <div className={`${isDarkMode ? 'text-gray-500' : 'text-gray-400'} text-sm`}>This person doesn't appear in any photos or videos yet</div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-2 sm:gap-3 md:gap-4">
            {groupedMedia.map((item) => {
              if (item.type === 'single') {
                const media = item.media
                const isSelected = selectedMedia.has(media.id)

                return (
                  <div
                    key={media.id}
                    className={`relative rounded-lg overflow-hidden shadow-sm hover:shadow-md transition-all duration-200 group cursor-pointer ${
                      isDarkMode ? 'bg-gray-800' : 'bg-gray-100'
                    } ${
                      isSelected
                        ? `ring-4 ring-offset-2 ${isDarkMode ? 'ring-blue-400' : 'ring-blue-500'}`
                        : ''
                    }`}
                    onClick={() => openViewer(mediaFiles, media.id)}
                  >
                    {media.thumbnail_url ? (
                      <AuthenticatedImage
                        src={media.thumbnail_url}
                        alt={media.original_filename}
                        className="w-full h-auto object-cover aspect-square"
                        loading="lazy"
                        width={media.width}
                        height={media.height}
                      />
                    ) : (
                      <div className={`w-full aspect-square flex items-center justify-center ${
                        isDarkMode ? 'bg-gray-800' : 'bg-gray-200'
                      }`}>
                        <div className="text-center">
                          <div className={`inline-block animate-spin rounded-full h-6 w-6 border-b-2 ${isDarkMode ? 'border-gray-400' : 'border-gray-600'}`}></div>
                          <div className={`${isDarkMode ? 'text-gray-400' : 'text-gray-500'} text-xs mt-2`}>Loading</div>
                        </div>
                      </div>
                    )}
                    {media.media_type === 'video' && (
                      <div className="absolute bottom-2 left-2 bg-black bg-opacity-70 text-white text-xs px-2 py-1 rounded flex items-center gap-1">
                        <svg className="w-3 h-3 fill-current" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                        <span>{media.duration ? formatDuration(media.duration) : ''}</span>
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
                  className="shadow-sm hover:shadow-md transition-all duration-200"
                  selectedCount={selectedCount}
                />
              )
            })}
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
          void handleDeleteSelectedIds(ids)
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

