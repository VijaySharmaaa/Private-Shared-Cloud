import { useEffect, useState, memo } from 'react'
import api from '../api'

function AuthenticatedVideo({ src, className = '', ...props }) {
  const [videoUrl, setVideoUrl] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!src) return undefined
    let isMounted = true
    let objectUrl = null

    const load = async () => {
      setLoading(true)
      try {
        const url = src.startsWith('/api/') ? src.substring(4) : src
        const response = await api.get(url, { responseType: 'blob' })
        objectUrl = URL.createObjectURL(response.data)
        if (isMounted) {
          setVideoUrl(objectUrl)
        }
      } catch (error) {
        if (isMounted) {
          setVideoUrl(null)
        }
        // eslint-disable-next-line no-console
        console.error('Failed to load video:', error)
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    load()

    return () => {
      isMounted = false
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [src])

  if (loading && !videoUrl) {
    return (
      <div className={`w-full aspect-video flex items-center justify-center ${className}`}>
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-gray-400"></div>
      </div>
    )
  }

  if (!videoUrl) return null

  return (
    <video
      src={videoUrl}
      className={className}
      controls
      {...props}
    />
  )
}

export default memo(AuthenticatedVideo)
