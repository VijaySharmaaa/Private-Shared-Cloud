import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// Detect system preference
const getSystemPreference = () => {
  if (typeof window === 'undefined') return false
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
}

// Initialize with system preference if no saved preference exists
const initializeTheme = () => {
  if (typeof window === 'undefined') return false
  
  // Check if there's a saved preference
  const saved = localStorage.getItem('theme-storage')
  if (saved) {
    try {
      const parsed = JSON.parse(saved)
      if (parsed.state && parsed.state.hasOwnProperty('isDarkMode')) {
        return parsed.state.isDarkMode
      }
    } catch (e) {
      // If parsing fails, use system preference
    }
  }
  
  // No saved preference, use system default
  return getSystemPreference()
}

const useThemeStore = create(
  persist(
    (set) => ({
      isDarkMode: initializeTheme(),
      userSet: false, // Track if user manually set preference
      toggleDarkMode: () => set((state) => ({ 
        isDarkMode: !state.isDarkMode,
        userSet: true // Mark as user-set when toggled
      })),
      setDarkMode: (value) => set({ 
        isDarkMode: value,
        userSet: true // Mark as user-set when explicitly set
      }),
      resetToSystem: () => {
        const systemPref = getSystemPreference()
        set({ 
          isDarkMode: systemPref,
          userSet: false // Reset to system default
        })
      },
    }),
    {
      name: 'theme-storage',
    }
  )
)

// Apply theme on store initialization
if (typeof window !== 'undefined') {
  const isDark = initializeTheme()
  if (isDark) {
    document.documentElement.classList.add('dark')
  } else {
    document.documentElement.classList.remove('dark')
  }
}

export default useThemeStore
