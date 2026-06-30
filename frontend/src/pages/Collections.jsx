import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { createPortal } from 'react-dom'
import api from '../api'
import AuthenticatedImage from '../components/AuthenticatedImage'
import useThemeStore from '../store/themeStore'
import { useAuthStore } from '../store/authStore'
import useProjectStore from '../store/projectStore'
import usePopup from '../hooks/usePopup.jsx'
import { groupMediaByDuplicate } from '../utils/duplicateGrouping'
import { HiFolder, HiExclamationCircle, HiTrash } from 'react-icons/hi'

export default function Collections() {
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [collectionName, setCollectionName] = useState('')
  const queryClient = useQueryClient()
  const isDarkMode = useThemeStore((state) => state.isDarkMode)
  const { user } = useAuthStore()
  const selectedProjectId = useProjectStore((state) => state.selectedProjectId)
  const { showConfirm, popupDialog } = usePopup(isDarkMode)

  const { data: collections, isLoading, error } = useQuery({
    queryKey: ['collections', selectedProjectId],
    queryFn: async () => {
      try {
        const params = {}
        if (selectedProjectId) {
          params.project_id = selectedProjectId
        }
        const response = await api.get('/collections/', { params })
        // Handle both array and object with results property
        return Array.isArray(response.data) ? response.data : response.data.results || response.data || []
      } catch (err) {
        console.error('Collections API error:', err)
        throw err
      }
    },
    retry: 1,
    staleTime: 3 * 60 * 1000, // Collections don't change often, cache for 3 minutes
  })

  const createMutation = useMutation({
    mutationFn: async (name) => {
      const response = await api.post('/collections/', { name })
      return response.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['collections'])
      setShowCreateForm(false)
      setCollectionName('')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (collectionId) => {
      await api.delete(`/collections/${collectionId}/`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['collections'])
    },
  })

  const handleDelete = async (e, collectionId, collectionName) => {
    e.preventDefault()
    e.stopPropagation()
    const confirmed = await showConfirm(
      `Are you sure you want to delete "${collectionName}"?`,
      { confirmLabel: 'Delete', cancelLabel: 'Cancel' }
    )
    if (confirmed) deleteMutation.mutate(collectionId)
  }

  const handleCreate = (e) => {
    e.preventDefault()
    if (collectionName.trim()) {
      createMutation.mutate(collectionName)
    }
  }

  if (isLoading) {
    return (
      <div className={`flex items-center justify-center h-screen ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <div className="text-center">
          <div className={`inline-block animate-spin rounded-full h-12 w-12 border-b-2 ${isDarkMode ? 'border-gray-400' : 'border-gray-600'} mb-4`}></div>
          <div className={isDarkMode ? 'text-gray-400' : 'text-gray-500'}>Loading albums...</div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className={`h-full flex flex-col ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <div className="sticky top-0 z-40 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-3 sm:px-6 lg:px-8 py-3 sm:py-4">
          <h1 className={`text-xl sm:text-2xl font-normal ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>Albums</h1>
        </div>
        <div className="flex items-center justify-center h-screen px-4">
          <div className="text-center">
            <div className={`flex justify-center mb-4 ${isDarkMode ? 'text-gray-600' : 'text-gray-400'}`}>
              <HiExclamationCircle className="w-16 h-16" />
            </div>
            <div className={`text-lg mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>Error loading albums</div>
            <div className={`text-sm mb-6 ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
              {error.response?.data?.detail || error.message || 'Failed to load collections'}
            </div>
            <button
              onClick={() => queryClient.invalidateQueries(['collections'])}
              className="px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    )
  }

  const collectionsList = Array.isArray(collections) ? collections : []

  return (
    <div className={`h-full flex flex-col ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
      {/* Render header content into Layout header using portal */}
      {typeof document !== 'undefined' && (
        <>
          {document.getElementById('page-header-content') && createPortal(
            <h2 className={`text-base font-normal ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>Albums</h2>,
            document.getElementById('page-header-content')
          )}
          {document.getElementById('page-header-actions') && createPortal(
            <button
              onClick={() => setShowCreateForm(!showCreateForm)}
              className="text-xs px-3 py-1.5 bg-blue-600 text-white font-medium rounded-md hover:bg-blue-700 transition-colors shadow-sm"
            >
              {showCreateForm ? 'Cancel' : '+ New Album'}
            </button>,
            document.getElementById('page-header-actions')
          )}
        </>
      )}

      {/* Create Form */}
      {showCreateForm && (
        <div className={`px-4 sm:px-6 lg:px-8 py-6 ${isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-gray-50 border-gray-200'} border-b`}>
          <form onSubmit={handleCreate} className="max-w-md">
            <input
              type="text"
              value={collectionName}
              onChange={(e) => setCollectionName(e.target.value)}
              placeholder="Album name"
              className={`w-full px-4 py-2.5 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm ${
                isDarkMode
                  ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400'
                  : 'border-gray-300 bg-white text-gray-900'
              }`}
              required
              autoFocus
            />
            <div className="mt-3 flex gap-2">
              <button
                type="submit"
                disabled={createMutation.isPending}
                className="text-xs px-3 py-1.5 bg-blue-600 text-white font-medium rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50"
              >
                {createMutation.isPending ? 'Creating...' : 'Create'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm(false)
                  setCollectionName('')
                }}
                className={`text-xs px-3 py-1.5 font-medium rounded-md transition-colors ${
                  isDarkMode
                    ? 'bg-gray-700 text-gray-200 hover:bg-gray-600'
                    : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Albums Grid */}
      <div className="px-3 sm:px-6 lg:px-8 py-4 sm:py-8 pb-20 flex-1 min-h-0 overflow-y-auto">
        {collectionsList.length === 0 ? (
          <div className="text-center py-20">
            <div className={`flex justify-center mb-4 ${isDarkMode ? 'text-gray-600' : 'text-gray-400'}`}>
              <HiFolder className="w-24 h-24" />
            </div>
            <div className={`${isDarkMode ? 'text-gray-300' : 'text-gray-500'} text-lg mb-2`}>No albums yet</div>
            <div className={`${isDarkMode ? 'text-gray-500' : 'text-gray-400'} text-sm mb-6`}>Create an album to organize your photos</div>
            <button
              onClick={() => setShowCreateForm(true)}
              className="px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
            >
              Create Album
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2 sm:gap-3 md:gap-4">
            {collectionsList.map((collection) => {
              // Get first 4 thumbnails for preview (collapse duplicate groups)
              const groupedPreview = groupMediaByDuplicate(collection.media_files || [])
              const previewItems = groupedPreview.slice(0, 4).map((entry) => {
                if (entry.type === 'single') {
                  return { media: entry.media, count: 1 }
                }
                return { media: entry.items[0], count: entry.items.length }
              })
              const canDelete = collection?.created_by === user?.id || user?.is_admin

              return (
                <div
                  key={collection.id}
                  className={`group rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-all duration-200 border relative ${
                    isDarkMode
                      ? 'bg-gray-800 border-gray-700 hover:border-gray-600'
                      : 'bg-white border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <Link
                    to={`/collections/${collection.id}`}
                    className="block"
                  >
                    {/* Album Cover - Grid of 4 images */}
                    <div className={`aspect-square ${isDarkMode ? 'bg-gray-700' : 'bg-gray-100'} relative overflow-hidden`}>
                    {previewItems.length > 0 ? (
                      <div className="grid grid-cols-2 h-full gap-0.5">
                        {previewItems.map(({ media, count }, idx) => (
                          <div key={idx} className={`relative overflow-hidden ${isDarkMode ? 'bg-gray-700' : 'bg-gray-200'}`}>
                            {media.thumbnail_url ? (
                              <AuthenticatedImage
                                src={media.thumbnail_url}
                                alt=""
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                width={media.width}
                                height={media.height}
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <div className={`${isDarkMode ? 'text-gray-500' : 'text-gray-300'} text-xs`}>Loading</div>
                              </div>
                            )}
                            {count > 1 && (
                              <div className={`absolute top-1 right-1 text-[10px] px-1.5 py-0.5 rounded-full ${
                                isDarkMode ? 'bg-gray-900/80 text-white' : 'bg-white/90 text-gray-900'
                              }`}>
                                {count}
                              </div>
                            )}
                          </div>
                        ))}
                        {/* Fill empty slots */}
                        {Array.from({ length: 4 - previewItems.length }).map((_, idx) => (
                          <div key={`empty-${idx}`} className={isDarkMode ? 'bg-gray-700' : 'bg-gray-100'}></div>
                        ))}
                      </div>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <HiFolder className={`w-12 h-12 ${isDarkMode ? 'text-gray-500' : 'text-gray-300'}`} />
                      </div>
                    )}
                  </div>

                  {/* Album Info */}
                  <div className="p-3 sm:p-4">
                    <h3 className={`text-sm sm:text-base font-medium mb-1 truncate ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                      {collection.name}
                    </h3>
                    <p className={`text-xs sm:text-sm ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                      {collection.media_count || 0} {collection.media_count === 1 ? 'item' : 'items'}
                    </p>
                  </div>
                  </Link>

                  {/* Delete Button - Shows on hover */}
                  {canDelete && (
                    <button
                      onClick={(e) => handleDelete(e, collection.id, collection.name)}
                      className={`absolute top-2 right-2 p-2 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-200 ${
                        isDarkMode
                          ? 'bg-gray-800 hover:bg-gray-700 text-red-400 hover:text-red-300'
                          : 'bg-white hover:bg-gray-50 text-red-600 hover:text-red-700'
                      } shadow-lg`}
                      title="Delete album"
                    >
                      <HiTrash className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
      {popupDialog}
    </div>
  )
}
