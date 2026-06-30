import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../api'
import useThemeStore from '../store/themeStore'
import { useAuthStore } from '../store/authStore'
import usePopup from '../hooks/usePopup.jsx'
import { HiTrash, HiKey, HiSearch, HiChevronLeft, HiChevronRight } from 'react-icons/hi'

export default function Admin() {
  const [phoneNumbers, setPhoneNumbers] = useState('')
  const [csvFile, setCsvFile] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterProjectId, setFilterProjectId] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize] = useState(20)
  const queryClient = useQueryClient()
  const isDarkMode = useThemeStore((state) => state.isDarkMode)
  const { user: currentUser } = useAuthStore()
  const { showAlert, showConfirm, popupDialog } = usePopup(isDarkMode)

  // Fetch projects for filter dropdown
  const { data: projectsList = [] } = useQuery({
    queryKey: ['projects', 'my-projects'],
    queryFn: async () => (await api.get('/projects/my_projects/')).data,
    staleTime: 5 * 60 * 1000,
  })

  // Reset to first page when search or project filter changes
  useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery, filterProjectId])

  const { data: usersData, isLoading } = useQuery({
    queryKey: ['users', currentPage, searchQuery, filterProjectId],
    queryFn: async () => {
      const params = {
        page: currentPage,
        page_size: pageSize,
      }
      if (searchQuery.trim()) {
        params.search = searchQuery.trim()
      }
      if (filterProjectId) {
        params.project_id = filterProjectId
      }
      const response = await api.get('/auth/users/', { params })
      return response.data
    },
  })

  const users = usersData?.results || []
  const totalPages = usersData?.total_pages || 1
  const totalCount = usersData?.count || 0

  const provisionMutation = useMutation({
    mutationFn: async (data) => {
      const formData = new FormData()
      if (data.csvFile) {
        formData.append('csv_file', data.csvFile)
      } else if (data.phoneNumbers && data.phoneNumbers.length > 0) {
        // Send as JSON string - backend will parse it
        formData.append('phone_numbers', JSON.stringify(data.phoneNumbers))
      }
      const response = await api.post('/auth/provision/', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      })
      return response.data
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries(['users'])
      setPhoneNumbers('')
      setCsvFile(null)
      const message = `Users provisioned successfully!\nCreated: ${data.total_created}\nSkipped (already exist): ${data.total_skipped}`
      void showAlert(message)
      setCurrentPage(1) // Reset to first page after provisioning
    },
    onError: (error) => {
      const errorMessage = error.response?.data?.error || error.message || 'Failed to provision users'
      void showAlert(`Error: ${errorMessage}`)
    },
  })

  const resetPasswordMutation = useMutation({
    mutationFn: async (userId) => {
      const response = await api.post(`/auth/users/${userId}/reset-password/`)
      return response.data
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries(['users'])
      void showAlert(data.message || 'Password reset successfully')
    },
    onError: (error) => {
      const errorMessage = error.response?.data?.error || error.message || 'Failed to reset password'
      void showAlert(`Error: ${errorMessage}`)
    },
  })

  const deleteUserMutation = useMutation({
    mutationFn: async (userId) => {
      await api.delete(`/auth/users/${userId}/delete/`)
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries(['users'])
      void showAlert(data?.message || 'User deleted successfully')
    },
    onError: (error) => {
      const errorMessage = error.response?.data?.error || error.message || 'Failed to delete user'
      void showAlert(`Error: ${errorMessage}`)
    },
  })

  const handleResetPassword = async (user) => {
    const confirmed = await showConfirm(
      `Reset password for ${user.phone_number}? They will need to set a new password on next login.`,
      { confirmLabel: 'Reset' }
    )
    if (confirmed) resetPasswordMutation.mutate(user.id)
  }

  const handleDeleteUser = async (user) => {
    const confirmed = await showConfirm(
      `Are you sure you want to delete user ${user.phone_number}? This action cannot be undone.`,
      { confirmLabel: 'Delete', cancelLabel: 'Cancel' }
    )
    if (confirmed) deleteUserMutation.mutate(user.id)
  }

  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value)
  }

  const handlePageChange = (newPage) => {
    setCurrentPage(newPage)
    // Scroll to top of table
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleProvision = (e) => {
    e.preventDefault()
    if (csvFile) {
      provisionMutation.mutate({ csvFile })
    } else if (phoneNumbers.trim()) {
      const numbers = phoneNumbers
        .split('\n')
        .map((n) => n.trim())
        .filter((n) => n)
      provisionMutation.mutate({ phoneNumbers: numbers })
    }
  }

  return (
    <div className={`h-full flex flex-col ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
      {/* Render header content into Layout header using portal */}
      {typeof document !== 'undefined' && (
        <>
          {document.getElementById('page-header-content') && createPortal(
            <h2 className={`text-base font-normal ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>Admin</h2>,
            document.getElementById('page-header-content')
          )}
          {document.getElementById('page-header-actions') && createPortal(
            null,
            document.getElementById('page-header-actions')
          )}
        </>
      )}

      <div className="px-3 sm:px-6 lg:px-8 py-4 sm:py-8 flex-1 min-h-0 overflow-y-auto">
        <div className={`rounded-lg shadow p-4 sm:p-6 mb-4 sm:mb-6 ${
          isDarkMode ? 'bg-gray-800 border border-gray-700' : 'bg-white'
        }`}>
          <h3 className={`text-lg font-semibold mb-4 ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
            Provision Users
          </h3>
          <form onSubmit={handleProvision}>
            <div className="mb-4">
              <label className={`block text-sm font-medium mb-2 ${
                isDarkMode ? 'text-gray-300' : 'text-gray-700'
              }`}>
                Phone Numbers (one per line)
              </label>
              <textarea
                value={phoneNumbers}
                onChange={(e) => setPhoneNumbers(e.target.value)}
                className={`w-full px-3 py-2 border rounded ${
                  isDarkMode
                    ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400'
                    : 'border-gray-300 bg-white text-gray-900'
                }`}
                rows={5}
                placeholder="+1234567890&#10;+0987654321"
              />
            </div>
            <div className="mb-4">
              <label className={`block text-sm font-medium mb-2 ${
                isDarkMode ? 'text-gray-300' : 'text-gray-700'
              }`}>
                Or upload CSV file
              </label>
              <input
                type="file"
                accept=".csv"
                onChange={(e) => setCsvFile(e.target.files[0])}
                className={`block w-full text-sm ${
                  isDarkMode ? 'text-gray-400' : 'text-gray-500'
                } file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:text-sm file:font-semibold ${
                  isDarkMode 
                    ? 'file:bg-gray-700 file:text-gray-200 hover:file:bg-gray-600' 
                    : 'file:bg-gray-100 file:text-gray-700 hover:file:bg-gray-200'
                }`}
              />
            </div>
            <button
              type="submit"
              disabled={provisionMutation.isPending}
              className="text-xs px-3 py-1.5 bg-blue-600 text-white rounded-md font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {provisionMutation.isPending ? 'Provisioning...' : 'Provision Users'}
            </button>
          </form>
        </div>

        <div className={`rounded-lg shadow p-4 sm:p-6 ${
          isDarkMode ? 'bg-gray-800 border border-gray-700' : 'bg-white'
        }`}>
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-3 sm:gap-4">
            <h3 className={`text-lg font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
              All Users {totalCount > 0 && `(${totalCount})`}
            </h3>
            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
              {projectsList.length > 0 && (
                <select
                  value={filterProjectId}
                  onChange={(e) => setFilterProjectId(e.target.value)}
                  className={`px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${
                    isDarkMode
                      ? 'bg-gray-700 border-gray-600 text-white'
                      : 'border-gray-300 bg-white text-gray-900'
                  }`}
                >
                  <option value="">All Memories</option>
                  {projectsList.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              )}
              <div className="relative w-full sm:w-64">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <HiSearch className={`h-5 w-5 ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`} />
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={handleSearchChange}
                  placeholder="Search by phone or name..."
                  className={`block w-full pl-10 pr-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${
                    isDarkMode
                      ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400'
                      : 'border-gray-300 bg-white text-gray-900'
                  }`}
                />
              </div>
            </div>
          </div>
          {isLoading ? (
            <div className="text-center py-8">
              <div className={`inline-block animate-spin rounded-full h-8 w-8 border-b-2 ${
                isDarkMode ? 'border-gray-400' : 'border-gray-600'
              }`}></div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead className={isDarkMode ? 'bg-gray-700' : 'bg-gray-50'}>
                  <tr>
                    <th className={`px-3 sm:px-6 py-3 text-left text-xs font-medium uppercase ${
                      isDarkMode ? 'text-gray-300' : 'text-gray-500'
                    }`}>
                      Phone
                    </th>
                    <th className={`px-3 sm:px-6 py-3 text-left text-xs font-medium uppercase ${
                      isDarkMode ? 'text-gray-300' : 'text-gray-500'
                    }`}>
                      Name
                    </th>
                    <th className={`hidden sm:table-cell px-6 py-3 text-left text-xs font-medium uppercase ${
                      isDarkMode ? 'text-gray-300' : 'text-gray-500'
                    }`}>
                      Status
                    </th>
                    <th className={`hidden md:table-cell px-6 py-3 text-left text-xs font-medium uppercase ${
                      isDarkMode ? 'text-gray-300' : 'text-gray-500'
                    }`}>
                      Password
                    </th>
                    <th className={`hidden md:table-cell px-6 py-3 text-left text-xs font-medium uppercase ${
                      isDarkMode ? 'text-gray-300' : 'text-gray-500'
                    }`}>
                      Created
                    </th>
                    <th className={`px-2 sm:px-6 py-3 text-left text-xs font-medium uppercase ${
                      isDarkMode ? 'text-gray-300' : 'text-gray-500'
                    }`}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${
                  isDarkMode ? 'bg-gray-800 divide-gray-700' : 'bg-white divide-gray-200'
                }`}>
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={6} className={`px-6 py-4 text-center ${
                        isDarkMode ? 'text-gray-400' : 'text-gray-500'
                      }`}>
                        {searchQuery ? 'No users found matching your search' : 'No users yet'}
                      </td>
                    </tr>
                  ) : (
                    users.map((user) => {
                      const isCurrentUser = currentUser?.id === user.id
                      const isSuperuser = user.is_admin && user.is_staff
                      const canDelete = !isCurrentUser && !isSuperuser
                      const canResetPassword = !isCurrentUser

                      return (
                        <tr key={user.id}>
                          <td className={`px-3 sm:px-6 py-3 sm:py-4 whitespace-nowrap text-sm ${
                            isDarkMode ? 'text-gray-200' : 'text-gray-900'
                          }`}>
                            {user.phone_number}
                          </td>
                          <td className={`px-3 sm:px-6 py-3 sm:py-4 whitespace-nowrap text-sm ${
                            isDarkMode ? 'text-gray-200' : 'text-gray-900'
                          }`}>
                            {user.name || (
                              <span className={`italic ${
                                isDarkMode ? 'text-gray-500' : 'text-gray-400'
                              }`}>
                                Not set
                              </span>
                            )}
                          </td>
                          <td className="hidden sm:table-cell px-6 py-4 whitespace-nowrap">
                            <span
                              className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                                user.is_active
                                  ? isDarkMode
                                    ? 'bg-green-900 text-green-200'
                                    : 'bg-green-100 text-green-800'
                                  : isDarkMode
                                    ? 'bg-red-900 text-red-200'
                                    : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {user.is_active ? 'Active' : 'Inactive'}
                            </span>
                            {isSuperuser && (
                              <span className={`ml-2 px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                                isDarkMode
                                  ? 'bg-blue-900 text-blue-200'
                                  : 'bg-blue-100 text-blue-800'
                              }`}>
                                Admin
                              </span>
                            )}
                          </td>
                          <td className={`hidden md:table-cell px-6 py-4 whitespace-nowrap text-sm ${
                            isDarkMode ? 'text-gray-400' : 'text-gray-500'
                          }`}>
                            {user.must_set_password ? 'No' : 'Yes'}
                          </td>
                          <td className={`hidden md:table-cell px-6 py-4 whitespace-nowrap text-sm ${
                            isDarkMode ? 'text-gray-400' : 'text-gray-500'
                          }`}>
                            {new Date(user.created_at).toLocaleDateString()}
                          </td>
                          <td className="px-2 sm:px-6 py-3 sm:py-4 whitespace-nowrap text-sm">
                            <div className="flex items-center gap-2">
                              {canResetPassword && (
                                <button
                                  onClick={() => handleResetPassword(user)}
                                  disabled={resetPasswordMutation.isPending}
                                  className={`p-2 rounded-lg transition-colors ${
                                    isDarkMode
                                      ? 'text-blue-400 hover:bg-gray-700 hover:text-blue-300'
                                      : 'text-blue-600 hover:bg-gray-100 hover:text-blue-700'
                                  } disabled:opacity-50`}
                                  title="Reset password to default (12345)"
                                >
                                  <HiKey className="w-5 h-5" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  onClick={() => handleDeleteUser(user)}
                                  disabled={deleteUserMutation.isPending}
                                  className={`p-2 rounded-lg transition-colors ${
                                    isDarkMode
                                      ? 'text-red-400 hover:bg-gray-700 hover:text-red-300'
                                      : 'text-red-600 hover:bg-gray-100 hover:text-red-700'
                                  } disabled:opacity-50`}
                                  title="Delete user"
                                >
                                  <HiTrash className="w-5 h-5" />
                                </button>
                              )}
                              {!canResetPassword && !canDelete && (
                                <span className={`text-xs ${
                                  isDarkMode ? 'text-gray-500' : 'text-gray-400'
                                }`}>
                                  Protected
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className={`mt-6 flex items-center justify-between border-t ${
              isDarkMode ? 'border-gray-700' : 'border-gray-200'
            } px-4 py-3 sm:px-6`}>
              <div className={`flex flex-1 justify-between sm:hidden ${
                isDarkMode ? 'text-gray-300' : 'text-gray-700'
              }`}>
                <button
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                  className={`relative inline-flex items-center px-4 py-2 border rounded-md text-sm font-medium ${
                    currentPage === 1
                      ? isDarkMode
                        ? 'bg-gray-800 border-gray-700 text-gray-500 cursor-not-allowed'
                        : 'bg-white border-gray-300 text-gray-300 cursor-not-allowed'
                      : isDarkMode
                        ? 'bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700'
                        : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  Previous
                </button>
                <button
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  className={`relative ml-3 inline-flex items-center px-4 py-2 border rounded-md text-sm font-medium ${
                    currentPage === totalPages
                      ? isDarkMode
                        ? 'bg-gray-800 border-gray-700 text-gray-500 cursor-not-allowed'
                        : 'bg-white border-gray-300 text-gray-300 cursor-not-allowed'
                      : isDarkMode
                        ? 'bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700'
                        : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  Next
                </button>
              </div>
              <div className="hidden sm:flex sm:flex-1 sm:items-center sm:justify-between">
                <div>
                  <p className={`text-sm ${
                    isDarkMode ? 'text-gray-400' : 'text-gray-700'
                  }`}>
                    Showing <span className="font-medium">{(currentPage - 1) * pageSize + 1}</span> to{' '}
                    <span className="font-medium">
                      {Math.min(currentPage * pageSize, totalCount)}
                    </span>{' '}
                    of <span className="font-medium">{totalCount}</span> results
                  </p>
                </div>
                <div>
                  <nav className="relative z-0 inline-flex rounded-md shadow-sm -space-x-px" aria-label="Pagination">
                    <button
                      onClick={() => handlePageChange(currentPage - 1)}
                      disabled={currentPage === 1}
                      className={`relative inline-flex items-center px-2 py-2 rounded-l-md border text-sm font-medium ${
                        currentPage === 1
                          ? isDarkMode
                            ? 'bg-gray-800 border-gray-700 text-gray-500 cursor-not-allowed'
                            : 'bg-white border-gray-300 text-gray-300 cursor-not-allowed'
                          : isDarkMode
                            ? 'bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700'
                            : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <HiChevronLeft className="h-5 w-5" />
                    </button>
                    {/* Page numbers */}
                    {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                      let pageNum
                      if (totalPages <= 5) {
                        pageNum = i + 1
                      } else if (currentPage <= 3) {
                        pageNum = i + 1
                      } else if (currentPage >= totalPages - 2) {
                        pageNum = totalPages - 4 + i
                      } else {
                        pageNum = currentPage - 2 + i
                      }
                      return (
                        <button
                          key={pageNum}
                          onClick={() => handlePageChange(pageNum)}
                          className={`relative inline-flex items-center px-4 py-2 border text-sm font-medium ${
                            pageNum === currentPage
                              ? isDarkMode
                                ? 'z-10 bg-blue-600 border-blue-600 text-white'
                                : 'z-10 bg-blue-600 border-blue-600 text-white'
                              : isDarkMode
                                ? 'bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700'
                                : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                          }`}
                        >
                          {pageNum}
                        </button>
                      )
                    })}
                    <button
                      onClick={() => handlePageChange(currentPage + 1)}
                      disabled={currentPage === totalPages}
                      className={`relative inline-flex items-center px-2 py-2 rounded-r-md border text-sm font-medium ${
                        currentPage === totalPages
                          ? isDarkMode
                            ? 'bg-gray-800 border-gray-700 text-gray-500 cursor-not-allowed'
                            : 'bg-white border-gray-300 text-gray-300 cursor-not-allowed'
                          : isDarkMode
                            ? 'bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700'
                            : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <HiChevronRight className="h-5 w-5" />
                    </button>
                  </nav>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      {popupDialog}
    </div>
  )
}
