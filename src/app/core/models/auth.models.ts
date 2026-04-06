export interface RegisterRequest {
  name: string;
  mobileNumber: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  accessToken?: string;
  token?: string;
  tokenType?: string;
  expiresIn?: number;
  email?: string;
  name?: string;
  message?: string;
}

export interface User {
  email: string;
  role: string;
  name: string;
}
