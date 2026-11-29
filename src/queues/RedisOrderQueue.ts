import { injectable } from 'inversify';
import { createClient } from 'redis';
import { Order } from '../domain/Order';
import logger from '../lib/logger';
import { IOrderQueue } from './IOrderQueue';
import { IOrderQueueConsumer } from './IOrderQueueConsumer';

const QUEUE_KEY = 'orders:email';

@injectable()
export class RedisOrderQueue implements IOrderQueue, IOrderQueueConsumer {
  private client = createClient({ url: process.env.REDIS_URL });
  private connecting?: Promise<void>;

  constructor() {
    this.client.on('error', (err) => logger.error(`Erro no Redis: ${err.message}`));
  }

  async publish(order: Order): Promise<void> {
    await this.connect();
    await this.client.lPush(QUEUE_KEY, JSON.stringify(order));
  }

  async receive(timeoutSeconds: number): Promise<Order | null> {
    await this.connect();
    // BRPOP bloqueia até chegar um item. O Redis entrega cada item a um único cliente.
    const result = await this.client.brPop(QUEUE_KEY, timeoutSeconds);
    if (!result) return null;
    return JSON.parse(result.element) as Order;
  }

  // Conecta na primeira vez que for usado. Chamadas simultâneas esperam a mesma conexão.
  private async connect(): Promise<void> {
    if (!this.connecting) {
      this.connecting = this.client.connect().then(() => undefined);
      this.connecting.catch(() => {
        this.connecting = undefined;
      });
    }
    await this.connecting;
  }
}
