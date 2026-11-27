import * as axios from 'axios';
import { API_BASE_URL } from '@/config/env';

/** Public visitor transport: deliberately has no bearer or session interceptor. */
export const publicInteractionClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});
