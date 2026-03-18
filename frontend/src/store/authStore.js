import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import api from '../api'

const useAuthStore = create(
  persist(
    (set, get) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      isAuthenticated: false,

      login: async (phoneNumber, password) => {
        try {
          const response = await api.post('/auth/login/', {
            phone_number: phoneNumber,
            password: password,
          })

          // Store tokens even if name/password setup is needed
          if (response.data.access) {
            set({
              accessToken: response.data.access,
              refreshToken: response.data.refresh,
              user: response.data.user,
              isAuthenticated: true,
            })

            // Set auth header
            api.defaults.headers.common['Authorization'] = `Bearer ${response.data.access}`
          }

          if (response.data.needs_name) {
            return { needsName: true }
          }

          if (response.data.needs_password_setup) {
            return { needsPasswordSetup: true }
          }

          return { success: true }
        } catch (error) {
          return {
            success: false,
            error: error.response?.data?.phone_number?.[0] || error.response?.data?.password?.[0] || 'Login failed',
          }
        }
      },

      setPassword: async (password, confirmPassword, name = null) => {
        try {
          const payload = {
            password,
            confirm_password: confirmPassword,
          }
          
          // Include name if provided (for first-time setup)
          if (name) {
            payload.name = name
          }

          const response = await api.post('/auth/set-password/', payload)

          set({
            accessToken: response.data.access,
            refreshToken: response.data.refresh,
            user: response.data.user,
            isAuthenticated: true,
          })

          api.defaults.headers.common['Authorization'] = `Bearer ${response.data.access}`

          return { success: true }
        } catch (error) {
          return {
            success: false,
            error: error.response?.data?.error || 
                   error.response?.data?.password?.[0] || 
                   error.response?.data?.confirm_password?.[0] || 
                   error.response?.data?.name?.[0] ||
                   'Failed to set password',
          }
        }
      },

      logout: () => {
        set({
          accessToken: null,
          refreshToken: null,
          user: null,
          isAuthenticated: false,
        })
        delete api.defaults.headers.common['Authorization']
      },

      refreshAccessToken: async () => {
        const { refreshToken } = get()
        if (!refreshToken) return false

        try {
          const response = await api.post('/auth/refresh/', {
            refresh: refreshToken,
          })

          set({
            accessToken: response.data.access,
          })

          api.defaults.headers.common['Authorization'] = `Bearer ${response.data.access}`
          return true
        } catch (error) {
          get().logout()
          return false
        }
      },
    }),
    {
      name: 'auth-storage',
    }
  )
)

// Initialize auth header on load
const { accessToken } = useAuthStore.getState()
if (accessToken) {
  api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`
}

export { useAuthStore }

