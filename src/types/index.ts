export interface HealthCheckResponse {
  status: 'ok' | 'error';
  timestamp: string;
  uptime: number;
}

export interface ServerConfig {
  port: number;
  corsOrigin: string[];
  nodeEnv: string;
  dataGoApiKey: string;
}
