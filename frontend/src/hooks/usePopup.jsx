import { useCallback, useMemo, useRef, useState } from 'react'
import PopupDialog from '../components/PopupDialog'

export default function usePopup(isDarkMode) {
  const [dialog, setDialog] = useState({
    isOpen: false,
    title: '',
    message: '',
    type: 'alert',
    confirmLabel: 'OK',
    cancelLabel: 'Cancel',
  })
  const resolverRef = useRef(null)

  const resolveExisting = useCallback((value) => {
    const resolver = resolverRef.current
    if (resolver) {
      resolverRef.current = null
      resolver(value)
    }
  }, [])

  const close = useCallback(() => {
    setDialog((prev) => ({ ...prev, isOpen: false }))
  }, [])

  const showAlert = useCallback((message, options = {}) => {
    return new Promise((resolve) => {
      resolveExisting(false)
      resolverRef.current = resolve
      setDialog({
        isOpen: true,
        type: 'alert',
        title: options.title || '',
        message,
        confirmLabel: options.confirmLabel || 'OK',
        cancelLabel: options.cancelLabel || 'Cancel',
      })
    })
  }, [resolveExisting])

  const showConfirm = useCallback((message, options = {}) => {
    return new Promise((resolve) => {
      resolveExisting(false)
      resolverRef.current = resolve
      setDialog({
        isOpen: true,
        type: 'confirm',
        title: options.title || '',
        message,
        confirmLabel: options.confirmLabel || 'Confirm',
        cancelLabel: options.cancelLabel || 'Cancel',
      })
    })
  }, [resolveExisting])

  const handleConfirm = useCallback(() => {
    resolveExisting(true)
    close()
  }, [close, resolveExisting])

  const handleCancel = useCallback(() => {
    resolveExisting(false)
    close()
  }, [close, resolveExisting])

  const popupDialog = useMemo(() => (
    <PopupDialog
      isOpen={dialog.isOpen}
      title={dialog.title}
      message={dialog.message}
      type={dialog.type}
      confirmLabel={dialog.confirmLabel}
      cancelLabel={dialog.cancelLabel}
      onConfirm={handleConfirm}
      onCancel={handleCancel}
      isDarkMode={isDarkMode}
    />
  ), [
    dialog.isOpen,
    dialog.title,
    dialog.message,
    dialog.type,
    dialog.confirmLabel,
    dialog.cancelLabel,
    handleConfirm,
    handleCancel,
    isDarkMode,
  ])

  return {
    showAlert,
    showConfirm,
    popupDialog,
  }
}
