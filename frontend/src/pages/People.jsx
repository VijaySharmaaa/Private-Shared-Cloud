import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { createPortal } from 'react-dom'
import api from '../api'
import useThemeStore from '../store/themeStore'
import useProjectStore from '../store/projectStore'
import { HiUser, HiExclamationCircle } from 'react-icons/hi'
import AuthenticatedImage from '../components/AuthenticatedImage'
import { useEffect, useState } from 'react'

export default function People() {
  const isDarkMode = useThemeStore((state) => state.isDarkMode)
  const queryClient = useQueryClient()
  const selectedProjectId = useProjectStore((state) => state.selectedProjectId)
  const [nameEdits, setNameEdits] = useState({})
  const [savingId, setSavingId] = useState(null)

  const { data: people, isLoading, error } = useQuery({
    queryKey: ['people', selectedProjectId],
    queryFn: async () => {
      try {
        const params = {}
        if (selectedProjectId) {
          params.project_id = selectedProjectId
        }
        const response = await api.get('/people/', { params })
        // Handle both array and object with results property
        return Array.isArray(response.data) ? response.data : response.data.results || response.data || []
      } catch (err) {
        console.error('People API error:', err)
        throw err
      }
    },
    retry: 1,
    staleTime: 3 * 60 * 1000, // People list doesn't change often, cache for 3 minutes
  })

  const updateNameMutation = useMutation({
    mutationFn: async ({ id, name }) => {
      await api.patch(`/people/${id}/`, { name })
    },
  })

  const peopleList = Array.isArray(people) ? people : []

  useEffect(() => {
    if (peopleList.length === 0) return
    setNameEdits((prev) => {
      const next = { ...prev }
      peopleList.forEach((person) => {
        if (next[person.id] === undefined) {
          next[person.id] = person.name || ''
        }
      })
      return next
    })
  }, [peopleList])

  const getFaceFocusStyle = (faceCrop) => {
    if (!faceCrop) return undefined
    const { x, y, width, height, image_width, image_height } = faceCrop
    if (!width || !height || !image_width || !image_height) return undefined

    // Calculate face center as percentage of image
    const centerX = (x + width / 2) / image_width
    const centerY = (y + height / 2) / image_height

    // Zoom so the face fills ~70% of the circle (Google Photos style)
    const faceSize = Math.max(width, height)
    const containerSize = Math.min(image_width, image_height)
    let zoom = (containerSize / faceSize) * 0.70
    zoom = Math.min(Math.max(zoom, 1.2), 4.5)

    const px = `${(centerX * 100).toFixed(1)}%`
    const py = `${(centerY * 100).toFixed(1)}%`

    return {
      objectFit: 'cover',
      objectPosition: `${px} ${py}`,
      transform: `scale(${zoom.toFixed(2)})`,
      transformOrigin: `${px} ${py}`,
    }
  }

  const commitName = (person) => {
    const rawValue = nameEdits[person.id] ?? ''
    const nextName = rawValue.trim()
    const currentName = (person.name || '').trim()

    if (nextName === currentName || savingId === person.id) return

    setSavingId(person.id)
    updateNameMutation.mutate(
      { id: person.id, name: nextName },
      {
        onSuccess: () => {
          setNameEdits((prev) => ({ ...prev, [person.id]: nextName }))
        },
        onError: () => {
          setNameEdits((prev) => ({ ...prev, [person.id]: person.name || '' }))
        },
        onSettled: () => {
          setSavingId(null)
          queryClient.invalidateQueries(['people'])
        },
      }
    )
  }

  if (isLoading) {
    return (
      <div className={`flex items-center justify-center h-screen ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <div className="text-center">
          <div className={`inline-block animate-spin rounded-full h-12 w-12 border-b-2 ${isDarkMode ? 'border-gray-400' : 'border-gray-600'} mb-4`}></div>
          <div className={isDarkMode ? 'text-gray-400' : 'text-gray-500'}>Loading faces...</div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className={`h-full flex flex-col ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <div className={`sticky top-0 z-40 ${isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'} border-b px-3 sm:px-6 lg:px-8 py-3 sm:py-4`}>
          <h1 className={`text-xl sm:text-2xl font-normal ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>People</h1>
        </div>
        <div className="flex items-center justify-center h-screen px-4">
          <div className="text-center">
            <div className={`flex justify-center mb-4 ${isDarkMode ? 'text-gray-600' : 'text-gray-400'}`}>
              <HiExclamationCircle className="w-16 h-16" />
            </div>
            <div className={`text-lg mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>Error loading faces</div>
            <div className={`text-sm mb-6 ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
              {error.response?.data?.detail || error.message || 'Failed to load people'}
            </div>
            <button
              onClick={() => queryClient.invalidateQueries(['people'])}
              className="px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
            >
              Retry
            </button>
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
            <h2 className={`text-base font-normal ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>People</h2>,
            document.getElementById('page-header-content')
          )}
          {document.getElementById('page-header-actions') && createPortal(
            null,
            document.getElementById('page-header-actions')
          )}
        </>
      )}

      {/* People Grid */}
      <div className="px-3 sm:px-6 lg:px-8 py-4 sm:py-8 pb-20 flex-1 min-h-0 overflow-y-auto">
        {peopleList.length === 0 ? (
          <div className="text-center py-20">
            <div className={`flex justify-center mb-4 ${isDarkMode ? 'text-gray-600' : 'text-gray-400'}`}>
              <HiUser className="w-24 h-24" />
            </div>
            <div className={`${isDarkMode ? 'text-gray-300' : 'text-gray-500'} text-lg mb-2`}>No faces detected yet</div>
            <div className={`${isDarkMode ? 'text-gray-500' : 'text-gray-400'} text-sm`}>Upload photos to enable face recognition</div>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-2 sm:gap-4 md:gap-6">
            {peopleList.map((person) => {
              const faceImageUrl = person.face_image_url
              const faceStyle = getFaceFocusStyle(person.face_crop)
              const nameValue = nameEdits[person.id] ?? person.name ?? ''
              const isSaving = savingId === person.id

              return (
                <div key={person.id} className="flex flex-col items-center gap-2">
                  <Link to={`/people/${person.id}`} className="group">
                    <div className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden ring-1 ${
                      isDarkMode ? 'bg-gray-700 ring-gray-600' : 'bg-gray-100 ring-gray-200'
                    }`}>
                      {faceImageUrl ? (
                        <AuthenticatedImage
                          src={faceImageUrl}
                          alt={person.name || 'Face'}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className={`w-full h-full flex items-center justify-center ${
                          isDarkMode ? 'bg-gray-700' : 'bg-gray-200'
                        }`}>
                          <HiUser className={`w-10 h-10 ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`} />
                        </div>
                      )}
                    </div>
                  </Link>
                  <input
                    type="text"
                    value={nameValue}
                    onChange={(e) => setNameEdits((prev) => ({ ...prev, [person.id]: e.target.value }))}
                    onBlur={() => commitName(person)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        e.stopPropagation()
                        // Commit the name immediately
                        commitName(person)
                        // Blur the input
                        const input = e.currentTarget
                        input.blur()
                        // On mobile/tablet, prevent the browser from auto-focusing the next input field
                        // Check after a short delay if another input got auto-focused and blur it
                        setTimeout(() => {
                          const activeElement = document.activeElement
                          if (activeElement && 
                              activeElement.tagName === 'INPUT' && 
                              activeElement !== input) {
                            // Another input was auto-focused, blur it
                            activeElement.blur()
                          }
                        }, 50)
                      }
                      if (e.key === 'Escape') {
                        e.preventDefault()
                        e.stopPropagation()
                        setNameEdits((prev) => ({ ...prev, [person.id]: person.name || '' }))
                        e.currentTarget.blur()
                      }
                    }}
                    placeholder="Unknown"
                    disabled={isSaving}
                    className={`w-full max-w-[10rem] text-center text-sm bg-transparent rounded-md px-2 py-1 border ${
                      isDarkMode
                        ? 'border-gray-700 text-gray-200 placeholder:text-gray-500 focus:border-gray-500'
                        : 'border-gray-200 text-gray-800 placeholder:text-gray-400 focus:border-gray-400'
                    } focus:outline-none focus:ring-1 ${
                      isDarkMode ? 'focus:ring-gray-500' : 'focus:ring-gray-300'
                    }`}
                  />
                  <div className={`text-xs text-center ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                    {person.photo_count || 0} Photos | {person.video_count || 0} Videos
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
