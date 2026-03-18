import axios from 'axios'

// Use environment variable for API URL, fallback to proxy for local dev
// For public access via tunnel, set VITE_API_URL to your backend tunnel URL
// Example: VITE_API_URL=https://often-oct-encourages-delegation.trycloudflare.com/api
const API_BASE_URL = import.meta.env.VITE_API_URL || '/api'

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Proactively refresh token if it's close to expiring (within 5 minutes)
// JWT tokens typically expire after 1 hour, so we refresh if less than 5 minutes remain
export async function refreshTokenIfNeeded() {
  const token = localStorage.getItem('auth-storage')
  if (!token) return false

  try {
    const authData = JSON.parse(token)
    if (!authData.state?.accessToken || !authData.state?.refreshToken) {
      return false
    }

    // Decode JWT to check expiration (simple base64 decode, no verification needed for expiration check)
    try {
      const payload = JSON.parse(atob(authData.state.accessToken.split('.')[1]))
      const exp = payload.exp * 1000 // Convert to milliseconds
      const now = Date.now()
      const timeUntilExpiry = exp - now
      const fiveMinutes = 5 * 60 * 1000

      // If token expires in less than 5 minutes, refresh it
      if (timeUntilExpiry < fiveMinutes) {
        const refreshResponse = await axios.post(`${API_BASE_URL}/auth/refresh/`, {
          refresh: authData.state.refreshToken,
        })

        // Update token
        const updatedAuth = {
          ...authData,
          state: {
            ...authData.state,
            accessToken: refreshResponse.data.access,
          },
        }
        localStorage.setItem('auth-storage', JSON.stringify(updatedAuth))
        return true
      }
    } catch (e) {
      // If we can't decode the token, try refreshing anyway
      const refreshResponse = await axios.post(`${API_BASE_URL}/auth/refresh/`, {
        refresh: authData.state.refreshToken,
      })

      const updatedAuth = {
        ...authData,
        state: {
          ...authData.state,
          accessToken: refreshResponse.data.access,
        },
      }
      localStorage.setItem('auth-storage', JSON.stringify(updatedAuth))
      return true
    }
  } catch (error) {
    // Refresh failed, but don't throw - let the operation proceed
    // The 401 handler will catch it if the token is actually expired
    console.warn('Proactive token refresh failed:', error)
    return false
  }

  return false
}

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('auth-storage')
    if (token) {
      try {
        const authData = JSON.parse(token)
        if (authData.state?.accessToken) {
          config.headers.Authorization = `Bearer ${authData.state.accessToken}`
        }
      } catch (e) {
        // Ignore parse errors
      }
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Track if refresh is in progress to prevent concurrent refresh attempts
let isRefreshing = false
let refreshPromise = null

// Endpoints that should NOT auto-retry on 401 (long-running operations)
const SKIP_AUTO_RETRY_ENDPOINTS = [
  '/media/upload/chunk/',
  '/media/upload/create-session/',
  '/media/upload/complete/',
  '/media/files/download/',
  '/media/files/download-all/',
  '/media/files/download-all-type/',
  '/media/files/download-selected-type/',
]

// Check if endpoint should skip auto-retry
function shouldSkipAutoRetry(url) {
  return SKIP_AUTO_RETRY_ENDPOINTS.some(endpoint => url.includes(endpoint))
}

// Response interceptor to handle 401
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config

    // Skip refresh if this is already a refresh request or if we've already retried
    if (error.response?.status === 401 && !originalRequest._retry) {
      // For upload/download operations, don't auto-retry - let the caller handle it
      if (shouldSkipAutoRetry(originalRequest.url || '')) {
        // Just reject the error - the upload/download code will handle it
        return Promise.reject(error)
      }

      // If refresh is already in progress, wait for it
      if (isRefreshing) {
        try {
          await refreshPromise
          // Retry original request with new token
          const token = localStorage.getItem('auth-storage')
          if (token) {
            try {
              const authData = JSON.parse(token)
              if (authData.state?.accessToken) {
                originalRequest.headers.Authorization = `Bearer ${authData.state.accessToken}`
                return api.request(originalRequest)
              }
            } catch (e) {
              // Ignore parse errors
            }
          }
        } catch (e) {
          // Refresh failed, logout
          localStorage.removeItem('auth-storage')
          window.location.href = '/login'
          return Promise.reject(error)
        }
      }

      // Start refresh process
      const token = localStorage.getItem('auth-storage')
      if (token) {
        try {
          const authData = JSON.parse(token)
          if (authData.state?.refreshToken) {
            // Mark that we're refreshing
            isRefreshing = true
            originalRequest._retry = true

            // Create refresh promise
            refreshPromise = axios.post(`${API_BASE_URL}/auth/refresh/`, {
              refresh: authData.state.refreshToken,
            }, {
              // Don't retry refresh requests
              skipAuthRefresh: true
            })
            
            const refreshResponse = await refreshPromise
            
            // Update token
            const updatedAuth = {
              ...authData,
              state: {
                ...authData.state,
                accessToken: refreshResponse.data.access,
              },
            }
            localStorage.setItem('auth-storage', JSON.stringify(updatedAuth))
            
            // Reset refresh flag
            isRefreshing = false
            refreshPromise = null
            
            // Retry original request
            originalRequest.headers.Authorization = `Bearer ${refreshResponse.data.access}`
            return api.request(originalRequest)
          }
        } catch (refreshError) {
          // Refresh failed, logout
          isRefreshing = false
          refreshPromise = null
          localStorage.removeItem('auth-storage')
          window.location.href = '/login'
        }
      }
    }
    return Promise.reject(error)
  }
)

export default api

