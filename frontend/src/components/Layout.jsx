import { useState, useEffect } from 'react'
import { Outlet, Link, useLocation } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import useThemeStore from '../store/themeStore'
import ProjectSelector from './ProjectSelector'
import { 
  HiPhotograph, 
  HiFolder, 
  HiUsers, 
  HiCog,
  HiCloud,
  HiSun,
  HiMoon,
  HiLogout,
  HiChevronLeft,
  HiChevronRight,
  HiBriefcase
} from 'react-icons/hi'

export default function Layout() {
  const location = useLocation()
  const { user, logout } = useAuthStore()
  const [sidebarOpen, setSidebarOpen] = useState(false) // Start collapsed by default
  const { isDarkMode, toggleDarkMode } = useThemeStore()

  // Apply dark mode class to html element and sync with system
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }

    // Listen to system preference changes (only if user hasn't manually set)
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = (e) => {
      const saved = localStorage.getItem('theme-storage')
      if (saved) {
        try {
          const parsed = JSON.parse(saved)
          // If user has manually set preference, don't auto-update
          if (parsed.state?.userSet) return
        } catch (e) {
          // If parsing fails, allow auto-update
        }
      }
      // Auto-update to match system
      if (e.matches !== isDarkMode) {
        toggleDarkMode()
      }
    }

    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [isDarkMode, toggleDarkMode])


  // Get user initials from name or phone number
  const getUserInitials = () => {
    if (user?.name) {
      const nameParts = user.name.trim().split(/\s+/)
      if (nameParts.length >= 2) {
        return (nameParts[0][0] + nameParts[nameParts.length - 1][0]).toUpperCase()
      }
      return user.name.charAt(0).toUpperCase()
    }
    if (user?.phone_number) {
      return user.phone_number.charAt(0).toUpperCase()
    }
    return 'U'
  }

  const getUserDisplayName = () => {
    return user?.name || user?.phone_number || 'User'
  }

  const isActive = (path) => location.pathname === path

  const navItems = [
    { path: '/', label: 'Photos', icon: HiPhotograph },
    { path: '/collections', label: 'Albums', icon: HiFolder },
    { path: '/people', label: 'People', icon: HiUsers },
  ]

  // Only admins can see Projects and Admin pages
  if (user?.is_admin) {
    navItems.push({ path: '/projects', label: 'Projects', icon: HiBriefcase })
    navItems.push({ path: '/admin', label: 'Admin', icon: HiCog })
  }

  return (
    <div className={`h-screen flex overflow-hidden ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
      {/* Sidebar - Always visible on all screen sizes */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 transition-all duration-300 ease-in-out ${
          isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
        } border-r ${sidebarOpen ? 'w-64 shadow-lg' : 'w-16 shadow-none'} flex flex-col`}
      >
        {/* Logo Section */}
        <div className={`flex items-center ${sidebarOpen ? 'justify-between' : 'justify-center'} ${sidebarOpen ? 'p-3' : 'p-2'} border-b relative transition-all duration-300 ${
          isDarkMode ? 'border-gray-700' : 'border-gray-200'
        }`}>
          <Link to="/" className={`flex items-center ${sidebarOpen ? 'gap-3' : 'justify-center w-full'}`}>
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
              isDarkMode ? 'bg-gray-700' : 'bg-gray-900'
            }`}>
              <HiCloud className="w-6 h-6 text-white" />
            </div>
            {sidebarOpen && (
              <div className="transition-all duration-300">
                <div className={`text-xl font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                  My Cloud
                </div>
                <div className={`text-xs ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                  Created by best
                </div>
              </div>
            )}
          </Link>
          
          {/* Collapse/Expand Button - Positioned on the right edge of sidebar */}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className={`absolute -right-3 top-14 -translate-y-1/2 rounded-full transition-colors shadow-md z-50 ${
              isDarkMode ? 'bg-gray-700 text-gray-300 hover:bg-gray-600' : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
            }`}
            aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
          >
            {sidebarOpen ? (
              <HiChevronLeft className="w-5 h-5" />
            ) : (
              <HiChevronRight className="w-5 h-5" />
            )}
          </button>
        </div>


        {/* Navigation Items */}
        <nav className={`flex-1 overflow-y-auto ${sidebarOpen ? 'py-4' : 'py-2'}`}>
          <div className="space-y-1 px-2">
            {navItems.map((item) => {
              const IconComponent = item.icon
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`flex items-center ${sidebarOpen ? 'gap-3 px-2' : 'justify-center px-0'} py-2.5 rounded-lg text-base font-medium transition-all duration-300 ${
                    isActive(item.path)
                    ? isDarkMode
                      ? 'bg-gray-700 text-white'
                      : 'bg-gray-100 text-gray-900'
                      : isDarkMode
                      ? 'text-gray-300 hover:text-white hover:bg-gray-700'
                      : 'text-gray-700 hover:text-gray-900 hover:bg-gray-50'
                  }`}
                  title={!sidebarOpen ? item.label : ''}
                >
                  <IconComponent className={`${sidebarOpen ? 'w-5 h-5' : 'w-6 h-6'} flex-shrink-0 transition-all duration-300`} />
                  <span className={`whitespace-nowrap overflow-hidden text-ellipsis transition-all duration-300 ${
                    sidebarOpen 
                      ? 'opacity-100 max-w-[180px]' 
                      : 'opacity-0 max-w-0'
                  }`}>
                    {item.label}
                  </span>
                </Link>
              )
            })}
          </div>
        </nav>

        {/* User Section */}
        <div className={`${sidebarOpen ? 'p-4' : 'p-1.5'} border-t transition-all duration-300 ${
          isDarkMode ? 'border-gray-700' : 'border-gray-200'
        }`}>
          {sidebarOpen ? (
            <>
              <div className="flex items-center gap-3 mb-3">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-medium flex-shrink-0 ${
                  isDarkMode ? 'bg-gray-600' : 'bg-gray-800'
                }`}>
                  {getUserInitials()}
                </div>
                <div className={`flex-1 min-w-0 transition-all duration-300 ${
                  sidebarOpen ? 'opacity-100 max-w-full' : 'opacity-0 max-w-0 overflow-hidden'
                }`}>
                  <div className={`text-sm font-medium truncate ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    {getUserDisplayName()}
                  </div>
                </div>
              </div>

              {/* Theme Toggle */}
              <button
                onClick={toggleDarkMode}
                className={`w-full flex items-center gap-3 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isDarkMode
                    ? 'text-gray-300 hover:bg-gray-700'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
                aria-label="Toggle dark mode"
              >
                {isDarkMode ? (
                  <>
                    <HiSun className="w-5 h-5" />
                    <span>Light Mode</span>
                  </>
                ) : (
                  <>
                    <HiMoon className="w-5 h-5" />
                    <span>Dark Mode</span>
                  </>
                )}
              </button>

              {/* Sign Out Button */}
              <button
                onClick={logout}
                className={`w-full mt-2 flex items-center gap-3 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isDarkMode
                    ? 'text-gray-300 hover:bg-gray-700'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <HiLogout className="w-5 h-5" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <>
              {/* Collapsed User Avatar */}
              <div className="flex justify-center mb-1">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-medium ${
                  isDarkMode ? 'bg-gray-600' : 'bg-gray-800'
                }`}>
                  {getUserInitials()}
                </div>
              </div>

              {/* Collapsed Theme Toggle */}
              <button
                onClick={toggleDarkMode}
                className={`w-full flex justify-center py-2 rounded-lg text-sm font-medium transition-colors ${
                  isDarkMode
                    ? 'text-gray-300 hover:bg-gray-700'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
                aria-label="Toggle dark mode"
                title={isDarkMode ? "Light Mode" : "Dark Mode"}
              >
                {isDarkMode ? (
                  <HiSun className="w-6 h-6" />
                ) : (
                  <HiMoon className="w-6 h-6" />
                )}
              </button>

              {/* Collapsed Sign Out Button */}
              <button
                onClick={logout}
                className={`w-full mt-1 flex justify-center py-2 rounded-lg text-sm font-medium transition-colors ${
                  isDarkMode
                    ? 'text-gray-300 hover:bg-gray-700'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
                aria-label="Sign out"
                title="Sign out"
              >
                <HiLogout className="w-6 h-6" />
              </button>
            </>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className={`flex-1 flex flex-col min-w-0 h-full overflow-hidden ${sidebarOpen ? 'ml-64' : 'ml-16'} transition-all duration-300 ease-in-out `}>
        {/* Header with Project Selector - Combined with page headers */}
        <header className={`hidden lg:block sticky top-0 z-30 px-4 py-0.5 border-b flex-shrink-0 ${
          isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
        }`} style={{ minHeight: '55px' }}>
          <div className="flex items-center justify-between h-full">
            <div className="flex flex-col justify-center">
              {/* Project Selector - Always visible in header for admins */}
              {user?.is_admin && <ProjectSelector />}
              {/* Page header content will be rendered here by individual pages */}
              <div id="page-header-content" className="flex items-center"></div>
            </div>
            {/* Action buttons will be rendered here by individual pages */}
            <div id="page-header-actions" className="flex items-center gap-3"></div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto min-h-0">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
