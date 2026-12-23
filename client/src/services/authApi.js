import { requestJson } from './apiClient.js';

export async function loginUser({ email, password }) {
  return requestJson('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
}

export async function signupUser({ name, email, password }) {
  return requestJson('/auth/signup', {
    method: 'POST',
    body: { name, email, password },
  });
}
