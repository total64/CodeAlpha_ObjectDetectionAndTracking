import axios from 'axios'
import type {
  AnalyticsResponse,
  AppSettings,
  HealthResponse,
  JobDetail,
  JobSummary,
  ModelInfoResponse,
} from '../types/api'

export const api = axios.create({
  baseURL: '/api/v1',
  timeout: 60000,
})

export function extractApiError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const detail = (err.response?.data as { detail?: string } | undefined)?.detail
    if (detail) return detail
    if (err.code === 'ECONNABORTED') return 'Request timed out while waiting for backend.'
    if (!err.response) return 'Cannot reach backend API server. Verify it is running on port 8000.'
    return `API error (${err.response.status}): ${err.message}`
  }
  if (err instanceof Error) return err.message
  return 'Unexpected error occurred.'
}

export async function fetchHealth(): Promise<HealthResponse> {
  const { data } = await api.get<HealthResponse>('/health')
  return data
}

export async function fetchModels(): Promise<ModelInfoResponse> {
  const { data } = await api.get<ModelInfoResponse>('/models')
  return data
}

export async function loadModelByName(modelName: string): Promise<ModelInfoResponse> {
  const { data } = await api.post<ModelInfoResponse>('/models/load', { model_name: modelName })
  return data
}

export async function fetchSettings(): Promise<AppSettings> {
  const { data } = await api.get<AppSettings>('/settings')
  return data
}

export async function updateSettings(payload: AppSettings): Promise<AppSettings> {
  const { data } = await api.put<AppSettings>('/settings', payload)
  return data
}

export async function resetSettings(): Promise<AppSettings> {
  const { data } = await api.post<AppSettings>('/settings/reset')
  return data
}

export async function fetchAnalytics(params?: {
  days?: number
  job_id?: string
}): Promise<AnalyticsResponse> {
  const { data } = await api.get<AnalyticsResponse>('/analytics', { params })
  return data
}

export async function fetchJobs(params?: {
  media_type?: string
  processing_type?: string
  status?: string
  search?: string
}): Promise<JobSummary[]> {
  const { data } = await api.get<JobSummary[]>('/jobs', { params })
  return data
}

export async function fetchJobDetail(jobId: string): Promise<JobDetail> {
  const { data } = await api.get<JobDetail>(`/jobs/${jobId}`)
  return data
}

export async function cancelJob(jobId: string): Promise<JobSummary> {
  const { data } = await api.post<JobSummary>(`/jobs/${jobId}/cancel`)
  return data
}

export async function deleteJob(jobId: string): Promise<void> {
  await api.delete(`/jobs/${jobId}`)
}

export async function runImageDetection(formData: FormData): Promise<JobDetail> {
  const { data } = await api.post<JobDetail>('/detect/image', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export async function runVideoDetection(formData: FormData): Promise<JobSummary> {
  const { data } = await api.post<JobSummary>('/detect/video', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export async function runVideoTracking(formData: FormData): Promise<JobSummary> {
  const { data } = await api.post<JobSummary>('/track/video', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export function getExportUrl(
  jobId: string,
  kind: 'media' | 'input' | 'json' | 'csv'
): string {
  return `/api/v1/exports/jobs/${jobId}/${kind}`
}

export function getFrameUrl(jobId: string, frameIndex: number): string {
  return `/api/v1/media/jobs/${jobId}/frames/${frameIndex}`
}
