export type NavSection =
  | 'dashboard'
  | 'studio'
  | 'tracking'
  | 'analytics'
  | 'models'
  | 'settings'
  | 'history'

export type LiveMode = 'preview' | 'detection' | 'tracking'

export type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'ready'
  | 'paused'
  | 'error'

export type CameraPermission = 'prompt' | 'granted' | 'denied' | 'unavailable'

export interface LogEntry {
  timestamp: string
  level: string
  logger: string
  message: string
}

export interface HealthResponse {
  status: string
  timestamp: string
  app_name: string
  version: string
  database_connected: boolean
  inference_device: string
  active_live_sessions?: number
  model: {
    name: string
    exists: boolean
    loaded: boolean
    error: string | null
  }
  resources: {
    cpu_percent: number
    memory_used_gb: number
    memory_total_gb: number
    memory_percent: number
    disk_free_gb: number
    disk_total_gb?: number
    disk_percent?: number
  }
  logs: LogEntry[]
}

export interface ClassItem {
  id: number
  name: string
}

export interface AvailableModelItem {
  name: string
  size_mb: number
  active: boolean
}

export interface ModelInfoResponse {
  name: string
  architecture: string
  file_location: string
  size_mb: number
  loaded: boolean
  load_error: string | null
  device: string
  class_count: number
  classes: ClassItem[]
  available_models: AvailableModelItem[]
}

export interface AppSettings {
  default_confidence: number
  default_image_size: 320 | 480 | 640 | 800 | 960
  output_directory: string
  output_video_format: 'mp4' | 'avi'
  auto_save: boolean
  show_boxes: boolean
  show_labels: boolean
  show_trails: boolean
  allow_overwrite: boolean
  default_tracker: 'bytetrack'
  default_track_buffer: number
  default_match_thresh: number
  updated_at?: string
}

export interface DetectionItem {
  class_id: number
  class_name: string
  confidence: number
  bbox: [number, number, number, number]
  track_id: number | null
  frame_index?: number
}

export interface TrackSummary {
  track_id: number
  class_id: number
  class_name: string
  first_frame: number
  last_frame: number
  first_time_sec: number
  last_time_sec: number
  duration_sec: number
  observation_count: number
  avg_confidence: number
  status: string
  trail_length_px: number
}

export interface LiveFrameResult {
  type: 'frame_result'
  session_id: string
  frame_index: number
  mode: LiveMode
  inference_time_ms: number
  processing_fps: number
  frame_width: number
  frame_height: number
  detected_count: number
  unique_tracked_count: number
  active_tracks: number
  detections: DetectionItem[]
  trails: Record<string, Array<[number, number]>>
  tracks: TrackSummary[]
  recording: {
    active: boolean
    recorded_frames: number
  }
}

export interface LiveSessionSummary {
  job_id: string
  session_id: string
  processing_type: string
  processed_frames: number
  recorded_frames: number
  duration_seconds: number
  avg_processing_fps: number
  avg_inference_time_ms: number
  total_detections: number
  unique_tracked_count: number
}

export interface JobSummary {
  id: string
  input_filename: string
  media_type: 'image' | 'video'
  processing_type:
    | 'image_detection'
    | 'video_detection'
    | 'video_tracking'
    | 'live_camera_detection'
    | 'live_camera_tracking'
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled'
  created_at: string
  started_at: string | null
  completed_at: string | null
  duration_seconds: number | null
  total_frames: number
  processed_frames: number
  progress_percent: number
  processing_fps: number | null
  source_width: number | null
  source_height: number | null
  source_fps: number | null
  source_duration_sec: number | null
  file_size_bytes: number | null
  detection_count: number
  unique_tracked_count: number
  avg_confidence: number | null
  has_output_media: boolean
  has_output_json: boolean
  has_output_csv: boolean
  error_message: string | null
}

export interface JobDetail extends JobSummary {
  config: Record<string, unknown>
  summary: {
    class_counts?: Record<string, number>
    confidence_buckets?: Record<string, number>
    inference_time_ms?: number
    active_tracks?: number
    lost_tracks?: number
    completed_tracks?: number
    output_width?: number
    output_height?: number
  }
  detections: DetectionItem[]
  tracks: TrackSummary[]
  input_url: string | null
  output_media_url: string | null
  output_stream_url: string | null
}

export interface AnalyticsResponse {
  summary: {
    total_sources_processed: number
    total_images_processed: number
    total_videos_processed: number
    total_objects_detected: number
    total_unique_tracked_objects: number
    avg_processing_fps: number
    avg_duration_seconds: number
    avg_inference_ms: number
    active_jobs: number
  }
  class_distribution: Array<{ class_name: string; count: number }>
  confidence_distribution: Array<{ bucket: string; count: number }>
  trends_over_time: Array<{
    date: string
    detections: number
    tracked_objects: number
    jobs: number
  }>
  performance_timeline: Array<{
    job_id: string
    label: string
    filename: string
    detections: number
    tracked_objects: number
    processing_fps: number
    inference_ms: number
  }>
  video_summaries: Array<{
    job_id: string
    filename: string
    media_type?: string
    processing_type: string
    frames: number
    duration_seconds: number
    processing_fps: number
    detection_count: number
    unique_tracked_count: number
    avg_confidence: number | null
    class_counts?: Record<string, number>
    created_at: string
  }>
  recent_activity: Array<{
    id: string
    input_filename: string
    media_type: string
    processing_type: string
    status: string
    detection_count: number
    unique_tracked_count: number
    duration_seconds: number | null
    processing_fps: number | null
    created_at: string
  }>
}
