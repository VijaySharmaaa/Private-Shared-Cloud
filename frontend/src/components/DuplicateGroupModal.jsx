import { useEffect, useState } from 'react'
import AuthenticatedImage from './AuthenticatedImage'
import MediaViewerModal from './MediaViewerModal'
import { HiX, HiDownload } from 'react-icons/hi'
import { downloadMediaSeparated } from '../utils/downloadUtils'
import { useAuthStore } from '../store/authStore'
import usePopup from '../hooks/usePopup.jsx'

function formatFileSize(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export default function DuplicateGroupModal({
  isOpen,
  items,
  isDarkMode,
  onClose,
  selectedMedia,
  onToggleSelection,
  onDeleteSelected,
  onClearSelection,
}) {
  if (!isOpen || !items || items.length === 0) return null

  const [viewerIndex, setViewerIndex] = useState(null)
  const [isDownloading, setIsDownloading] = useState(false)
  const [isDownloadingAll, setIsDownloadingAll] = useState(false)
  const { user } = useAuthStore()
  const isAdmin = user?.is_admin
  const { showAlert } = usePopup(isDarkMode)

  useEffect(() => {
    if (!isOpen) {
      setViewerIndex(null)
    }
  }, [isOpen])

  const selectedInModal = items
    .filter((media) => selectedMedia?.has(media.id))
    .map((media) => media.id)
  const selectedCount = selectedInModal.length

  const handleClose = () => {
    if (selectedCount > 0) {
      onClearSelection?.(selectedInModal)
    }
    onClose?.()
  }

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget) {
      handleClose()
    }
  }

  const handleDownloadSelected = async () => {
    if (selectedCount === 0 || isDownloading) return

    setIsDownloading(true)
    try {
      const selectedItems = items.filter((media) => selectedMedia?.has(media.id))
      await downloadMediaSeparated(selectedItems, 'selected_similar', showAlert)
    } finally {
      setIsDownloading(false)
    }
  }

  const handleDownloadAll = async () => {
    if (items.length === 0 || isDownloadingAll) return

    setIsDownloadingAll(true)
    try {
      await downloadMediaSeparated(items, 'similar_group', showAlert)
    } finally {
      setIsDownloadingAll(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center bg-black/60 sm:p-4"
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-label="Similar items"
    >
      <div
        className={`w-full max-h-[85vh] sm:max-h-none sm:max-w-2xl md:max-w-4xl lg:max-w-5xl rounded-t-2xl sm:rounded-2xl shadow-xl ${
          isDarkMode ? 'bg-gray-900 text-white' : 'bg-white text-gray-900'
        }`}
      >
        <div className="flex items-center justify-between px-3 py-3 sm:px-5 sm:py-4 border-b border-gray-200/10">
          <div className="text-sm font-semibold">
            Similar ({items.length})
          </div>
          <div className="flex items-center gap-2">
            {selectedCount > 0 ? (
              <>
                <button
                  onClick={handleDownloadSelected}
                  disabled={isDownloading}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5"
                  title="Download selected"
                >
                  {isDownloading ? (
                    <>
                      <div className="inline-block animate-spin rounded-full h-3 w-3 border-b-2 border-white"></div>
                      <span>Downloading...</span>
                    </>
                  ) : (
                    <>
                      <HiDownload className="w-4 h-4" />
                      <span>Download ({selectedCount})</span>
                    </>
                  )}
                </button>
                <button
                  onClick={() => onDeleteSelected?.(selectedInModal)}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold bg-red-600 hover:bg-red-700 text-white"
                  title="Delete selected"
                >
                  Delete {selectedCount}
                </button>
              </>
            ) : (
              <button
                onClick={handleDownloadAll}
                disabled={isDownloadingAll}
                className="px-3 py-1.5 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5"
                title="Download all"
              >
                {isDownloadingAll ? (
                  <>
                    <div className="inline-block animate-spin rounded-full h-3 w-3 border-b-2 border-white"></div>
                    <span>Downloading...</span>
                  </>
                ) : (
                  <>
                    <HiDownload className="w-4 h-4" />
                    <span>Download All</span>
                  </>
                )}
              </button>
            )}
            <button
              onClick={handleClose}
              className={`p-2 rounded-full transition-colors ${
                isDarkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-100'
              }`}
              aria-label="Close"
            >
              <HiX className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="px-3 py-3 sm:px-5 sm:py-5 max-h-[60vh] sm:max-h-[70vh] overflow-y-auto">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3 md:gap-4">
            {items.map((media) => {
              const isSelected = selectedMedia?.has(media.id)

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
                  onClick={() => setViewerIndex(items.findIndex((m) => m.id === media.id))}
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
                        <div className={`inline-block animate-spin rounded-full h-6 w-6 border-b-2 ${
                          isDarkMode ? 'border-gray-400' : 'border-gray-600'
                        }`}></div>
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

                  {/* File info for admins - bottom right */}
                  {isAdmin && (media.file_size || media.width) && (
                    <div className="absolute bottom-2 right-2 bg-black/60 text-white text-[10px] leading-tight px-1.5 py-1 rounded-md text-right">
                      {media.width && media.height && (
                        <div>{media.width}x{media.height}</div>
                      )}
                      {media.file_size && (
                        <div>{formatFileSize(media.file_size)}</div>
                      )}
                    </div>
                  )}

                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelection?.(media.id)}
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute top-2 right-2 w-5 h-5 text-blue-600 bg-gray-100 border-gray-300 rounded
                      focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2
                      dark:bg-gray-700 dark:border-gray-600
                      ${isSelected ? 'opacity-100' : 'opacity-100 md:opacity-0 md:group-hover:opacity-100'} transition-opacity`}
                  />
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <MediaViewerModal
        isOpen={viewerIndex !== null}
        items={items}
        startIndex={viewerIndex || 0}
        isDarkMode={isDarkMode}
        onClose={() => setViewerIndex(null)}
      />
    </div>
  )
}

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
