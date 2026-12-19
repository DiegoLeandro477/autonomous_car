# Lista de peças

Controle do que já foi comprado, do que falta e de quanto o robô está custando.
O valor de cada peça é o **custo total pago** (produto + frete + impostos/importação), para ficar simples de somar.

## Legenda de status

| Status | Significado |
|---|---|
| ⚪ não comprado | Ainda falta comprar |
| 🔴 perdido | Pago, mas não chegou e não houve reembolso |
| 🛒 no carrinho | Escolhido e no carrinho, ainda não pago |
| ⚫ opcional | Fica para depois; não entra no total previsto |
| 🟡 aguardando | Comprado, esperando chegar |
| 🔵 chegou | Já está em mãos |
| 🟣 montado | Instalado no robô |
| 🟢 testado | Montado e funcionando |

Para atualizar, basta trocar o status na tabela e, quando comprar algo novo, colocar o valor pago e o link.
Itens no carrinho já têm o valor com impostos (no AliExpress o ICMS do pedido foi dividido entre os itens na proporção do preço; no Mercado Livre já com cupom; frete grátis nos dois).
Valores com `~` são **estimativas** (preço médio de AliExpress/Shopee com frete e impostos) e devem ser trocados pelo valor real na compra.

## Peças

| Apelido | Peça | Qtd | Status | Custo total | Onde | Link |
|---|---|---|---|---|---|---|
| `P4` | ESP32-P4-MINI (SpotPear), versão A-N16R32-M-Ext Kit (placa + expansão com ESP32-C6 e portas MIPI) | 1 | 🛒 no carrinho | R$ 188,26 | AliExpress | [link](https://pt.aliexpress.com/item/1005013029058385.html) |
| `P4` (1º pedido) | FireBeetle 2 ESP32-P4 (DFRobot) | 1 | 🔴 perdido | R$ 128,82 | AliExpress | [link](https://pt.aliexpress.com/item/1005009498278302.html) |
| `cam` | Câmera OV5647 120° (cabo flat de 15 pinos) | 1 | 🛒 no carrinho | R$ 29,60 | AliExpress | |
| `cam` (1º pedido) | Câmera OV5647 120° | 1 | 🔴 perdido | R$ 16,43 | AliExpress | [link](https://pt.aliexpress.com/item/1005003386791483.html) |
| `display` | Display TFT SPI ST7789V | 1 | 🔵 chegou | R$ 20,40 | Shopee | [link](https://shopee.com.br/product/534679327/19663487522) |
| `ponte h` | Ponte H ZK-5AD | 1 | 🟡 aguardando | R$ 13,64 | AliExpress | [link](https://pt.aliexpress.com/item/1005006308936405.html) |
| `imu` | IMU BNO085 | 1 | ⚫ opcional | ~R$ 54 | AliExpress | |
| `motores` | Motor JGB37-520 12V 76RPM com encoder Hall | 2 | 🛒 no carrinho | R$ 197,39 (2×98,69) | AliExpress | [link](https://pt.aliexpress.com/item/1005009741823069.html) |
| `servo` | Servo MG996R (direção Ackermann) | 1 | 🛒 no carrinho | R$ 30,97 | AliExpress | [link](https://pt.aliexpress.com/item/1005011712115377.html) |
| `bateria` | Kit bateria 12V: BMS 3S 20A + 3 células LG 18650 3200mAh | 1 | 🛒 no carrinho | R$ 108,46 | Mercado Livre | [link](https://www.mercadolivre.com.br/kit-bateria-12v-bms-3s-20a-3-celulas-lg-3200/up/MLBU773841889) |
| `carregador` | Carregador 12,6V bivolt, pino P4 | 1 | 🛒 no carrinho | R$ 18,23 | Mercado Livre | [link](https://www.mercadolivre.com.br/carregador-126v-bivolt-p4-para-bateria-de-litio-12v-pino-p4/up/MLBU3717569538) |
| `buck` | Mini buck DC-DC 12-24V → 5V 3A (pacote com 10) | 10 | 🛒 no carrinho | R$ 32,84 | AliExpress | [link](https://pt.aliexpress.com/item/1005007369519036.html) |
| `sd` | Módulo leitor de cartão micro SD (SPI) | 1 | ⚪ não comprado | ~R$ 8 | AliExpress | |

> **P4 e cam perdidos (dez/2026).** O 1º pedido da FireBeetle 2 e da câmera não chegou por causa de endereço errado e o AliExpress negou o reembolso.
> Ainda dá para tentar contestar a compra no cartão/banco. A substituta é a ESP32-P4-MINI da SpotPear (mesmo chip ESP32-P4, então o código não muda).
> **Atenção:** a placa MINI sozinha não tem Wi-Fi nem os conectores de câmera e display. Eles ficam nas placas de expansão,
> que só vêm nas versões **"-M-Ext Kit"** (com o hub USB, o ESP32-C6 de Wi-Fi e os conectores MIPI-CSI/DSI de 15 pinos, que servem no cabo da `cam`).
> **A pinagem é outra** (duas fileiras de pinos): o mapa de pinos em [CONEXOES.md](CONEXOES.md) é da FireBeetle e precisa ser refeito quando a placa chegar.
> Versões com Ext Kit (preço sem ICMS, ~25% a mais): A-N16R32-M-Ext Kit R$ 152,39 · B-N32R32-M-Ext Kit R$ 162,80. 16 MB de flash já sobram para o carro.
> **Confira o endereço de entrega antes de pagar.**

> **IMU fica para depois.** A primeira versão do carro usa só a câmera e os encoders dos motores.
> O BNO085 foi achado por ~R$ 45 com frete grátis; com ~20% de ICMS deve sair por ~R$ 54.
> Ao ligar os fios no `P4`, deixe os pinos I2C (SDA/SCL) livres para encaixar o IMU depois sem refazer nada.

> **Por que um servo?** As regras FIRA 2026 exigem direção tipo Ackermann (eixo dianteiro que esterça, como um carro de verdade).
> Os dois motores ficam na tração traseira e o servo vira as rodas da frente.

## Custos

> Compras pausadas até o início de 2027: os itens no carrinho ficam para o ano que vem.

| | Valor |
|---|---|
| **Gasto até agora** (comprado) | **R$ 179,29** |
| ↳ dos quais perdido (1º pedido do P4 e da cam) | R$ 145,25 |
| Ainda não comprado (estimativa): sd | ~R$ 8 |
| No carrinho AliExpress, 2º pedido (P4 novo, cam nova) | R$ 217,86 |
| No carrinho AliExpress (servo, motores, buck) | R$ 261,20 |
| No carrinho Mercado Livre (kit bateria, carregador) | R$ 126,69 |
| **Total previsto** (inclui o que foi perdido e as reposições) | **~R$ 793** |
| Opcional, fora do total (IMU BNO085) | ~R$ 54 |

## Provavelmente vai precisar depois

Ainda sem valor, para não esquecer:

- Chassi e suporte do eixo dianteiro com direção (impresso em 3D, acrílico ou MDF)
- Rodas e acoplamentos para o eixo de 6 mm dos motores (confirmar se o kit dos motores vem com rodas)
- Rodas dianteiras e peças da direção (braços, barra de direção) ligadas ao servo
- Fios, conectores (XT60, JST), interruptor geral e fusível
- Cabo flat da câmera compatível com o conector do P4
