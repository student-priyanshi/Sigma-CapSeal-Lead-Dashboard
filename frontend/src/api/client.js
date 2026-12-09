
import axios from 'axios';

// Production backend hosted on Render
const DEFAULT_API_URL =
  'https://sigma-capseal-lead-dashboard.onrender.com/api';

// Use Vercel environment variable if configured.
// Otherwise, use the Render production backend.
const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();

const API_BASE_URL = (
  configuredApiUrl || DEFAULT_API_URL
).replace(/\/+$/, '');

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attach authentication token to every API request.
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('sigma_token');

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Handle expired or invalid authentication.
apiClient.interceptors.response.use(
  (response) => response,

  (error) => {
    if (error.response?.status === 401) {
      const path = window.location.pathname;

      if (path !== '/login') {
        localStorage.removeItem('sigma_token');
        localStorage.removeItem('sigma_user');

        window.location.href = '/login';
      }
    }

    return Promise.reject(error);
  }
);

// Download authenticated files.
export async function downloadAuthenticatedFile(url, filename) {
  const response = await apiClient.get(url, {
    responseType: 'blob',
  });

  const blobUrl = window.URL.createObjectURL(
    new Blob([response.data])
  );

  const link = document.createElement('a');

  link.href = blobUrl;
  link.setAttribute('download', filename);

  document.body.appendChild(link);
  link.click();
  link.remove();

  window.URL.revokeObjectURL(blobUrl);
}
