import { createPortal } from 'react-dom'

export default function PopupDialog({
  isOpen,
  title,
  message,
  type = 'alert',
  confirmLabel = 'OK',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  isDarkMode,
}) {
  if (!isOpen) return null

  const handleBackdrop = (e) => {
    if (e.target !== e.currentTarget) return
    if (type === 'confirm') {
      onCancel?.()
    } else {
      onConfirm?.()
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4"
      onClick={handleBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Dialog'}
    >
      <div
        className={`w-full max-w-md rounded-xl p-5 shadow-xl ${
          isDarkMode ? 'bg-gray-900 text-white' : 'bg-white text-gray-900'
        }`}
      >
        {title && <div className="text-sm font-semibold mb-2">{title}</div>}
        <div className={`text-sm ${title ? 'mb-4' : 'mb-4'}`}>
          {String(message || '')
            .split('\n')
            .map((line, index) => (
              <div key={index}>{line}</div>
            ))}
        </div>
        <div className="flex items-center justify-end gap-2">
          {type === 'confirm' && (
            <button
              className={`text-xs px-3 py-1.5 rounded-md font-medium ${
                isDarkMode
                  ? 'bg-gray-700 hover:bg-gray-600 text-white'
                  : 'bg-gray-200 hover:bg-gray-300 text-gray-800'
              }`}
              onClick={onCancel}
            >
              {cancelLabel}
            </button>
          )}
          <button
            className="text-xs px-3 py-1.5 rounded-md font-medium bg-blue-600 hover:bg-blue-700 text-white"
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
