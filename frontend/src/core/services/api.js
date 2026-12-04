/**
 * API Service
 * Axios instance with auth interceptors for communicating with the backend.
 */

import axios from 'axios';
import { isDemoRequest, demoAdapter } from '../demo/submissions';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true, // Send cookies with every request
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor — attach the festival (X-Event-Id, the one festival header) and auth token.
// A request that names its own festival keeps it.
api.interceptors.request.use((config) => {
  const editionId = localStorage.getItem('currentEditionId') || localStorage.getItem('currentFestivalId');
  if (editionId && !config.headers['X-Event-Id']) {
    config.headers['X-Event-Id'] = editionId;
  }
  const token = localStorage.getItem('authToken');
  if (token) {
    config.headers['Authorization'] = `Bearer ${token}`;
  }
  // Demo festivals (ADR 0011): Submissions / Reviews / Flags calls are answered in the browser, never the database
  if (isDemoRequest(config)) {
    config.adapter = demoAdapter;
  }
  return config;
});

// Response interceptor — handle auth errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      // Session expired or invalid — redirect to login
      localStorage.removeItem('currentFestivalId');
      localStorage.removeItem('authToken');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
