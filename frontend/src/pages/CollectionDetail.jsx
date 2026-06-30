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
import usePopup from '../hooks/usePopup.jsx'
import { HiArrowLeft, HiTrash, HiDownload, HiFolder, HiX } from 'react-icons/hi'
import { useState, useMemo } from 'react'
import { groupMediaByDuplicate } from '../utils/duplicateGrouping'
import { downloadMediaSeparated } from '../utils/downloadUtils'

export default function CollectionDetail() {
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

  const { data: collection, isLoading, error } = useQuery({
    queryKey: ['collection', id],
    queryFn: async () => {
      const response = await api.get(`/collections/${id}/`)
      return response.data
    },
    retry: 1,
    staleTime: 2 * 60 * 1000, // Collection data cached for 2 minutes
  })

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await api.delete(`/collections/${id}/`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['collections'])
      navigate('/collections')
    },
  })

  const deleteMediaMutation = useMutation({
    mutationFn: async (mediaIds) => {
      const response = await api.post('/media/files/delete_selected/', { media_ids: mediaIds })
      return response.data
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries(['collection', id])
      queryClient.invalidateQueries(['collections'])
      setSelectedMedia(new Set())
      const { forbidden = [] } = data || {}
      if (forbidden.length > 0) {
        void showAlert(`${(data.deleted || []).length} file(s) deleted. ${forbidden.length} file(s) were not deleted because they were uploaded by another user.`)
      }
    },
  })

  const handleDeleteCollection = async () => {
    const confirmed = await showConfirm(
      `Are you sure you want to delete "${collection?.name}"?`,
      { confirmLabel: 'Delete', cancelLabel: 'Cancel' }
    )
    if (confirmed) deleteMutation.mutate()
  }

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
      const safeName = (collection?.name || 'selected').replace(/[^a-z0-9]/gi, '_')
      await downloadMediaSeparated(selectedMediaFiles, safeName, showAlert)
    } finally {
      setIsDownloading(false)
    }
  }

  const handleDownloadAlbum = async () => {
    if (isDownloadingAll) return

    setIsDownloadingAll(true)
    try {
      const safeName = (collection?.name || 'album').replace(/[^a-z0-9]/gi, '_')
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

  const mediaFiles = Array.isArray(collection?.media_files) ? collection.media_files : []
  const groupedMedia = useMemo(() => groupMediaByDuplicate(mediaFiles), [mediaFiles])
  const canDelete = collection?.created_by === user?.id || user?.is_admin
  const canDeleteSelection = user?.is_admin || (selectedMedia.size > 0 && mediaFiles.some(
    m => selectedMedia.has(m.id) && m.uploaded_by === user?.id
  ))

  if (isLoading) {
    return (
      <div className={`flex items-center justify-center h-screen ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <div className="text-center">
          <div className={`inline-block animate-spin rounded-full h-12 w-12 border-b-2 ${isDarkMode ? 'border-gray-400' : 'border-gray-600'} mb-4`}></div>
          <div className={isDarkMode ? 'text-gray-400' : 'text-gray-500'}>Loading collection...</div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className={`h-full flex flex-col ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <div className={`flex-shrink-0 ${isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'} border-b px-4 sm:px-6 lg:px-8 py-4`}>
          <Link
            to="/collections"
            className={`inline-flex items-center gap-2 text-sm ${isDarkMode ? 'text-gray-300 hover:text-white' : 'text-gray-600 hover:text-gray-900'}`}
          >
            <HiArrowLeft className="w-5 h-5" />
            Back to Albums
          </Link>
        </div>
        <div className="flex items-center justify-center h-screen px-4">
          <div className="text-center">
            <div className={`text-lg mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>Error loading collection</div>
            <div className={`text-sm mb-6 ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
              {error.response?.data?.detail || error.message || 'Collection not found'}
            </div>
            <Link
              to="/collections"
              className="px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors inline-block"
            >
              Back to Albums
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (!collection) {
    return (
      <div className={`h-full flex items-center justify-center ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <div className="text-center px-4">
          <div className="text-center">
            <div className={`text-lg mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
              Collection not available
            </div>
            <div className={`text-sm mb-6 ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
              Please try again or return to Albums.
            </div>
            <Link
              to="/collections"
              className="px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors inline-block"
            >
              Back to Albums
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`h-full flex flex-col ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
      {/* Render header content into Layout header using portal */}
      {typeof document !== 'undefined' && (
        <>
          {document.getElementById('page-header-content') && createPortal(
            <div className="flex items-center gap-3">
              <Link
                to="/collections"
                className={`inline-flex items-center gap-2 text-sm ${isDarkMode ? 'text-gray-300 hover:text-white' : 'text-gray-600 hover:text-gray-900'}`}
              >
                <HiArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Back</span>
              </Link>
              <h2 className={`text-base font-normal ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                {collection?.name}
              </h2>
            </div>,
            document.getElementById('page-header-content')
          )}
          {document.getElementById('page-header-actions') && createPortal(
            <div className="flex items-center gap-2">
            {selectedMedia.size > 0 ? (
              <>
                <button
                  onClick={handleDownloadSelected}
                  disabled={isDownloading}
                  className="text-xs px-3 py-1.5 bg-blue-600 text-white font-medium rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center"
                >
                  {isDownloading ? (
                    <div className="inline-block animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white"></div>
                  ) : (
                    <HiDownload className="w-3.5 h-3.5" />
                  )}
                </button>
                {canDeleteSelection && (
                  <button
                    onClick={handleDeleteSelected}
                    className="text-xs px-3 py-1.5 bg-red-600 text-white font-medium rounded-md hover:bg-red-700 transition-colors"
                  >
                    <HiTrash className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  onClick={() => setSelectedMedia(new Set())}
                  className={`text-xs px-3 py-1.5 font-medium rounded-md transition-colors flex items-center gap-1.5 ${
                    isDarkMode ? 'text-gray-300 hover:bg-gray-700 hover:text-white' : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                  }`}
                  title="Cancel selection"
                >
                  <HiX className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Cancel</span>
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={handleDownloadAlbum}
                  disabled={isDownloadingAll}
                  className="text-xs px-3 py-1.5 bg-blue-600 text-white font-medium rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5"
                >
                  {isDownloadingAll ? (
                    <>
                      <div className="inline-block animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white"></div>
                      <span className="hidden sm:inline">Downloading...</span>
                    </>
                  ) : (
                    <>
                      <HiDownload className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Download Album</span>
                    </>
                  )}
                </button>
                {canDelete && (
                  <button
                    onClick={handleDeleteCollection}
                    className={`text-xs px-3 py-1.5 font-medium rounded-md transition-colors ${
                      isDarkMode ? 'text-red-400 hover:bg-gray-700' : 'text-red-600 hover:bg-gray-100'
                    }`}
                  >
                    <HiTrash className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
            </div>,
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
        {mediaFiles.length === 0 ? (
          <div className="text-center py-20">
            <div className={`flex justify-center mb-4 ${isDarkMode ? 'text-gray-600' : 'text-gray-400'}`}>
              <HiFolder className="w-24 h-24" />
            </div>
            <div className={`${isDarkMode ? 'text-gray-300' : 'text-gray-500'} text-lg mb-2`}>This album is empty</div>
            <div className={`${isDarkMode ? 'text-gray-500' : 'text-gray-400'} text-sm`}>
              Add photos to this album from the Timeline
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2 sm:gap-3 md:gap-4">
            {groupedMedia.map((item) => {
            if (item.type === 'single') {
              const media = item.media
              const isSelected = selectedMedia.has(media.id)

              return (
                <div
                  key={media.id}
                  className={`relative rounded-lg overflow-hidden transition-all duration-200 group cursor-pointer ${
                    isSelected ? 'ring-4 ring-blue-500' : ''
                  } ${isDarkMode ? 'bg-gray-800' : 'bg-gray-100'}`}
                  onClick={() => openViewer(mediaFiles, media.id)}
                >
                  {media.thumbnail_url ? (
                    <AuthenticatedImage
                      src={media.thumbnail_url}
                      alt={media.original_filename}
                      className="w-full h-auto object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                      width={media.width}
                      height={media.height}
                    />
                  ) : (
                    <div className="w-full aspect-square flex items-center justify-center">
                      <div className={`inline-block animate-spin rounded-full h-8 w-8 border-b-2 ${isDarkMode ? 'border-gray-400' : 'border-gray-600'}`}></div>
                    </div>
                  )}
                  <div className={`absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-25 transition-opacity duration-200 flex items-center justify-center ${
                    isSelected ? 'bg-opacity-25' : ''
                  }`}>
                    <div className="absolute top-2 right-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelection(media.id)}
                        className="form-checkbox h-5 w-5 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                        onClick={(e) => e.stopPropagation()}
                      />
                    </div>
                  </div>
                  {media.media_type === 'video' && (
                    <div className="absolute bottom-2 left-2 bg-black bg-opacity-70 text-white text-xs px-2 py-1 rounded flex items-center gap-1">
                      <svg className="w-3 h-3 fill-current" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                      <span>
                        {media.duration
                          ? `${Math.floor(media.duration / 60)}:${String(Math.floor(media.duration % 60)).padStart(2, '0')}`
                          : ''}
                      </span>
                    </div>
                  )}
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

