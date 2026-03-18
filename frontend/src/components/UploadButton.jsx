import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import api, { refreshTokenIfNeeded } from "../api";
import useThemeStore from "../store/themeStore";
import { useAuthStore } from "../store/authStore";
import useUploadStore from "../store/uploadStore";
import useProjectStore from "../store/projectStore";
import usePopup from "../hooks/usePopup.jsx";
import { HiUpload, HiFolder, HiX } from "react-icons/hi";

const CHUNK_SIZE = 10 * 1024 * 1024; // 10MB

export default function UploadButton() {
  const uploadStore = useUploadStore();
  const {
    uploading,
    overallProgress,
    totalFiles,
    completedFiles,
    setUploadState,
    resetUploadState,
  } = uploadStore;
  const [uploadMode, setUploadMode] = useState(null); // 'files' or 'folder'
  const [duplicatePrompt, setDuplicatePrompt] = useState(null);
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const cancelUploadRef = useRef(false); // Track if upload should be cancelled
  const isDarkMode = useThemeStore((state) => state.isDarkMode);
  const user = useAuthStore((state) => state.user);
  const selectedProjectId = useProjectStore((state) => state.selectedProjectId);
  const queryClient = useQueryClient();
  const { showAlert, popupDialog } = usePopup(isDarkMode);

  // Recover active upload sessions from localStorage on page load
  useEffect(() => {
    const activeSessions = uploadStore.activeSessions || []
    
    if (activeSessions.length > 0) {
      console.log(`[Upload Recovery] Found ${activeSessions.length} persisted upload session(s)`)
      
      // Check each session status with backend
      // Note: We can't resume uploads because File objects can't be serialized,
      // but we can check if sessions completed and clean up
      activeSessions.forEach(async (session) => {
        try {
          // Try to complete the session - if it's already complete, backend will return an error
          await api.post("/media/upload/complete/", {
            session_id: session.sessionId,
          })
          
          // If we get here, session was completed successfully
          console.log(`[Upload Recovery] Session ${session.sessionId} completed successfully`)
          uploadStore.removeUploadSession(session.sessionId)
        } catch (error) {
          if (error.response?.status === 400 && 
              (error.response?.data?.error?.includes('already completed') || 
               error.response?.data?.error?.includes('Upload already completed'))) {
            // Session was already completed
            console.log(`[Upload Recovery] Session ${session.sessionId} was already completed`)
            uploadStore.removeUploadSession(session.sessionId)
          } else {
            // Session is incomplete - upload was interrupted
            console.log(`[Upload Recovery] Session ${session.sessionId} was interrupted`)
            const sessionCount = activeSessions.length
            await showAlert(
              `Upload interrupted: ${sessionCount} file(s) including "${session.filename}" were not fully uploaded due to page refresh. Please re-upload the file(s).`
            )
            // Clear all interrupted sessions
            activeSessions.forEach(s => uploadStore.removeUploadSession(s.sessionId))
          }
        }
      })
    }
  }, [showAlert, uploadStore]) // Run when component mounts

  const handleFileSelect = async (e) => {
    try {
      const files = Array.from(e.target.files || []);
      
      if (files.length === 0) {
        // User cancelled or picker failed - reset upload state
        resetUploadState();
        // Reset input value to allow selecting the same file again
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
        return;
      }

      setUploadMode("files");
      await startUpload(files);
    } catch (error) {
      console.error("[UploadButton] Error in handleFileSelect:", error);
      await showAlert("Error selecting files: " + (error.message || "Unknown error"));
      // Reset upload state if it was set
      resetUploadState();
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleFolderSelect = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    // Filter to only images and videos
    const mediaFiles = files.filter((file) => {
      const type = file.type || "";
      return type.startsWith("image/") || type.startsWith("video/");
    });

    if (mediaFiles.length === 0) {
      await showAlert("No images or videos found in the selected folder");
      return;
    }

    setUploadMode("folder");
    await startUpload(mediaFiles);
  };

  const cancelUpload = () => {
    cancelUploadRef.current = true;
    resetUploadState();
    setDuplicatePrompt(null);
    setUploadMode(null);
    // Reset file inputs
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    if (folderInputRef.current) {
      folderInputRef.current.value = "";
    }
  };

  const startUpload = async (files) => {
    // Reset cancellation flag
    cancelUploadRef.current = false;
    
    // Validate files array
    if (!files || files.length === 0) {
      await showAlert("No files selected");
      return;
    }

    // Filter out invalid files
    const validFiles = files.filter(file => {
      if (!file || !file.name) {
        return false;
      }
      return true;
    });

    if (validFiles.length === 0) {
      await showAlert("No valid files to upload");
      return;
    }
    setUploadState({
      uploading: true,
      currentProgress: 0,
      overallProgress: 0,
      completedFiles: 0,
      totalFiles: validFiles.length,
      uploadingFile: null,
    });
    setDuplicatePrompt(null);

    let successCount = 0;
    let failCount = 0;
    const duplicateMediaIds = [];
    let duplicateAction = null; // Store the user's choice for duplicates

    // Ask user how to handle duplicates BEFORE uploading
    // This way we can pass the action to the backend during upload
    if (validFiles.length > 0) {
      // We'll prompt after first duplicate is detected, but store the preference
    }

    try {
      for (let i = 0; i < validFiles.length; i++) {
        // Check if upload was cancelled
        if (cancelUploadRef.current) {
          await showAlert("Upload cancelled");
          return;
        }

        const file = validFiles[i];
        setUploadState({ uploadingFile: file.name, currentProgress: 0 });

        try {
          await uploadFile(file, i + 1, validFiles.length, duplicateAction, (mediaId) => {
            if (mediaId) duplicateMediaIds.push(mediaId);
          });
          
          // Check again after file upload
          if (cancelUploadRef.current) {
            await showAlert("Upload cancelled");
            return;
          }
          
          successCount++;
        } catch (error) {
          // Don't show error if upload was cancelled
          if (cancelUploadRef.current) {
            return;
          }
          console.error(`Upload failed for ${file.name}:`, error);
          failCount++;
          // Continue with next file even if one fails
        }

        setUploadState({
          completedFiles: i + 1,
          overallProgress: ((i + 1) / validFiles.length) * 100,
        });
      }

      // Check if upload was cancelled before processing duplicates
      if (cancelUploadRef.current) {
        return;
      }

      // If duplicates were found and user hasn't chosen an action yet, prompt now
      if (duplicateMediaIds.length > 0 && !duplicateAction) {
        duplicateAction = await promptDuplicateSummary(duplicateMediaIds.length);
        
        // Check if cancelled during duplicate prompt
        if (cancelUploadRef.current) {
          return;
        }
        
        if (duplicateAction === "link") {
          await linkDuplicatesToAlbum(duplicateMediaIds);
          // Invalidate queries immediately after linking to refresh UI
          queryClient.invalidateQueries(["timeline"]);
          queryClient.invalidateQueries(["collections"]);
        }
      }

      // Don't show summary if upload was cancelled
      if (cancelUploadRef.current) {
        return;
      }

      // Show summary
      let summaryMessage = "";
      if (successCount > 0) {
        summaryMessage = `${successCount} file(s) uploaded successfully`;
      }
      if (duplicateMediaIds.length > 0) {
        const actionText = duplicateAction === "link" ? "linked to album" : "skipped";
        if (summaryMessage) {
          summaryMessage += `, ${duplicateMediaIds.length} similar file(s) ${actionText}`;
        } else {
          summaryMessage = `${duplicateMediaIds.length} similar file(s) ${actionText}`;
        }
      }
      if (failCount > 0) {
        if (summaryMessage) {
          summaryMessage += `, ${failCount} failed`;
        } else {
          summaryMessage = `${failCount} file(s) failed to upload`;
        }
      }
      
      if (summaryMessage) {
        await showAlert(summaryMessage);
      }

      // Invalidate queries to refresh timeline and collections
      queryClient.invalidateQueries(["timeline"]);
      queryClient.invalidateQueries(["collections"]);

      // Start polling for processed media (thumbnails might take a few seconds)
      startPollingForProcessedMedia();
    } catch (error) {
      // Don't show error if upload was cancelled
      if (cancelUploadRef.current) {
        return;
      }
      // Handle any unexpected errors
      console.error("Upload process error:", error);
      await showAlert("Upload failed: " + (error.message || "Unknown error"));
    } finally {
      // Always reset upload state, even if there was an error or cancellation
      if (!cancelUploadRef.current) {
        resetUploadState();
      }
      setDuplicatePrompt(null);
      cancelUploadRef.current = false; // Reset cancellation flag

      // Reset file inputs
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      if (folderInputRef.current) {
        folderInputRef.current.value = "";
      }
    }
  };

  const startPollingForProcessedMedia = () => {
    // Poll timeline every 2 seconds for up to 30 seconds to catch processed media
    let pollCount = 0;
    const maxPolls = 15; // 15 * 2 seconds = 30 seconds max

    const pollInterval = setInterval(() => {
      pollCount++;
      queryClient.invalidateQueries(["timeline"]);

      if (pollCount >= maxPolls) {
        clearInterval(pollInterval);
      }
    }, 2000); // Poll every 2 seconds
  };

  const uploadFile = async (file, fileNumber, totalFiles, duplicateAction, onDuplicate) => {
    // Check if upload was cancelled
    if (cancelUploadRef.current) {
      throw new Error("Upload cancelled");
    }

    // Proactively refresh token if needed before starting upload
    try {
      await refreshTokenIfNeeded();
    } catch (e) {
      // Ignore errors - will be caught by 401 handler if token is expired
    }

    // Create upload session
    let sessionResponse;
    try {
      const sessionData = {
        filename: file.name,
        file_size: file.size,
        chunk_size: CHUNK_SIZE,
      };
      if (selectedProjectId) {
        sessionData.project_id = selectedProjectId;
      }
      sessionResponse = await api.post("/media/upload/create-session/", sessionData);
    } catch (error) {
      if (error.response?.status === 401) {
        throw new Error("Session expired. Please refresh the page and try again.");
      }
      throw error;
    }

    const session = sessionResponse.data;
    const totalChunks = session.total_chunks;
    
    // Track upload session for persistence
    uploadStore.addUploadSession(session.session_id, file.name, file.size, totalChunks, 0)

    // Upload chunks
    for (let i = 0; i < totalChunks; i++) {
      // Check if upload was cancelled before each chunk
      if (cancelUploadRef.current) {
        throw new Error("Upload cancelled");
      }

      const start = i * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, file.size);
      const chunk = file.slice(start, end);

      const formData = new FormData();
      formData.append("session_id", session.session_id);
      formData.append("chunk_number", i);
      formData.append("chunk_data", chunk, file.name);

      try {
        await api.post("/media/upload/chunk/", formData, {
          headers: {
            "Content-Type": "multipart/form-data",
          },
        });
      } catch (error) {
        if (error.response?.status === 401) {
          throw new Error("Session expired during upload. Please refresh the page and try again.");
        }
        throw error;
      }

      // Update progress for current file
      const fileProgress = ((i + 1) / totalChunks) * 100;
      setUploadState({ currentProgress: fileProgress });
      
      // Update session progress in store
      uploadStore.updateUploadSession(session.session_id, i + 1)

      // Update overall progress
      const overall =
        ((fileNumber - 1) / totalFiles) * 100 + fileProgress / totalFiles;
      setUploadState({ overallProgress: overall });
    }

    // Complete upload (handle duplicates)
    try {
      await api.post("/media/upload/complete/", {
        session_id: session.session_id,
      });
    } catch (error) {
      const status = error?.response?.status;
      const data = error?.response?.data;
      if (status === 409 && data?.duplicate) {
        const mediaId = data?.media_file?.id;
        if (mediaId) onDuplicate?.(mediaId);
        
        // Use the duplicate action if provided, otherwise default to "skip"
        // If action is "link", the backend will add it to the album immediately
        const action = duplicateAction || "skip";
        
        const completeData = {
          session_id: session.session_id,
          duplicate_action: action,
        };
        if (selectedProjectId) {
          completeData.project_id = selectedProjectId;
        }
        await api.post("/media/upload/complete/", completeData);
        
        // Remove session from store (upload complete)
        uploadStore.removeUploadSession(session.session_id)
        return;
      }
      throw error;
    }
    
    // Remove session from store (upload complete)
    uploadStore.removeUploadSession(session.session_id)
  };

  const promptDuplicateSummary = (count) =>
    new Promise((resolve) => {
      setDuplicatePrompt({
        count,
        resolve,
      });
    });

  const linkDuplicatesToAlbum = async (mediaIds) => {
    const uniqueIds = Array.from(new Set(mediaIds));
    
    if (uniqueIds.length === 0) {
      return;
    }

    let userAlbum = null;
    try {
      const response = await api.get("/collections/default/");
      userAlbum = response.data;
    } catch (error) {
      const userAlbumName = user?.name || user?.phone_number || "User";
      const collectionsResponse = await api.get("/collections/");
      const collections = Array.isArray(collectionsResponse.data)
        ? collectionsResponse.data
        : [];

      userAlbum = collections.find(
        (c) => c.name === userAlbumName && c.created_by === user?.id
      );

      if (!userAlbum) {
        const created = await api.post("/collections/", {
          name: userAlbumName,
          description: `Personal album for ${userAlbumName} [default_user_album:${user?.id}]`,
        });
        userAlbum = created.data;
      }
    }

    if (userAlbum?.id) {
      try {
        await api.post(`/collections/${userAlbum.id}/add_media/`, {
          media_ids: uniqueIds,
        });
      } catch (error) {
        console.error("[UploadButton] Error adding media to album:", error);
        throw error;
      }
    }
  };

  const renderPortal = (children) => {
    if (typeof document === "undefined") return null;
    return createPortal(children, document.body);
  };

  return (
    <div className="flex items-center gap-2">
      {/* File Upload Input - Simplified for mobile compatibility */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*"
        onChange={handleFileSelect}
        onClick={(e) => {
          // Reset value to allow selecting the same file again
          e.target.value = null;
        }}
        className="hidden"
        id="file-upload"
      />

      {/* Folder Upload Input */}
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory=""
        directory=""
        multiple
        onChange={handleFolderSelect}
        className="hidden"
        id="folder-upload"
      />

      {/* Upload Buttons */}
      {!uploading ? (
        <>
          <label
            htmlFor="file-upload"
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all cursor-pointer bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white shadow-sm hover:shadow-md justify-center"
        onClick={(e) => {
          // Prevent any navigation or form submission
          e.preventDefault();
          e.stopPropagation();
          // Reset input value to allow selecting the same file again
          if (fileInputRef.current) {
            fileInputRef.current.value = null;
            // Manually trigger the click after a small delay to ensure it works
            setTimeout(() => {
              if (fileInputRef.current) {
                fileInputRef.current.click();
              }
            }, 0);
          }
        }}
          >
            <HiUpload className="w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0" />
            <span className="hidden sm:inline">Upload Files</span>
            <span className="sm:hidden">Upload</span>
          </label>
          <label
            htmlFor="folder-upload"
            className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-all cursor-pointer justify-center ${
              isDarkMode
                ? "bg-gray-700 hover:bg-gray-600 active:bg-gray-500 text-white"
                : "bg-gray-200 hover:bg-gray-300 active:bg-gray-400 text-gray-700"
            } shadow-sm hover:shadow-md`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <HiFolder className="w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0" />
            <span className="hidden sm:inline">Upload Folder</span>
            <span className="sm:hidden">Folder</span>
          </label>
        </>
      ) : (
        <>
          {renderPortal(
            <div
              className={`fixed z-[9999] flex items-center gap-2 rounded-full px-3 py-2 shadow-lg ${
                isDarkMode ? "bg-gray-800 text-white" : "bg-white text-gray-900"
              } border ${
                isDarkMode ? "border-gray-700" : "border-gray-200"
              }`}
              style={{
                top: "calc(env(safe-area-inset-top, 0px) + 64px)",
                right: "calc(env(safe-area-inset-right, 0px) + 12px)",
              }}
            >
              <div className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600 flex-shrink-0"></div>
              <div className="text-xs font-medium whitespace-nowrap">
                {`${completedFiles}/${totalFiles} • ${Math.round(
                  overallProgress
                )}%`}
              </div>
              <button
                onClick={cancelUpload}
                className={`ml-2 p-1 rounded-full hover:bg-opacity-20 hover:bg-red-500 transition-colors ${
                  isDarkMode ? "hover:bg-red-500/20" : "hover:bg-red-500/10"
                }`}
                title="Cancel upload"
              >
                <HiX className="w-4 h-4" />
              </button>
            </div>
          )}
        </>
      )}

      {duplicatePrompt &&
        renderPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4">
            <div
              className={`w-full max-w-md rounded-xl p-5 shadow-xl ${
                isDarkMode ? "bg-gray-900 text-white" : "bg-white text-gray-900"
              }`}
            >
              <div className="text-sm font-semibold mb-2">
                Similar file detected
              </div>
              <div className="text-sm mb-4">
                {duplicatePrompt.count} similar{" "}
                {duplicatePrompt.count === 1 ? "file" : "files"} found. How
                should we handle similar files for this upload?
              </div>
              <div className="flex items-center gap-2">
                <button
                  className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${
                    isDarkMode
                      ? "bg-gray-700 hover:bg-gray-600 text-white"
                      : "bg-gray-200 hover:bg-gray-300 text-gray-800"
                  }`}
                  onClick={() => {
                    duplicatePrompt.resolve("link");
                    setDuplicatePrompt(null);
                  }}
                >
                  Upload All
                </button>
                <button
                  className="flex-1 rounded-lg px-3 py-2 text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white"
                  onClick={() => {
                    duplicatePrompt.resolve("skip");
                    setDuplicatePrompt(null);
                  }}
                >
                  Upload Without Similar
                </button>
              </div>
              <div
                className={`mt-3 text-xs ${
                  isDarkMode ? "text-gray-400" : "text-gray-500"
                }`}
              >
                Upload All includes similar files in your album; Upload Without
                Similar skips them.
              </div>
            </div>
          </div>
        )}
      {popupDialog}
    </div>
  );
}
