import { useState, useEffect, useMemo, useCallback } from 'react'
import { Outlet, Link, useLocation } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import useThemeStore from '../store/themeStore'
import ProjectSelector from './ProjectSelector'
import usePopup from '../hooks/usePopup.jsx'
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
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { isDarkMode, toggleDarkMode } = useThemeStore()
  const { showConfirm, popupDialog } = usePopup(isDarkMode)

  const handleLogout = useCallback(async () => {
    const confirmed = await showConfirm('Are you sure you want to sign out?', {
      confirmLabel: 'Sign out',
      cancelLabel: 'Cancel',
    })
    if (confirmed) logout()
  }, [showConfirm, logout])

  // Apply dark mode class to html element and sync with system
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = (e) => {
      const saved = localStorage.getItem('theme-storage')
      if (saved) {
        try {
          const parsed = JSON.parse(saved)
          if (parsed.state?.userSet) return
        } catch (e) { /* allow auto-update */ }
      }
      if (e.matches !== isDarkMode) {
        toggleDarkMode()
      }
    }

    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [isDarkMode, toggleDarkMode])

  const userInitials = useMemo(() => {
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
  }, [user?.name, user?.phone_number])

  const userDisplayName = useMemo(() => {
    return user?.name || user?.phone_number || 'User'
  }, [user?.name, user?.phone_number])

  const isActive = useCallback((path) => location.pathname === path, [location.pathname])

  const showProjectSelector = location.pathname !== '/admin' && location.pathname !== '/projects'

  const navItems = useMemo(() => {
    const items = [
      { path: '/', label: 'Photos', icon: HiPhotograph },
      { path: '/collections', label: 'Albums', icon: HiFolder },
      { path: '/people', label: 'People', icon: HiUsers },
    ]
    if (user?.is_admin) {
      items.push({ path: '/projects', label: 'Memories', icon: HiBriefcase })
      items.push({ path: '/admin', label: 'Admin', icon: HiCog })
    }
    return items
  }, [user?.is_admin])

  return (
    <div className={`h-screen flex overflow-hidden ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>

      {/* ========== DESKTOP SIDEBAR (hidden on mobile) ========== */}
      <aside
        className={`hidden md:flex fixed inset-y-0 left-0 z-40 transition-all duration-300 ease-in-out ${
          isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
        } border-r ${sidebarOpen ? 'w-64 shadow-lg' : 'w-16 shadow-none'} flex-col`}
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
                  {userInitials}
                </div>
                <div className="flex-1 min-w-0">
                  <div className={`text-sm font-medium truncate ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                    {userDisplayName}
                  </div>
                </div>
              </div>

              <button
                onClick={toggleDarkMode}
                className={`w-full flex items-center gap-3 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isDarkMode ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-700 hover:bg-gray-50'
                }`}
                aria-label="Toggle dark mode"
              >
                {isDarkMode ? <><HiSun className="w-5 h-5" /><span>Light Mode</span></> : <><HiMoon className="w-5 h-5" /><span>Dark Mode</span></>}
              </button>

              <button
                onClick={handleLogout}
                className={`w-full mt-2 flex items-center gap-3 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isDarkMode ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <HiLogout className="w-5 h-5" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <>
              <div className="flex justify-center mb-1">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-medium ${
                  isDarkMode ? 'bg-gray-600' : 'bg-gray-800'
                }`}>
                  {userInitials}
                </div>
              </div>

              <button
                onClick={toggleDarkMode}
                className={`w-full flex justify-center py-2 rounded-lg text-sm font-medium transition-colors ${
                  isDarkMode ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-700 hover:bg-gray-50'
                }`}
                aria-label="Toggle dark mode"
                title={isDarkMode ? "Light Mode" : "Dark Mode"}
              >
                {isDarkMode ? <HiSun className="w-6 h-6" /> : <HiMoon className="w-6 h-6" />}
              </button>

              <button
                onClick={handleLogout}
                className={`w-full mt-1 flex justify-center py-2 rounded-lg text-sm font-medium transition-colors ${
                  isDarkMode ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-700 hover:bg-gray-50'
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

      {/* ========== MAIN CONTENT ========== */}
      <div className={`flex-1 flex flex-col min-w-0 h-full overflow-hidden pb-14 md:pb-0 transition-all duration-300 ease-in-out ${
        sidebarOpen ? 'md:ml-64' : 'md:ml-16'
      }`}>
        {/* Desktop header */}
        <header className={`hidden md:block sticky top-0 z-30 px-4 py-0.5 border-b flex-shrink-0 ${
          isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
        }`} style={{ minHeight: '55px' }}>
          <div className="flex items-center justify-between h-full">
            <div className="flex flex-col justify-center">
              {showProjectSelector && <ProjectSelector />}
              <div id="page-header-content" className="flex items-center"></div>
            </div>
            <div id="page-header-actions" className="flex items-center gap-3"></div>
          </div>
        </header>

        {/* Mobile top bar */}
        <header className={`md:hidden sticky top-0 z-30 px-3 py-2 border-b flex-shrink-0 ${
          isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
        }`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                isDarkMode ? 'bg-gray-700' : 'bg-gray-900'
              }`}>
                <HiCloud className="w-5 h-5 text-white" />
              </div>
              <span className={`text-lg font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
                My Cloud
              </span>
            </div>
            <div className="flex items-center gap-2">
              {showProjectSelector && <ProjectSelector />}
              <button
                onClick={toggleDarkMode}
                className={`p-2 rounded-lg ${isDarkMode ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-700 hover:bg-gray-100'}`}
                aria-label="Toggle dark mode"
              >
                {isDarkMode ? <HiSun className="w-5 h-5" /> : <HiMoon className="w-5 h-5" />}
              </button>
              <button
                onClick={handleLogout}
                className={`p-2 rounded-lg ${isDarkMode ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-700 hover:bg-gray-100'}`}
                aria-label="Sign out"
              >
                <HiLogout className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto min-h-0">
          <Outlet />
        </main>
      </div>

      {/* ========== MOBILE BOTTOM TAB BAR ========== */}
      <nav className={`md:hidden fixed bottom-0 left-0 right-0 z-40 border-t ${
        isDarkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
      }`}>
        <div className="flex items-center justify-around h-14">
          {navItems.map((item) => {
            const IconComponent = item.icon
            const active = isActive(item.path)
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex flex-col items-center justify-center flex-1 h-full min-w-0 py-1 ${
                  active
                    ? isDarkMode ? 'text-white' : 'text-gray-900'
                    : isDarkMode ? 'text-gray-500' : 'text-gray-400'
                }`}
              >
                <IconComponent className="w-5 h-5" />
                <span className={`text-[10px] mt-0.5 truncate max-w-full px-1 ${active ? 'font-semibold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </Link>
            )
          })}
        </div>
      </nav>

      {popupDialog}
    </div>
  )
}
