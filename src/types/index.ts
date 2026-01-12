export interface HealthCheckResponse {
  status: 'ok' | 'error';
  timestamp: string;
  uptime: number;
}

export interface ServerConfig {
  port: number;
  corsOrigin: string[];
  nodeEnv: string;
}

export interface ParameterCodesResponse {
  section: string;
  data: unknown;
}
