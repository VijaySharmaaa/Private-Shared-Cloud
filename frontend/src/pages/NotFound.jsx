import { useNavigate } from 'react-router-dom'
import useThemeStore from '../store/themeStore'

export default function NotFound() {
  const navigate = useNavigate()
  const isDarkMode = useThemeStore((state) => state.isDarkMode)

  return (
    <div className={`min-h-screen flex items-center justify-center px-6 ${
      isDarkMode ? 'bg-gray-900 text-white' : 'bg-white text-gray-900'
    }`}>
      <div className="max-w-md text-center">
        <div className={`text-5xl font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>404</div>
        <div className={`mt-3 text-lg ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
          We couldn’t find that page.
        </div>
        <div className={`mt-2 text-sm ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
          The link may be broken, or the page may have been moved.
        </div>
        <button
          onClick={() => navigate(-1)}
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
        >
          Go Back
        </button>
      </div>
    </div>
  )
}
