# Lista de peças

Controle do que já foi comprado, do que falta e de quanto o robô está custando.
O valor de cada peça é o **custo total pago** (produto + frete + impostos/importação), para ficar simples de somar.

## Legenda de status

| Status | Significado |
|---|---|
| ⚪ não comprado | Ainda falta comprar |
| 🛒 no carrinho | Escolhido e no carrinho, ainda não pago |
| 🟡 aguardando | Comprado, esperando chegar |
| 🔵 chegou | Já está em mãos |
| 🟣 montado | Instalado no robô |
| 🟢 testado | Montado e funcionando |

Para atualizar, basta trocar o status na tabela e, quando comprar algo novo, colocar o valor pago e o link.
Itens no carrinho já têm o valor com ICMS (o imposto do pedido foi dividido entre os itens na proporção do preço; frete grátis).
Valores com `~` são **estimativas** (preço médio de AliExpress/Shopee com frete e impostos) e devem ser trocados pelo valor real na compra.

## Peças

| Apelido | Peça | Qtd | Status | Custo total | Onde | Link |
|---|---|---|---|---|---|---|
| `P4` | FireBeetle 2 ESP32-P4 (DFRobot) | 1 | 🟡 aguardando | R$ 128,82 | AliExpress | [link](https://pt.aliexpress.com/item/1005009498278302.html) |
| `cam` | Câmera OV5647 120° | 1 | 🟡 aguardando | R$ 16,43 | AliExpress | [link](https://pt.aliexpress.com/item/1005003386791483.html) |
| `display` | Display TFT SPI ST7789V | 1 | 🟡 aguardando | R$ 20,40 | Shopee | [link](https://shopee.com.br/product/534679327/19663487522) |
| `ponte h` | Ponte H ZK-5AD | 1 | 🟡 aguardando | R$ 13,64 | AliExpress | [link](https://pt.aliexpress.com/item/1005006308936405.html) |
| `imu` | IMU BNO085 | 1 | ⚪ não comprado | ~R$ 75 | | |
| `motores` | Motor JGB37-520 12V 76RPM com encoder Hall | 2 | 🛒 no carrinho | R$ 197,39 (2×98,69) | AliExpress | [link](https://pt.aliexpress.com/item/1005009741823069.html) |
| `servo` | Servo MG996R (direção Ackermann) | 1 | 🛒 no carrinho | R$ 30,97 | AliExpress | [link](https://pt.aliexpress.com/item/1005011712115377.html) |
| `bateria` | Células LG 18650 (3S) | 3 | ⚪ não comprado | ~R$ 60 (3×20) | | |
| `bms` | BMS 3S | 1 | ⚪ não comprado | ~R$ 10 | | |
| `buck` | Mini buck DC-DC 12-24V → 5V 3A (pacote com 10) | 10 | 🛒 no carrinho | R$ 32,84 | AliExpress | [link](https://pt.aliexpress.com/item/1005007369519036.html) |

> **Por que um servo?** As regras FIRA 2026 exigem direção tipo Ackermann (eixo dianteiro que esterça, como um carro de verdade).
> Os dois motores ficam na tração traseira e o servo vira as rodas da frente.

## Custos

| | Valor |
|---|---|
| **Gasto até agora** (comprado) | **R$ 179,29** |
| No carrinho (servo, motores, buck) | R$ 261,20 |
| Ainda sem escolher (estimativa: IMU, células, BMS) | ~R$ 145 |
| **Total previsto** | **~R$ 586** |

## Provavelmente vai precisar depois

Ainda sem valor, para não esquecer:

- Chassi e suporte do eixo dianteiro com direção (impresso em 3D, acrílico ou MDF)
- Rodas e acoplamentos para o eixo de 6 mm dos motores (confirmar se o kit dos motores vem com rodas)
- Rodas dianteiras e peças da direção (braços, barra de direção) ligadas ao servo
- Carregador para bateria 3S (balanceador)
- Fios, conectores (XT60, JST), interruptor geral e fusível
- Cabo flat da câmera compatível com o conector do P4
