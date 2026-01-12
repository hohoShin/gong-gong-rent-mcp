import { config } from 'dotenv';
import { ServerConfig } from './types';

// Load environment variables
config();

export const serverConfig: ServerConfig = {
  port: parseInt(process.env.PORT || '3004', 10),
  corsOrigin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3000'],
  nodeEnv: process.env.NODE_ENV || 'development',
  dataGoApiKey: process.env.DATA_GO_API_KEY || '',
};

export const isDevelopment = serverConfig.nodeEnv === 'development';
export const isProduction = serverConfig.nodeEnv === 'production';
