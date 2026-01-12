import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { serverConfig, isDevelopment } from './config';
import { errorHandler } from './middleware/errorHandler';
import healthRouter from './routes/health';
import mcpRouter from './routes/mcp';

export const createApp = (): Express => {
  const app = express();

  // Security middleware
  app.use(helmet());

  // CORS configuration
  app.use(
    cors({
      origin: serverConfig.corsOrigin,
      credentials: true,
    })
  );

  // Request parsing
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Logging
  if (isDevelopment) {
    app.use(morgan('dev'));
  } else {
    app.use(morgan('combined'));
  }

  // Routes
  app.use('/health', healthRouter);
  app.use('/api/mcp', mcpRouter);

  // Root endpoint
  app.get('/', (req, res) => {
    res.json({
      name: 'Gong Gong Rent MCP Server',
      version: '1.0.0',
      status: 'running',
      description: 'Public rental housing parameter code API',
      endpoints: {
        health: '/health',
        mcp: '/api/mcp (JSON-RPC 2.0 & MCP Protocol)',
      },
    });
  });

  // Error handling
  app.use(errorHandler);

  return app;
};
