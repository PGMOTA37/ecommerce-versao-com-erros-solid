import 'reflect-metadata';
import 'dotenv/config';
import { container } from './container/container';
import { TYPES } from './container/types';
import logger from './lib/logger';
import type { IOrderQueueConsumer } from './queues/IOrderQueueConsumer';
import type { NotificationService } from './services/NotificationService';

const WAIT_SECONDS = 5;
const RETRY_DELAY_MS = 2000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const queue = container.get<IOrderQueueConsumer>(TYPES.OrderQueueConsumer);
  const notificationService = container.get<NotificationService>(TYPES.NotificationService);

  let busy = false;
  let stopping = false;

  const shutdown = () => {
    stopping = true;
    if (!busy) process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  logger.info('Worker iniciado, aguardando pedidos...');

  while (!stopping) {
    try {
      const order = await queue.receive(WAIT_SECONDS);
      if (!order) continue;

      busy = true;
      try {
        await notificationService.sendOrderConfirmation(order);
        logger.info(`Worker: e-mail do pedido #${order.id} enviado`);
      } catch (error: any) {
        logger.error(`Worker: falha ao enviar e-mail do pedido #${order.id}: ${error.message}`);
      } finally {
        busy = false;
        if (stopping) process.exit(0);
      }
    } catch (error: any) {
      logger.error(`Worker: erro ao ler a fila: ${error.message}`);
      await sleep(RETRY_DELAY_MS);
    }
  }
}

main();
