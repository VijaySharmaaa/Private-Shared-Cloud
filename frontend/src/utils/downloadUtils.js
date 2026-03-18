import api, { refreshTokenIfNeeded } from '../api'
import useDownloadStore from '../store/downloadStore'

// Helper: wait for async ZIP job and then download file
export async function waitForJobAndDownload(jobId, filename, showAlert) {
  const downloadStore = useDownloadStore.getState()
  
  // Check if already polling this job (prevent duplicate polling after page refresh)
  if (downloadStore.isPolling(jobId)) {
    console.log(`[Download] Job ${jobId} is already being polled, skipping duplicate`)
    return
  }
  
  downloadStore.setPolling(jobId, true)
  downloadStore.addDownloadJob(jobId, filename)
  
  const maxAttempts = 120 // e.g. up to 4 minutes if interval = 2s
  const intervalMs = 2000

  try {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      let statusResp
      try {
        statusResp = await api.get(`/media/files/download-status/${jobId}/`)
      } catch (error) {
        console.error('[Download] Failed to check download status:', error)
        
        // Handle network errors
        if (!error.response) {
          // Network error (connection refused, timeout, etc.)
          const errorMsg = error.message || 'Network error'
          if (showAlert) {
            await showAlert(`Download failed: ${errorMsg}. Please check if the backend server is running.`)
          }
          return
        }
        
        if (showAlert) {
          await showAlert('Download status check failed: ' + (error.response?.data?.error || error.message))
        }
        return
      }

      const data = statusResp.data

      // Update progress in store - always update if any of these values are present
      // Backend always returns total_files and processed_files (may be 0 initially)
      downloadStore.updateJobProgress(
        jobId, 
        data.total_files, 
        data.processed_files,
        data.zip_file_size || data.total_size,
        data.parts || null
      )
      
      // Debug logging
      if (data.parts) {
        console.log(`[Download] Job ${jobId}: ${data.part_count} parts, ${data.processed_files || 0}/${data.total_files || 0} files, status: "${data.status}"`)
      } else {
        console.log(`[Download] Job ${jobId}: ${data.processed_files || 0}/${data.total_files || 0} files, status: "${data.status}"`)
      }

      if (data.status === 'complete') {
        console.log(`[Download] Job ${jobId} is complete! Starting download...`)
        
        // Check if job has multiple parts
        if (data.parts && data.parts.length > 0) {
          // Download multiple parts
          const currentProgress = downloadStore.getJobProgress(jobId)
          const downloadedParts = currentProgress?.downloadedParts || []
          
          for (const part of data.parts) {
            // Skip if already downloaded (resume capability)
            if (downloadedParts.includes(part.part_index)) {
              console.log(`[Download] Part ${part.part_index + 1} already downloaded, skipping`)
              continue
            }
            
            try {
              // Determine part filename - if filename contains project name, use Part format
              let partFilename
              if (filename.includes('_Part')) {
                // Already has Part format, replace the part number
                partFilename = filename.replace(/_Part\d+\.zip$/, `_Part${part.part_index + 1}.zip`)
              } else {
                // Add Part format
                const baseName = filename.replace('.zip', '')
                partFilename = `${baseName}_Part${part.part_index + 1}.zip`
              }
              console.log(`[Download] Fetching ZIP part ${part.part_index + 1} from /media/files/download-job/${jobId}/?part=${part.part_index}`)
              
              const fileResp = await api.get(`/media/files/download-job/${jobId}/?part=${part.part_index}`, {
                responseType: 'blob',
              })
              
              console.log(`[Download] ZIP part ${part.part_index + 1} received, size: ${fileResp.data.size} bytes`)
              
              const blobUrl = window.URL.createObjectURL(new Blob([fileResp.data]))
              const link = document.createElement('a')
              link.href = blobUrl
              link.setAttribute('download', partFilename)
              document.body.appendChild(link)
              console.log(`[Download] Triggering download for ${partFilename}`)
              link.click()
              link.remove()
              window.URL.revokeObjectURL(blobUrl)
              
              // Mark part as downloaded (resume capability)
              downloadStore.markPartDownloaded(jobId, part.part_index)
              console.log(`[Download] Part ${part.part_index + 1} download completed`)
              
              // Small delay between downloads to avoid overwhelming the browser
              if (part.part_index < data.parts.length - 1) {
                await new Promise((resolve) => setTimeout(resolve, 500))
              }
            } catch (error) {
              console.error(`[Download] Download part ${part.part_index + 1} failed:`, error)
              
              // Handle network errors - don't fail completely, allow resume
              if (!error.response) {
                const errorMsg = error.message || 'Network error'
                if (showAlert) {
                  await showAlert(`Download part ${part.part_index + 1} failed: ${errorMsg}. You can resume the download later.`)
                }
                // Don't return - allow other parts to download
              } else {
                if (showAlert) {
                  await showAlert(`Download part ${part.part_index + 1} failed: ` + (error.response?.data?.error || error.message))
                }
              }
              // Continue with next part even if this one failed
            }
          }
        } else {
          // Single ZIP file (backward compatible)
          try {
            console.log(`[Download] Fetching ZIP file from /media/files/download-job/${jobId}/`)
            const fileResp = await api.get(`/media/files/download-job/${jobId}/`, {
              responseType: 'blob',
            })
            console.log(`[Download] ZIP file received, size: ${fileResp.data.size} bytes`)
            const blobUrl = window.URL.createObjectURL(new Blob([fileResp.data]))
            const link = document.createElement('a')
            link.href = blobUrl
            link.setAttribute('download', filename)
            document.body.appendChild(link)
            console.log(`[Download] Triggering download for ${filename}`)
            link.click()
            link.remove()
            window.URL.revokeObjectURL(blobUrl)
            console.log(`[Download] Download completed for ${filename}`)
          } catch (error) {
            console.error('[Download] Download file failed:', error)
            console.error('[Download] Error details:', error.response?.data || error.message)
            
            // Handle network errors
            if (!error.response) {
              // Network error (connection refused, timeout, etc.)
              const errorMsg = error.message || 'Network error'
              if (showAlert) {
                await showAlert(`Download failed: ${errorMsg}. Please check if the backend server is running and try again.`)
              }
            } else {
              if (showAlert) {
                await showAlert('Download failed: ' + (error.response?.data?.error || error.message))
              }
            }
          }
        }
        // Job will be removed in finally block
        return
      }

      if (data.status === 'failed') {
        console.log(`[Download] Job ${jobId} failed: ${data.error || 'Unknown error'}`)
        if (showAlert) {
          await showAlert('Download failed: ' + (data.error || 'Unknown error'))
        }
        // Job will be removed in finally block
        return
      }

      // Still processing – wait and poll again
      // Don't poll if screen is off (document.hidden) to save battery
      if (!document.hidden) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs))
      } else {
        // If screen is off, wait longer before checking again
        await new Promise((resolve) => setTimeout(resolve, intervalMs * 5))
      }
    }

    if (showAlert) {
      await showAlert('Download is taking too long. Please try again later.')
    }
    // Job will be removed in finally block
  } finally {
    // Always remove job ID and stop polling when done (completed, failed, or timed out)
    console.log(`[Download] Cleaning up job ${jobId}`)
    downloadStore.setPolling(jobId, false)
    downloadStore.removeDownloadJob(jobId)
  }
}

/**
 * Download all photos and videos in a single ZIP file using async job
 * ZIP contains Photos/ and Videos/ folders with duplicates organized into subfolders
 * @param {Function} showAlert - Optional alert function for error handling
 * @param {string|null} projectId - Optional project ID to filter downloads
 * @param {string|null} projectName - Optional project name for filename
 * @returns {Promise<void>}
 */
export async function downloadAllMediaSeparated(showAlert = null, projectId = null, projectName = null) {
  const downloadStore = useDownloadStore.getState()
  
  try {
    // Set downloading state
    downloadStore.setDownloadState({ downloadingAll: true })
    
    console.log('[Download] Starting download all media (single ZIP)...')
    // Proactively refresh token if needed before starting download
    await refreshTokenIfNeeded()

    // Start async job for all media (photos and videos in one ZIP)
    let downloadJob
    try {
      console.log('[Download] Requesting download all job...')
      const params = {}
      if (projectId) {
        params.project_id = projectId
      }
      downloadJob = await api.get('/media/files/download-all/', { params })
      console.log('[Download] Download job response:', downloadJob.data)
    } catch (error) {
      console.error('[Download] Download job request failed:', error)
      
      // Handle network errors
      if (!error.response) {
        throw new Error('Network error: Unable to connect to server. Please check if the backend server is running.')
      }
      
      if (error.response?.status === 401) {
        throw new Error('Session expired. Please refresh the page and try again.')
      }
      throw error
    }

    const jobId = downloadJob.data?.job_id
    if (!jobId) {
      console.error('[Download] No job_id in response:', downloadJob.data)
      throw new Error('Failed to start download job. No job_id received.')
    }
    console.log('[Download] Download job ID:', jobId)

    // Determine filename based on project name
    let filename = 'all_media.zip'
    if (projectName) {
      const safeProjectName = projectName.replace(/[^a-z0-9]/gi, '_')
      filename = `${safeProjectName}.zip`
    }

    // Wait for ZIP and download (contains both photos and videos)
    await waitForJobAndDownload(jobId, filename, showAlert)
  } catch (error) {
    console.error('[Download] Download all failed:', error)
    
    // Handle network errors
    let errorMessage
    if (!error.response) {
      // Network error (connection refused, timeout, etc.)
      errorMessage = (error.message || 'Network error') + '. Please check if the backend server is running.'
    } else {
      errorMessage = error.response?.data?.error || error.message
    }
    
    if (showAlert) {
      await showAlert('Download failed: ' + errorMessage)
    } else {
      // Fallback if no alert function provided
      alert('Download failed: ' + errorMessage)
    }
  } finally {
    // Always reset downloading state
    downloadStore.setDownloadState({ downloadingAll: false })
  }
}

/**
 * Download media files separated into photos and videos
 * @param {Array} mediaFiles - Array of media file objects with id and media_type
 * @param {string} baseName - Base name for the ZIP files (e.g., "John_Doe")
 * @param {Function} showAlert - Optional alert function for error handling
 * @returns {Promise<void>}
 */
export async function downloadMediaSeparated(mediaFiles, baseName = 'download', showAlert = null) {
  const downloadStore = useDownloadStore.getState()
  
  if (!mediaFiles || mediaFiles.length === 0) {
    if (showAlert) {
      await showAlert('No media files to download')
    }
    return
  }

  const photos = mediaFiles.filter(m => m.media_type === 'image')
  const videos = mediaFiles.filter(m => m.media_type === 'video')
  const safeName = baseName.replace(/[^a-z0-9]/gi, '_')

  try {
    // Set downloading state
    downloadStore.setDownloadState({ downloading: true })
    
    // Proactively refresh token if needed before starting download
    await refreshTokenIfNeeded()

    // Download photos
    if (photos.length > 0) {
      const photoIds = photos.map(m => m.id)
      let photoResponse
      try {
        photoResponse = await api.post('/media/files/download/', { media_ids: photoIds }, {
          responseType: 'blob',
        })
      } catch (error) {
        if (error.response?.status === 401) {
          throw new Error('Session expired. Please refresh the page and try again.')
        }
        throw error
      }
      const photoUrl = window.URL.createObjectURL(new Blob([photoResponse.data]))
      const photoLink = document.createElement('a')
      photoLink.href = photoUrl
      photoLink.setAttribute('download', `${safeName}_photos.zip`)
      document.body.appendChild(photoLink)
      photoLink.click()
      photoLink.remove()
      window.URL.revokeObjectURL(photoUrl)
    }

    // Small delay to allow first download to start
    if (photos.length > 0 && videos.length > 0) {
      await new Promise(resolve => setTimeout(resolve, 500))
    }

    // Download videos
    if (videos.length > 0) {
      const videoIds = videos.map(m => m.id)
      let videoResponse
      try {
        videoResponse = await api.post('/media/files/download/', { media_ids: videoIds }, {
          responseType: 'blob',
        })
      } catch (error) {
        if (error.response?.status === 401) {
          throw new Error('Session expired. Please refresh the page and try again.')
        }
        throw error
      }
      const videoUrl = window.URL.createObjectURL(new Blob([videoResponse.data]))
      const videoLink = document.createElement('a')
      videoLink.href = videoUrl
      videoLink.setAttribute('download', `${safeName}_videos.zip`)
      document.body.appendChild(videoLink)
      videoLink.click()
      videoLink.remove()
      window.URL.revokeObjectURL(videoUrl)
    }

    if (photos.length === 0 && videos.length === 0 && showAlert) {
      await showAlert('No media files to download')
    }
  } catch (error) {
    console.error('Download failed:', error)
    
    // Handle network errors
    let errorMessage
    if (!error.response) {
      // Network error (connection refused, timeout, etc.)
      errorMessage = (error.message || 'Network error') + '. Please check if the backend server is running.'
    } else {
      errorMessage = error.response?.data?.error || error.message
    }
    
    if (showAlert) {
      await showAlert('Download failed: ' + errorMessage)
    }
  } finally {
    // Always reset downloading state
    downloadStore.setDownloadState({ downloading: false })
  }
}

