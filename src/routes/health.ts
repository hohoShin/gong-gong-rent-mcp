import { Router, Request, Response } from 'express';
import { HealthCheckResponse } from '../types';

const router: Router = Router();

const startTime = Date.now();

router.get('/', (req: Request, res: Response) => {
  const healthCheck: HealthCheckResponse = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: Math.floor((Date.now() - startTime) / 1000),
  };

  res.status(200).json(healthCheck);
});

export default router;
