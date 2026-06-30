import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../api'
import useThemeStore from '../store/themeStore'
import { useAuthStore } from '../store/authStore'
import useProjectStore from '../store/projectStore'
import usePopup from '../hooks/usePopup.jsx'
import { HiBriefcase, HiPlus, HiTrash, HiX, HiUserAdd, HiUsers, HiPencil } from 'react-icons/hi'

export default function Projects() {
  const isDarkMode = useThemeStore((state) => state.isDarkMode)
  const { user } = useAuthStore()
  const selectedProjectId = useProjectStore((state) => state.selectedProjectId)
  const setSelectedProject = useProjectStore((state) => state.setSelectedProject)
  const { showAlert, showConfirm, popupDialog } = usePopup(isDarkMode)
  const queryClient = useQueryClient()
  
  // Only admins can access projects page
  if (!user?.is_admin) {
    return (
      <div className={`h-full flex items-center justify-center ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <div className={`text-center ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
          <p className="text-lg">Access Denied</p>
          <p className="text-sm mt-2">Only administrators can access projects.</p>
        </div>
      </div>
    )
  }

  const [showCreateForm, setShowCreateForm] = useState(false)
  const [projectName, setProjectName] = useState('')
  const [projectDescription, setProjectDescription] = useState('')
  const [createFormPhoneNumbers, setCreateFormPhoneNumbers] = useState('')
  const [editProjectId, setEditProjectId] = useState(null)
  const [editProjectName, setEditProjectName] = useState('')
  const [editProjectDescription, setEditProjectDescription] = useState('')
  const [phoneNumbers, setPhoneNumbers] = useState('')

  const { data: projects = [], isLoading, refetch: refetchProjects } = useQuery({
    queryKey: ['projects', 'my-projects'],
    queryFn: async () => {
      const response = await api.get('/projects/my_projects/')
      return response.data || []
    },
    staleTime: 0, // Always fetch fresh data
    retry: 1,
  })

  const createMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: projectName.trim(),
        description: projectDescription.trim(),
      }
      const response = await api.post('/projects/', payload)
      const project = response.data

      // Add users if phone numbers are provided
      if (createFormPhoneNumbers.trim()) {
        const phoneList = createFormPhoneNumbers
          .split('\n')
          .map((n) => n.trim())
          .filter((n) => n)

        const results = { 
          total: phoneList.length,
          added: 0, 
          updated: 0, 
          notFound: [], 
          errors: [] 
        }

        for (const phone of phoneList) {
          try {
            // Search for user by phone number (exact match)
            const userResponse = await api.get('/auth/users/', {
              params: { search: phone.trim(), page_size: 50 },
            })
            
            // Find exact match by phone number
            const exactMatch = userResponse.data?.results?.find(
              (u) => u.phone_number === phone.trim() || u.phone_number === phone.trim().replace(/^\+/, '')
            )

            if (exactMatch) {
              const user = exactMatch
              try {
                const addResponse = await api.post(`/projects/${project.id}/add_user/`, {
                  user_id: user.id,
                })
                if (addResponse.status === 201) {
                  results.added++
                } else {
                  results.updated++
                }
              } catch (err) {
                results.errors.push(`${phone}: ${err.response?.data?.error || err.message}`)
              }
            } else {
              // User not found - provision them first
              try {
                const formData = new FormData()
                formData.append('phone_numbers', JSON.stringify([phone.trim()]))
                const provisionResponse = await api.post('/auth/provision/', formData, {
                  headers: {
                    'Content-Type': 'multipart/form-data',
                  },
                })
                
                if (provisionResponse.data?.total_created > 0) {
                  // User was created, now find them and add to project
                  const userResponse = await api.get('/auth/users/', {
                    params: { search: phone.trim(), page_size: 50 },
                  })
                  const newUser = userResponse.data?.results?.find(
                    (u) => u.phone_number === phone.trim() || u.phone_number === phone.trim().replace(/^\+/, '')
                  )
                  
                  if (newUser) {
                    const addResponse = await api.post(`/projects/${project.id}/add_user/`, {
                      user_id: newUser.id,
                    })
                    if (addResponse.status === 201) {
                      results.added++
                    } else {
                      results.updated++
                    }
                  } else {
                    results.errors.push(`${phone}: User created but could not be found`)
                  }
                } else {
                  results.errors.push(`${phone}: Failed to provision user`)
                }
              } catch (err) {
                results.errors.push(`${phone}: ${err.response?.data?.error || err.message}`)
              }
            }
          } catch (err) {
            results.errors.push(`${phone}: ${err.response?.data?.error || err.message}`)
          }
        }

        return { project, userResults: results }
      }

      return { project, userResults: null }
    },
    onSuccess: async (data) => {
      // Invalidate all project queries and users query to refresh both lists
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      queryClient.invalidateQueries({ queryKey: ['users'] }) // Refresh Admin page user list
      await refetchProjects() // Refetch the project list to get updated user counts
      setShowCreateForm(false)
      setProjectName('')
      setProjectDescription('')
      setCreateFormPhoneNumbers('')
      
      let message = 'Memory created'
      if (data.userResults && data.userResults.total > 0) {
        message += `\n${data.userResults.total} user${data.userResults.total === 1 ? '' : 's'} added`
      }
      void showAlert(message)
    },
    onError: (error) => {
      const msg = error?.response?.data?.error || error.message || 'Failed to create memory'
      void showAlert(`Error: ${msg}`)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (projectId) => {
      await api.delete(`/projects/${projectId}/`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      void showAlert('Memory deleted')
    },
    onError: (error) => {
      const msg = error?.response?.data?.error || error.message || 'Failed to delete memory'
      void showAlert(`Error: ${msg}`)
    },
  })

  // Fetch full project details when editing
  const { data: projectDetails, refetch: refetchProjectDetails } = useQuery({
    queryKey: ['projects', editProjectId],
    queryFn: async () => {
      if (!editProjectId) return null
      const response = await api.get(`/projects/${editProjectId}/`)
      return response.data
    },
    enabled: !!editProjectId,
    staleTime: 0, // Always fetch fresh data when modal opens
    refetchOnMount: true, // Refetch when component mounts
  })

  // Populate form fields when project details are loaded
  useEffect(() => {
    if (projectDetails) {
      setEditProjectName(projectDetails.name || '')
      setEditProjectDescription(projectDetails.description || '')
    }
  }, [projectDetails])

  const updateMutation = useMutation({
    mutationFn: async ({ projectId, name, description }) => {
      const response = await api.patch(`/projects/${projectId}/`, {
        name: name.trim(),
        description: description.trim(),
      })
      return response.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      void showAlert('Memory updated')
    },
    onError: (error) => {
      const msg = error?.response?.data?.error || error.message || 'Failed to update memory'
      void showAlert(`Error: ${msg}`)
    },
  })

  const addUsersMutation = useMutation({
    mutationFn: async ({ phoneNumbers }) => {
      if (!editProjectId) return { added: 0, updated: 0, notFound: [], errors: [] }
      
      // First, fetch users by phone numbers
      const phoneList = phoneNumbers
        .split('\n')
        .map((n) => n.trim())
        .filter((n) => n)

      const results = { added: 0, updated: 0, notFound: [], errors: [] }

      for (const phone of phoneList) {
        try {
          // Search for user by phone number (exact match)
          const userResponse = await api.get('/auth/users/', {
            params: { search: phone.trim(), page_size: 50 },
          })
          
          // Find exact match by phone number
          const exactMatch = userResponse.data?.results?.find(
            (u) => u.phone_number === phone.trim() || u.phone_number === phone.trim().replace(/^\+/, '')
          )

          if (exactMatch) {
            const user = exactMatch
            try {
              const addResponse = await api.post(`/projects/${editProjectId}/add_user/`, {
                user_id: user.id,
              })
              if (addResponse.status === 201) {
                results.added++
              } else {
                results.updated++
              }
            } catch (err) {
              results.errors.push(`${phone}: ${err.response?.data?.error || err.message}`)
            }
          } else {
            // User not found - provision them first
            try {
              const formData = new FormData()
              formData.append('phone_numbers', JSON.stringify([phone.trim()]))
              const provisionResponse = await api.post('/auth/provision/', formData, {
                headers: {
                  'Content-Type': 'multipart/form-data',
                },
              })
              
              if (provisionResponse.data?.total_created > 0) {
                // User was created, now find them and add to project
                const userResponse = await api.get('/auth/users/', {
                  params: { search: phone.trim(), page_size: 50 },
                })
                const newUser = userResponse.data?.results?.find(
                  (u) => u.phone_number === phone.trim() || u.phone_number === phone.trim().replace(/^\+/, '')
                )
                
                if (newUser) {
                  const addResponse = await api.post(`/projects/${editProjectId}/add_user/`, {
                    user_id: newUser.id,
                  })
                  if (addResponse.status === 201) {
                    results.added++
                  } else {
                    results.updated++
                  }
                } else {
                  results.errors.push(`${phone}: User created but could not be found`)
                }
              } else {
                results.errors.push(`${phone}: Failed to provision user`)
              }
            } catch (err) {
              results.errors.push(`${phone}: ${err.response?.data?.error || err.message}`)
            }
          }
        } catch (err) {
          results.errors.push(`${phone}: ${err.response?.data?.error || err.message}`)
        }
      }

      return results
    },
    onSuccess: async (results) => {
      // Invalidate all project queries and users query to refresh both lists
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      queryClient.invalidateQueries({ queryKey: ['users'] }) // Refresh Admin page user list
      if (editProjectId) {
        await refetchProjectDetails()
      }
      setPhoneNumbers('')
      let message = `Added: ${results.added}`
      if (results.updated > 0) message += `, Updated: ${results.updated}`
      if (results.errors.length > 0) message += `, Errors: ${results.errors.length}`
      void showAlert(message)
    },
    onError: (error) => {
      const msg = error?.response?.data?.error || error.message || 'Failed to add users'
      void showAlert(`Error: ${msg}`)
    },
  })

  const removeUserMutation = useMutation({
    mutationFn: async ({ projectId, userId }) => {
      await api.post(`/projects/${projectId}/remove_user/`, { user_id: userId })
    },
    onSuccess: async () => {
      // Invalidate all project queries and refetch the current project details
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      if (editProjectId) {
        await refetchProjectDetails()
      }
      void showAlert('User removed from project')
    },
    onError: (error) => {
      const msg = error?.response?.data?.error || error.message || 'Failed to remove user'
      void showAlert(`Error: ${msg}`)
    },
  })

  const handleCreate = (e) => {
    e.preventDefault()
    if (!projectName.trim()) return
    createMutation.mutate()
  }

  const handleDelete = async (project) => {
    const confirmed = await showConfirm(`Delete "${project.name}"?`, {
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
    })
    if (confirmed) deleteMutation.mutate(project.id)
  }

  const handleEditProject = (projectId, e) => {
    e.preventDefault()
    e.stopPropagation()
    setEditProjectId(projectId)
  }

  const handleUpdateProject = (e) => {
    e.preventDefault()
    if (!editProjectName.trim() || !editProjectId) return
    updateMutation.mutate({
      projectId: editProjectId,
      name: editProjectName,
      description: editProjectDescription,
    })
  }

  const handleAddUsers = (e) => {
    e.preventDefault()
    if (!phoneNumbers.trim() || !editProjectId) return
    addUsersMutation.mutate({
      phoneNumbers,
    })
  }

  const handleRemoveUser = async (userId, userName) => {
    const confirmed = await showConfirm(`Remove "${userName}" from this project?`, {
      confirmLabel: 'Remove',
      cancelLabel: 'Cancel',
    })
    if (confirmed && editProjectId) {
      removeUserMutation.mutate({ projectId: editProjectId, userId })
    }
  }

  return (
    <div className={`h-full flex flex-col ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
      {/* Render header content into Layout header using portal */}
      {typeof document !== 'undefined' && (
        <>
          {document.getElementById('page-header-content') && createPortal(
            <h2 className={`text-base font-normal ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>Memories</h2>,
            document.getElementById('page-header-content')
          )}
          {document.getElementById('page-header-actions') && createPortal(
            user?.is_admin ? (
              <button
                onClick={() => {
                  setShowCreateForm((v) => !v)
                  if (showCreateForm) {
                    // Reset form when closing
                    setProjectName('')
                    setProjectDescription('')
                    setCreateFormPhoneNumbers('')
                  }
                }}
                className={`text-xs px-3 py-1.5 text-white font-medium rounded-md transition-colors flex items-center gap-1.5 ${
                  showCreateForm ? 'bg-gray-600 hover:bg-gray-500' : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {showCreateForm ? (
                  <>
                    <HiX className="w-3.5 h-3.5" />
                    Close
                  </>
                ) : (
                  <>
                    <HiPlus className="w-3.5 h-3.5" />
                    Create Memory
                  </>
                )}
              </button>
            ) : null,
            document.getElementById('page-header-actions')
          )}
        </>
      )}

      <div className="px-3 sm:px-6 lg:px-8 py-4 sm:py-8 pb-20 md:pb-8 flex-1 min-h-0 overflow-y-auto">
        {showCreateForm && user?.is_admin && (
          <div
            className={`rounded-lg shadow p-6 mb-6 ${
              isDarkMode ? 'bg-gray-800 border border-gray-700' : 'bg-white border border-gray-200'
            }`}
          >
            <h3 className={`text-lg font-semibold mb-4 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
              Create New Memory
            </h3>
            <form onSubmit={handleCreate}>
              <div className="mb-4">
                <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                  Memory Name *
                </label>
                <input
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className={`w-full px-3 py-2 border rounded ${
                    isDarkMode
                      ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400'
                      : 'border-gray-300 bg-white text-gray-900'
                  }`}
                  placeholder="Enter memory name"
                />
              </div>

              <div className="mb-4">
                <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                  Description
                </label>
                <textarea
                  value={projectDescription}
                  onChange={(e) => setProjectDescription(e.target.value)}
                  rows={3}
                  className={`w-full px-3 py-2 border rounded ${
                    isDarkMode
                      ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400'
                      : 'border-gray-300 bg-white text-gray-900'
                  }`}
                  placeholder="Enter description (optional)"
                />
              </div>

              <div className="mb-4">
                <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                  Add Users (optional)
                </label>
                <p className={`text-xs mb-2 ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                  Phone Numbers (one per line)
                </p>
                <textarea
                  value={createFormPhoneNumbers}
                  onChange={(e) => setCreateFormPhoneNumbers(e.target.value)}
                  rows={4}
                  className={`w-full px-3 py-2 border rounded ${
                    isDarkMode
                      ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400'
                      : 'border-gray-300 bg-white text-gray-900'
                  }`}
                  placeholder="+1234567890&#10;+0987654321"
                />
              </div>

              <button
                type="submit"
                disabled={createMutation.isPending}
                className="text-xs px-3 py-1.5 bg-blue-600 text-white rounded-md font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                {createMutation.isPending ? 'Creating...' : 'Create Memory'}
              </button>
            </form>
          </div>
        )}

        {isLoading ? (
          <div className={`text-sm ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>Loading memories...</div>
        ) : projects.length === 0 ? (
          <div
            className={`rounded-lg shadow p-10 text-center border ${
              isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
            }`}
          >
            <div className={`text-lg ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>No memories yet</div>
            <div className={`text-xs mt-2 ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
              {user?.is_admin ? 'Create a memory to get started.' : 'You are not assigned to any memories.'}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map((project) => (
              <div
                key={project.id}
                className={`rounded-lg shadow p-6 border transition-all cursor-pointer ${
                  selectedProjectId === project.id
                    ? isDarkMode
                      ? 'bg-gray-800 border-blue-500 ring-2 ring-blue-500'
                      : 'bg-white border-blue-500 ring-2 ring-blue-500'
                    : isDarkMode
                      ? 'bg-gray-800 border-gray-700 hover:border-gray-600'
                      : 'bg-white border-gray-200 hover:border-gray-300'
                }`}
                onClick={() => setSelectedProject(project.id)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className={`text-lg font-semibold truncate ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                      {project.name}
                    </div>
                    {project.description ? (
                      <div className={`text-sm mt-1 ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                        {project.description}
                      </div>
                    ) : null}
                    <div className={`text-xs mt-3 ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
                      {project.user_count ?? 0} user{(project.user_count ?? 0) === 1 ? '' : 's'}
                    </div>
                  </div>

                  {user?.is_admin && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => handleEditProject(project.id, e)}
                        className={`p-2 rounded-lg transition-colors ${
                          isDarkMode
                            ? 'text-blue-400 hover:bg-gray-700 hover:text-blue-300'
                            : 'text-blue-600 hover:bg-gray-100 hover:text-blue-700'
                        }`}
                        title="Edit memory"
                      >
                        <HiPencil className="w-5 h-5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          void handleDelete(project)
                        }}
                        disabled={deleteMutation.isPending}
                        className={`p-2 rounded-lg transition-colors ${
                          isDarkMode
                            ? 'text-red-400 hover:bg-gray-700 hover:text-red-300'
                            : 'text-red-600 hover:bg-gray-100 hover:text-red-700'
                        } disabled:opacity-50`}
                        title="Delete memory"
                      >
                        <HiTrash className="w-5 h-5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Project Modal */}
      {editProjectId && projectDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black bg-opacity-50"
            onClick={() => {
              setEditProjectId(null)
              setEditProjectName('')
              setEditProjectDescription('')
              setPhoneNumbers('')
            }}
          />
          <div
            className={`relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg shadow-xl ${
              isDarkMode ? 'bg-gray-800' : 'bg-white'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`sticky top-0 flex items-center justify-between p-4 border-b ${
                isDarkMode ? 'border-gray-700' : 'border-gray-200'
              }`}
            >
              <h2 className={`text-xl font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                Edit Memory - {projectDetails.name}
              </h2>
              <button
                onClick={() => {
                  setEditProjectId(null)
                  setEditProjectName('')
                  setEditProjectDescription('')
                  setPhoneNumbers('')
                }}
                className={`p-2 rounded-lg transition-colors ${
                  isDarkMode
                    ? 'text-gray-400 hover:bg-gray-700 hover:text-gray-300'
                    : 'text-gray-500 hover:bg-gray-100 hover:text-gray-700'
                }`}
              >
                <HiX className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              {/* Edit Project Form */}
              <div
                className={`mb-6 p-4 rounded-lg border ${
                  isDarkMode ? 'bg-gray-700 border-gray-600' : 'bg-gray-50 border-gray-200'
                }`}
              >
                <form onSubmit={handleUpdateProject}>
                  <div className="mb-4">
                    <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                      Memory Name *
                    </label>
                    <input
                      value={editProjectName}
                      onChange={(e) => setEditProjectName(e.target.value)}
                      className={`w-full px-3 py-2 border rounded ${
                        isDarkMode
                          ? 'bg-gray-800 border-gray-600 text-white placeholder-gray-400'
                          : 'border-gray-300 bg-white text-gray-900'
                      }`}
                      placeholder="Enter memory name"
                      required
                    />
                  </div>

                  <div className="mb-4">
                    <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                      Description
                    </label>
                    <textarea
                      value={editProjectDescription}
                      onChange={(e) => setEditProjectDescription(e.target.value)}
                      rows={3}
                      className={`w-full px-3 py-2 border rounded ${
                        isDarkMode
                          ? 'bg-gray-800 border-gray-600 text-white placeholder-gray-400'
                          : 'border-gray-300 bg-white text-gray-900'
                      }`}
                      placeholder="Enter description (optional)"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={updateMutation.isPending}
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
                  >
                    {updateMutation.isPending ? 'Updating...' : 'Update Project'}
                  </button>
                </form>
              </div>

              {/* Add Users Form */}
              <div
                className={`mb-6 p-4 rounded-lg border ${
                  isDarkMode ? 'bg-gray-700 border-gray-600' : 'bg-gray-50 border-gray-200'
                }`}
              >
                <h3 className={`text-lg font-semibold mb-4 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                  Add Users
                </h3>
                <form onSubmit={handleAddUsers}>
                  <div className="mb-4">
                    <label className={`block text-sm font-medium mb-2 ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}>
                      Phone Numbers (one per line)
                    </label>
                    <textarea
                      value={phoneNumbers}
                      onChange={(e) => setPhoneNumbers(e.target.value)}
                      className={`w-full px-3 py-2 border rounded ${
                        isDarkMode
                          ? 'bg-gray-800 border-gray-600 text-white placeholder-gray-400'
                          : 'border-gray-300 bg-white text-gray-900'
                      }`}
                      rows={5}
                      placeholder="+1234567890&#10;+0987654321"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={addUsersMutation.isPending || !phoneNumbers.trim()}
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors flex items-center gap-2"
                  >
                    <HiUserAdd className="w-5 h-5" />
                    {addUsersMutation.isPending ? 'Adding...' : 'Add Users'}
                  </button>
                </form>
              </div>

              {/* Existing Users List */}
              <div>
                <h3 className={`text-lg font-semibold mb-4 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                  Project Users ({projectDetails.user_projects?.length || 0})
                </h3>
                {projectDetails.user_projects && projectDetails.user_projects.length > 0 ? (
                  <div className="space-y-2">
                    {projectDetails.user_projects.map((userProject) => (
                      <div
                        key={userProject.id}
                        className={`flex items-center justify-between p-3 rounded-lg border ${
                          isDarkMode ? 'bg-gray-700 border-gray-600' : 'bg-gray-50 border-gray-200'
                        }`}
                      >
                        <div>
                          <div className={`font-medium ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                            {userProject.user_name || userProject.user_phone}
                          </div>
                          <div className={`text-sm ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                            {userProject.user_phone}
                          </div>
                        </div>
                        <button
                          onClick={() => handleRemoveUser(userProject.user_id, userProject.user_name || userProject.user_phone)}
                          disabled={removeUserMutation.isPending}
                          className={`p-2 rounded-lg transition-colors ${
                            isDarkMode
                              ? 'text-red-400 hover:bg-gray-600 hover:text-red-300'
                              : 'text-red-600 hover:bg-gray-200 hover:text-red-700'
                          } disabled:opacity-50`}
                          title="Remove user"
                        >
                          <HiTrash className="w-5 h-5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className={`text-sm text-center py-4 ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                    No users in this project yet
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {popupDialog}
    </div>
  )
}


