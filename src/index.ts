import { createApp } from './app';
import { serverConfig } from './config';

const startServer = async () => {
  try {
    // Start Express HTTP server
    const app = createApp();
    const httpServer = app.listen(serverConfig.port, () => {
      console.log(`🚀 Gong Gong Rent MCP Server running on port ${serverConfig.port}`);
      console.log(`📝 Environment: ${serverConfig.nodeEnv}`);
      console.log(`🌐 CORS origins: ${serverConfig.corsOrigin.join(', ')}`);
    });

    // Graceful shutdown
    const shutdown = async (signal: string) => {
      console.log(`\n${signal} received, shutting down gracefully...`);

      // Close HTTP server
      httpServer.close(() => {
        console.log('HTTP server closed');
        process.exit(0);
      });

      // Force shutdown after 10 seconds
      setTimeout(() => {
        console.error('Forced shutdown after timeout');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();
