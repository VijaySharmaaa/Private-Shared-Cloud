import { useEffect, useState, useCallback, memo } from 'react'
import { HiX, HiChevronLeft, HiChevronRight } from 'react-icons/hi'
import AuthenticatedImage from './AuthenticatedImage'
import AuthenticatedVideo from './AuthenticatedVideo'

function MediaViewerModal({
  isOpen,
  items,
  startIndex = 0,
  isDarkMode,
  onClose,
}) {
  const [currentIndex, setCurrentIndex] = useState(startIndex)

  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(startIndex)
    }
  }, [isOpen, startIndex])

  useEffect(() => {
    if (!isOpen) return undefined

    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onClose?.()
      } else if (e.key === 'ArrowRight') {
        handleNext()
      } else if (e.key === 'ArrowLeft') {
        handlePrev()
      }
    }

    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isOpen, currentIndex, items])

  const total = items?.length || 0

  const handlePrev = useCallback(() => {
    setCurrentIndex((prev) => (prev - 1 + total) % total)
  }, [total])

  const handleNext = useCallback(() => {
    setCurrentIndex((prev) => (prev + 1) % total)
  }, [total])

  const handleBackdropClick = useCallback((e) => {
    if (e.target === e.currentTarget) {
      onClose?.()
    }
  }, [onClose])

  if (!isOpen || !items || items.length === 0) return null

  const current = items[currentIndex] || items[0]

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-2 sm:p-4"
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-label="Media viewer"
    >
      <div
        className={`relative w-full max-w-[95vw] sm:max-w-2xl md:max-w-4xl lg:max-w-6xl rounded-xl sm:rounded-2xl overflow-hidden shadow-2xl ${
          isDarkMode ? 'bg-gray-900 text-white' : 'bg-white text-gray-900'
        }`}
      >
        <div className="flex items-center justify-between px-3 py-2 sm:px-4 sm:py-3 border-b border-gray-200/10">
          <div className="text-xs sm:text-sm font-medium truncate flex-1 min-w-0 mr-2">
            {current?.original_filename || 'Media'}
          </div>
          <div className="flex items-center gap-2">
            {total > 1 && (
              <span className={`text-xs ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                {currentIndex + 1} / {total}
              </span>
            )}
            <button
              onClick={onClose}
              className={`p-2 rounded-full transition-colors ${
                isDarkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-100'
              }`}
              aria-label="Close"
            >
              <HiX className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="relative">
          {total > 1 && (
            <>
              <button
                onClick={handlePrev}
                className="absolute left-3 top-1/2 -translate-y-1/2 z-10 p-2 rounded-full bg-black/40 text-white hover:bg-black/60"
                aria-label="Previous"
              >
                <HiChevronLeft className="w-6 h-6" />
              </button>
              <button
                onClick={handleNext}
                className="absolute right-3 top-1/2 -translate-y-1/2 z-10 p-2 rounded-full bg-black/40 text-white hover:bg-black/60"
                aria-label="Next"
              >
                <HiChevronRight className="w-6 h-6" />
              </button>
            </>
          )}

          <div className="flex items-center justify-center max-h-[65vh] sm:max-h-[75vh] bg-black">
            {current?.media_type === 'video' ? (
              <AuthenticatedVideo
                src={current.file_url}
                className="w-full max-h-[75vh] object-contain"
              />
            ) : (
              <AuthenticatedImage
                src={current.file_url || current.thumbnail_url}
                alt={current?.original_filename || 'Media'}
                className="w-full max-h-[75vh] object-contain"
                width={current?.width}
                height={current?.height}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default memo(MediaViewerModal)
