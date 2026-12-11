import { createContext, useContext, useEffect, useState } from 'react'
import api from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('dukaansathi_user'))
    } catch {
      return null
    }
  })
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('dukaansathi_token')))

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null)
      setLoading(false)
    }
    window.addEventListener('dukaansathi:unauthorized', onUnauthorized)
    const token = localStorage.getItem('dukaansathi_token')
    if (token) {
      api
        .get('/api/auth/me')
        .then(({ data }) => {
          setUser(data)
          localStorage.setItem('dukaansathi_user', JSON.stringify(data))
        })
        .catch(() => {
          localStorage.removeItem('dukaansathi_token')
          localStorage.removeItem('dukaansathi_user')
          setUser(null)
        })
        .finally(() => setLoading(false))
    }
    return () => window.removeEventListener('dukaansathi:unauthorized', onUnauthorized)
  }, [])

  const acceptSession = (data) => {
    localStorage.setItem('dukaansathi_token', data.access_token)
    localStorage.setItem('dukaansathi_user', JSON.stringify(data.user))
    setUser(data.user)
  }

  const updateUserSession = (updatedUser) => {
    localStorage.setItem('dukaansathi_user', JSON.stringify(updatedUser))
    setUser(updatedUser)
  }

  const login = async (credentials) => {
    const { data } = await api.post('/api/auth/login', credentials)
    acceptSession(data)
    return data.user
  }

  const register = async (details) => {
    const { data } = await api.post('/api/auth/register', details)
    acceptSession(data)
    return data.user
  }

  const logout = () => {
    localStorage.removeItem('dukaansathi_token')
    localStorage.removeItem('dukaansathi_user')
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, updateUserSession }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
