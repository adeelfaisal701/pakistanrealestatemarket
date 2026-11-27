import * as axios from 'axios';
import { API_BASE_URL } from '@/config/env';

/** Public promotion transport: deliberately has no bearer-token interceptor. */
export const publicPromotionClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});
