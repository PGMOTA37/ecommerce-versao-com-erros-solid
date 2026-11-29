# E-commerce — Projeto 4

Este é o e-commerce do Projeto 3 já resolvido: API e PostgreSQL em containers, com a rota `GET /orders/:id`. Ele é o ponto de partida deste trabalho. Agora o e-mail não é mais enviado pela API: ela publica o pedido numa fila do Redis, e um worker, em outro container, lê a fila e envia o e-mail.

## Como rodar

```bash
cp .env.example .env
docker compose up --build
```

A API sobe em `http://localhost:3000`, junto com o PostgreSQL, o Redis e o worker. Teste com:

```bash
curl -X POST http://localhost:3000/orders \
-H "Content-Type: application/json" \
-d '{
  "customer": "cliente@ethereal.email",
  "items": [{ "productId": 1, "quantity": 1 }],
  "paymentMethod": "pix"
}'
```

A resposta traz só o `orderId`. O e-mail aparece no log do worker:

```bash
docker compose logs -f worker
```

No modo `dev` o log mostra o link do e-mail no Ethereal (precisa de internet). No modo `test` (`APP_ENV=test` no `.env`) o e-mail é impresso no log do worker.

Para ver a fila funcionando:

```bash
docker compose stop worker      # pare o worker e crie alguns pedidos: eles esperam na fila
docker compose start worker     # ao voltar, o worker envia os e-mails que estavam esperando
docker compose up -d --scale worker=2   # dois workers: cada pedido é enviado uma vez só
```

## Estrutura

```
src/
├── container/     # types.ts (os Symbols) e container.ts (único lugar que escolhe as classes concretas)
├── domain/        # produtos e pedido
├── errors/        # AppError
├── repositories/  # IOrderRepository, IProductRepository, versões Prisma e InMemoryOrderRepository
├── providers/     # IMailProvider, EtherealMailProvider e ConsoleMailProvider
├── queues/        # IOrderQueue, IOrderQueueConsumer e RedisOrderQueue
├── payments/      # IPaymentMethod, uma classe por forma de pagamento e o PaymentMethodRegistry
├── services/      # OrderService e NotificationService
├── controllers/   # OrderController: só HTTP
├── app.ts         # pede o OrderController ao container e registra as rotas
├── server.ts      # sobe a API
└── worker.ts      # lê a fila e envia os e-mails
docs/
└── adr-001-fila-de-email.md
```

---

## O que foi feito

- **Fila:** criei a interface `IOrderQueue` (`publish`) e a `RedisOrderQueue`, que grava o pedido numa lista do Redis com `LPUSH`. Ela é registrada no `container.ts`, e o `OrderService` conhece só a interface.
- **`OrderService`:** deixou de chamar o `NotificationService`. Agora ele grava o pedido, publica na fila e responde. Por isso a resposta do `POST /orders` não traz mais o `emailPreview`.
- **Worker:** o `src/worker.ts` lê a fila com `BRPOP` e chama o `NotificationService` para cada pedido. Os dois vêm do container. Se o envio de um e-mail falhar, o erro vai para o log e o worker continua.
- **Interface de leitura:** para o worker não precisar importar o Redis, a leitura ficou numa interface separada, a `IOrderQueueConsumer` (`receive`). A `RedisOrderQueue` implementa as duas. Só ela importa o Redis; nenhum arquivo de `services/` ou `controllers/` o importa.
- **Compose:** acrescentei o serviço `redis`, sem porta publicada, e o `worker`, que usa o mesmo `Dockerfile` da API e roda `npm run worker`. A `api` espera o banco e o Redis ficarem saudáveis, e o `worker` espera o Redis.
- **ADR:** `docs/adr-001-fila-de-email.md` explica por que usei uma lista do Redis (`LPUSH` / `BRPOP`) e não publish/subscribe, e quais são os limites dessa escolha.
