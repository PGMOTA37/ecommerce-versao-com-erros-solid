import { Order } from '../domain/Order';

export interface IOrderQueueConsumer {
  receive(timeoutSeconds: number): Promise<Order | null>;
}
