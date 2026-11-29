# ADR 001: Fila de e-mail com lista do Redis

## Contexto

Até aqui, o `POST /orders` só respondia depois que o e-mail de confirmação era enviado. Isso causava dois problemas:

- o cliente esperava o envio do e-mail para receber a resposta do pedido;
- uma falha no e-mail (provedor fora do ar, erro de rede) devolvia erro 500, mesmo com o pagamento feito e o pedido gravado.

Precisamos tirar o envio de e-mail da API e deixá-lo para um processo separado, o worker, que roda em outro container e pode ser escalado sozinho. A API e o worker conversam por uma fila no Redis.

O Redis oferece duas formas de passar mensagens: publish/subscribe (`PUBLISH` / `SUBSCRIBE`) e listas (`LPUSH` / `BRPOP`).

## Decisão

Usar uma **lista do Redis**. A API publica o pedido com `LPUSH` e o worker lê com `BRPOP`, o que dá uma fila na ordem de chegada.

Motivos para não usar publish/subscribe:

- **Mensagem não fica guardada.** No pub/sub, quem não está conectado na hora perde a mensagem. Com o worker parado ou reiniciando, os e-mails seriam perdidos. Na lista, o pedido espera no Redis até alguém ler.
- **Cada mensagem vai para todos os assinantes.** Com dois workers, os dois receberiam o mesmo pedido e o cliente ganharia dois e-mails. Com `BRPOP`, o Redis entrega cada item a um único cliente, então os workers dividem o trabalho e cada pedido é enviado uma vez só.
- **Escalar fica simples.** Para processar mais rápido, basta subir mais workers (`docker compose up -d --scale worker=2`), sem mudar código.

No código, o `OrderService` conhece só a interface `IOrderQueue` (método `publish`). O worker usa a interface `IOrderQueueConsumer` (método `receive`). A `RedisOrderQueue` implementa as duas e é o único arquivo que importa o Redis. Ela é registrada no `container.ts`, então trocar a tecnologia da fila não mexe em `services/` nem em `controllers/`.

## Consequências

**Vantagens**

- O `POST /orders` responde sem esperar o e-mail, e uma falha no e-mail não afeta mais o pedido.
- Se o worker cair, os pedidos esperam na fila e os e-mails saem quando ele voltar.
- É possível ter vários workers sem enviar e-mail repetido.

**Desvantagens e limites**

- **Entrega "no máximo uma vez".** O `BRPOP` tira o item da lista antes do envio. Se o worker cair no meio do envio, ou se o provedor de e-mail falhar, esse e-mail se perde: não há nova tentativa. Hoje a falha só é registrada no log.
- **Fila sem persistência.** O Redis do Compose não tem volume nem AOF ligado. Se o container do Redis for recriado, os pedidos que estavam na fila somem.
- **Pedido salvo, mas não publicado.** A gravação no banco e a publicação na fila são dois passos separados. Se o Redis estiver fora do ar logo depois de gravar o pedido, a API responde erro, mas o pedido já está no banco.
- **Sem ordem entre workers.** Com mais de um worker, dois pedidos podem ser processados ao mesmo tempo, e o e-mail do mais novo pode sair antes.

**Próximos passos, se for necessário:** mover o item para uma lista de "em processamento" (`LMOVE`) e só removê-lo depois do envio, com novas tentativas e uma fila de falhas; ou usar Redis Streams, que têm confirmação de leitura; ou ligar a persistência do Redis.
