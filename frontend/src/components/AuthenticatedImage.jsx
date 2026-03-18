import { useState, useEffect, useRef } from 'react'
import api from '../api'

// Image cache to avoid re-fetching the same images
const imageCache = new Map()

// Request deduplication: track ongoing requests to avoid duplicate fetches
const pendingRequests = new Map()

// Request queue with concurrency limit
const MAX_CONCURRENT_REQUESTS = 8
let activeRequests = 0
const requestQueue = []

// LRU cache with size limit (max 500 images)
const MAX_CACHE_SIZE = 500
const cacheAccessOrder = []

// Process queued requests
const processQueue = () => {
  while (activeRequests < MAX_CONCURRENT_REQUESTS && requestQueue.length > 0) {
    const { resolve, reject, url, controller } = requestQueue.shift()
    activeRequests++
    
    const makeRequest = async () => {
      try {
        const response = await api.get(url, {
          responseType: 'blob',
          signal: controller.signal,
        })
        activeRequests--
        resolve(response)
        processQueue() // Process next in queue
      } catch (err) {
        activeRequests--
        if (err.name !== 'CanceledError') {
          reject(err)
        }
        processQueue() // Process next in queue
      }
    }
    
    makeRequest()
  }
}

// Add to cache with LRU eviction
const addToCache = (src, blobUrl) => {
  // If cache is full, remove least recently used
  if (imageCache.size >= MAX_CACHE_SIZE && !imageCache.has(src)) {
    const lruKey = cacheAccessOrder.shift()
    if (lruKey && imageCache.has(lruKey)) {
      const oldBlobUrl = imageCache.get(lruKey)
      URL.revokeObjectURL(oldBlobUrl)
      imageCache.delete(lruKey)
    }
  }
  
  imageCache.set(src, blobUrl)
  cacheAccessOrder.push(src)
  
  // Remove from access order if it was already there (move to end)
  const existingIndex = cacheAccessOrder.indexOf(src)
  if (existingIndex !== -1 && existingIndex !== cacheAccessOrder.length - 1) {
    cacheAccessOrder.splice(existingIndex, 1)
    cacheAccessOrder.push(src)
  }
}

// Get from cache (updates LRU order)
const getFromCache = (src) => {
  if (imageCache.has(src)) {
    // Move to end of access order (most recently used)
    const index = cacheAccessOrder.indexOf(src)
    if (index !== -1) {
      cacheAccessOrder.splice(index, 1)
    }
    cacheAccessOrder.push(src)
    return imageCache.get(src)
  }
  return null
}

/**
 * Component that loads images with authentication headers
 * This is needed because <img> tags don't automatically include Authorization headers
 * Now includes caching and Intersection Observer for better performance
 */
export default function AuthenticatedImage({ src, alt, className, loading = 'lazy', width, height, ...props }) {
  const [imageUrl, setImageUrl] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(false)
  const [shouldLoad, setShouldLoad] = useState(loading === 'eager')
  const [imageLoaded, setImageLoaded] = useState(false)
  const blobUrlRef = useRef(null)
  const controllerRef = useRef(null)
  const imgRef = useRef(null)
  
  // Calculate aspect ratio from provided dimensions (from database)
  const aspectRatio = width && height ? width / height : null
  
  // Reset image loaded state when src changes
  useEffect(() => {
    setImageLoaded(false)
  }, [src])

  // Intersection Observer for lazy loading
  useEffect(() => {
    if (loading !== 'lazy' || shouldLoad) return

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setShouldLoad(true)
            observer.disconnect()
          }
        })
      },
      {
        rootMargin: '100px', // Start loading 100px before image enters viewport for smoother scrolling
      }
    )

    if (imgRef.current) {
      observer.observe(imgRef.current)
    }

    return () => {
      observer.disconnect()
    }
  }, [loading, shouldLoad])

  useEffect(() => {
    if (!src || !shouldLoad) {
      if (!shouldLoad) {
        setIsLoading(false)
      }
      return
    }

    // Check cache first
    const cachedBlobUrl = getFromCache(src)
    if (cachedBlobUrl) {
      setImageUrl(cachedBlobUrl)
      setIsLoading(false)
      setError(false)
      blobUrlRef.current = cachedBlobUrl
      // Image will fade in via onLoad handler
      return
    }

    // Fetch image with authentication
    const loadImage = async () => {
      // Cleanup previous blob URL if it exists (but don't revoke if it's cached)
      if (blobUrlRef.current && !imageCache.has(src)) {
        URL.revokeObjectURL(blobUrlRef.current)
        blobUrlRef.current = null
      }
      
      // Remove /api prefix if present (since axios baseURL already includes it)
      // thumbnail_url is already "/api/media/files/{id}/thumbnail/"
      const url = src.startsWith('/api/') ? src.substring(4) : src
      
      // Create AbortController for request cancellation
      const controller = new AbortController()
      controllerRef.current = controller // Store controller for cleanup
      
      try {
        setIsLoading(true)
        setError(false)
        
        // Check if request is already pending (deduplication)
        if (pendingRequests.has(src)) {
          // Wait for existing request
          try {
            const response = await pendingRequests.get(src)
            const blobUrl = URL.createObjectURL(response.data)
            addToCache(src, blobUrl)
            blobUrlRef.current = blobUrl
            setImageUrl(blobUrl)
            setIsLoading(false)
            return
          } catch (err) {
            // If pending request failed, continue to make new request
            pendingRequests.delete(src)
          }
        }
        
        // Create promise for request deduplication
        const requestPromise = new Promise((resolve, reject) => {
          // Add to queue if at concurrency limit
          if (activeRequests >= MAX_CONCURRENT_REQUESTS) {
            requestQueue.push({ resolve, reject, url, controller })
          } else {
            // Execute immediately
            activeRequests++
            api.get(url, {
              responseType: 'blob',
              signal: controller.signal,
            })
              .then((response) => {
                activeRequests--
                resolve(response)
                processQueue()
              })
              .catch((err) => {
                activeRequests--
                if (err.name !== 'CanceledError') {
                  reject(err)
                }
                processQueue()
              })
          }
        })
        
        // Store promise for deduplication
        pendingRequests.set(src, requestPromise)
        
        const response = await requestPromise
        
        // Remove from pending requests
        pendingRequests.delete(src)
        
        // Create object URL from blob
        const blobUrl = URL.createObjectURL(response.data)
        
        // Cache the blob URL with LRU management
        addToCache(src, blobUrl)
        
        blobUrlRef.current = blobUrl
        setImageUrl(blobUrl)
        setIsLoading(false)
      } catch (err) {
        // Remove from pending requests on error
        pendingRequests.delete(src)
        
        // Handle different error types
        if (err.name === 'CanceledError') {
          // Request was cancelled, don't update state
          return
        }
        
        if (err.response) {
          // HTTP error (404, 401, 500, etc.)
          const status = err.response?.status
          if (status === 404) {
            // 404 - thumbnail not found (expected for some files)
            console.debug('Thumbnail not found (404):', src)
          } else if (status === 500) {
            // 500 - server error (file locked, corrupted, etc.)
            console.warn('Server error loading thumbnail (500):', src)
          } else {
            // Other HTTP errors
            console.error('Failed to load authenticated image:', status, err.response?.data || err.message)
          }
        } else {
          // Network error (connection refused, timeout, etc.)
          // This can happen if backend crashes or connection is lost
          console.debug('Network error loading image:', src, err.message)
        }
        setError(true)
        setIsLoading(false)
        setImageUrl(null)
        // Don't cache failed requests
        if (imageCache.has(src)) {
          imageCache.delete(src)
        }
        // Cleanup controller
        if (controllerRef.current) {
          controllerRef.current = null
        }
      }
    }

    loadImage()

    // Cleanup: cancel request and revoke blob URL if not cached
    return () => {
      // Cancel ongoing request if it exists
      if (controllerRef.current) {
        controllerRef.current.abort()
        controllerRef.current = null
      }
      
      // Revoke blob URL if not cached
      if (blobUrlRef.current && !imageCache.has(src)) {
        URL.revokeObjectURL(blobUrlRef.current)
        blobUrlRef.current = null
      }
    }
  }, [src, shouldLoad])

  // Calculate placeholder dimensions based on database dimensions or CSS classes
  const getPlaceholderStyles = () => {
    // If we have dimensions from database, use them for perfect matching (available immediately!)
    if (aspectRatio) {
      return {
        className: 'block w-full bg-gray-200 dark:bg-gray-800 relative overflow-hidden',
        style: {
          aspectRatio: `${aspectRatio}`,
          paddingBottom: `${(1 / aspectRatio) * 100}%` // Fallback for older browsers
        }
      }
    }
    
    // Fallback to CSS class extraction if dimensions not available from database
    const allClasses = className ? className.split(' ').filter(Boolean) : []
    
    let sizingClasses = allClasses
      .filter(cls => 
        cls.startsWith('w-') || 
        cls.startsWith('h-') || 
        cls.startsWith('aspect-') ||
        cls.startsWith('min-') ||
        cls.startsWith('max-')
      )
      .join(' ')
      .trim()
    
    // Check what we have
    const hasAspectRatio = /aspect-/.test(sizingClasses)
    const hasHAuto = /\bh-auto\b/.test(sizingClasses)
    const hasHFull = /\bh-full\b/.test(sizingClasses)
    const hasHValue = /h-\[|h-screen|h-\d+/.test(sizingClasses)
    const hasMaxH = /max-h-/.test(sizingClasses)
    const hasWFull = /w-full/.test(sizingClasses)
    
    // For placeholder: h-auto on div collapses, so we need to replace it
    // If we have w-full h-auto without aspect ratio, default to aspect-square (common for thumbnails)
    if (hasHAuto && !hasAspectRatio && !hasHFull && !hasHValue) {
      sizingClasses = sizingClasses.replace(/\bh-auto\b/g, 'aspect-square')
    }
    
    // If we have h-full or max-h, keep them but ensure we have width
    if ((hasHFull || hasMaxH) && !hasWFull) {
      sizingClasses = `w-full ${sizingClasses}`.trim()
    }
    
    // Ensure we always have width for proper rendering
    if (!hasWFull && sizingClasses) {
      sizingClasses = `w-full ${sizingClasses}`.trim()
    }
    
    // Default to w-full aspect-square if no sizing classes (matches page fallback placeholders)
    if (!sizingClasses) {
      sizingClasses = 'w-full aspect-square'
    }
    
    return {
      className: `block ${sizingClasses} bg-gray-200 dark:bg-gray-800 relative overflow-hidden`,
      style: {}
    }
  }
  
  const placeholderStyles = getPlaceholderStyles()
  
  // Loading indicator classes - absolutely positioned to not affect container size
  const loadingIndicatorClasses = "absolute inset-0 flex items-center justify-center"

  if (error) {
    return (
      <div className={placeholderStyles.className} style={placeholderStyles.style}>
        <div className={loadingIndicatorClasses}>
          <div className="text-center p-2">
            <svg className="w-6 h-6 mx-auto text-gray-400 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <span className="text-gray-400 text-xs block">Image unavailable</span>
          </div>
        </div>
      </div>
    )
  }

  if (!shouldLoad) {
    return (
      <div 
        ref={imgRef}
        className={placeholderStyles.className}
        style={placeholderStyles.style}
      >
        <div className={loadingIndicatorClasses}>
          <div className="animate-pulse text-gray-400 text-xs">Loading...</div>
        </div>
      </div>
    )
  }

  if (isLoading || !imageUrl) {
    return (
      <div className={placeholderStyles.className} style={placeholderStyles.style}>
        <div className={loadingIndicatorClasses}>
          <div className="animate-pulse text-gray-400 text-xs">Loading...</div>
        </div>
      </div>
    )
  }

  // Render image overlaid on placeholder for smooth transition
  // Keep placeholder structure to prevent any layout shift
  return (
    <div 
      className={placeholderStyles.className} 
      style={placeholderStyles.style}
    >
      {/* Loading indicator - fade out when image loads */}
      {!imageLoaded && (
        <div className={`${loadingIndicatorClasses} transition-opacity duration-200 ${imageLoaded ? 'opacity-0' : 'opacity-100'}`}>
          <div className="animate-pulse text-gray-400 text-xs">Loading...</div>
        </div>
      )}
      {/* Image - fade in smoothly, absolutely positioned to overlay placeholder */}
      <img
        ref={imgRef}
        src={imageUrl}
        alt={alt}
        className={`absolute inset-0 w-full h-full transition-opacity duration-300 ${imageLoaded ? 'opacity-100' : 'opacity-0'}`}
        style={{
          objectFit: 'cover',
        }}
        loading={loading}
        onLoad={() => {
          setImageLoaded(true)
          setIsLoading(false)
        }}
        onError={() => {
          setError(true)
          setIsLoading(false)
        }}
      />
    </div>
  )
}

