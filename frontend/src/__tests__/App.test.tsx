import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import * as api from '../services/api'

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof api>()
  return {
    ...actual,
    fetchHealth: vi.fn(),
    fetchAnalytics: vi.fn(),
    fetchModels: vi.fn(),
    fetchSettings: vi.fn(),
    fetchJobs: vi.fn(),
    resetSettings: vi.fn(),
  }
})

const mockHealth = {
  status: 'ok',
  timestamp: '2026-12-02T12:00:00Z',
  app_name: 'Object Detection and Tracking System',
  version: '1.0.0',
  database_connected: true,
  inference_device: 'cpu',
  active_live_sessions: 0,
  model: { name: 'yolo26n.pt', exists: true, loaded: true, error: null },
  resources: {
    cpu_percent: 18.4,
    memory_used_gb: 6.2,
    memory_total_gb: 16.0,
    memory_percent: 38.8,
    disk_free_gb: 120.5,
    disk_total_gb: 256.0,
    disk_percent: 52.9,
  },
  logs: [
    {
      timestamp: '12:00:01',
      level: 'INFO',
      logger: 'main',
      message: 'INFERENCE ENGINE READY (YOLO26N.PT ON CPU)',
    },
  ],
}

const mockAnalytics = {
  summary: {
    total_sources_processed: 0,
    total_images_processed: 0,
    total_videos_processed: 0,
    total_objects_detected: 0,
    total_unique_tracked_objects: 0,
    avg_processing_fps: 0,
    avg_duration_seconds: 0,
    avg_inference_ms: 0,
    active_jobs: 0,
  },
  class_distribution: [],
  confidence_distribution: [
    { bucket: '0.00-0.25', count: 0 },
    { bucket: '0.25-0.50', count: 0 },
    { bucket: '0.50-0.75', count: 0 },
    { bucket: '0.75-1.00', count: 0 },
  ],
  trends_over_time: [],
  performance_timeline: [],
  video_summaries: [],
  recent_activity: [],
}

const mockModel = {
  name: 'yolo26n.pt',
  architecture: 'DetectionModel',
  file_location: 'models/yolo26n.pt',
  size_mb: 5.29,
  loaded: true,
  load_error: null,
  device: 'cpu',
  class_count: 2,
  classes: [
    { id: 0, name: 'person' },
    { id: 2, name: 'car' },
  ],
  available_models: [{ name: 'yolo26n.pt', size_mb: 5.29, active: true }],
}

const mockSettings = {
  default_confidence: 0.25,
  default_image_size: 640 as const,
  output_directory: 'data/outputs',
  output_video_format: 'mp4' as const,
  auto_save: true,
  show_boxes: true,
  show_labels: true,
  show_trails: true,
  allow_overwrite: false,
  default_tracker: 'bytetrack' as const,
  default_track_buffer: 30,
  default_match_thresh: 0.8,
}

describe('VisionTrack AI HUD Application', () => {
  beforeEach(() => {
    vi.mocked(api.fetchHealth).mockResolvedValue(mockHealth)
    vi.mocked(api.fetchAnalytics).mockResolvedValue(mockAnalytics)
    vi.mocked(api.fetchModels).mockResolvedValue(mockModel)
    vi.mocked(api.fetchSettings).mockResolvedValue(mockSettings)
    vi.mocked(api.fetchJobs).mockResolvedValue([])
    vi.mocked(api.resetSettings).mockResolvedValue(mockSettings)
  })

  it('renders left navbar, HUD Dashboard telemetry, and empty states without hardcoded identity', async () => {
    render(<App />)
    expect(await screen.findByText('VISIONTRACK')).toBeInTheDocument()
    expect(screen.queryByText(/N\. NAAOL/i)).not.toBeInTheDocument()
    expect(screen.getByText('DETECTION CORE')).toBeInTheDocument()
    expect(await screen.findByText('INFERENCE ENGINE READY (YOLO26N.PT ON CPU)')).toBeInTheDocument()
    expect(screen.getByText(/NO JOBS RECORDED YET/i)).toBeInTheDocument()
  })

  it('supports Video, Webcam, and Image modes in Detection Studio and handles camera error cleanly', async () => {
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        enumerateDevices: vi.fn().mockResolvedValue([]),
        getUserMedia: vi
          .fn()
          .mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError')),
      },
    })

    render(<App />)
    await screen.findByText('DETECTION CORE')

    await user.click(screen.getByRole('button', { name: /LAUNCH STUDIO/i }))
    expect(await screen.findByText('Object Detection | Live Canvas')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Video$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Webcam$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Image$/i })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Webcam$/i }))
    await user.click(screen.getByRole('button', { name: /Start Camera/i }))
    expect(await screen.findByText(/Camera permission denied/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Retry$/i })).toBeInTheDocument()
  })

  it('navigates top navbar sections and confirms Settings reset', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByText('DETECTION CORE')

    await user.click(screen.getByRole('button', { name: /Model Registry/i }))
    expect(await screen.findByText(/yolo26n\.pt \/ COCO-2/i)).toBeInTheDocument()
    expect(screen.getByText('person')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^History$/i }))
    expect(await screen.findByText(/NO PROCESSING RECORDS MATCH/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Settings$/i }))
    await user.click(screen.getByRole('button', { name: /RESET TO DEFAULTS/i }))
    expect(screen.getByText(/CONFIRM RESET TO DEFAULTS/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^CONFIRM$/i }))
    await waitFor(() => {
      expect(api.resetSettings).toHaveBeenCalledTimes(1)
    })

    await user.click(screen.getByRole('button', { name: /Tracking Analysis/i }))
    expect(await screen.findByRole('button', { name: /^Image$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Video Upload/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Live Camera/i })).toBeInTheDocument()
  })
})
