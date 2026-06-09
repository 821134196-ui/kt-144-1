import express from 'express';
import cors from 'cors';
import pinoHttp from 'pino-http';
import { config } from './config';
import { logger } from './shared/utils/logger';
import { errorHandler } from './shared/middleware/errorHandler';
import { appRouter } from './routes';

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(
  pinoHttp({
    logger,
    autoLogging: { ignore: (req) => req.url === '/api/health' },
  }),
);

app.use('/api', appRouter);

app.use(errorHandler);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    code: 'NOT_FOUND',
    message: '接口不存在',
  });
});

const PORT = config.PORT;

app.listen(PORT, () => {
  logger.info(
    { port: PORT, env: config.NODE_ENV },
    `内推悬赏服务已启动 - http://localhost:${PORT}`,
  );
});

export { app };
