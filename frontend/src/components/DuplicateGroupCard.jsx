import { memo } from "react";
import AuthenticatedImage from "./AuthenticatedImage";

function DuplicateGroupCard({
  items,
  isDarkMode,
  onToggle,
  className = "",
  showVideoBadge = true,
  selectedCount = 0,
}) {
  if (!items || items.length === 0) return null;
  const primary = items[0];
  const isSelected = selectedCount > 0 && selectedCount === items.length;

  return (
    <div
      className={`relative group cursor-pointer ${className}`}
      onClick={onToggle}
      title={`View ${items.length} similar items`}
    >
      {/* Stack layers */}
      <div
        className={`absolute inset-0 rounded-lg ${
          isDarkMode ? "bg-gray-700" : "bg-gray-200"
        }`}
        style={{ transform: "translate(6px, 6px)" }}
      />
      <div
        className={`absolute inset-0 rounded-lg ${
          isDarkMode ? "bg-gray-600" : "bg-gray-300"
        }`}
        style={{ transform: "translate(3px, 3px)" }}
      />

      {/* Primary card */}
      <div
        className={`relative rounded-lg overflow-hidden transition-all duration-200 ${
          isDarkMode ? "bg-gray-800" : "bg-gray-100"
        } ${isSelected ? "ring-4 ring-blue-500" : ""}`}
      >
        {primary.thumbnail_url ? (
          <AuthenticatedImage
            src={primary.thumbnail_url}
            alt={primary.original_filename}
            className="w-full h-auto object-cover"
            loading="lazy"
            width={primary.width}
            height={primary.height}
          />
        ) : (
          <div className="w-full aspect-square flex items-center justify-center">
            <div
              className={`inline-block animate-spin rounded-full h-6 w-6 border-b-2 ${
                isDarkMode ? "border-gray-400" : "border-gray-600"
              }`}
            ></div>
          </div>
        )}

        <div
          className={`absolute top-2 right-2 text-xs font-semibold px-2 py-1 rounded-full ${
            isDarkMode ? "bg-gray-900/80 text-white" : "bg-white/90 text-gray-900"
          }`}
        >
          {items.length}
        </div>

        <div
          className={`absolute bottom-2 left-2 text-xs px-2 py-1 rounded-full ${
            isDarkMode ? "bg-gray-900/70 text-gray-200" : "bg-white/80 text-gray-700"
          }`}
        >
          Similar
        </div>

        {showVideoBadge && primary.media_type === "video" && (
          <div className="absolute bottom-2 right-2 bg-black bg-opacity-70 text-white text-xs px-2 py-1 rounded flex items-center gap-1">
            <svg className="w-3 h-3 fill-current" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
            <span>{primary.duration ? formatDuration(primary.duration) : ""}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(DuplicateGroupCard)

function formatDuration(seconds) {
  if (!seconds) return "";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  }
  return `${minutes}:${secs.toString().padStart(2, "0")}`;
}
