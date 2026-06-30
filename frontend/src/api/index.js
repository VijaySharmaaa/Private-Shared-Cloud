import axios from 'axios'

// Use environment variable for API URL, fallback to proxy for local dev
const API_BASE_URL = import.meta.env.VITE_API_URL || '/api'

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
})

// --- Token helpers ---

function getAuthData() {
  try {
    const raw = localStorage.getItem('auth-storage')
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function getAccessToken() {
  return getAuthData()?.state?.accessToken || null
}

function getRefreshToken() {
  return getAuthData()?.state?.refreshToken || null
}

function saveAccessToken(newAccessToken) {
  const authData = getAuthData()
  if (!authData) return
  authData.state = { ...authData.state, accessToken: newAccessToken }
  localStorage.setItem('auth-storage', JSON.stringify(authData))
}

function getTokenExpiry(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    return payload.exp * 1000
  } catch {
    return 0
  }
}

// --- Proactive refresh (call before long operations) ---

const REFRESH_MARGIN_MS = 10 * 60 * 1000 // Refresh if <10 min remaining

export async function refreshTokenIfNeeded() {
  const accessToken = getAccessToken()
  const refreshToken = getRefreshToken()
  if (!accessToken || !refreshToken) return false

  const expiry = getTokenExpiry(accessToken)
  if (expiry - Date.now() > REFRESH_MARGIN_MS) return false // still fresh

  try {
    const response = await axios.post(`${API_BASE_URL}/auth/refresh/`, {
      refresh: refreshToken,
    })
    saveAccessToken(response.data.access)
    return true
  } catch {
    return false
  }
}

// --- Request interceptor: attach token ---

api.interceptors.request.use((config) => {
  const token = getAccessToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// --- Response interceptor: auto-refresh on 401 for ALL endpoints ---

let isRefreshing = false
let refreshPromise = null
let failedQueue = [] // queue of requests waiting for refresh

function processQueue(error, token = null) {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) {
      reject(error)
    } else {
      resolve(token)
    }
  })
  failedQueue = []
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config

    if (error.response?.status !== 401 || originalRequest._retry) {
      return Promise.reject(error)
    }

    // If refresh is already in progress, queue this request
    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        failedQueue.push({ resolve, reject })
      }).then((token) => {
        originalRequest.headers.Authorization = `Bearer ${token}`
        return api.request(originalRequest)
      })
    }

    originalRequest._retry = true
    isRefreshing = true

    const refreshToken = getRefreshToken()
    if (!refreshToken) {
      isRefreshing = false
      localStorage.removeItem('auth-storage')
      window.location.href = '/login'
      return Promise.reject(error)
    }

    try {
      refreshPromise = axios.post(`${API_BASE_URL}/auth/refresh/`, {
        refresh: refreshToken,
      })
      const response = await refreshPromise
      const newToken = response.data.access

      saveAccessToken(newToken)
      isRefreshing = false
      refreshPromise = null
      processQueue(null, newToken)

      // Retry original request
      originalRequest.headers.Authorization = `Bearer ${newToken}`
      return api.request(originalRequest)
    } catch (refreshError) {
      isRefreshing = false
      refreshPromise = null
      processQueue(refreshError, null)

      localStorage.removeItem('auth-storage')
      window.location.href = '/login'
      return Promise.reject(refreshError)
    }
  }
)

export default api
