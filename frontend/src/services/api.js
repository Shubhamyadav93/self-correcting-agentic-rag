import axios from 'axios';

const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');

const FIELD_LABELS = {
  full_name: 'Full name',
  email: 'Email',
  password: 'Password',
  role: 'Role',
  age: 'Age',
  phone: 'Mobile number',
  specialty: 'Medical specialty',
  qualifications: 'Qualifications',
  registration_number: 'Registration number',
  hospital_affiliation: 'Hospital affiliation',
  experience_years: 'Experience years',
  consultation_fee: 'Consultation fee',
};

const formatValidationLocation = (loc) => {
  if (!Array.isArray(loc)) return '';
  const parts = loc
    .filter((segment) => segment !== 'body' && segment !== 'query' && segment !== 'path' && segment !== 'header')
    .map((segment) => {
      const key = String(segment);
      if (FIELD_LABELS[key]) return FIELD_LABELS[key];
      const cleaned = key.replace(/_/g, ' ').trim();
      return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : '';
    })
    .filter(Boolean);
  return parts.join(' ');
};

const formatErrorEntry = (entry, allowJsonFallback = true) => {
  if (typeof entry === 'string') return entry.trim();
  if (!entry || typeof entry !== 'object') return entry != null ? String(entry) : '';

  const rawMsg =
    typeof entry.msg === 'string'
      ? entry.msg.trim()
      : typeof entry.message === 'string'
        ? entry.message.trim()
        : typeof entry.detail === 'string'
          ? entry.detail.trim()
          : typeof entry.error === 'string'
            ? entry.error.trim()
            : '';

  if (rawMsg) {
    const fieldLabel = formatValidationLocation(entry.loc);
    if (fieldLabel && !rawMsg.toLowerCase().startsWith(fieldLabel.toLowerCase())) {
      return `${fieldLabel}: ${rawMsg}`;
    }
    return rawMsg;
  }

  if (!allowJsonFallback) return '';

  try {
    return JSON.stringify(entry);
  } catch {
    return 'Invalid request payload.';
  }
};

/**
 * Converts FastAPI/Pydantic (string, array of validation error objects, or nested object)
 * and network/Axios errors into a guaranteed plain string safe for React rendering.
 */
export const formatApiError = (error, fallbackMessage = 'Request failed. Please try again.') => {
  if (!error) return fallbackMessage;
  if (typeof error === 'string') return error.trim() || fallbackMessage;

  const responseData = error?.response?.data;
  if (typeof responseData === 'string' && responseData.trim() && !responseData.trim().startsWith('<')) {
    return responseData.trim();
  }

  const rawDetail =
    responseData && typeof responseData === 'object' ? responseData.detail : undefined;

  if (typeof rawDetail === 'string' && rawDetail.trim()) {
    return rawDetail.trim();
  }

  if (Array.isArray(rawDetail)) {
    const messages = rawDetail
      .map((item) => formatErrorEntry(item))
      .filter(Boolean);
    const uniqueMessages = [...new Set(messages)];
    if (uniqueMessages.length > 0) {
      return uniqueMessages.join(' • ');
    }
  } else if (rawDetail && typeof rawDetail === 'object') {
    const formatted = formatErrorEntry(rawDetail);
    if (formatted) return formatted;
  }

  if (Array.isArray(error)) {
    const messages = error.map((item) => formatErrorEntry(item)).filter(Boolean);
    if (messages.length > 0) return [...new Set(messages)].join(' • ');
  }

  if (responseData && typeof responseData === 'object') {
    const altMsg = formatErrorEntry(responseData, false);
    if (altMsg) return altMsg;
  }

  if (typeof error?.userMessage === 'string' && error.userMessage.trim()) {
    return error.userMessage.trim();
  }

  if (typeof error?.message === 'string' && error.message.trim()) {
    return error.message.trim();
  }

  return fallbackMessage;
};

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 60000,
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const readableMessage = formatApiError(error);
    if (error && typeof error === 'object') {
      error.userMessage = readableMessage;
      const data = error.response?.data;
      if (data && typeof data === 'object' && data.detail !== undefined && typeof data.detail !== 'string') {
        data.rawDetail = data.detail;
        data.detail = readableMessage;
      }
    }
    return Promise.reject(error);
  }
);

export const checkBackendHealth = async () => {
  const response = await apiClient.get('/health');
  return response.data;
};

export const sendClinicalQuery = async (question) => {
  const response = await apiClient.post('/api/chat', {
    question: question.trim(),
  });
  return response.data;
};

export const uploadMedicalPdf = async (file) => {
  const formData = new FormData();
  formData.append('file', file);

  const response = await apiClient.post('/api/ingest', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return response.data;
};

export const getTriageRecommendations = async ({ query, answer, citations }) => {
  const response = await apiClient.post('/api/triage/recommend', {
    query: (query || '').trim(),
    answer: answer || '',
    citations: citations || [],
  });
  return response.data;
};

export const getDoctors = async (specialty) => {
  const params = specialty ? { specialty } : {};
  const response = await apiClient.get('/api/doctors', { params });
  return response.data;
};

export const getDoctorSlots = async (doctorId, date) => {
  const response = await apiClient.get(`/api/doctors/${doctorId}/slots`, {
    params: { date },
  });
  return response.data;
};

export const bookAppointment = async (appointmentData) => {
  const response = await apiClient.post('/api/appointments', appointmentData);
  return response.data;
};

export const getAppointments = async (filter) => {
  let params = {};
  if (typeof filter === 'number') {
    params.doctor_id = filter;
  } else if (filter && typeof filter === 'object') {
    if (filter.doctor_id) params.doctor_id = filter.doctor_id;
    if (filter.patient_email) params.patient_email = filter.patient_email;
  }
  const response = await apiClient.get('/api/appointments', { params });
  return response.data;
};

export const registerDoctor = async (doctorData) => {
  const response = await apiClient.post('/api/doctors/register', doctorData);
  return response.data;
};

export const savePrescription = async (bookingCode, { doctor_notes, status = 'COMPLETED' }) => {
  const response = await apiClient.patch(`/api/appointments/${bookingCode}/prescription`, {
    doctor_notes,
    status,
  });
  return response.data;
};

export const loginUser = async ({ email, password, role }) => {
  const response = await apiClient.post('/api/auth/login', {
    email: email.trim(),
    password,
    role,
  });
  return response.data;
};

export const registerUser = async (userData) => {
  const response = await apiClient.post('/api/auth/register', userData);
  return response.data;
};

export const updateDoctorProfile = async (doctorId, profileData) => {
  const response = await apiClient.patch(`/api/doctors/${doctorId}/profile`, profileData);
  return response.data;
};

export default apiClient;
