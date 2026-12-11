import axios from 'axios'

const apiBaseUrl = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '')

const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('dukaansathi_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !error.config?.url?.includes('/auth/login')) {
      localStorage.removeItem('dukaansathi_token')
      localStorage.removeItem('dukaansathi_user')
      window.dispatchEvent(new Event('dukaansathi:unauthorized'))
    }
    return Promise.reject(error)
  },
)

export const getErrorMessage = (error) =>
  error.response?.data?.detail ||
  (error.code === 'ECONNABORTED'
    ? 'The server took too long to respond.'
    : error.message === 'Network Error'
    ? 'Cannot reach the API. Verify VITE_API_URL and that the backend service is running.'
    : 'Something went wrong. Please try again.')

export default api
